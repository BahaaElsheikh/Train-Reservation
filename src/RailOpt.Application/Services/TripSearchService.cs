using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using RailOpt.Application.DTOs;
using RailOpt.Application.Interfaces;
using RailOpt.Application.Options;
using RailOpt.Domain.Enums;
using RailOpt.Domain.Rules;

namespace RailOpt.Application.Services;

public class TripSearchService
{
    private readonly IRailOptDbContext _db;
    private readonly RailOptSettings _settings;

    public TripSearchService(IRailOptDbContext db, IOptions<RailOptSettings> settings)
    {
        _db = db;
        _settings = settings.Value;
    }

    public async Task<List<TripSearchResultDto>> SearchTripsAsync(
        int sourceStationId,
        int destinationStationId,
        DateTime travelDate,
        int seatCount,
        CancellationToken ct = default)
    {
        if (sourceStationId == destinationStationId)
            throw new DomainException("Source and destination stations must be different.");
        if (seatCount <= 0)
            throw new DomainException("Number of seats must be at least 1.");

        var targetDate = travelDate.Date;
        var nextDate = targetDate.AddDays(1);

        // Step 1: Fast indexed projection joining source & destination TripSchedules in correct direction
        var candidates = await (
            from src in _db.TripSchedules.AsNoTracking()
            join dst in _db.TripSchedules.AsNoTracking() on src.TrainTripId equals dst.TrainTripId
            where src.StationId == sourceStationId
               && dst.StationId == destinationStationId
               && src.Sequence < dst.Sequence
               && src.DepartureDateTime.HasValue
               && src.DepartureDateTime.Value >= targetDate
               && src.DepartureDateTime.Value < nextDate
               && src.TrainTrip.Status != TripStatus.Cancelled
               && src.TrainTrip.Status != TripStatus.Completed
            select new
            {
                src.TrainTripId,
                src.TrainTrip.TrainId,
                src.TrainTrip.Train.TrainNumber,
                TrainName = src.TrainTrip.Train.Name,
                RouteCode = src.TrainTrip.Route.Code,
                RouteName = src.TrainTrip.Route.Name,
                SourceStationName = src.Station.Name,
                DestinationStationName = dst.Station.Name,
                SourceSequence = src.Sequence,
                DestinationSequence = dst.Sequence,
                DepartureTime = src.DepartureDateTime!.Value,
                ArrivalTime = dst.ArrivalDateTime,
                JourneyDistanceKm = dst.CumulativeDistanceKm - src.CumulativeDistanceKm,
                src.TrainTrip.Status
            })
            .Take(500)
            .ToListAsync(ct);

        if (candidates.Count == 0)
            return new List<TripSearchResultDto>();

        var trainIds = candidates.Select(c => c.TrainId).Distinct().ToList();
        var tripIds = candidates.Select(c => c.TrainTripId).Distinct().ToList();

        // Step 2: Count total active seats per matched TrainId in SQL
        var totalSeatsByTrain = await _db.Seats
            .AsNoTracking()
            .Where(s => s.IsActive && trainIds.Contains(s.Carriage.TrainId))
            .GroupBy(s => s.Carriage.TrainId)
            .Select(g => new { TrainId = g.Key, TotalSeats = g.Count() })
            .ToDictionaryAsync(x => x.TrainId, x => x.TotalSeats, ct);

        // Step 3: Fetch only active reservations for the matched trip IDs
        var activeReservations = await _db.SeatReservations
            .AsNoTracking()
            .Where(r => tripIds.Contains(r.TrainTripId) && r.Status == ReservationStatus.Active)
            .Select(r => new { r.TrainTripId, r.SeatId, r.StartSequence, r.EndSequence })
            .ToListAsync(ct);

        var reservationsByTrip = activeReservations
            .GroupBy(r => r.TrainTripId)
            .ToDictionary(g => g.Key, g => g.ToList());

        var results = new List<TripSearchResultDto>(candidates.Count);

        foreach (var c in candidates)
        {
            var totalSeats = totalSeatsByTrain.GetValueOrDefault(c.TrainId, 0);
            var reservedCount = 0;

            if (reservationsByTrip.TryGetValue(c.TrainTripId, out var tripRes))
            {
                reservedCount = tripRes
                    .Where(r => SegmentOverlapRules.IntervalsOverlap(r.StartSequence, r.EndSequence, c.SourceSequence, c.DestinationSequence))
                    .Select(r => r.SeatId)
                    .Distinct()
                    .Count();
            }

            var availableCount = totalSeats - reservedCount;
            if (availableCount < seatCount)
                continue;

            var price = PricingRules.CalculateTicketPrice(c.JourneyDistanceKm, _settings.PricePerKm);

            results.Add(new TripSearchResultDto(
                c.TrainTripId,
                c.TrainNumber,
                c.TrainName,
                c.RouteCode,
                c.RouteName,
                sourceStationId,
                c.SourceStationName,
                destinationStationId,
                c.DestinationStationName,
                c.SourceSequence,
                c.DestinationSequence,
                c.DepartureTime,
                c.ArrivalTime,
                (c.ArrivalTime - c.DepartureTime).TotalMinutes,
                c.JourneyDistanceKm,
                price,
                availableCount,
                c.Status));
        }

        return results;
    }
}
