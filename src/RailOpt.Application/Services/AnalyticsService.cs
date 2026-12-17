using Microsoft.EntityFrameworkCore;
using RailOpt.Application.DTOs;
using RailOpt.Application.Interfaces;
using RailOpt.Domain.Enums;

namespace RailOpt.Application.Services;

/// <summary>
/// Aggregates real SQL Server operational metrics for the Admin Analytics Dashboard.
/// Occupancy is computed using segment-seat capacity (TotalSeats * (Stops - 1)) vs reserved segment-seat units
/// so non-overlapping segment reuse is measured accurately.
/// </summary>
public class AnalyticsService
{
    private readonly IRailOptDbContext _db;
    private readonly IUserDirectory _users;

    public AnalyticsService(IRailOptDbContext db, IUserDirectory users)
    {
        _db = db;
        _users = users;
    }

    public async Task<OperationalAnalyticsBundleDto> GetOperationalAnalyticsAsync(int topN = 10, CancellationToken ct = default)
    {
        topN = Math.Clamp(topN, 3, 25);

        var totalStations = await _db.Stations.AsNoTracking().CountAsync(ct);
        var stationsWithCoords = await _db.Stations.AsNoTracking().CountAsync(s => s.Latitude != null && s.Longitude != null, ct);
        var totalRoutes = await _db.Routes.AsNoTracking().CountAsync(ct);
        var totalTrains = await _db.Trains.AsNoTracking().CountAsync(ct);
        var totalCarriages = await _db.TrainCarriages.AsNoTracking().CountAsync(ct);
        var totalSeats = await _db.Seats.AsNoTracking().CountAsync(s => s.IsActive, ct);
        var totalTrips = await _db.TrainTrips.AsNoTracking().CountAsync(ct);
        var scheduledTrips = await _db.TrainTrips.AsNoTracking().CountAsync(t => t.Status == TripStatus.Scheduled, ct);
        var totalPassengers = await _users.GetTotalUserCountAsync(ct);

        var confirmedBookings = await _db.Bookings.AsNoTracking().CountAsync(b => b.Status == BookingStatus.Confirmed, ct);
        var cancelledBookings = await _db.Bookings.AsNoTracking().CountAsync(b => b.Status == BookingStatus.Cancelled, ct);
        var activeTickets = await _db.Tickets.AsNoTracking().CountAsync(t => t.Status == TicketStatus.Active, ct);
        var cancelledTickets = await _db.Tickets.AsNoTracking().CountAsync(t => t.Status == TicketStatus.Cancelled, ct);
        var confirmedRevenue = await _db.Bookings.AsNoTracking()
            .Where(b => b.Status == BookingStatus.Confirmed)
            .SumAsync(b => (decimal?)b.TotalPrice, ct) ?? 0m;

        // Average journey duration across trips (computed from schedule first departure -> last arrival)
        var tripDurations = await _db.TripSchedules
            .AsNoTracking()
            .GroupBy(s => s.TrainTripId)
            .Select(g => new
            {
                TripId = g.Key,
                Start = g.Min(x => x.ArrivalDateTime),
                End = g.Max(x => x.ArrivalDateTime),
                Stops = g.Count()
            })
            .Take(2000)
            .ToListAsync(ct);

        var avgDuration = tripDurations.Count > 0
            ? Math.Round(tripDurations.Average(x => Math.Max(0, (x.End - x.Start).TotalMinutes)), 1)
            : 0.0;

        // Top trains by scheduled trips
        var topTrainsRaw = await _db.Trains
            .AsNoTracking()
            .Select(t => new
            {
                t.Id,
                t.TrainNumber,
                t.Name,
                CarriageCount = t.Carriages.Count,
                TotalSeats = t.Carriages.SelectMany(c => c.Seats).Count(s => s.IsActive),
                ScheduledTrips = t.TrainTrips.Count,
                ConfirmedBookings = t.TrainTrips.SelectMany(tr => tr.Bookings).Count(b => b.Status == BookingStatus.Confirmed)
            })
            .OrderByDescending(t => t.ScheduledTrips)
            .ThenBy(t => t.TrainNumber)
            .Take(topN)
            .ToListAsync(ct);

        var topTrains = topTrainsRaw
            .Select(t => new TrainOperationMetricDto(
                t.Id,
                t.TrainNumber,
                t.Name,
                t.CarriageCount,
                t.TotalSeats,
                t.ScheduledTrips,
                t.ConfirmedBookings))
            .ToList();

        // Segment-based trip occupancy sample (latest/upcoming trips)
        var tripSamples = await _db.TrainTrips
            .AsNoTracking()
            .OrderByDescending(t => t.Id)
            .Take(250)
            .Select(t => new
            {
                t.Id,
                TrainNumber = t.Train.TrainNumber,
                RouteId = t.RouteId,
                RouteCode = t.Route.Code,
                RouteName = t.Route.Name,
                t.DepartureDateTime,
                TotalSeats = t.Train.Carriages.SelectMany(c => c.Seats).Count(s => s.IsActive),
                StopCount = t.Schedules.Count,
                ConfirmedBookings = t.Bookings.Count(b => b.Status == BookingStatus.Confirmed),
                Revenue = t.Bookings.Where(b => b.Status == BookingStatus.Confirmed).Sum(b => (decimal?)b.TotalPrice) ?? 0m,
                ReservedSegmentUnits = t.SeatReservations
                    .Where(r => r.Status == ReservationStatus.Active)
                    .Sum(r => (int?)(r.EndSequence - r.StartSequence)) ?? 0
            })
            .ToListAsync(ct);

        var tripMetrics = tripSamples.Select(t =>
        {
            var segments = Math.Max(1, t.StopCount - 1);
            var capacityUnits = Math.Max(1, t.TotalSeats * segments);
            var occPct = Math.Round(Math.Min(100.0, (double)t.ReservedSegmentUnits / capacityUnits * 100.0), 2);
            return new TripDemandMetricDto(
                t.Id,
                t.TrainNumber,
                t.RouteCode,
                t.RouteName,
                t.DepartureDateTime,
                t.TotalSeats,
                t.ReservedSegmentUnits,
                segments,
                occPct,
                t.ConfirmedBookings,
                t.Revenue);
        }).ToList();

        var overallOccupancy = tripMetrics.Count > 0
            ? Math.Round(tripMetrics.Average(t => t.SegmentOccupancyPercent), 2)
            : 0.0;

        var topOccupied = tripMetrics.OrderByDescending(t => t.SegmentOccupancyPercent).ThenByDescending(t => t.ConfirmedBookings).Take(topN).ToList();
        var mostAvailable = tripMetrics.OrderBy(t => t.SegmentOccupancyPercent).ThenByDescending(t => t.TotalSeats).Take(topN).ToList();

        // Top routes by traffic
        var routeTrafficRaw = await _db.Routes
            .AsNoTracking()
            .Select(r => new
            {
                r.Id,
                r.Code,
                r.Name,
                StationCount = r.RouteStations.Count,
                TotalDistanceKm = r.RouteStations.Sum(rs => (decimal?)rs.DistanceFromPreviousKm) ?? 0m,
                TripCount = r.TrainTrips.Count,
                ActiveTickets = r.TrainTrips.SelectMany(t => t.Bookings).SelectMany(b => b.Tickets).Count(tk => tk.Status == TicketStatus.Active)
            })
            .OrderByDescending(r => r.TripCount)
            .ThenByDescending(r => r.ActiveTickets)
            .Take(topN)
            .ToListAsync(ct);

        var occByRoute = tripMetrics
            .GroupBy(t => t.RouteCode)
            .ToDictionary(g => g.Key, g => Math.Round(g.Average(x => x.SegmentOccupancyPercent), 2));

        var topRoutes = routeTrafficRaw.Select(r => new RouteTrafficMetricDto(
            r.Id,
            r.Code,
            r.Name,
            r.StationCount,
            r.TotalDistanceKm,
            r.TripCount,
            r.ActiveTickets,
            occByRoute.GetValueOrDefault(r.Code, 0.0))).ToList();

        // Bookings over time (grouped by trip departure date for rich spread across generated trips)
        var bookingsRaw = await _db.Bookings
            .AsNoTracking()
            .GroupBy(b => b.TrainTrip.DepartureDateTime.Date)
            .Select(g => new
            {
                Date = g.Key,
                ConfirmedCount = g.Count(b => b.Status == BookingStatus.Confirmed),
                CancelledCount = g.Count(b => b.Status == BookingStatus.Cancelled),
                Revenue = g.Where(b => b.Status == BookingStatus.Confirmed).Sum(b => (decimal?)b.TotalPrice) ?? 0m
            })
            .OrderBy(x => x.Date)
            .Take(30)
            .ToListAsync(ct);

        var bookingsTrend = bookingsRaw
            .Select(x => new BookingTrendPointDto(x.Date.ToString("yyyy-MM-dd"), x.ConfirmedCount, x.CancelledCount, x.Revenue))
            .ToList();

        var tripStatuses = await _db.TrainTrips
            .AsNoTracking()
            .GroupBy(t => t.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(ct);

        var overview = new AnalyticsOverviewDto(
            totalStations,
            stationsWithCoords,
            totalRoutes,
            totalTrains,
            totalCarriages,
            totalSeats,
            totalTrips,
            scheduledTrips,
            totalPassengers,
            confirmedBookings,
            cancelledBookings,
            activeTickets,
            cancelledTickets,
            confirmedRevenue,
            avgDuration,
            overallOccupancy);

        return new OperationalAnalyticsBundleDto(
            Overview: overview,
            TopTrainsByTrips: topTrains,
            TopRoutesByTraffic: topRoutes,
            BookingsOverTime: bookingsTrend,
            TopOccupiedTrips: topOccupied,
            MostAvailableTrips: mostAvailable,
            BookingStatusBreakdown: [
                new("Confirmed", confirmedBookings),
                new("Cancelled", cancelledBookings)
            ],
            TripStatusBreakdown: tripStatuses.Select(x => new StatusBreakdownDto(x.Status.ToString(), x.Count)).ToList());
    }
}
