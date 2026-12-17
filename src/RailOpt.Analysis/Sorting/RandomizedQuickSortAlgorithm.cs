namespace RailOpt.Analysis.Sorting;

/// <summary>
/// In-place Randomized QuickSort using 3-way partitioning (Dutch National Flag).
/// Expected time: O(n log n); Worst-case time: O(n^2).
/// </summary>
public sealed class RandomizedQuickSortAlgorithm : ITraceableSortAlgorithm
{
    private readonly Random _random;

    public string Name => "Randomized QuickSort";

    public RandomizedQuickSortAlgorithm(int? seed = null)
    {
        _random = seed.HasValue ? new Random(seed.Value) : Random.Shared;
    }

    public void Sort<T>(IList<T> items, Comparison<T> comparison)
    {
        ArgumentNullException.ThrowIfNull(items);
        ArgumentNullException.ThrowIfNull(comparison);

        if (items.Count <= 1)
            return;

        QuickSortRange(items, 0, items.Count - 1, comparison);
    }

    public List<SortVisualizationEvent> SortWithTrace<T>(
        IList<T> items,
        Comparison<T> comparison,
        Func<T, string> labelSelector,
        int maxEvents = 120)
    {
        ArgumentNullException.ThrowIfNull(items);
        ArgumentNullException.ThrowIfNull(comparison);
        ArgumentNullException.ThrowIfNull(labelSelector);

        var events = new List<SortVisualizationEvent>
        {
            new(0, "initial", -1, -1, null, Snapshot(items, labelSelector))
        };

        if (items.Count <= 1)
            return events;

        var step = 1;
        QuickSortRangeTraced(items, 0, items.Count - 1, comparison, labelSelector, events, ref step, maxEvents);
        events.Add(new SortVisualizationEvent(step, "complete", -1, -1, null, Snapshot(items, labelSelector)));
        return events;
    }

    private void QuickSortRange<T>(IList<T> items, int low, int high, Comparison<T> comparison)
    {
        while (low < high)
        {
            var pivotIndex = _random.Next(low, high + 1);
            var pivot = items[pivotIndex];

            var lt = low;
            var i = low;
            var gt = high;

            while (i <= gt)
            {
                var cmp = comparison(items[i], pivot);
                if (cmp < 0)
                {
                    (items[lt], items[i]) = (items[i], items[lt]);
                    lt++;
                    i++;
                }
                else if (cmp > 0)
                {
                    (items[i], items[gt]) = (items[gt], items[i]);
                    gt--;
                }
                else
                {
                    i++;
                }
            }

            if (lt - low < high - gt)
            {
                QuickSortRange(items, low, lt - 1, comparison);
                low = gt + 1;
            }
            else
            {
                QuickSortRange(items, gt + 1, high, comparison);
                high = lt - 1;
            }
        }
    }

    private void QuickSortRangeTraced<T>(
        IList<T> items,
        int low,
        int high,
        Comparison<T> comparison,
        Func<T, string> labelSelector,
        List<SortVisualizationEvent> events,
        ref int step,
        int maxEvents)
    {
        while (low < high)
        {
            var pivotIndex = _random.Next(low, high + 1);
            var pivot = items[pivotIndex];

            var lt = low;
            var i = low;
            var gt = high;

            while (i <= gt)
            {
                var cmp = comparison(items[i], pivot);
                if (cmp < 0)
                {
                    (items[lt], items[i]) = (items[i], items[lt]);
                    lt++;
                    i++;
                }
                else if (cmp > 0)
                {
                    (items[i], items[gt]) = (items[gt], items[i]);
                    gt--;
                }
                else
                {
                    i++;
                }
            }

            if (events.Count < maxEvents - 1)
            {
                events.Add(new SortVisualizationEvent(step++, "partition", low, high, lt, Snapshot(items, labelSelector)));
            }

            if (lt - low < high - gt)
            {
                QuickSortRangeTraced(items, low, lt - 1, comparison, labelSelector, events, ref step, maxEvents);
                low = gt + 1;
            }
            else
            {
                QuickSortRangeTraced(items, gt + 1, high, comparison, labelSelector, events, ref step, maxEvents);
                high = lt - 1;
            }
        }
    }

    private static string[] Snapshot<T>(IList<T> items, Func<T, string> labelSelector)
    {
        var cap = Math.Min(items.Count, 30);
        var arr = new string[cap];
        for (var i = 0; i < cap; i++) arr[i] = labelSelector(items[i]);
        return arr;
    }
}
