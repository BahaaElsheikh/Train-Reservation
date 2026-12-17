using System.Diagnostics;
using Microsoft.EntityFrameworkCore;
using RailOpt.Analysis.Sorting;
using RailOpt.Application.DTOs;
using RailOpt.Application.Interfaces;
using RailOpt.Application.Services;
using RailOpt.Domain.Enums;
using RailOpt.Domain.Rules;
using RailOpt.Visualization.DTOs;

namespace RailOpt.Visualization.Services;

/// <summary>
/// Strictly read-only visualization & staged simulation service.
/// Never modifies bookings, tickets, or seat reservations.
/// </summary>
public class RailwayVisualizationService
{
    private readonly IRailOptDbContext _db;
    private readonly TripSearchService _searchService;

    public RailwayVisualizationService(IRailOptDbContext db, TripSearchService searchService)
    {
        _db = db;
        _searchService = searchService;
    }

    public async Task<NetworkGraphDto> GetNetworkGraphAsync(CancellationToken ct = default)
    {
        var stations = await _db.Stations.AsNoTracking().Where(s => s.IsActive).ToListAsync(ct);
        var routes = await _db.Routes
            .AsNoTracking()
            .Include(r => r.RouteStations.OrderBy(rs => rs.Sequence))
            .Where(r => r.IsActive)
            .ToListAsync(ct);

        var nodes = stations.Select(s => new NetworkNodeDto($"S{s.Id}", s.Code, s.Name, s.City)).ToList();
        var edges = new List<NetworkEdgeDto>();

        foreach (var route in routes)
        {
            var ordered = route.RouteStations.OrderBy(rs => rs.Sequence).ToList();
            for (var i = 1; i < ordered.Count; i++)
            {
                var prev = ordered[i - 1];
                var curr = ordered[i];
                edges.Add(new NetworkEdgeDto(
                    $"E_{route.Id}_{i}",
                    $"S{prev.StationId}",
                    $"S{curr.StationId}",
                    route.Code,
                    curr.DistanceFromPreviousKm));
            }
        }

        return new NetworkGraphDto(nodes, edges);
    }

    public async Task<List<MapStationDto>> GetMapStationsAsync(CancellationToken ct = default)
    {
        return await _db.Stations
            .AsNoTracking()
            .OrderBy(s => s.Name)
            .Select(s => new MapStationDto(
                s.Id,
                s.Code,
                s.Name,
                s.City,
                s.Latitude,
                s.Longitude,
                s.Latitude.HasValue && s.Longitude.HasValue,
                s.IsActive))
            .ToListAsync(ct);
    }

    public async Task<List<MapRouteDto>> GetMapRoutesAsync(int maxRoutes = 100, CancellationToken ct = default)
    {
        var routes = await _db.Routes
            .AsNoTracking()
            .Where(r => r.IsActive)
            .Include(r => r.RouteStations.OrderBy(rs => rs.Sequence))
            .ThenInclude(rs => rs.Station)
            .OrderBy(r => r.Id)
            .Take(Math.Clamp(maxRoutes, 1, 200))
            .ToListAsync(ct);

        return routes.Select(r => new MapRouteDto(
            r.Id,
            r.Code,
            r.Name,
            r.GetTotalDistanceKm(),
            IsSchematicGeometry: true,
            Stops: r.RouteStations.OrderBy(rs => rs.Sequence).Select(rs => new MapRouteStopDto(
                rs.StationId,
                rs.Station.Code,
                rs.Station.Name,
                rs.Sequence,
                rs.DistanceFromPreviousKm,
                rs.StopDurationMinutes,
                rs.Station.Latitude,
                rs.Station.Longitude)).ToList())).ToList();
    }

    public async Task<SimulationInitResultDto> InitializeSimulationAsync(SimulationInitRequestDto request, CancellationToken ct = default)
    {
        if (request.SourceStationId == request.DestinationStationId)
            throw new DomainException("Source and destination stations must be different.");
        if (request.SeatCount <= 0)
            throw new DomainException("Seat count must be at least 1.");

        var sourceStation = await _db.Stations.AsNoTracking()
            .Where(s => s.Id == request.SourceStationId)
            .Select(s => new MapStationDto(s.Id, s.Code, s.Name, s.City, s.Latitude, s.Longitude, s.Latitude.HasValue && s.Longitude.HasValue, s.IsActive))
            .FirstOrDefaultAsync(ct) ?? throw new DomainException("Source station not found.");

        var destStation = await _db.Stations.AsNoTracking()
            .Where(s => s.Id == request.DestinationStationId)
            .Select(s => new MapStationDto(s.Id, s.Code, s.Name, s.City, s.Latitude, s.Longitude, s.Latitude.HasValue && s.Longitude.HasValue, s.IsActive))
            .FirstOrDefaultAsync(ct) ?? throw new DomainException("Destination station not found.");

        // Determine matching vs non-matching routes strictly using ordered RouteStations (src.Sequence < dst.Sequence)
        var allRoutes = await _db.Routes
            .AsNoTracking()
            .Where(r => r.IsActive)
            .Select(r => new
            {
                r.Id,
                SrcSeq = r.RouteStations.Where(rs => rs.StationId == request.SourceStationId).Select(rs => (int?)rs.Sequence).FirstOrDefault(),
                DstSeq = r.RouteStations.Where(rs => rs.StationId == request.DestinationStationId).Select(rs => (int?)rs.Sequence).FirstOrDefault()
            })
            .ToListAsync(ct);

        var matchingRouteIds = new List<int>();
        var nonMatchingRouteIds = new List<int>();
        foreach (var r in allRoutes)
        {
            if (r.SrcSeq.HasValue && r.DstSeq.HasValue && r.SrcSeq.Value < r.DstSeq.Value)
                matchingRouteIds.Add(r.Id);
            else
                nonMatchingRouteIds.Add(r.Id);
        }

        // Retrieve real eligible trips using TripSearchService
        var originalTrips = await _searchService.SearchTripsAsync(
            request.SourceStationId,
            request.DestinationStationId,
            request.TravelDate,
            request.SeatCount,
            ct);

        // Execute real backend sorting algorithm (timed independently from trace generation)
        var comparison = BuildTripComparison(request.SortCriterion);
        ITraceableSortAlgorithm algo = request.SortAlgorithm == SortingAlgorithmType.RandomizedQuickSort
            ? new RandomizedQuickSortAlgorithm()
            : new MergeSortAlgorithm();

        var timedCopy = new List<TripSearchResultDto>(originalTrips);
        var sw = Stopwatch.StartNew();
        algo.Sort(timedCopy, comparison);
        sw.Stop();

        var tracedCopy = new List<TripSearchResultDto>(originalTrips);
        var events = algo.SortWithTrace(tracedCopy, comparison, t => $"{t.TrainNumber} ({t.TicketPrice:N0} EGP)", maxEvents: 80);

        return new SimulationInitResultDto(
            SourceStation: sourceStation,
            DestinationStation: destStation,
            MatchingRouteIds: matchingRouteIds,
            NonMatchingRouteIds: nonMatchingRouteIds,
            OriginalTrips: originalTrips,
            SortedTrips: timedCopy,
            AlgorithmName: algo.Name,
            CriterionName: request.SortCriterion.ToString(),
            BackendSortElapsedMs: Math.Round(sw.Elapsed.TotalMilliseconds, 4),
            SortEvents: events,
            IsReadOnlySimulation: true);
    }

    public async Task<TripSimulationDto?> GetTripSimulationAsync(int trainTripId, CancellationToken ct = default)
    {
        var trip = await _db.TrainTrips
            .AsNoTracking()
            .Include(t => t.Train).ThenInclude(tr => tr.Carriages.OrderBy(c => c.CarriageNumber)).ThenInclude(c => c.Seats.OrderBy(s => s.SeatNumber))
            .Include(t => t.Route)
            .Include(t => t.Schedules.OrderBy(s => s.Sequence))
            .ThenInclude(s => s.Station)
            .Include(t => t.SeatReservations.Where(r => r.Status == ReservationStatus.Active))
            .ThenInclude(r => r.Seat).ThenInclude(s => s.Carriage)
            .FirstOrDefaultAsync(t => t.Id == trainTripId, ct);

        if (trip is null) return null;

        var stops = trip.Schedules.OrderBy(s => s.Sequence).Select(s => new SimulationStopDto(
            s.Sequence,
            s.StationId,
            s.Station.Code,
            s.Station.Name,
            s.Station.Latitude,
            s.Station.Longitude,
            s.ArrivalDateTime,
            s.DepartureDateTime,
            s.StopDurationMinutes,
            s.CumulativeDistanceKm)).ToList();

        var seats = trip.Train.Carriages
            .OrderBy(c => c.CarriageNumber)
            .SelectMany(c => c.Seats.Where(s => s.IsActive).OrderBy(s => s.SeatNumber).Select(s => new CarriageSeatVisualDto(
                s.Id,
                c.CarriageNumber,
                s.SeatNumber,
                s.RowNumber,
                s.ColumnNumber,
                s.SeatType.ToString())))
            .ToList();

        var reservations = trip.SeatReservations
            .Where(r => r.Status == ReservationStatus.Active)
            .Select(r => new ActiveSegmentReservationDto(
                r.SeatId,
                r.Seat.SeatNumber,
                r.Seat.Carriage.CarriageNumber,
                r.StartSequence,
                r.EndSequence))
            .ToList();

        return new TripSimulationDto(
            trip.Id,
            trip.Train.TrainNumber,
            trip.Train.Name,
            trip.RouteId,
            trip.Route.Code,
            trip.Route.Name,
            trip.BaseSpeedKmh,
            stops.LastOrDefault()?.CumulativeDistanceKm ?? 0m,
            stops,
            seats,
            reservations);
    }

    public async Task<List<OccupancySeatDto>> GetSeatOccupancyAsync(int trainTripId, int startSeq, int endSeq, CancellationToken ct = default)
    {
        var trip = await _db.TrainTrips
            .AsNoTracking()
            .Include(t => t.Train).ThenInclude(tr => tr.Carriages).ThenInclude(c => c.Seats)
            .Include(t => t.SeatReservations.Where(r => r.Status == ReservationStatus.Active))
            .FirstOrDefaultAsync(t => t.Id == trainTripId, ct);

        if (trip is null) return new List<OccupancySeatDto>();

        var reservedSeatIds = trip.SeatReservations
            .Where(r => SegmentOverlapRules.IntervalsOverlap(r.StartSequence, r.EndSequence, startSeq, endSeq))
            .Select(r => r.SeatId)
            .ToHashSet();

        return trip.Train.Carriages
            .OrderBy(c => c.CarriageNumber)
            .SelectMany(c => c.Seats.OrderBy(s => s.SeatNumber).Select(s => new OccupancySeatDto(
                s.SeatNumber,
                c.CarriageNumber,
                s.RowNumber,
                s.ColumnNumber,
                reservedSeatIds.Contains(s.Id) ? "Reserved" : "Available")))
            .ToList();
    }

    private static Comparison<TripSearchResultDto> BuildTripComparison(SortCriterion criterion) => (a, b) =>
    {
        var cmp = criterion switch
        {
            SortCriterion.EarliestDeparture => a.DepartureTime.CompareTo(b.DepartureTime),
            SortCriterion.EarliestArrival => a.ArrivalTime.CompareTo(b.ArrivalTime),
            SortCriterion.ShortestDuration => a.DurationMinutes.CompareTo(b.DurationMinutes),
            SortCriterion.LowestPrice => a.TicketPrice.CompareTo(b.TicketPrice),
            SortCriterion.MostAvailableSeats => b.AvailableSeats.CompareTo(a.AvailableSeats),
            _ => a.DepartureTime.CompareTo(b.DepartureTime)
        };
        if (cmp != 0) return cmp;
        cmp = a.DepartureTime.CompareTo(b.DepartureTime);
        if (cmp != 0) return cmp;
        return string.Compare(a.TrainNumber, b.TrainNumber, StringComparison.Ordinal);
    };
}
