using System.Diagnostics;
using RailOpt.Analysis.DatasetGeneration;
using RailOpt.Analysis.Selection;
using RailOpt.Analysis.Sorting;

namespace RailOpt.Analysis.Benchmarking;

public record BenchmarkResultDto(
    string AlgorithmName,
    int DatasetSize,
    DataDistribution Distribution,
    int MeasuredIterations,
    double AverageMs,
    double MinMs,
    double MaxMs,
    double StdDevMs,
    long AverageAllocatedBytes,
    bool IsValidSortedOrder);

public record SelectionBenchmarkDto(
    string DatasetLabel,
    int DatasetSize,
    int K,
    double QuickSelectMs,
    double FullMergeSortMs,
    double SpeedupRatio,
    decimal SelectedValue,
    decimal MedianValue,
    bool VerifiedMatch);

public sealed class SortingBenchmarkService
{
    public List<BenchmarkResultDto> RunSortingBenchmarks(
        IReadOnlyList<int> sizes,
        IReadOnlyList<DataDistribution> distributions,
        int warmupIterations = 1,
        int measuredIterations = 3)
    {
        var algorithms = new ISortAlgorithm[]
        {
            new MergeSortAlgorithm(),
            new RandomizedQuickSortAlgorithm()
        };

        Comparison<SyntheticTripRecord> comparison = (a, b) =>
        {
            var cmp = a.TicketPrice.CompareTo(b.TicketPrice);
            if (cmp != 0) return cmp;
            cmp = a.DepartureTime.CompareTo(b.DepartureTime);
            if (cmp != 0) return cmp;
            return string.Compare(a.TrainNumber, b.TrainNumber, StringComparison.Ordinal);
        };

        var results = new List<BenchmarkResultDto>();

        foreach (var size in sizes)
        {
            foreach (var dist in distributions)
            {
                var baseDataset = SyntheticDatasetGenerator.GenerateTrips(size, dist);

                foreach (var algo in algorithms)
                {
                    for (var w = 0; w < warmupIterations; w++)
                    {
                        var copy = new List<SyntheticTripRecord>(baseDataset);
                        algo.Sort(copy, comparison);
                    }

                    var timesMs = new List<double>(measuredIterations);
                    var allocBytes = new List<long>(measuredIterations);
                    var allValid = true;

                    for (var m = 0; m < measuredIterations; m++)
                    {
                        var copy = new List<SyntheticTripRecord>(baseDataset);
                        var beforeBytes = GC.GetAllocatedBytesForCurrentThread();
                        var sw = Stopwatch.StartNew();
                        algo.Sort(copy, comparison);
                        sw.Stop();
                        var afterBytes = GC.GetAllocatedBytesForCurrentThread();

                        timesMs.Add(sw.Elapsed.TotalMilliseconds);
                        allocBytes.Add(Math.Max(0, afterBytes - beforeBytes));

                        if (!IsSorted(copy, comparison))
                            allValid = false;
                    }

                    var avg = timesMs.Average();
                    var min = timesMs.Min();
                    var max = timesMs.Max();
                    var variance = timesMs.Sum(t => Math.Pow(t - avg, 2)) / timesMs.Count;
                    var stdDev = Math.Sqrt(variance);
                    var avgBytes = (long)allocBytes.Average();

                    results.Add(new BenchmarkResultDto(
                        algo.Name,
                        size,
                        dist,
                        measuredIterations,
                        Math.Round(avg, 4),
                        Math.Round(min, 4),
                        Math.Round(max, 4),
                        Math.Round(stdDev, 4),
                        avgBytes,
                        allValid));
                }
            }
        }

        return results;
    }

    public SelectionBenchmarkDto RunSelectionVsFullSort(int size, int k, bool useProductDataset = false)
    {
        var safeSize = Math.Clamp(size, 10, 100_000);
        var safeK = Math.Clamp(k, 1, safeSize);

        var values = useProductDataset
            ? SyntheticProductDatasetGenerator.GenerateProducts(safeSize).Select(p => p.Price).ToList()
            : SyntheticDatasetGenerator.GenerateTrips(safeSize, DataDistribution.Random).Select(t => t.TicketPrice).ToList();

        var qs = new QuickSelectAlgorithm(seed: 42);
        var mergeSort = new MergeSortAlgorithm();

        // Warm-up
        _ = qs.SelectKth(values, safeK, (a, b) => a.CompareTo(b));
        var warmCopy = new List<decimal>(values);
        mergeSort.Sort(warmCopy, (a, b) => a.CompareTo(b));

        var swQs = Stopwatch.StartNew();
        var kthQs = qs.SelectKth(values, safeK, (a, b) => a.CompareTo(b));
        swQs.Stop();

        var copyForSort = new List<decimal>(values);
        var swSort = Stopwatch.StartNew();
        mergeSort.Sort(copyForSort, (a, b) => a.CompareTo(b));
        var kthSort = copyForSort[safeK - 1];
        swSort.Stop();

        var median = qs.FindMedian(values);
        var qsMs = Math.Max(0.0001, swQs.Elapsed.TotalMilliseconds);
        var sortMs = swSort.Elapsed.TotalMilliseconds;

        return new SelectionBenchmarkDto(
            DatasetLabel: useProductDataset ? "Synthetic Product Dataset (Academic)" : "Synthetic Railway Trip Dataset",
            DatasetSize: safeSize,
            K: safeK,
            QuickSelectMs: Math.Round(swQs.Elapsed.TotalMilliseconds, 4),
            FullMergeSortMs: Math.Round(sortMs, 4),
            SpeedupRatio: Math.Round(sortMs / qsMs, 2),
            SelectedValue: kthQs,
            MedianValue: median,
            VerifiedMatch: kthQs == kthSort);
    }

    private static bool IsSorted<T>(IReadOnlyList<T> list, Comparison<T> comparison)
    {
        for (var i = 1; i < list.Count; i++)
        {
            if (comparison(list[i - 1], list[i]) > 0)
                return false;
        }
        return true;
    }
}
