using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RailOpt.Application.DTOs;
using RailOpt.Application.Services;
using RailOpt.Domain.Enums;
using RailOpt.Domain.Rules;
using RailOpt.Infrastructure.Data;
using RailOpt.Infrastructure.Identity;
using RailOpt.Infrastructure.Seeders;

namespace RailOpt.Web.Controllers.Api;

[ApiController]
[Authorize(Roles = DbSeeder.AdminRole)]
[Route("api/admin")]
public class AdminRailwayApiController : ControllerBase
{
    private readonly RailOptDbContext _db;
    private readonly RailwayAdminService _adminService;
    private readonly UserManager<ApplicationUser> _userManager;

    public AdminRailwayApiController(RailOptDbContext db, RailwayAdminService adminService, UserManager<ApplicationUser> userManager)
    {
        _db = db;
        _adminService = adminService;
        _userManager = userManager;
    }

    public record StationUpsertRequest([Required] string Name, [Required] string Code, [Required] string City, bool IsActive, double? Latitude, double? Longitude);
    public record RouteUpsertRequest([Required] string Name, [Required] string Code, string? Description, bool IsActive, List<RouteStationInputDto> Stations);
    public record TrainCreateRequest([Required] string TrainNumber, [Required] string Name, string? Description, int InitialCarriages, int? CarriageCapacity, bool IsActive);
    public record AddCarriageRequest(int? Capacity);
    public record TripCreateRequest(int TrainId, int RouteId, DateTime DepartureDateTime, decimal BaseSpeedKmh);
    public record TripUpdateRequest(DateTime DepartureDateTime, decimal BaseSpeedKmh, TripStatus Status);

    [HttpGet("dashboard")]
    public async Task<IActionResult> Dashboard(CancellationToken ct)
    {
        return Ok(new
        {
            stationCount = await _db.Stations.CountAsync(ct),
            stationsWithCoordinates = await _db.Stations.CountAsync(s => s.Latitude != null && s.Longitude != null, ct),
            routeCount = await _db.Routes.CountAsync(ct),
            trainCount = await _db.Trains.CountAsync(ct),
            tripCount = await _db.TrainTrips.CountAsync(ct),
            customerCount = await _userManager.Users.CountAsync(ct),
            confirmedBookingCount = await _db.Bookings.CountAsync(b => b.Status == BookingStatus.Confirmed, ct),
            activeTicketCount = await _db.Tickets.CountAsync(t => t.Status == TicketStatus.Active, ct),
            totalRevenue = await _db.Bookings.Where(b => b.Status == BookingStatus.Confirmed).SumAsync(b => (decimal?)b.TotalPrice, ct) ?? 0m
        });
    }

    // --- Stations ---
    [HttpGet("stations")]
    public async Task<IActionResult> GetStations(CancellationToken ct)
    {
        var list = await _db.Stations.AsNoTracking().OrderBy(s => s.Name)
            .Select(s => new { s.Id, s.Name, s.Code, s.City, s.Latitude, s.Longitude, s.IsActive })
            .ToListAsync(ct);
        return Ok(list);
    }

    [HttpPost("stations")]
    public async Task<IActionResult> CreateStation([FromBody] StationUpsertRequest req, CancellationToken ct)
    {
        try
        {
            var s = await _adminService.CreateStationAsync(req.Name, req.Code, req.City, req.IsActive, req.Latitude, req.Longitude, ct);
            return Ok(new { s.Id, s.Name, s.Code, s.City, s.Latitude, s.Longitude, s.IsActive });
        }
        catch (Exception ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpPut("stations/{id:int}")]
    public async Task<IActionResult> UpdateStation(int id, [FromBody] StationUpsertRequest req, CancellationToken ct)
    {
        try
        {
            await _adminService.UpdateStationAsync(id, req.Name, req.Code, req.City, req.IsActive, req.Latitude, req.Longitude, ct);
            return Ok(new { success = true });
        }
        catch (Exception ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpPost("stations/{id:int}/toggle")]
    public async Task<IActionResult> ToggleStation(int id, CancellationToken ct)
    {
        try
        {
            await _adminService.ToggleStationStatusAsync(id, ct);
            return Ok(new { success = true });
        }
        catch (DomainException ex) { return NotFound(new { error = ex.Message }); }
    }

    // --- Routes ---
    [HttpGet("routes")]
    public async Task<IActionResult> GetRoutes(CancellationToken ct) =>
        Ok(await _adminService.GetAllRoutesAsync(ct));

    [HttpGet("routes/{id:int}")]
    public async Task<IActionResult> GetRoute(int id, CancellationToken ct)
    {
        var route = await _adminService.GetRouteWithStationsAsync(id, ct);
        if (route is null) return NotFound(new { error = "Route not found." });
        return Ok(new
        {
            route.Id,
            route.Name,
            route.Code,
            route.Description,
            route.IsActive,
            totalDistanceKm = route.GetTotalDistanceKm(),
            stations = route.RouteStations.OrderBy(rs => rs.Sequence).Select(rs => new
            {
                rs.StationId,
                stationName = rs.Station.Name,
                stationCode = rs.Station.Code,
                rs.Sequence,
                rs.DistanceFromPreviousKm,
                rs.StopDurationMinutes
            })
        });
    }

    [HttpPost("routes")]
    public async Task<IActionResult> CreateRoute([FromBody] RouteUpsertRequest req, CancellationToken ct)
    {
        try
        {
            var r = await _adminService.CreateRouteAsync(req.Name, req.Code, req.Description, req.IsActive, req.Stations, ct);
            return Ok(new { r.Id, r.Name, r.Code });
        }
        catch (DomainException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpPut("routes/{id:int}")]
    public async Task<IActionResult> UpdateRoute(int id, [FromBody] RouteUpsertRequest req, CancellationToken ct)
    {
        try
        {
            await _adminService.UpdateRouteAsync(id, req.Name, req.Code, req.Description, req.IsActive, req.Stations, ct);
            return Ok(new { success = true });
        }
        catch (DomainException ex) { return BadRequest(new { error = ex.Message }); }
    }

    // --- Trains & Carriages ---
    [HttpGet("trains")]
    public async Task<IActionResult> GetTrains([FromQuery] int page = 1, [FromQuery] int pageSize = 50, [FromQuery] string? search = null, CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);
        var q = _db.Trains.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            q = q.Where(t => t.TrainNumber.Contains(term) || t.Name.Contains(term));
        }

        var total = await q.CountAsync(ct);
        var items = await q.OrderBy(t => t.TrainNumber).Skip((page - 1) * pageSize).Take(pageSize)
            .Select(t => new TrainSummaryDto(t.Id, t.TrainNumber, t.Name, t.Description, t.IsActive, t.Carriages.Count, t.Carriages.SelectMany(c => c.Seats).Count()))
            .ToListAsync(ct);

        return Ok(new { total, page, pageSize, items });
    }

    [HttpGet("trains/{id:int}")]
    public async Task<IActionResult> GetTrainLayout(int id, CancellationToken ct)
    {
        var train = await _adminService.GetTrainWithLayoutAsync(id, ct);
        if (train is null) return NotFound(new { error = "Train not found." });
        return Ok(new
        {
            train.Id,
            train.TrainNumber,
            train.Name,
            train.Description,
            train.IsActive,
            carriages = train.Carriages.OrderBy(c => c.CarriageNumber).Select(c => new
            {
                c.Id,
                c.CarriageNumber,
                c.Capacity,
                seats = c.Seats.OrderBy(s => s.SeatNumber).Select(s => new
                {
                    s.Id,
                    s.SeatNumber,
                    s.RowNumber,
                    s.ColumnNumber,
                    seatType = s.SeatType.ToString(),
                    s.IsActive
                })
            })
        });
    }

    [HttpPost("trains")]
    public async Task<IActionResult> CreateTrain([FromBody] TrainCreateRequest req, CancellationToken ct)
    {
        try
        {
            var t = await _adminService.CreateTrainAsync(req.TrainNumber, req.Name, req.Description, req.InitialCarriages, req.CarriageCapacity, req.IsActive, ct);
            return Ok(new { t.Id, t.TrainNumber, t.Name });
        }
        catch (DomainException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpPost("trains/{id:int}/carriages")]
    public async Task<IActionResult> AddCarriage(int id, [FromBody] AddCarriageRequest req, CancellationToken ct)
    {
        try
        {
            await _adminService.AddCarriageToTrainAsync(id, req.Capacity, ct);
            return Ok(new { success = true });
        }
        catch (DomainException ex) { return BadRequest(new { error = ex.Message }); }
    }

    // --- Trips & Schedules ---
    [HttpGet("trips")]
    public async Task<IActionResult> GetTrips([FromQuery] int page = 1, [FromQuery] int pageSize = 50, [FromQuery] string? search = null, CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);
        var q = _db.TrainTrips.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            q = q.Where(t => t.Train.TrainNumber.Contains(term) || t.Route.Code.Contains(term) || t.Route.Name.Contains(term));
        }

        var total = await q.CountAsync(ct);
        var items = await q.OrderByDescending(t => t.DepartureDateTime).Skip((page - 1) * pageSize).Take(pageSize)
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

        return Ok(new { total, page, pageSize, items });
    }

    [HttpGet("trips/{id:int}")]
    public async Task<IActionResult> GetTripDetails(int id, CancellationToken ct)
    {
        var trip = await _adminService.GetTripWithSchedulesAsync(id, ct);
        if (trip is null) return NotFound(new { error = "Trip not found." });

        return Ok(new
        {
            trip.Id,
            trainNumber = trip.Train.TrainNumber,
            trainName = trip.Train.Name,
            routeCode = trip.Route.Code,
            routeName = trip.Route.Name,
            trip.DepartureDateTime,
            trip.BaseSpeedKmh,
            status = trip.Status.ToString(),
            hasConfirmedBookings = trip.Bookings.Any(b => b.Status == BookingStatus.Confirmed),
            schedules = trip.Schedules.OrderBy(s => s.Sequence).Select(s => new
            {
                s.Sequence,
                stationName = s.Station.Name,
                stationCode = s.Station.Code,
                s.ArrivalDateTime,
                s.DepartureDateTime,
                s.StopDurationMinutes,
                s.CumulativeDistanceKm
            })
        });
    }

    [HttpPost("trips")]
    public async Task<IActionResult> CreateTrip([FromBody] TripCreateRequest req, CancellationToken ct)
    {
        try
        {
            var t = await _adminService.CreateTripAsync(req.TrainId, req.RouteId, req.DepartureDateTime, req.BaseSpeedKmh, ct);
            return Ok(new { t.Id });
        }
        catch (DomainException ex) { return BadRequest(new { error = ex.Message }); }
    }

    [HttpPut("trips/{id:int}")]
    public async Task<IActionResult> UpdateTrip(int id, [FromBody] TripUpdateRequest req, CancellationToken ct)
    {
        try
        {
            await _adminService.UpdateTripScheduleAsync(id, req.DepartureDateTime, req.BaseSpeedKmh, req.Status, ct);
            return Ok(new { success = true });
        }
        catch (DomainException ex) { return BadRequest(new { error = ex.Message }); }
    }

    // --- Customers, Bookings, Tickets ---
    [HttpGet("customers")]
    public async Task<IActionResult> GetCustomers([FromQuery] int page = 1, [FromQuery] int pageSize = 50, [FromQuery] string? search = null, CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);
        var q = _userManager.Users.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            q = q.Where(u => u.FullName.Contains(term) || (u.Email != null && u.Email.Contains(term)) || (u.PhoneNumber != null && u.PhoneNumber.Contains(term)));
        }

        var total = await q.CountAsync(ct);
        var items = await q.OrderBy(u => u.FullName).Skip((page - 1) * pageSize).Take(pageSize)
            .Select(u => new { u.Id, u.FullName, u.Email, u.PhoneNumber, u.CreatedAt })
            .ToListAsync(ct);

        return Ok(new { total, page, pageSize, items });
    }

    [HttpGet("bookings")]
    public async Task<IActionResult> GetBookings([FromQuery] int page = 1, [FromQuery] int pageSize = 50, [FromQuery] string? search = null, CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);
        var q = _db.Bookings.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            q = q.Where(b => b.BookingReference.Contains(term) || b.CustomerNameSnapshot.Contains(term) || b.CustomerEmailSnapshot.Contains(term));
        }

        var total = await q.CountAsync(ct);
        var items = await q.OrderByDescending(b => b.CreatedAt).Skip((page - 1) * pageSize).Take(pageSize)
            .Select(b => new
            {
                b.Id,
                b.BookingReference,
                b.CustomerNameSnapshot,
                b.CustomerEmailSnapshot,
                trainNumber = b.TrainTrip.Train.TrainNumber,
                sourceCode = b.SourceStation.Code,
                destinationCode = b.DestinationStation.Code,
                b.NumberOfSeats,
                b.TotalPrice,
                status = b.Status.ToString(),
                b.CreatedAt
            })
            .ToListAsync(ct);

        return Ok(new { total, page, pageSize, items });
    }

    [HttpGet("tickets")]
    public async Task<IActionResult> GetTickets([FromQuery] int page = 1, [FromQuery] int pageSize = 50, [FromQuery] string? search = null, CancellationToken ct = default)
    {
        page = Math.Max(1, page);
        pageSize = Math.Clamp(pageSize, 1, 200);
        var q = _db.Tickets.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim();
            q = q.Where(t => t.TicketNumber.Contains(term) || t.Booking.BookingReference.Contains(term) || t.Booking.CustomerNameSnapshot.Contains(term));
        }

        var total = await q.CountAsync(ct);
        var items = await q.OrderByDescending(t => t.IssuedAt).Skip((page - 1) * pageSize).Take(pageSize)
            .Select(t => new
            {
                t.Id,
                t.TicketNumber,
                bookingReference = t.Booking.BookingReference,
                passengerName = t.Booking.CustomerNameSnapshot,
                trainNumber = t.TrainTrip.Train.TrainNumber,
                sourceCode = t.SourceStation.Code,
                destinationCode = t.DestinationStation.Code,
                carriageNumber = t.Seat.Carriage.CarriageNumber,
                seatNumber = t.Seat.SeatNumber,
                t.Price,
                status = t.Status.ToString(),
                t.IssuedAt
            })
            .ToListAsync(ct);

        return Ok(new { total, page, pageSize, items });
    }
}
