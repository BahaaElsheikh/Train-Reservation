using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using RailOpt.Analysis.Benchmarking;
using RailOpt.Analysis.DatasetGeneration;
using RailOpt.Analysis.Optimization;
using RailOpt.Analysis.Selection;
using RailOpt.Application.Services;
using RailOpt.Domain.Enums;
using RailOpt.Infrastructure.Data;
using RailOpt.Infrastructure.Seeders;

namespace RailOpt.Web.Controllers.Api;

[ApiController]
[Authorize(Roles = DbSeeder.AdminRole)]
[Route("api/admin")]
public class AdminAnalyticsApiController : ControllerBase
{
    private readonly AnalyticsService _analyticsService;
    private readonly SortingBenchmarkService _benchmarkService;
    private readonly QuickSelectAlgorithm _quickSelect;
    private readonly KnapsackSolver _knapsack;
    private readonly RailOptDbContext _db;

    public AdminAnalyticsApiController(
        AnalyticsService analyticsService,
        SortingBenchmarkService benchmarkService,
        QuickSelectAlgorithm quickSelect,
        KnapsackSolver knapsack,
        RailOptDbContext db)
    {
        _analyticsService = analyticsService;
        _benchmarkService = benchmarkService;
        _quickSelect = quickSelect;
        _knapsack = knapsack;
        _db = db;
    }

    [HttpGet("analytics/overview")]
    public async Task<IActionResult> OperationalOverview([FromQuery] int topN = 10, CancellationToken ct = default)
    {
        var bundle = await _analyticsService.GetOperationalAnalyticsAsync(topN, ct);
        return Ok(bundle);
    }

    public record BenchmarkRequest(int[]? Sizes, DataDistribution[]? Distributions, int WarmupIterations = 1, int MeasuredIterations = 3);

    [HttpPost("algorithms/benchmarks")]
    public IActionResult RunBenchmarks([FromBody] BenchmarkRequest? req)
    {
        var sizes = (req?.Sizes is { Length: > 0 } ? req.Sizes : [100, 1000, 10000])
            .Select(s => Math.Clamp(s, 10, 100_000))
            .Distinct()
            .OrderBy(s => s)
            .ToArray();

        var dists = req?.Distributions is { Length: > 0 }
            ? req.Distributions
            : Enum.GetValues<DataDistribution>();

        var warmup = Math.Clamp(req?.WarmupIterations ?? 1, 0, 3);
        var measured = Math.Clamp(req?.MeasuredIterations ?? 3, 1, 10);

        var results = _benchmarkService.RunSortingBenchmarks(sizes, dists, warmup, measured);
        return Ok(new
        {
            datasetLabel = "Synthetic Railway Trip Dataset (Generated Outside Timed Section)",
            environment = new
            {
                runtime = System.Runtime.InteropServices.RuntimeInformation.FrameworkDescription,
                os = System.Runtime.InteropServices.RuntimeInformation.OSDescription,
                processorCount = Environment.ProcessorCount
            },
            executedAtUtc = DateTime.UtcNow,
            results
        });
    }

    [HttpGet("algorithms/selection")]
    public async Task<IActionResult> SelectionAnalysis(
        [FromQuery] int k = 5,
        [FromQuery] int datasetSize = 10000,
        [FromQuery] bool useProductDataset = false,
        CancellationToken ct = default)
    {
        var safeSize = Math.Clamp(datasetSize, 10, 100_000);
        var safeK = Math.Clamp(k, 1, safeSize);

        var benchmark = _benchmarkService.RunSelectionVsFullSort(safeSize, safeK, useProductDataset);

        var bookingTotals = await _db.Bookings.AsNoTracking()
            .Where(b => b.Status == BookingStatus.Confirmed)
            .Select(b => b.TotalPrice)
            .Take(10000)
            .ToListAsync(ct);

        decimal? kthMostProfitableBooking = null;
        if (bookingTotals.Count > 0)
        {
            var bk = Math.Clamp(k, 1, bookingTotals.Count);
            kthMostProfitableBooking = _quickSelect.SelectKth(bookingTotals, bk, (a, b) => b.CompareTo(a));
        }

        return Ok(new
        {
            benchmark,
            kthMostProfitableBooking,
            liveBookingsSampled = bookingTotals.Count,
            complexityNote = "Randomized Quickselect achieves O(n) expected time vs O(n log n) for full sorting."
        });
    }

    public record KnapsackApiRequest(int Capacity = 12, bool UseProductDataset = false, List<KnapsackRequest>? CustomItems = null);

    [HttpPost("algorithms/knapsack")]
    public IActionResult RunKnapsack([FromBody] KnapsackApiRequest? req)
    {
        var capacity = Math.Clamp(req?.Capacity ?? 12, 1, 500);
        var useProducts = req?.UseProductDataset ?? false;

        List<KnapsackRequest> items;
        string datasetLabel;

        if (req?.CustomItems is { Count: > 0 })
        {
            items = req.CustomItems;
            datasetLabel = "Custom Admin-Provided Requests";
        }
        else if (useProducts)
        {
            items = SyntheticProductDatasetGenerator.GenerateProducts(10, seed: 2026)
                .Select(p => new KnapsackRequest(p.ProductCode, p.Weight, p.Profit))
                .ToList();
            datasetLabel = "Synthetic Product Dataset (Weight vs Profit)";
        }
        else
        {
            items =
            [
                new("REQ-101", 2, 180m),
                new("REQ-102", 4, 340m),
                new("REQ-103", 3, 270m),
                new("REQ-104", 5, 420m),
                new("REQ-105", 1, 95m),
                new("REQ-106", 6, 510m),
                new("REQ-107", 2, 210m),
                new("REQ-108", 3, 245m)
            ];
            datasetLabel = "Synthetic Railway Segment Booking Requests (Seats vs Revenue)";
        }

        var includeTable = capacity <= 30 && items.Count <= 20;
        var comparison = _knapsack.SolveAndCompare(items, capacity, includeDpTable: includeTable);

        decimal[][]? jaggedTable = null;
        if (comparison.Standard2D.DpTable is not null)
        {
            var rows = comparison.Standard2D.DpTable.GetLength(0);
            var cols = comparison.Standard2D.DpTable.GetLength(1);
            jaggedTable = new decimal[rows][];
            for (var r = 0; r < rows; r++)
            {
                jaggedTable[r] = new decimal[cols];
                for (var c = 0; c < cols; c++)
                    jaggedTable[r][c] = comparison.Standard2D.DpTable[r, c];
            }
        }

        return Ok(new
        {
            datasetLabel,
            items,
            maxRevenue = comparison.Standard2D.MaxRevenue,
            totalCapacity = comparison.Standard2D.TotalCapacity,
            usedCapacity = comparison.Standard2D.UsedCapacity,
            remainingCapacity = comparison.Standard2D.RemainingCapacity,
            selectedRequests = comparison.Standard2D.SelectedRequests,
            dpTable = jaggedTable,
            standard2DMs = comparison.Standard2D.ElapsedMs,
            standard2DBytes = comparison.Standard2D.AllocatedBytes,
            optimized1DMs = comparison.Optimized1DElapsedMs,
            optimized1DBytes = comparison.Optimized1DAllocatedBytes,
            resultsMatch = comparison.ResultsMatch,
            complexityNote = "Pseudo-polynomial O(n × W) time; Standard 2D DP uses O(n × W) space while Optimized 1D DP uses O(W) space."
        });
    }
}
