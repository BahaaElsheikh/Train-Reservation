using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using RailOpt.Application.Options;
using RailOpt.Domain.Entities;
using RailOpt.Domain.Enums;
using RailOpt.Domain.Rules;
using RailOpt.Infrastructure.Data;
using RailOpt.Infrastructure.Identity;

namespace RailOpt.Infrastructure.Seeders;

public static class DbSeeder
{
    public const string AdminRole = "Admin";
    public const string CustomerRole = "Customer";

    public static async Task SeedAsync(IServiceProvider serviceProvider, bool isDevelopment)
    {
        using var scope = serviceProvider.CreateScope();
        var services = scope.ServiceProvider;
        var logger = services.GetRequiredService<ILoggerFactory>().CreateLogger("DbSeeder");
        var context = services.GetRequiredService<RailOptDbContext>();
        var userManager = services.GetRequiredService<UserManager<ApplicationUser>>();
        var roleManager = services.GetRequiredService<RoleManager<IdentityRole>>();
        var configuration = services.GetRequiredService<IConfiguration>();
        var settings = services.GetRequiredService<IOptions<RailOptSettings>>().Value;

        await context.Database.MigrateAsync();

        await EnsureRoleAsync(roleManager, AdminRole);
        await EnsureRoleAsync(roleManager, CustomerRole);

        if (isDevelopment)
        {
            await SeedUsersAsync(userManager, configuration, logger);
        }

        await SeedRailwayDataAsync(context, userManager, configuration, settings, isDevelopment);
        await BackfillStationCoordinatesAsync(context);
    }

    private static async Task BackfillStationCoordinatesAsync(RailOptDbContext context)
    {
        var stationsWithoutCoords = await context.Stations
            .Where(s => s.Latitude == null || s.Longitude == null)
            .ToListAsync();

        if (stationsWithoutCoords.Count == 0)
            return;

        var updated = false;
        foreach (var station in stationsWithoutCoords)
        {
            if (EgyptStationCoordinates.ByCode.TryGetValue(station.Code, out var coords))
            {
                station.Latitude = coords.Lat;
                station.Longitude = coords.Lng;
                updated = true;
            }
        }

        if (updated)
        {
            await context.SaveChangesAsync();
        }
    }

    private static async Task EnsureRoleAsync(RoleManager<IdentityRole> roleManager, string roleName)
    {
        if (!await roleManager.RoleExistsAsync(roleName))
        {
            await roleManager.CreateAsync(new IdentityRole(roleName));
        }
    }

    private static async Task SeedUsersAsync(
        UserManager<ApplicationUser> userManager,
        IConfiguration configuration,
        ILogger logger)
    {
        var adminEmail = configuration["Seed:AdminEmail"];
        var adminPassword = configuration["Seed:AdminPassword"];

        if (!string.IsNullOrWhiteSpace(adminEmail) && !string.IsNullOrWhiteSpace(adminPassword))
        {
            var admin = await userManager.FindByEmailAsync(adminEmail);
            if (admin is null)
            {
                admin = new ApplicationUser
                {
                    UserName = adminEmail,
                    Email = adminEmail,
                    FullName = "RailOpt System Administrator",
                    PhoneNumber = "+201000000001",
                    EmailConfirmed = true
                };
                var result = await userManager.CreateAsync(admin, adminPassword);
                if (result.Succeeded)
                {
                    await userManager.AddToRoleAsync(admin, AdminRole);
                    logger.LogInformation("Seeded development Admin user {Email}.", adminEmail);
                }
            }
        }
        else
        {
            logger.LogWarning("Seed:AdminEmail or Seed:AdminPassword not configured. Skipping Admin user seed.");
        }

        var customerEmail = configuration["Seed:CustomerEmail"];
        var customerPassword = configuration["Seed:CustomerPassword"];

        if (!string.IsNullOrWhiteSpace(customerEmail) && !string.IsNullOrWhiteSpace(customerPassword))
        {
            var customer = await userManager.FindByEmailAsync(customerEmail);
            if (customer is null)
            {
                customer = new ApplicationUser
                {
                    UserName = customerEmail,
                    Email = customerEmail,
                    FullName = "Demo Customer",
                    PhoneNumber = "+201000000002",
                    EmailConfirmed = true
                };
                var result = await userManager.CreateAsync(customer, customerPassword);
                if (result.Succeeded)
                {
                    await userManager.AddToRoleAsync(customer, CustomerRole);
                    logger.LogInformation("Seeded development Customer user {Email}.", customerEmail);
                }
            }
        }
    }

    private static async Task SeedRailwayDataAsync(
        RailOptDbContext context,
        UserManager<ApplicationUser> userManager,
        IConfiguration configuration,
        RailOptSettings settings,
        bool isDevelopment)
    {
        if (await context.Stations.AnyAsync())
            return;

        // Sample/Demo stations
        var stations = new List<Station>
        {
            new() { Name = "Cairo Ramses", Code = "CAI", City = "Cairo", IsActive = true },
            new() { Name = "Banha Central", Code = "BNH", City = "Banha", IsActive = true },
            new() { Name = "Tanta Junction", Code = "TNT", City = "Tanta", IsActive = true },
            new() { Name = "Damanhur", Code = "DMH", City = "Damanhur", IsActive = true },
            new() { Name = "Alexandria Misr", Code = "ALX", City = "Alexandria", IsActive = true },
            new() { Name = "Giza", Code = "GIZ", City = "Giza", IsActive = true },
            new() { Name = "Beni Suef", Code = "BSF", City = "Beni Suef", IsActive = true },
            new() { Name = "Minya", Code = "MNY", City = "Minya", IsActive = true },
            new() { Name = "Asyut", Code = "ASY", City = "Asyut", IsActive = true }
        };
        context.Stations.AddRange(stations);
        await context.SaveChangesAsync();

        var stationByCode = stations.ToDictionary(s => s.Code);

        // Sample/Demo routes
        var deltaRoute = new Route
        {
            Name = "Cairo - Alexandria Express Line (Demo)",
            Code = "CAI-ALX",
            Description = "Demo northern corridor connecting Cairo and Alexandria via Delta cities.",
            IsActive = true,
            RouteStations = new List<RouteStation>
            {
                new() { StationId = stationByCode["CAI"].Id, Sequence = 1, DistanceFromPreviousKm = 0, StopDurationMinutes = 0 },
                new() { StationId = stationByCode["BNH"].Id, Sequence = 2, DistanceFromPreviousKm = 45, StopDurationMinutes = 4 },
                new() { StationId = stationByCode["TNT"].Id, Sequence = 3, DistanceFromPreviousKm = 42, StopDurationMinutes = 6 },
                new() { StationId = stationByCode["DMH"].Id, Sequence = 4, DistanceFromPreviousKm = 61, StopDurationMinutes = 4 },
                new() { StationId = stationByCode["ALX"].Id, Sequence = 5, DistanceFromPreviousKm = 60, StopDurationMinutes = 0 }
            }
        };

        var upperRoute = new Route
        {
            Name = "Cairo - Asyut Nile Valley Line (Demo)",
            Code = "CAI-ASY",
            Description = "Demo southern corridor connecting Cairo to Asyut.",
            IsActive = true,
            RouteStations = new List<RouteStation>
            {
                new() { StationId = stationByCode["CAI"].Id, Sequence = 1, DistanceFromPreviousKm = 0, StopDurationMinutes = 0 },
                new() { StationId = stationByCode["GIZ"].Id, Sequence = 2, DistanceFromPreviousKm = 18, StopDurationMinutes = 5 },
                new() { StationId = stationByCode["BSF"].Id, Sequence = 3, DistanceFromPreviousKm = 105, StopDurationMinutes = 5 },
                new() { StationId = stationByCode["MNY"].Id, Sequence = 4, DistanceFromPreviousKm = 122, StopDurationMinutes = 7 },
                new() { StationId = stationByCode["ASY"].Id, Sequence = 5, DistanceFromPreviousKm = 130, StopDurationMinutes = 0 }
            }
        };

        context.Routes.AddRange(deltaRoute, upperRoute);
        await context.SaveChangesAsync();

        // Sample/Demo trains with configurable carriage capacity and global seat numbering
        var carriageCapacity = settings.DefaultCarriageCapacity > 0 ? settings.DefaultCarriageCapacity : 60;
        var train1 = CreateTrainWithCarriages("RO-101", "Nile Arrow Express (Demo)", "High-speed express train", 3, carriageCapacity);
        var train2 = CreateTrainWithCarriages("RO-205", "Delta Regional (Demo)", "Standard regional passenger train", 2, carriageCapacity);
        var train3 = CreateTrainWithCarriages("RO-309", "Upper Egypt Star (Demo)", "Long-distance corridor train", 3, carriageCapacity);

        context.Trains.AddRange(train1, train2, train3);
        await context.SaveChangesAsync();

        // Sample/Demo trips across today and upcoming days
        var baseDate = DateTime.Today.AddDays(1);
        var trips = new List<TrainTrip>
        {
            CreateTrip(train1.Id, deltaRoute, baseDate.AddHours(7).AddMinutes(30), 120m),
            CreateTrip(train2.Id, deltaRoute, baseDate.AddHours(10).AddMinutes(0), 90m),
            CreateTrip(train1.Id, deltaRoute, baseDate.AddDays(1).AddHours(8).AddMinutes(0), 125m),
            CreateTrip(train3.Id, upperRoute, baseDate.AddHours(9).AddMinutes(0), 110m)
        };

        context.TrainTrips.AddRange(trips);
        await context.SaveChangesAsync();

        // Seed a sample booking if demo customer exists
        if (isDevelopment)
        {
            var customerEmail = configuration["Seed:CustomerEmail"];
            if (!string.IsNullOrWhiteSpace(customerEmail))
            {
                var customer = await userManager.FindByEmailAsync(customerEmail);
                if (customer is not null)
                {
                    var firstTrip = trips[0];
                    var seats = await context.Seats
                        .Include(s => s.Carriage)
                        .Where(s => s.Carriage.TrainId == firstTrip.TrainId)
                        .OrderBy(s => s.SeatNumber)
                        .Take(2)
                        .ToListAsync();

                    var ticketPrice = PricingRules.CalculateTicketPrice(87m, settings.PricePerKm); // CAI (1) -> TNT (3) = 45 + 42 = 87 km
                    var booking = new Booking
                    {
                        BookingReference = "RB-DEMO-0001",
                        CustomerId = customer.Id,
                        CustomerNameSnapshot = customer.FullName,
                        CustomerEmailSnapshot = customer.Email ?? string.Empty,
                        CustomerPhoneSnapshot = customer.PhoneNumber ?? string.Empty,
                        TrainTripId = firstTrip.Id,
                        SourceStationId = stationByCode["CAI"].Id,
                        DestinationStationId = stationByCode["TNT"].Id,
                        SourceSequence = 1,
                        DestinationSequence = 3,
                        NumberOfSeats = seats.Count,
                        TotalPrice = ticketPrice * seats.Count,
                        Status = BookingStatus.Confirmed,
                        CreatedAt = DateTime.UtcNow,
                        UpdatedAt = DateTime.UtcNow
                    };
                    context.Bookings.Add(booking);
                    await context.SaveChangesAsync();

                    for (var i = 0; i < seats.Count; i++)
                    {
                        var reservation = new SeatReservation
                        {
                            BookingId = booking.Id,
                            TrainTripId = firstTrip.Id,
                            SeatId = seats[i].Id,
                            StartSequence = 1,
                            EndSequence = 3,
                            Status = ReservationStatus.Active
                        };
                        context.SeatReservations.Add(reservation);
                        await context.SaveChangesAsync();

                        context.Tickets.Add(new Ticket
                        {
                            TicketNumber = $"TKT-DEMO-000{i + 1}",
                            BookingId = booking.Id,
                            CustomerId = customer.Id,
                            TrainTripId = firstTrip.Id,
                            SeatReservationId = reservation.Id,
                            SeatId = seats[i].Id,
                            SourceStationId = stationByCode["CAI"].Id,
                            DestinationStationId = stationByCode["TNT"].Id,
                            Price = ticketPrice,
                            Status = TicketStatus.Active,
                            IssuedAt = DateTime.UtcNow
                        });
                    }

                    await context.SaveChangesAsync();
                }
            }
        }
    }

    private static Train CreateTrainWithCarriages(string number, string name, string description, int carriageCount, int capacityPerCarriage)
    {
        var train = new Train
        {
            TrainNumber = number,
            Name = name,
            Description = description,
            IsActive = true
        };

        var nextGlobalSeat = 1;
        for (var c = 1; c <= carriageCount; c++)
        {
            var carriage = new TrainCarriage
            {
                CarriageNumber = c,
                Capacity = capacityPerCarriage,
                Seats = SeatNumberingRules.GenerateSeatsForCarriage(0, capacityPerCarriage, nextGlobalSeat)
            };
            nextGlobalSeat += capacityPerCarriage;
            train.Carriages.Add(carriage);
        }

        return train;
    }

    private static TrainTrip CreateTrip(int trainId, Route route, DateTime departure, decimal speedKmh)
    {
        var schedules = ScheduleCalculator.CalculateSchedules(0, departure, speedKmh, route.RouteStations.ToList());
        return new TrainTrip
        {
            TrainId = trainId,
            RouteId = route.Id,
            DepartureDateTime = departure,
            BaseSpeedKmh = speedKmh,
            Status = TripStatus.Scheduled,
            CreatedAt = DateTime.UtcNow,
            Schedules = schedules
        };
    }
}
