namespace RailOpt.Analysis.Sorting;

public record SortVisualizationEvent(
    int Step,
    string Operation,
    int IndexA,
    int IndexB,
    int? PivotIndex,
    string[] OrderSnapshot);

public interface ITraceableSortAlgorithm : ISortAlgorithm
{
    List<SortVisualizationEvent> SortWithTrace<T>(
        IList<T> items,
        Comparison<T> comparison,
        Func<T, string> labelSelector,
        int maxEvents = 120);
}
