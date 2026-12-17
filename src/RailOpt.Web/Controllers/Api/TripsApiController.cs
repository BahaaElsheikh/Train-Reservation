using System.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RailOpt.Analysis.Sorting;
using RailOpt.Application.DTOs;
using RailOpt.Application.Services;
using RailOpt.Domain.Rules;
using RailOpt.Infrastructure.Data;

namespace RailOpt.Web.Controllers.Api;

[ApiController]
[Route("api")]
public class TripsApiController : ControllerBase
{
    private readonly RailOptDbContext _db;
    private readonly TripSearchService _searchService;

    public TripsApiController(RailOptDbContext db, TripSearchService searchService)
    {
        _db = db;
        _searchService = searchService;
    }

    [HttpGet("stations")]
    public async Task<IActionResult> GetActiveStations(CancellationToken ct)
    {
        var stations = await _db.Stations
            .AsNoTracking()
            .Where(s => s.IsActive)
            .OrderBy(s => s.Name)
            .Select(s => new { s.Id, s.Name, s.Code, s.City, s.Latitude, s.Longitude })
            .ToListAsync(ct);

        return Ok(stations);
    }

    [HttpGet("trips/search")]
    public async Task<IActionResult> Search(
        [FromQuery] int sourceStationId,
        [FromQuery] int destinationStationId,
        [FromQuery] DateTime travelDate,
        [FromQuery] int seatCount = 1,
        [FromQuery] SortingAlgorithmType sortAlgorithm = SortingAlgorithmType.MergeSort,
        [FromQuery] SortCriterion sortCriterion = SortCriterion.EarliestDeparture,
        CancellationToken ct = default)
    {
        try
        {
            var results = await _searchService.SearchTripsAsync(sourceStationId, destinationStationId, travelDate, seatCount, ct);

            ISortAlgorithm sorter = sortAlgorithm == SortingAlgorithmType.RandomizedQuickSort
                ? new RandomizedQuickSortAlgorithm()
                : new MergeSortAlgorithm();

            var comparison = BuildComparison(sortCriterion);
            var sw = Stopwatch.StartNew();
            sorter.Sort(results, comparison);
            sw.Stop();

            return Ok(new
            {
                results,
                algorithmName = sorter.Name,
                criterion = sortCriterion.ToString(),
                sortElapsedMs = Math.Round(sw.Elapsed.TotalMilliseconds, 4),
                count = results.Count
            });
        }
        catch (DomainException ex)
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    private static Comparison<TripSearchResultDto> BuildComparison(SortCriterion criterion) => (a, b) =>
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
