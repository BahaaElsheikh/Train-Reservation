using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using RailOpt.Application.Options;
using RailOpt.Application.Services;
using RailOpt.Domain.Entities;
using RailOpt.Domain.Enums;
using RailOpt.Domain.Rules;
using RailOpt.Infrastructure.Data;
using RailOpt.Infrastructure.Identity;

namespace RailOpt.Application.Tests;

public class BookingIntegrationTests
{
    private const string TestConnectionString =
        "Server=.\\SQLEXPRESS;Database=RailOptTestDb;Trusted_Connection=True;MultipleActiveResultSets=true;TrustServerCertificate=True";

    private static readonly IOptions<RailOptSettings> DefaultSettings =
        Microsoft.Extensions.Options.Options.Create(new RailOptSettings { DefaultCarriageCapacity = 60, PricePerKm = 0.50m });

    private static RailOptDbContext CreateContext()
    {
        var options = new DbContextOptionsBuilder<RailOptDbContext>()
            .UseSqlServer(TestConnectionString)
            .Options;
        return new RailOptDbContext(options);
    }

    private static async Task<(int TripId, List<int> StationIds, string CustomerAId, string CustomerBId)> SetupScenarioAsync(int seatCapacity = 4)
    {
        await using var db = CreateContext();
        await db.Database.EnsureDeletedAsync();
        await db.Database.MigrateAsync();

        var custA = new ApplicationUser { Id = Guid.NewGuid().ToString(), UserName = "a@test.com", Email = "a@test.com", FullName = "Customer A", PhoneNumber = "+20100000001" };
        var custB = new ApplicationUser { Id = Guid.NewGuid().ToString(), UserName = "b@test.com", Email = "b@test.com", FullName = "Customer B", PhoneNumber = "+20100000002" };
        db.Users.AddRange(custA, custB);

        var s1 = new Station { Name = "Station A", Code = "STA", City = "City A", IsActive = true };
        var s2 = new Station { Name = "Station B", Code = "STB", City = "City B", IsActive = true };
        var s3 = new Station { Name = "Station C", Code = "STC", City = "City C", IsActive = true };
        var s4 = new Station { Name = "Station D", Code = "STD", City = "City D", IsActive = true };
        db.Stations.AddRange(s1, s2, s3, s4);
        await db.SaveChangesAsync();

        var route = new Route
        {
            Name = "Test Corridor",
            Code = "TST-01",
            IsActive = true,
            RouteStations = new List<RouteStation>
            {
                new() { StationId = s1.Id, Sequence = 1, DistanceFromPreviousKm = 0, StopDurationMinutes = 0 },
                new() { StationId = s2.Id, Sequence = 2, DistanceFromPreviousKm = 40, StopDurationMinutes = 5 },
                new() { StationId = s3.Id, Sequence = 3, DistanceFromPreviousKm = 60, StopDurationMinutes = 5 },
                new() { StationId = s4.Id, Sequence = 4, DistanceFromPreviousKm = 50, StopDurationMinutes = 0 }
            }
        };
        db.Routes.Add(route);

        var train = new Train
        {
            TrainNumber = "T-900",
            Name = "Test Express",
            IsActive = true,
            Carriages = new List<TrainCarriage>
            {
                new()
                {
                    CarriageNumber = 1,
                    Capacity = seatCapacity,
                    Seats = SeatNumberingRules.GenerateSeatsForCarriage(0, seatCapacity, 1)
                }
            }
        };
        db.Trains.Add(train);
        await db.SaveChangesAsync();

        var dep = DateTime.Today.AddDays(2).AddHours(9);
        var trip = new TrainTrip
        {
            TrainId = train.Id,
            RouteId = route.Id,
            DepartureDateTime = dep,
            BaseSpeedKmh = 100m,
            Status = TripStatus.Scheduled,
            Schedules = ScheduleCalculator.CalculateSchedules(0, dep, 100m, route.RouteStations.ToList())
        };
        db.TrainTrips.Add(trip);
        await db.SaveChangesAsync();

        return (trip.Id, new List<int> { s1.Id, s2.Id, s3.Id, s4.Id }, custA.Id, custB.Id);
    }

    [Fact]
    public async Task Search_EnforcesCorrectDirection_AndSegmentReuse()
    {
        var (tripId, stations, custA, custB) = await SetupScenarioAsync(seatCapacity: 2);
        var travelDate = DateTime.Today.AddDays(2);

        await using var db = CreateContext();
        var search = new TripSearchService(db, DefaultSettings);
        var bookingSvc = new BookingService(db, DefaultSettings);

        // Correct direction A -> C
        var forward = await search.SearchTripsAsync(stations[0], stations[2], travelDate, 2);
        Assert.Single(forward);
        Assert.Equal(100m, forward[0].JourneyDistanceKm);
        Assert.Equal(50m, forward[0].TicketPrice);

        // Reverse direction C -> A must return empty
        var reverse = await search.SearchTripsAsync(stations[2], stations[0], travelDate, 1);
        Assert.Empty(reverse);

        // Book all 2 seats on A -> C ([1, 3))
        var b1 = await bookingSvc.ConfirmBookingAsync(custA, "Customer A", "a@test.com", "+20100000001", tripId, stations[0], stations[2], 2);
        Assert.Equal(2, b1.NumberOfSeats);

        // Non-overlapping segment C -> D ([3, 4)) must still have all 2 seats available!
        var nonOverlapping = await search.SearchTripsAsync(stations[2], stations[3], travelDate, 2);
        Assert.Single(nonOverlapping);
        Assert.Equal(2, nonOverlapping[0].AvailableSeats);

        var b2 = await bookingSvc.ConfirmBookingAsync(custB, "Customer B", "b@test.com", "+20100000002", tripId, stations[2], stations[3], 2);
        Assert.Equal(2, b2.NumberOfSeats);
    }

    [Fact]
    public async Task BookingModification_AndCancellation_MaintainInvariantsAndReleaseSeats()
    {
        var (tripId, stations, custA, _) = await SetupScenarioAsync(seatCapacity: 4);

        await using var db = CreateContext();
        var bookingSvc = new BookingService(db, DefaultSettings);

        // 1. Confirm 2 seats -> 2 tickets, 2 reservations
        var booking = await bookingSvc.ConfirmBookingAsync(custA, "Customer A", "a@test.com", "+20100000001", tripId, stations[0], stations[3], 2);
        Assert.Equal(2, await db.Tickets.CountAsync(t => t.BookingId == booking.Id && t.Status == TicketStatus.Active));
        Assert.Equal(2, await db.SeatReservations.CountAsync(r => r.BookingId == booking.Id && r.Status == ReservationStatus.Active));

        // 2. Increase to 4 seats
        await bookingSvc.ModifyBookingSeatsAsync(booking.Id, custA, 4);
        var updatedUp = await db.Bookings.Include(b => b.Tickets).Include(b => b.SeatReservations).FirstAsync(b => b.Id == booking.Id);
        Assert.Equal(4, updatedUp.NumberOfSeats);
        Assert.Equal(4, updatedUp.Tickets.Count(t => t.Status == TicketStatus.Active));
        Assert.Equal(4, updatedUp.SeatReservations.Count(r => r.Status == ReservationStatus.Active));
        Assert.Equal(updatedUp.Tickets.Where(t => t.Status == TicketStatus.Active).Sum(t => t.Price), updatedUp.TotalPrice);

        // 3. Decrease to 2 seats (preserves historical cancelled tickets)
        await bookingSvc.ModifyBookingSeatsAsync(booking.Id, custA, 2);
        var updatedDown = await db.Bookings.Include(b => b.Tickets).Include(b => b.SeatReservations).FirstAsync(b => b.Id == booking.Id);
        Assert.Equal(2, updatedDown.NumberOfSeats);
        Assert.Equal(2, updatedDown.Tickets.Count(t => t.Status == TicketStatus.Active));
        Assert.Equal(2, updatedDown.Tickets.Count(t => t.Status == TicketStatus.Cancelled));
        Assert.Equal(2, updatedDown.SeatReservations.Count(r => r.Status == ReservationStatus.Active));
        Assert.Equal(2, updatedDown.SeatReservations.Count(r => r.Status == ReservationStatus.Released));
        Assert.Equal(updatedDown.Tickets.Where(t => t.Status == TicketStatus.Active).Sum(t => t.Price), updatedDown.TotalPrice);

        // 4. Cancel booking -> releases all remaining seats
        await bookingSvc.CancelBookingAsync(booking.Id, custA);
        var cancelled = await db.Bookings.Include(b => b.Tickets).Include(b => b.SeatReservations).FirstAsync(b => b.Id == booking.Id);
        Assert.Equal(BookingStatus.Cancelled, cancelled.Status);
        Assert.Equal(0, cancelled.Tickets.Count(t => t.Status == TicketStatus.Active));
        Assert.Equal(0, cancelled.SeatReservations.Count(r => r.Status == ReservationStatus.Active));
    }

    [Fact]
    public async Task ConcurrentBookings_OnSqlServer_NeverCreateOverlappingReservations()
    {
        var (tripId, stations, custA, custB) = await SetupScenarioAsync(seatCapacity: 2);

        // Two customers concurrently try to book 2 seats each on a 2-seat train for the same segment
        var taskA = Task.Run(async () =>
        {
            await using var db = CreateContext();
            var svc = new BookingService(db, DefaultSettings);
            try
            {
                await svc.ConfirmBookingAsync(custA, "Customer A", "a@test.com", "+20100000001", tripId, stations[0], stations[3], 2);
                return true;
            }
            catch (DomainException)
            {
                return false;
            }
        });

        var taskB = Task.Run(async () =>
        {
            await using var db = CreateContext();
            var svc = new BookingService(db, DefaultSettings);
            try
            {
                await svc.ConfirmBookingAsync(custB, "Customer B", "b@test.com", "+20100000002", tripId, stations[0], stations[3], 2);
                return true;
            }
            catch (DomainException)
            {
                return false;
            }
        });

        var outcomes = await Task.WhenAll(taskA, taskB);

        // Exactly one must succeed and one must fail cleanly
        Assert.Equal(1, outcomes.Count(x => x));
        Assert.Equal(1, outcomes.Count(x => !x));

        await using var verifyDb = CreateContext();
        Assert.Equal(1, await verifyDb.Bookings.CountAsync(b => b.Status == BookingStatus.Confirmed));
        Assert.Equal(2, await verifyDb.SeatReservations.CountAsync(r => r.Status == ReservationStatus.Active));
        Assert.Equal(2, await verifyDb.Tickets.CountAsync(t => t.Status == TicketStatus.Active));
    }

    [Fact]
    public async Task SortingReports_AndAnalytics_WorkAcrossAllFourCategories()
    {
        var (tripId, stations, custA, _) = await SetupScenarioAsync(seatCapacity: 4);
        await using var db = CreateContext();
        var bookingSvc = new BookingService(db, DefaultSettings);
        await bookingSvc.ConfirmBookingAsync(custA, "Customer A", "a@test.com", "+20100000001", tripId, stations[0], stations[3], 2);

        var userDir = new UserDirectory(db);
        var reportSvc = new SortingReportService(db, userDir, DefaultSettings);
        var analyticsSvc = new AnalyticsService(db, userDir);

        foreach (var cat in SortingReportService.GetMetadata())
        {
            var criterion = cat.Criteria[0].Key;
            var cmp = await reportSvc.CompareAlgorithmsAsync(cat.Category, criterion, RailOpt.Application.DTOs.SortDirection.Ascending, maxRecords: 50);
            Assert.True(cmp.OutputsEquivalent);
            Assert.True(cmp.MergeSort.Correctness.IsSortedOrderValid);
            Assert.True(cmp.RandomizedQuickSort.Correctness.IsSortedOrderValid);
        }

        var overview = await analyticsSvc.GetOperationalAnalyticsAsync(topN: 5);
        Assert.Equal(4, overview.Overview.TotalStations);
        Assert.Equal(1, overview.Overview.ConfirmedBookings);
        Assert.Equal(2, overview.Overview.ActiveTickets);
    }
}
