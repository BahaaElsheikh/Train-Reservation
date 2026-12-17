using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using RailOpt.Analysis.Sorting;
using RailOpt.Application.DTOs;
using RailOpt.Application.Interfaces;
using RailOpt.Application.Options;
using RailOpt.Domain.Enums;
using RailOpt.Domain.Rules;

namespace RailOpt.Application.Services;

/// <summary>
/// Data-driven sorting reports engine for Trips, Trains, Passengers, and Tickets.
/// Executes custom MergeSortAlgorithm / RandomizedQuickSortAlgorithm from RailOpt.Analysis,
/// strictly separating DB retrieval time from algorithm execution time and verifying output integrity.
/// </summary>
public class SortingReportService
{
    private readonly IRailOptDbContext _db;
    private readonly IUserDirectory _users;
    private readonly RailOptSettings _settings;

    public SortingReportService(IRailOptDbContext db, IUserDirectory users, IOptions<RailOptSettings> settings)
    {
        _db = db;
        _users = users;
        _settings = settings.Value;
    }

    public static List<SortingCategoryMetadataDto> GetMetadata() =>
    [
        new(SortingEntityCategory.Trips, "Trips", "Train Trips", "Scheduled train operations across routes", [
            new("departureTime", "Earliest Departure", "Trip departure timestamp", SortDirection.Ascending),
            new("arrivalTime", "Earliest Arrival", "Final station arrival timestamp", SortDirection.Ascending),
            new("durationMinutes", "Journey Duration", "Total route duration in minutes", SortDirection.Ascending),
            new("basePrice", "Estimated Full-Route Price", "Full-route distance × price/km", SortDirection.Ascending),
            new("availableSeats", "Available Seats", "Unreserved seats on trip", SortDirection.Descending),
            new("routeDistanceKm", "Route Distance (km)", "Total route length in km", SortDirection.Descending)
        ]),
        new(SortingEntityCategory.Trains, "Trains", "Trains", "Physical trains, carriages, seat capacities, and scheduled trips", [
            new("trainNumber", "Train Number", "Alphanumeric train identifier", SortDirection.Ascending),
            new("totalCarriages", "Total Carriages", "Number of carriages attached", SortDirection.Descending),
            new("totalSeatCapacity", "Total Seat Capacity", "Total active physical seats", SortDirection.Descending),
            new("scheduledTrips", "Scheduled Trips", "Total trips assigned to train", SortDirection.Descending)
        ]),
        new(SortingEntityCategory.Passengers, "Passengers", "Passengers / Customers", "Registered accounts with booking and spending totals", [
            new("name", "Full Name", "Alphabetical passenger name", SortDirection.Ascending),
            new("registrationDate", "Registration Date", "Account creation date", SortDirection.Descending),
            new("totalBookings", "Total Bookings", "Number of confirmed bookings", SortDirection.Descending),
            new("totalTickets", "Total Tickets", "Number of active tickets issued", SortDirection.Descending),
            new("totalSpending", "Total Spending (EGP)", "Sum of confirmed booking totals", SortDirection.Descending)
        ]),
        new(SortingEntityCategory.Tickets, "Tickets", "Tickets", "Individual passenger seat tickets", [
            new("ticketNumber", "Ticket Number", "Unique ticket identifier", SortDirection.Ascending),
            new("price", "Ticket Price (EGP)", "Fare stored on ticket", SortDirection.Ascending),
            new("issuedAt", "Issue Date", "Timestamp when ticket was issued", SortDirection.Descending),
            new("departureDate", "Departure Date", "Associated trip departure date", SortDirection.Ascending),
            new("status", "Ticket Status", "Active or Cancelled status", SortDirection.Ascending)
        ])
    ];

    public async Task<SortingReportResultDto> ExecuteReportAsync(SortingReportRequestDto request, CancellationToken ct = default)
    {
        var categoryMeta = GetMetadata().FirstOrDefault(m => m.Category == request.Category)
            ?? throw new DomainException("Unsupported sorting entity category.");
        var criterionMeta = categoryMeta.Criteria.FirstOrDefault(c => c.Key.Equals(request.CriterionKey, StringComparison.OrdinalIgnoreCase))
            ?? throw new DomainException($"Unsupported criterion '{request.CriterionKey}' for category '{categoryMeta.Label}'.");

        var maxRecords = Math.Clamp(request.MaxRecords, 1, 10_000);
        var previewLimit = Math.Clamp(request.PreviewLimit, 1, 500);

        var swFetch = Stopwatch.StartNew();
        var records = await LoadRecordsAsync(request.Category, maxRecords, ct);
        swFetch.Stop();

        var comparison = BuildComparison(request.Category, criterionMeta.Key, request.Direction);
        ISortAlgorithm algo = request.Algorithm == SortingAlgorithmType.RandomizedQuickSort
            ? new RandomizedQuickSortAlgorithm()
            : new MergeSortAlgorithm();

        return RunAlgorithmAndBuildReport(
            records,
            categoryMeta,
            criterionMeta,
            algo,
            request.Direction,
            Math.Round(swFetch.Elapsed.TotalMilliseconds, 3),
            previewLimit,
            comparison);
    }

    public async Task<SortingComparisonResultDto> CompareAlgorithmsAsync(
        SortingEntityCategory category,
        string criterionKey,
        SortDirection direction,
        int maxRecords = 500,
        int previewLimit = 50,
        CancellationToken ct = default)
    {
        var categoryMeta = GetMetadata().FirstOrDefault(m => m.Category == category)
            ?? throw new DomainException("Unsupported sorting entity category.");
        var criterionMeta = categoryMeta.Criteria.FirstOrDefault(c => c.Key.Equals(criterionKey, StringComparison.OrdinalIgnoreCase))
            ?? throw new DomainException($"Unsupported criterion '{criterionKey}' for category '{categoryMeta.Label}'.");

        maxRecords = Math.Clamp(maxRecords, 1, 10_000);
        previewLimit = Math.Clamp(previewLimit, 1, 200);

        var swFetch = Stopwatch.StartNew();
        var baseRecords = await LoadRecordsAsync(category, maxRecords, ct);
        swFetch.Stop();
        var fetchMs = Math.Round(swFetch.Elapsed.TotalMilliseconds, 3);

        var comparison = BuildComparison(category, criterionMeta.Key, direction);

        var mergeInput = new List<SortingReportRowDto>(baseRecords);
        var quickInput = new List<SortingReportRowDto>(baseRecords);

        var mergeReport = RunAlgorithmAndBuildReport(mergeInput, categoryMeta, criterionMeta, new MergeSortAlgorithm(), direction, fetchMs, previewLimit, comparison);
        var quickReport = RunAlgorithmAndBuildReport(quickInput, categoryMeta, criterionMeta, new RandomizedQuickSortAlgorithm(), direction, fetchMs, previewLimit, comparison);

        var equivalent = mergeInput.Count == quickInput.Count &&
                         mergeInput.Zip(quickInput).All(p => comparison(p.First, p.Second) == 0);

        var denom = Math.Max(0.0001, quickReport.AlgorithmElapsedMs);
        var speedup = Math.Round(mergeReport.AlgorithmElapsedMs / denom, 2);

        return new SortingComparisonResultDto(
            categoryMeta.Label,
            criterionMeta.Key,
            criterionMeta.Label,
            direction.ToString(),
            baseRecords.Count,
            fetchMs,
            mergeReport,
            quickReport,
            speedup,
            equivalent);
    }

    private static SortingReportResultDto RunAlgorithmAndBuildReport(
        List<SortingReportRowDto> working,
        SortingCategoryMetadataDto categoryMeta,
        SortingCriterionOptionDto criterionMeta,
        ISortAlgorithm algo,
        SortDirection direction,
        double dataFetchMs,
        int previewLimit,
        Comparison<SortingReportRowDto> comparison)
    {
        var originalIds = working.Select(r => r.Id).ToList();
        var originalIdCounts = CountFrequencies(originalIds);

        var allocBefore = GC.GetAllocatedBytesForCurrentThread();
        var swAlgo = Stopwatch.StartNew();
        algo.Sort(working, comparison);
        swAlgo.Stop();
        var allocAfter = GC.GetAllocatedBytesForCurrentThread();

        var isSorted = IsSorted(working, comparison);
        var countPreserved = working.Count == originalIds.Count;
        var noLossOrDup = countPreserved && DictionariesEqual(originalIdCounts, CountFrequencies(working.Select(r => r.Id)));

        var correctness = new SortingCorrectnessDto(
            isSorted,
            countPreserved,
            noLossOrDup,
            isSorted && noLossOrDup
                ? $"Verified: {working.Count} records in valid {direction} order with 0 records lost or duplicated."
                : "Verification failed!");

        return new SortingReportResultDto(
            Category: categoryMeta.Label,
            CriterionKey: criterionMeta.Key,
            CriterionLabel: criterionMeta.Label,
            AlgorithmName: algo.Name,
            Direction: direction.ToString(),
            Mode: "Operational Sorting (Live SQL Dataset)",
            RecordsProcessed: working.Count,
            DataFetchMs: dataFetchMs,
            AlgorithmElapsedMs: Math.Round(swAlgo.Elapsed.TotalMilliseconds, 4),
            AllocatedBytes: Math.Max(0, allocAfter - allocBefore),
            Correctness: correctness,
            DatasetInfo: $"RailOpt SQL Server ({categoryMeta.Label}, limit={working.Count})",
            ExecutedAtUtc: DateTime.UtcNow,
            PreviewRows: working.Take(previewLimit).ToList());
    }

    private async Task<List<SortingReportRowDto>> LoadRecordsAsync(SortingEntityCategory category, int maxRecords, CancellationToken ct)
    {
        switch (category)
        {
            case SortingEntityCategory.Trips:
            {
                var trips = await _db.TrainTrips
                    .AsNoTracking()
                    .Take(maxRecords)
                    .Select(t => new
                    {
                        t.Id,
                        TrainNumber = t.Train.TrainNumber,
                        TrainName = t.Train.Name,
                        RouteCode = t.Route.Code,
                        RouteName = t.Route.Name,
                        t.DepartureDateTime,
                        t.Status,
                        TotalSeats = t.Train.Carriages.SelectMany(c => c.Seats).Count(s => s.IsActive),
                        ActiveReservedSeats = t.SeatReservations.Count(r => r.Status == ReservationStatus.Active),
                        FinalArrival = t.Schedules.Max(s => (DateTime?)s.ArrivalDateTime),
                        TotalDistance = t.Schedules.Max(s => (decimal?)s.CumulativeDistanceKm) ?? 0m
                    })
                    .ToListAsync(ct);

                return trips.Select(t =>
                {
                    var arrival = t.FinalArrival ?? t.DepartureDateTime;
                    var duration = Math.Max(0, Math.Round((arrival - t.DepartureDateTime).TotalMinutes, 1));
                    var dist = t.TotalDistance > 0 ? t.TotalDistance : 1m;
                    var price = PricingRules.CalculateTicketPrice(dist, _settings.PricePerKm);
                    var available = Math.Max(0, t.TotalSeats - t.ActiveReservedSeats);
                    return new SortingReportRowDto(
                        Id: t.Id.ToString(),
                        PrimaryLabel: $"{t.TrainNumber} ({t.RouteCode})",
                        SecondaryLabel: t.RouteName,
                        Fields: new Dictionary<string, object?>
                        {
                            ["trainNumber"] = t.TrainNumber,
                            ["routeCode"] = t.RouteCode,
                            ["departureTime"] = t.DepartureDateTime,
                            ["arrivalTime"] = arrival,
                            ["durationMinutes"] = duration,
                            ["routeDistanceKm"] = t.TotalDistance,
                            ["basePrice"] = price,
                            ["availableSeats"] = available,
                            ["status"] = t.Status.ToString()
                        });
                }).ToList();
            }

            case SortingEntityCategory.Trains:
            {
                var trains = await _db.Trains
                    .AsNoTracking()
                    .Take(maxRecords)
                    .Select(t => new
                    {
                        t.Id,
                        t.TrainNumber,
                        t.Name,
                        t.IsActive,
                        TotalCarriages = t.Carriages.Count,
                        TotalSeats = t.Carriages.SelectMany(c => c.Seats).Count(s => s.IsActive),
                        ScheduledTrips = t.TrainTrips.Count
                    })
                    .ToListAsync(ct);

                return trains.Select(t => new SortingReportRowDto(
                    Id: t.Id.ToString(),
                    PrimaryLabel: t.TrainNumber,
                    SecondaryLabel: t.Name,
                    Fields: new Dictionary<string, object?>
                    {
                        ["trainNumber"] = t.TrainNumber,
                        ["name"] = t.Name,
                        ["totalCarriages"] = t.TotalCarriages,
                        ["totalSeatCapacity"] = t.TotalSeats,
                        ["scheduledTrips"] = t.ScheduledTrips,
                        ["isActive"] = t.IsActive
                    })).ToList();
            }

            case SortingEntityCategory.Passengers:
            {
                var users = await _users.GetAllUsersAsync(ct);
                var bookingStats = await _db.Bookings
                    .AsNoTracking()
                    .Where(b => b.Status == BookingStatus.Confirmed)
                    .GroupBy(b => b.CustomerId)
                    .Select(g => new
                    {
                        CustomerId = g.Key,
                        BookingCount = g.Count(),
                        TotalSpending = g.Sum(x => x.TotalPrice)
                    })
                    .ToDictionaryAsync(x => x.CustomerId, ct);

                var ticketStats = await _db.Tickets
                    .AsNoTracking()
                    .Where(t => t.Status == TicketStatus.Active)
                    .GroupBy(t => t.CustomerId)
                    .Select(g => new { CustomerId = g.Key, TicketCount = g.Count() })
                    .ToDictionaryAsync(x => x.CustomerId, x => x.TicketCount, ct);

                return users.Take(maxRecords).Select(u =>
                {
                    bookingStats.TryGetValue(u.Id, out var bs);
                    var ticketsCount = ticketStats.GetValueOrDefault(u.Id, 0);
                    return new SortingReportRowDto(
                        Id: u.Id,
                        PrimaryLabel: u.FullName,
                        SecondaryLabel: u.Email,
                        Fields: new Dictionary<string, object?>
                        {
                            ["name"] = u.FullName,
                            ["email"] = u.Email,
                            ["phone"] = u.PhoneNumber,
                            ["registrationDate"] = u.CreatedAt,
                            ["totalBookings"] = bs?.BookingCount ?? 0,
                            ["totalTickets"] = ticketsCount,
                            ["totalSpending"] = bs?.TotalSpending ?? 0m
                        });
                }).ToList();
            }

            case SortingEntityCategory.Tickets:
            {
                var tickets = await _db.Tickets
                    .AsNoTracking()
                    .Take(maxRecords)
                    .Select(t => new
                    {
                        t.Id,
                        t.TicketNumber,
                        BookingReference = t.Booking.BookingReference,
                        PassengerName = t.Booking.CustomerNameSnapshot,
                        TrainNumber = t.TrainTrip.Train.TrainNumber,
                        SourceCode = t.SourceStation.Code,
                        DestCode = t.DestinationStation.Code,
                        t.Price,
                        t.IssuedAt,
                        DepartureDate = t.TrainTrip.DepartureDateTime,
                        t.Status
                    })
                    .ToListAsync(ct);

                return tickets.Select(t => new SortingReportRowDto(
                    Id: t.Id.ToString(),
                    PrimaryLabel: t.TicketNumber,
                    SecondaryLabel: $"{t.TrainNumber} ({t.SourceCode} → {t.DestCode})",
                    Fields: new Dictionary<string, object?>
                    {
                        ["ticketNumber"] = t.TicketNumber,
                        ["bookingReference"] = t.BookingReference,
                        ["passenger"] = t.PassengerName,
                        ["price"] = t.Price,
                        ["issuedAt"] = t.IssuedAt,
                        ["departureDate"] = t.DepartureDate,
                        ["status"] = t.Status.ToString()
                    })).ToList();
            }

            default:
                throw new DomainException("Unsupported category.");
        }
    }

    private static Comparison<SortingReportRowDto> BuildComparison(
        SortingEntityCategory category,
        string criterionKey,
        SortDirection direction)
    {
        var sign = direction == SortDirection.Descending ? -1 : 1;

        return (a, b) =>
        {
            var va = a.Fields.GetValueOrDefault(criterionKey);
            var vb = b.Fields.GetValueOrDefault(criterionKey);
            var cmp = CompareValues(va, vb) * sign;
            if (cmp != 0) return cmp;
            // Deterministic tie-breaker on Id
            return string.Compare(a.Id, b.Id, StringComparison.Ordinal);
        };
    }

    private static int CompareValues(object? a, object? b)
    {
        if (ReferenceEquals(a, b)) return 0;
        if (a is null) return -1;
        if (b is null) return 1;

        return (a, b) switch
        {
            (DateTime da, DateTime db) => da.CompareTo(db),
            (decimal ma, decimal mb) => ma.CompareTo(mb),
            (double fa, double fb) => fa.CompareTo(fb),
            (int ia, int ib) => ia.CompareTo(ib),
            (string sa, string sb) => string.Compare(sa, sb, StringComparison.OrdinalIgnoreCase),
            _ => string.Compare(a.ToString(), b.ToString(), StringComparison.OrdinalIgnoreCase)
        };
    }

    private static bool IsSorted<T>(IReadOnlyList<T> items, Comparison<T> comparison)
    {
        for (var i = 1; i < items.Count; i++)
        {
            if (comparison(items[i - 1], items[i]) > 0)
                return false;
        }
        return true;
    }

    private static Dictionary<string, int> CountFrequencies(IEnumerable<string> ids)
    {
        var dict = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var id in ids)
        {
            dict[id] = dict.GetValueOrDefault(id, 0) + 1;
        }
        return dict;
    }

    private static bool DictionariesEqual(Dictionary<string, int> a, Dictionary<string, int> b)
    {
        if (a.Count != b.Count) return false;
        foreach (var kv in a)
        {
            if (!b.TryGetValue(kv.Key, out var count) || count != kv.Value)
                return false;
        }
        return true;
    }
}
