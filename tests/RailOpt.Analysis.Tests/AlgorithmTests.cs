using RailOpt.Analysis.Benchmarking;
using RailOpt.Analysis.DatasetGeneration;
using RailOpt.Analysis.Optimization;
using RailOpt.Analysis.Selection;
using RailOpt.Analysis.Sorting;
using Xunit.Abstractions;

namespace RailOpt.Analysis.Tests;

public class AlgorithmTests
{
    private readonly ITestOutputHelper _output;

    public AlgorithmTests(ITestOutputHelper output) => _output = output;
    [Theory]
    [InlineData(SortingAlgorithmType.MergeSort)]
    [InlineData(SortingAlgorithmType.RandomizedQuickSort)]
    public void SortingAlgorithms_CorrectlySortDuplicatesAndReverseData(SortingAlgorithmType type)
    {
        ISortAlgorithm algo = type == SortingAlgorithmType.MergeSort
            ? new MergeSortAlgorithm()
            : new RandomizedQuickSortAlgorithm(seed: 123);

        var data = new List<int> { 42, 5, 17, 5, 99, 1, 17, 42, 0, -3 };
        var expected = new List<int> { -3, 0, 1, 5, 5, 17, 17, 42, 42, 99 };

        algo.Sort(data, (a, b) => a.CompareTo(b));

        Assert.Equal(expected, data);
    }

    [Fact]
    public void MergeSort_PreservesStabilityForEqualKeys()
    {
        var sorter = new MergeSortAlgorithm();
        var items = new List<(int Price, string Id)>
        {
            (100, "First"),
            (50, "Cheapest"),
            (100, "Second"),
            (100, "Third")
        };

        sorter.Sort(items, (a, b) => a.Price.CompareTo(b.Price));

        Assert.Equal("Cheapest", items[0].Id);
        Assert.Equal("First", items[1].Id);
        Assert.Equal("Second", items[2].Id);
        Assert.Equal("Third", items[3].Id);
    }

    [Fact]
    public void QuickSelect_FindsKthAndMedianWithDuplicatesAndValidatesBounds()
    {
        var qs = new QuickSelectAlgorithm(seed: 7);
        var prices = new List<decimal> { 120m, 45m, 80m, 45m, 200m, 80m };

        Assert.Equal(45m, qs.SelectKth(prices, 1, (a, b) => a.CompareTo(b)));
        Assert.Equal(45m, qs.SelectKth(prices, 2, (a, b) => a.CompareTo(b)));
        Assert.Equal(80m, qs.SelectKth(prices, 3, (a, b) => a.CompareTo(b)));
        Assert.Equal(200m, qs.SelectKth(prices, 6, (a, b) => a.CompareTo(b)));
        Assert.Equal(80m, qs.FindMedian(prices));

        Assert.Throws<ArgumentOutOfRangeException>(() => qs.SelectKth(prices, 0, (a, b) => a.CompareTo(b)));
        Assert.Throws<ArgumentOutOfRangeException>(() => qs.SelectKth(prices, 7, (a, b) => a.CompareTo(b)));
        Assert.Throws<ArgumentException>(() => qs.SelectKth(Array.Empty<decimal>(), 1, (a, b) => a.CompareTo(b)));
    }

    [Fact]
    public void KnapsackSolver_ComputesOptimalRevenueAndReconstructsSelection()
    {
        var solver = new KnapsackSolver();
        var requests = new List<KnapsackRequest>
        {
            new("R1", 2, 100m),
            new("R2", 3, 180m),
            new("R3", 4, 220m),
            new("R4", 5, 250m)
        };

        var result = solver.Solve(requests, capacity: 7, includeDpTable: true);

        Assert.Equal(400m, result.MaxRevenue); // R2 (3, 180) + R3 (4, 220) = 400
        Assert.Equal(7, result.UsedCapacity);
        Assert.Equal(0, result.RemainingCapacity);
        Assert.Equal(new[] { "R2", "R3" }, result.SelectedRequests.Select(r => r.RequestId).ToArray());
        Assert.NotNull(result.DpTable);
    }

    [Fact]
    public void SortingBenchmarkService_RunsAndValidatesOutput()
    {
        var benchmark = new SortingBenchmarkService();
        var results = benchmark.RunSortingBenchmarks(
            sizes: [100, 1000],
            distributions: [DataDistribution.Random, DataDistribution.ReverseSorted],
            warmupIterations: 1,
            measuredIterations: 2);

        Assert.Equal(8, results.Count);
        Assert.All(results, r => Assert.True(r.IsValidSortedOrder));
    }

    [Fact]
    public void KnapsackSolver_1DAnd2D_ProduceIdenticalOptimalRevenue()
    {
        var solver = new KnapsackSolver();
        var products = SyntheticProductDatasetGenerator.GenerateProducts(10, seed: 55)
            .Select(p => new KnapsackRequest(p.ProductCode, p.Weight, p.Profit))
            .ToList();

        var cmp = solver.SolveAndCompare(products, capacity: 15, includeDpTable: true);

        Assert.True(cmp.ResultsMatch);
        Assert.Equal(cmp.Standard2D.MaxRevenue, cmp.Optimized1DMaxRevenue);
        Assert.True(cmp.Standard2D.UsedCapacity <= 15);
    }

    [Fact]
    public void TraceableSorters_EmitEventsAndSortCorrectly()
    {
        var merge = new MergeSortAlgorithm();
        var quick = new RandomizedQuickSortAlgorithm(seed: 11);
        var data1 = new List<int> { 9, 3, 7, 1, 5, 3 };
        var data2 = new List<int>(data1);

        var e1 = merge.SortWithTrace(data1, (a, b) => a.CompareTo(b), x => x.ToString());
        var e2 = quick.SortWithTrace(data2, (a, b) => a.CompareTo(b), x => x.ToString());

        Assert.Equal([1, 3, 3, 5, 7, 9], data1);
        Assert.Equal([1, 3, 3, 5, 7, 9], data2);
        Assert.True(e1.Count >= 2);
        Assert.True(e2.Count >= 2);
    }

    [Fact]
    public void SelectionVsFullSort_MatchesExactKthElement()
    {
        var benchmark = new SortingBenchmarkService();
        var res = benchmark.RunSelectionVsFullSort(size: 500, k: 25, useProductDataset: true);

        Assert.True(res.VerifiedMatch);
        Assert.Equal(500, res.DatasetSize);
        Assert.Equal(25, res.K);
    }

    [Fact]
    public void PracticalExam_LiveMeasurements_ForReport()
    {
        var bench = new SortingBenchmarkService();
        var sortResults = bench.RunSortingBenchmarks(
            sizes: [100, 1_000, 10_000, 100_000],
            distributions: [DataDistribution.Random, DataDistribution.AlreadySorted, DataDistribution.ReverseSorted, DataDistribution.DuplicateHeavy],
            warmupIterations: 1,
            measuredIterations: 3);

        foreach (var r in sortResults)
        {
            _output.WriteLine($"SORT|{r.AlgorithmName}|{r.DatasetSize}|{r.Distribution}|{r.AverageMs}|{r.MinMs}|{r.MaxMs}|{r.StdDevMs}|{r.AverageAllocatedBytes}|{r.IsValidSortedOrder}");
        }

        foreach (var size in new[] { 1_000, 10_000, 100_000 })
        {
            var sel = bench.RunSelectionVsFullSort(size, k: 5, useProductDataset: true);
            _output.WriteLine($"SELECT|{sel.DatasetSize}|{sel.K}|{sel.QuickSelectMs}|{sel.FullMergeSortMs}|{sel.SpeedupRatio}|{sel.SelectedValue}|{sel.MedianValue}|{sel.VerifiedMatch}");
        }

        var solver = new KnapsackSolver();
        var items = new List<KnapsackRequest>
        {
            new("REQ-101", 2, 180m),
            new("REQ-102", 4, 340m),
            new("REQ-103", 3, 270m),
            new("REQ-104", 5, 420m),
            new("REQ-105", 1, 95m),
            new("REQ-106", 6, 510m),
        };
        var knap = solver.SolveAndCompare(items, capacity: 10, includeDpTable: true);
        _output.WriteLine($"KNAPSACK|{knap.Standard2D.MaxRevenue}|{knap.Standard2D.UsedCapacity}|{knap.Standard2D.RemainingCapacity}|{knap.Standard2D.ElapsedMs}|{knap.Standard2D.AllocatedBytes}|{knap.Optimized1DElapsedMs}|{knap.Optimized1DAllocatedBytes}|{knap.ResultsMatch}");
        _output.WriteLine("SELECTED|" + string.Join(", ", knap.Standard2D.SelectedRequests.Select(x => $"{x.RequestId}(w={x.SeatsRequired},p={x.ExpectedRevenue})")));
        Assert.True(knap.ResultsMatch);
    }
}
