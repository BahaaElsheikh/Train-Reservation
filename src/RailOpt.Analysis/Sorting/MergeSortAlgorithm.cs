namespace RailOpt.Analysis.Sorting;

/// <summary>
/// Stable Merge Sort with O(n log n) time and O(n) auxiliary space.
/// Provides both a zero-overhead hot path (Sort) and a sampled trace mode (SortWithTrace) for UI animation.
/// </summary>
public sealed class MergeSortAlgorithm : ITraceableSortAlgorithm
{
    public string Name => "Merge Sort";

    public void Sort<T>(IList<T> items, Comparison<T> comparison)
    {
        ArgumentNullException.ThrowIfNull(items);
        ArgumentNullException.ThrowIfNull(comparison);

        if (items.Count <= 1)
            return;

        var buffer = new T[items.Count];
        SortRange(items, buffer, 0, items.Count - 1, comparison);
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

        var buffer = new T[items.Count];
        var step = 1;
        SortRangeTraced(items, buffer, 0, items.Count - 1, comparison, labelSelector, events, ref step, maxEvents);
        events.Add(new SortVisualizationEvent(step, "complete", -1, -1, null, Snapshot(items, labelSelector)));
        return events;
    }

    private static void SortRange<T>(IList<T> items, T[] buffer, int left, int right, Comparison<T> comparison)
    {
        if (left >= right)
            return;

        var mid = left + (right - left) / 2;
        SortRange(items, buffer, left, mid, comparison);
        SortRange(items, buffer, mid + 1, right, comparison);
        Merge(items, buffer, left, mid, right, comparison);
    }

    private static void Merge<T>(IList<T> items, T[] buffer, int left, int mid, int right, Comparison<T> comparison)
    {
        var i = left;
        var j = mid + 1;
        var k = left;

        while (i <= mid && j <= right)
        {
            if (comparison(items[i], items[j]) <= 0)
                buffer[k++] = items[i++];
            else
                buffer[k++] = items[j++];
        }

        while (i <= mid) buffer[k++] = items[i++];
        while (j <= right) buffer[k++] = items[j++];

        for (var idx = left; idx <= right; idx++)
            items[idx] = buffer[idx];
    }

    private static void SortRangeTraced<T>(
        IList<T> items,
        T[] buffer,
        int left,
        int right,
        Comparison<T> comparison,
        Func<T, string> labelSelector,
        List<SortVisualizationEvent> events,
        ref int step,
        int maxEvents)
    {
        if (left >= right)
            return;

        var mid = left + (right - left) / 2;
        SortRangeTraced(items, buffer, left, mid, comparison, labelSelector, events, ref step, maxEvents);
        SortRangeTraced(items, buffer, mid + 1, right, comparison, labelSelector, events, ref step, maxEvents);

        Merge(items, buffer, left, mid, right, comparison);

        if (events.Count < maxEvents - 1)
        {
            events.Add(new SortVisualizationEvent(step++, "merge", left, right, mid, Snapshot(items, labelSelector)));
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
