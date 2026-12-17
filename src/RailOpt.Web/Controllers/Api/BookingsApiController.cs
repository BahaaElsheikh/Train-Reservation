using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RailOpt.Application.Services;
using RailOpt.Domain.Enums;
using RailOpt.Domain.Rules;
using RailOpt.Infrastructure.Data;
using RailOpt.Infrastructure.Identity;

namespace RailOpt.Web.Controllers.Api;

[ApiController]
[Authorize]
[Route("api/bookings")]
public class BookingsApiController : ControllerBase
{
    private readonly RailOptDbContext _db;
    private readonly BookingService _bookingService;
    private readonly UserManager<ApplicationUser> _userManager;

    public BookingsApiController(RailOptDbContext db, BookingService bookingService, UserManager<ApplicationUser> userManager)
    {
        _db = db;
        _bookingService = bookingService;
        _userManager = userManager;
    }

    private string CurrentUserId => User.FindFirstValue(ClaimTypes.NameIdentifier)
        ?? throw new UnauthorizedAccessException("User identity missing.");

    public record ConfirmBookingRequest(int TrainTripId, int SourceStationId, int DestinationStationId, int SeatCount);
    public record ModifySeatsRequest(int NewSeatCount);

    [HttpGet("propose")]
    public async Task<IActionResult> Propose(
        [FromQuery] int tripId,
        [FromQuery] int sourceStationId,
        [FromQuery] int destinationStationId,
        [FromQuery] int seatCount,
        CancellationToken ct)
    {
        try
        {
            var proposal = await _bookingService.GetProposedAllocationAsync(tripId, sourceStationId, destinationStationId, seatCount, ct);
            return Ok(proposal);
        }
        catch (DomainException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    [HttpPost("confirm")]
    public async Task<IActionResult> Confirm([FromBody] ConfirmBookingRequest req, CancellationToken ct)
    {
        var user = await _userManager.GetUserAsync(User);
        if (user is null) return Unauthorized();

        try
        {
            var booking = await _bookingService.ConfirmBookingAsync(
                user.Id,
                user.FullName,
                user.Email ?? string.Empty,
                user.PhoneNumber ?? string.Empty,
                req.TrainTripId,
                req.SourceStationId,
                req.DestinationStationId,
                req.SeatCount,
                ct);

            return Ok(new { bookingId = booking.Id, bookingReference = booking.BookingReference, numberOfSeats = booking.NumberOfSeats, totalPrice = booking.TotalPrice });
        }
        catch (DomainException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    [HttpGet("my")]
    public async Task<IActionResult> MyBookings(CancellationToken ct)
    {
        var customerId = CurrentUserId;
        var bookings = await _db.Bookings
            .AsNoTracking()
            .Where(b => b.CustomerId == customerId)
            .OrderByDescending(b => b.CreatedAt)
            .Select(b => new
            {
                b.Id,
                b.BookingReference,
                TrainNumber = b.TrainTrip.Train.TrainNumber,
                TrainName = b.TrainTrip.Train.Name,
                SourceStation = b.SourceStation.Name,
                SourceCode = b.SourceStation.Code,
                DestinationStation = b.DestinationStation.Name,
                DestinationCode = b.DestinationStation.Code,
                DepartureTime = b.TrainTrip.Schedules.Where(s => s.StationId == b.SourceStationId).Select(s => s.DepartureDateTime).FirstOrDefault() ?? b.TrainTrip.DepartureDateTime,
                ArrivalTime = b.TrainTrip.Schedules.Where(s => s.StationId == b.DestinationStationId).Select(s => (DateTime?)s.ArrivalDateTime).FirstOrDefault(),
                b.NumberOfSeats,
                ActiveTicketCount = b.Tickets.Count(t => t.Status == TicketStatus.Active),
                b.TotalPrice,
                Status = b.Status.ToString(),
                b.CreatedAt,
                b.CancelledAt
            })
            .ToListAsync(ct);

        return Ok(bookings);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> Details(int id, CancellationToken ct)
    {
        var customerId = CurrentUserId;
        var booking = await _db.Bookings
            .AsNoTracking()
            .Where(b => b.Id == id && b.CustomerId == customerId)
            .Select(b => new
            {
                b.Id,
                b.BookingReference,
                b.CustomerNameSnapshot,
                b.CustomerEmailSnapshot,
                b.CustomerPhoneSnapshot,
                TrainNumber = b.TrainTrip.Train.TrainNumber,
                TrainName = b.TrainTrip.Train.Name,
                SourceStation = b.SourceStation.Name,
                SourceCode = b.SourceStation.Code,
                DestinationStation = b.DestinationStation.Name,
                DestinationCode = b.DestinationStation.Code,
                DepartureTime = b.TrainTrip.Schedules.Where(s => s.StationId == b.SourceStationId).Select(s => s.DepartureDateTime).FirstOrDefault() ?? b.TrainTrip.DepartureDateTime,
                ArrivalTime = b.TrainTrip.Schedules.Where(s => s.StationId == b.DestinationStationId).Select(s => (DateTime?)s.ArrivalDateTime).FirstOrDefault(),
                b.NumberOfSeats,
                b.TotalPrice,
                Status = b.Status.ToString(),
                b.CreatedAt,
                b.CancelledAt,
                Tickets = b.Tickets.OrderBy(t => t.Seat.SeatNumber).Select(t => new
                {
                    t.Id,
                    t.TicketNumber,
                    CarriageNumber = t.Seat.Carriage.CarriageNumber,
                    SeatNumber = t.Seat.SeatNumber,
                    RowNumber = t.Seat.RowNumber,
                    ColumnNumber = t.Seat.ColumnNumber,
                    t.Price,
                    Status = t.Status.ToString(),
                    t.IssuedAt,
                    t.CancelledAt
                }).ToList()
            })
            .FirstOrDefaultAsync(ct);

        return booking is null ? NotFound(new { error = "Booking not found." }) : Ok(booking);
    }

    [HttpGet("tickets/{id:int}")]
    public async Task<IActionResult> TicketDetails(int id, CancellationToken ct)
    {
        var customerId = CurrentUserId;
        var ticket = await _db.Tickets
            .AsNoTracking()
            .Where(t => t.Id == id && t.CustomerId == customerId)
            .Select(t => new
            {
                t.Id,
                t.TicketNumber,
                t.BookingId,
                BookingReference = t.Booking.BookingReference,
                PassengerName = t.Booking.CustomerNameSnapshot,
                TrainNumber = t.TrainTrip.Train.TrainNumber,
                TrainName = t.TrainTrip.Train.Name,
                SourceStation = t.SourceStation.Name,
                SourceCode = t.SourceStation.Code,
                DestinationStation = t.DestinationStation.Name,
                DestinationCode = t.DestinationStation.Code,
                DepartureTime = t.TrainTrip.Schedules.Where(s => s.StationId == t.SourceStationId).Select(s => s.DepartureDateTime).FirstOrDefault() ?? t.TrainTrip.DepartureDateTime,
                ArrivalTime = t.TrainTrip.Schedules.Where(s => s.StationId == t.DestinationStationId).Select(s => (DateTime?)s.ArrivalDateTime).FirstOrDefault(),
                CarriageNumber = t.Seat.Carriage.CarriageNumber,
                SeatNumber = t.Seat.SeatNumber,
                RowNumber = t.Seat.RowNumber,
                ColumnNumber = t.Seat.ColumnNumber,
                t.Price,
                Status = t.Status.ToString(),
                t.IssuedAt,
                t.CancelledAt
            })
            .FirstOrDefaultAsync(ct);

        return ticket is null ? NotFound(new { error = "Ticket not found." }) : Ok(ticket);
    }

    [HttpPut("{id:int}/modify")]
    public async Task<IActionResult> Modify(int id, [FromBody] ModifySeatsRequest req, CancellationToken ct)
    {
        try
        {
            await _bookingService.ModifyBookingSeatsAsync(id, CurrentUserId, req.NewSeatCount, ct);
            return Ok(new { success = true, newSeatCount = req.NewSeatCount });
        }
        catch (DomainException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    [HttpPost("{id:int}/cancel")]
    public async Task<IActionResult> Cancel(int id, CancellationToken ct)
    {
        try
        {
            await _bookingService.CancelBookingAsync(id, CurrentUserId, ct);
            return Ok(new { success = true });
        }
        catch (DomainException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }
}
