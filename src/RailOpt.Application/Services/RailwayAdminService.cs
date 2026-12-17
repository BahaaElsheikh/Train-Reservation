using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using RailOpt.Application.DTOs;
using RailOpt.Application.Interfaces;
using RailOpt.Application.Options;
using RailOpt.Domain.Entities;
using RailOpt.Domain.Enums;
using RailOpt.Domain.Rules;

namespace RailOpt.Application.Services;

public class RailwayAdminService
{
    private readonly IRailOptDbContext _db;
    private readonly RailOptSettings _settings;

    public RailwayAdminService(IRailOptDbContext db, IOptions<RailOptSettings> settings)
    {
        _db = db;
        _settings = settings.Value;
    }

    // --- Stations ---
    public Task<List<Station>> GetAllStationsAsync(CancellationToken ct = default) =>
        _db.Stations.OrderBy(s => s.Name).ToListAsync(ct);

    public Task<Station?> GetStationByIdAsync(int id, CancellationToken ct = default) =>
        _db.Stations.FirstOrDefaultAsync(s => s.Id == id, ct);

    public async Task<Station> CreateStationAsync(string name, string code, string city, bool isActive, double? latitude = null, double? longitude = null, CancellationToken ct = default)
    {
        var station = new Station
        {
            Name = name.Trim(),
            Code = code.Trim().ToUpperInvariant(),
            City = city.Trim(),
            Latitude = latitude,
            Longitude = longitude,
            IsActive = isActive
        };
        _db.Stations.Add(station);
        await _db.SaveChangesAsync(ct);
        return station;
    }

    public async Task UpdateStationAsync(int id, string name, string code, string city, bool isActive, double? latitude = null, double? longitude = null, CancellationToken ct = default)
    {
        var station = await _db.Stations.FirstOrDefaultAsync(s => s.Id == id, ct)
            ?? throw new DomainException("Station not found.");
        station.Name = name.Trim();
        station.Code = code.Trim().ToUpperInvariant();
        station.City = city.Trim();
        station.Latitude = latitude;
        station.Longitude = longitude;
        station.IsActive = isActive;
        await _db.SaveChangesAsync(ct);
    }

    public async Task ToggleStationStatusAsync(int id, CancellationToken ct = default)
    {
        var station = await _db.Stations.FirstOrDefaultAsync(s => s.Id == id, ct)
            ?? throw new DomainException("Station not found.");
        station.IsActive = !station.IsActive;
        await _db.SaveChangesAsync(ct);
    }

    // --- Routes ---
    public async Task<List<RouteSummaryDto>> GetAllRoutesAsync(CancellationToken ct = default)
    {
        var routes = await _db.Routes
            .Include(r => r.RouteStations)
            .OrderBy(r => r.Name)
            .ToListAsync(ct);

        return routes.Select(r => new RouteSummaryDto(
            r.Id,
            r.Name,
            r.Code,
            r.Description,
            r.IsActive,
            r.RouteStations.Count,
            r.GetTotalDistanceKm())).ToList();
    }

    public Task<Route?> GetRouteWithStationsAsync(int id, CancellationToken ct = default) =>
        _db.Routes
            .Include(r => r.RouteStations.OrderBy(rs => rs.Sequence))
            .ThenInclude(rs => rs.Station)
            .FirstOrDefaultAsync(r => r.Id == id, ct);

    public async Task<Route> CreateRouteAsync(string name, string code, string? description, bool isActive, List<RouteStationInputDto> stations, CancellationToken ct = default)
    {
        var routeStations = stations.Select((s, idx) => new RouteStation
        {
            StationId = s.StationId,
            Sequence = idx + 1,
            DistanceFromPreviousKm = idx == 0 ? 0 : s.DistanceFromPreviousKm,
            StopDurationMinutes = idx == 0 || idx == stations.Count - 1 ? 0 : s.StopDurationMinutes
        }).ToList();

        RouteRules.ValidateRouteStations(routeStations);

        var route = new Route
        {
            Name = name.Trim(),
            Code = code.Trim().ToUpperInvariant(),
            Description = description?.Trim(),
            IsActive = isActive,
            RouteStations = routeStations
        };

        _db.Routes.Add(route);
        await _db.SaveChangesAsync(ct);
        return route;
    }

    public async Task UpdateRouteAsync(int id, string name, string code, string? description, bool isActive, List<RouteStationInputDto> stations, CancellationToken ct = default)
    {
        var route = await _db.Routes
            .Include(r => r.RouteStations)
            .Include(r => r.TrainTrips)
            .ThenInclude(t => t.Bookings)
            .FirstOrDefaultAsync(r => r.Id == id, ct)
            ?? throw new DomainException("Route not found.");

        var hasConfirmedBookings = route.TrainTrips.Any(t => t.Bookings.Any(b => b.Status == BookingStatus.Confirmed));
        if (hasConfirmedBookings)
        {
            throw new DomainException("Cannot modify route station sequence while active trips on this route have confirmed bookings.");
        }

        var newRouteStations = stations.Select((s, idx) => new RouteStation
        {
            RouteId = route.Id,
            StationId = s.StationId,
            Sequence = idx + 1,
            DistanceFromPreviousKm = idx == 0 ? 0 : s.DistanceFromPreviousKm,
            StopDurationMinutes = idx == 0 || idx == stations.Count - 1 ? 0 : s.StopDurationMinutes
        }).ToList();

        RouteRules.ValidateRouteStations(newRouteStations);

        route.Name = name.Trim();
        route.Code = code.Trim().ToUpperInvariant();
        route.Description = description?.Trim();
        route.IsActive = isActive;

        _db.RouteStations.RemoveRange(route.RouteStations);
        route.RouteStations = newRouteStations;

        await _db.SaveChangesAsync(ct);
    }

    // --- Trains & Carriages ---
    public async Task<List<TrainSummaryDto>> GetAllTrainsAsync(CancellationToken ct = default)
    {
        var trains = await _db.Trains
            .Include(t => t.Carriages)
            .ThenInclude(c => c.Seats)
            .OrderBy(t => t.TrainNumber)
            .ToListAsync(ct);

        return trains.Select(t => new TrainSummaryDto(
            t.Id,
            t.TrainNumber,
            t.Name,
            t.Description,
            t.IsActive,
            t.Carriages.Count,
            t.Carriages.Sum(c => c.Seats.Count))).ToList();
    }

    public Task<Train?> GetTrainWithLayoutAsync(int id, CancellationToken ct = default) =>
        _db.Trains
            .Include(t => t.Carriages.OrderBy(c => c.CarriageNumber))
            .ThenInclude(c => c.Seats.OrderBy(s => s.SeatNumber))
            .FirstOrDefaultAsync(t => t.Id == id, ct);

    public async Task<Train> CreateTrainAsync(string trainNumber, string name, string? description, int initialCarriages, int? carriageCapacity, bool isActive, CancellationToken ct = default)
    {
        if (initialCarriages <= 0)
            throw new DomainException("A train must have at least 1 carriage.");

        var capacity = carriageCapacity.GetValueOrDefault(_settings.DefaultCarriageCapacity);
        if (capacity <= 0)
            throw new DomainException("Carriage capacity must be positive.");

        var train = new Train
        {
            TrainNumber = trainNumber.Trim().ToUpperInvariant(),
            Name = name.Trim(),
            Description = description?.Trim(),
            IsActive = isActive
        };

        var nextSeat = 1;
        for (var c = 1; c <= initialCarriages; c++)
        {
            var seats = SeatNumberingRules.GenerateSeatsForCarriage(0, capacity, nextSeat);
            nextSeat += capacity;
            train.Carriages.Add(new TrainCarriage
            {
                CarriageNumber = c,
                Capacity = capacity,
                Seats = seats
            });
        }

        _db.Trains.Add(train);
        await _db.SaveChangesAsync(ct);
        return train;
    }

    public async Task AddCarriageToTrainAsync(int trainId, int? capacity, CancellationToken ct = default)
    {
        var train = await _db.Trains
            .Include(t => t.Carriages)
            .ThenInclude(c => c.Seats)
            .FirstOrDefaultAsync(t => t.Id == trainId, ct)
            ?? throw new DomainException("Train not found.");

        var cap = capacity.GetValueOrDefault(_settings.DefaultCarriageCapacity);
        if (cap <= 0)
            throw new DomainException("Carriage capacity must be positive.");

        var nextCarriageNo = train.Carriages.Count == 0 ? 1 : train.Carriages.Max(c => c.CarriageNumber) + 1;
        var nextSeatNo = train.Carriages.SelectMany(c => c.Seats).Any()
            ? train.Carriages.SelectMany(c => c.Seats).Max(s => s.SeatNumber) + 1
            : 1;

        var carriage = new TrainCarriage
        {
            TrainId = train.Id,
            CarriageNumber = nextCarriageNo,
            Capacity = cap,
            Seats = SeatNumberingRules.GenerateSeatsForCarriage(0, cap, nextSeatNo)
        };

        _db.TrainCarriages.Add(carriage);
        await _db.SaveChangesAsync(ct);
    }

    // --- Trips ---
    public async Task<List<TripSummaryDto>> GetAllTripsAsync(CancellationToken ct = default)
    {
        return await _db.TrainTrips
            .Include(t => t.Train)
            .Include(t => t.Route)
            .Include(t => t.Bookings)
            .OrderByDescending(t => t.DepartureDateTime)
            .Select(t => new TripSummaryDto(
                t.Id,
                t.Train.TrainNumber,
                t.Train.Name,
                t.Route.Name,
                t.Route.Code,
                t.DepartureDateTime,
                t.BaseSpeedKmh,
                t.Status.ToString(),
                t.Bookings.Count(b => b.Status == BookingStatus.Confirmed)))
            .ToListAsync(ct);
    }

    public Task<TrainTrip?> GetTripWithSchedulesAsync(int id, CancellationToken ct = default) =>
        _db.TrainTrips
            .Include(t => t.Train)
            .Include(t => t.Route)
            .Include(t => t.Schedules.OrderBy(s => s.Sequence))
            .ThenInclude(s => s.Station)
            .Include(t => t.Bookings)
            .FirstOrDefaultAsync(t => t.Id == id, ct);

    public async Task<TrainTrip> CreateTripAsync(int trainId, int routeId, DateTime departureDateTime, decimal baseSpeedKmh, CancellationToken ct = default)
    {
        var train = await _db.Trains.FirstOrDefaultAsync(t => t.Id == trainId && t.IsActive, ct)
            ?? throw new DomainException("Selected train does not exist or is inactive.");

        var route = await _db.Routes
            .Include(r => r.RouteStations.OrderBy(rs => rs.Sequence))
            .FirstOrDefaultAsync(r => r.Id == routeId && r.IsActive, ct)
            ?? throw new DomainException("Selected route does not exist or is inactive.");

        var schedules = ScheduleCalculator.CalculateSchedules(0, departureDateTime, baseSpeedKmh, route.RouteStations.ToList());

        var trip = new TrainTrip
        {
            TrainId = train.Id,
            RouteId = route.Id,
            DepartureDateTime = departureDateTime,
            BaseSpeedKmh = baseSpeedKmh,
            Status = TripStatus.Scheduled,
            CreatedAt = DateTime.UtcNow,
            Schedules = schedules
        };

        _db.TrainTrips.Add(trip);
        await _db.SaveChangesAsync(ct);
        return trip;
    }

    public async Task UpdateTripScheduleAsync(int tripId, DateTime departureDateTime, decimal baseSpeedKmh, TripStatus status, CancellationToken ct = default)
    {
        var trip = await _db.TrainTrips
            .Include(t => t.Route)
            .ThenInclude(r => r.RouteStations)
            .Include(t => t.Schedules)
            .Include(t => t.Bookings)
            .FirstOrDefaultAsync(t => t.Id == tripId, ct)
            ?? throw new DomainException("Trip not found.");

        var hasConfirmedBookings = trip.Bookings.Any(b => b.Status == BookingStatus.Confirmed);
        if (hasConfirmedBookings && (trip.DepartureDateTime != departureDateTime || trip.BaseSpeedKmh != baseSpeedKmh))
        {
            throw new DomainException("Cannot change departure time or speed of a trip that has confirmed bookings.");
        }

        trip.DepartureDateTime = departureDateTime;
        trip.BaseSpeedKmh = baseSpeedKmh;
        trip.Status = status;

        _db.TripSchedules.RemoveRange(trip.Schedules);
        trip.Schedules = ScheduleCalculator.CalculateSchedules(trip.Id, departureDateTime, baseSpeedKmh, trip.Route.RouteStations.ToList());

        await _db.SaveChangesAsync(ct);
    }
}
