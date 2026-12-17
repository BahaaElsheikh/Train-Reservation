using System.Diagnostics;

namespace RailOpt.Analysis.Optimization;

public record KnapsackRequest(string RequestId, int SeatsRequired, decimal ExpectedRevenue);

public record KnapsackResult(
    decimal MaxRevenue,
    int TotalCapacity,
    int UsedCapacity,
    int RemainingCapacity,
    IReadOnlyList<KnapsackRequest> SelectedRequests,
    decimal[,]? DpTable,
    double ElapsedMs = 0,
    long AllocatedBytes = 0);

public record KnapsackComparisonResult(
    KnapsackResult Standard2D,
    decimal Optimized1DMaxRevenue,
    double Optimized1DElapsedMs,
    long Optimized1DAllocatedBytes,
    bool ResultsMatch);

/// <summary>
/// Classical 0/1 Knapsack Dynamic Programming solver for railway segment / product revenue optimization.
/// Provides standard 2D DP O(n * W) time/space with reconstruction and space-optimized 1D DP O(W) space.
/// </summary>
public sealed class KnapsackSolver
{
    public const int MaxSafeItems = 200;
    public const int MaxSafeCapacity = 2000;

    public KnapsackResult Solve(IReadOnlyList<KnapsackRequest> requests, int capacity, bool includeDpTable = false)
    {
        ArgumentNullException.ThrowIfNull(requests);
        if (capacity < 0)
            throw new ArgumentOutOfRangeException(nameof(capacity), "Capacity cannot be negative.");
        if (requests.Count > MaxSafeItems)
            throw new ArgumentOutOfRangeException(nameof(requests), $"Item count exceeds safe limit ({MaxSafeItems}) for O(n*W) DP.");
        if (capacity > MaxSafeCapacity)
            throw new ArgumentOutOfRangeException(nameof(capacity), $"Capacity exceeds safe limit ({MaxSafeCapacity}) for O(n*W) DP.");

        var allocBefore = GC.GetAllocatedBytesForCurrentThread();
        var sw = Stopwatch.StartNew();

        var n = requests.Count;
        var dp = new decimal[n + 1, capacity + 1];

        for (var i = 1; i <= n; i++)
        {
            var req = requests[i - 1];
            if (req.SeatsRequired < 0)
                throw new ArgumentException($"Request {req.RequestId} has negative weight/seat count.", nameof(requests));

            for (var w = 0; w <= capacity; w++)
            {
                if (req.SeatsRequired > w)
                {
                    dp[i, w] = dp[i - 1, w];
                }
                else
                {
                    var without = dp[i - 1, w];
                    var with = req.ExpectedRevenue + dp[i - 1, w - req.SeatsRequired];
                    dp[i, w] = with > without ? with : without;
                }
            }
        }

        var selected = new List<KnapsackRequest>();
        var remainingW = capacity;
        for (var i = n; i >= 1; i--)
        {
            if (dp[i, remainingW] != dp[i - 1, remainingW])
            {
                var req = requests[i - 1];
                selected.Add(req);
                remainingW -= req.SeatsRequired;
            }
        }

        sw.Stop();
        var allocAfter = GC.GetAllocatedBytesForCurrentThread();

        selected.Reverse();
        var usedCapacity = selected.Sum(r => r.SeatsRequired);

        return new KnapsackResult(
            MaxRevenue: dp[n, capacity],
            TotalCapacity: capacity,
            UsedCapacity: usedCapacity,
            RemainingCapacity: capacity - usedCapacity,
            SelectedRequests: selected,
            DpTable: includeDpTable ? dp : null,
            ElapsedMs: Math.Round(sw.Elapsed.TotalMilliseconds, 4),
            AllocatedBytes: Math.Max(0, allocAfter - allocBefore));
    }

    public (decimal MaxRevenue, double ElapsedMs, long AllocatedBytes) Solve1D(IReadOnlyList<KnapsackRequest> requests, int capacity)
    {
        ArgumentNullException.ThrowIfNull(requests);
        if (capacity < 0)
            throw new ArgumentOutOfRangeException(nameof(capacity), "Capacity cannot be negative.");

        var allocBefore = GC.GetAllocatedBytesForCurrentThread();
        var sw = Stopwatch.StartNew();

        var dp = new decimal[capacity + 1];
        for (var i = 0; i < requests.Count; i++)
        {
            var req = requests[i];
            if (req.SeatsRequired < 0)
                throw new ArgumentException($"Request {req.RequestId} has negative weight.", nameof(requests));

            for (var w = capacity; w >= req.SeatsRequired; w--)
            {
                var candidate = req.ExpectedRevenue + dp[w - req.SeatsRequired];
                if (candidate > dp[w])
                    dp[w] = candidate;
            }
        }

        sw.Stop();
        var allocAfter = GC.GetAllocatedBytesForCurrentThread();
        return (dp[capacity], Math.Round(sw.Elapsed.TotalMilliseconds, 4), Math.Max(0, allocAfter - allocBefore));
    }

    public KnapsackComparisonResult SolveAndCompare(IReadOnlyList<KnapsackRequest> requests, int capacity, bool includeDpTable = true)
    {
        var res2D = Solve(requests, capacity, includeDpTable);
        var (max1D, ms1D, bytes1D) = Solve1D(requests, capacity);
        return new KnapsackComparisonResult(
            Standard2D: res2D,
            Optimized1DMaxRevenue: max1D,
            Optimized1DElapsedMs: ms1D,
            Optimized1DAllocatedBytes: bytes1D,
            ResultsMatch: res2D.MaxRevenue == max1D);
    }
}
