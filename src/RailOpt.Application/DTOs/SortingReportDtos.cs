using RailOpt.Analysis.Sorting;

namespace RailOpt.Application.DTOs;

public enum SortingEntityCategory
{
    Trips = 1,
    Trains = 2,
    Passengers = 3,
    Tickets = 4
}

public enum SortDirection
{
    Ascending = 1,
    Descending = 2
}

public record SortingCriterionOptionDto(
    string Key,
    string Label,
    string Description,
    SortDirection DefaultDirection);

public record SortingCategoryMetadataDto(
    SortingEntityCategory Category,
    string Key,
    string Label,
    string Description,
    List<SortingCriterionOptionDto> Criteria);

public record SortingReportRequestDto(
    SortingEntityCategory Category,
    string CriterionKey,
    SortingAlgorithmType Algorithm,
    SortDirection Direction = SortDirection.Ascending,
    int MaxRecords = 500,
    int PreviewLimit = 100);

public record SortingCorrectnessDto(
    bool IsSortedOrderValid,
    bool RecordCountPreserved,
    bool NoRecordsLostOrDuplicated,
    string Summary);

public record SortingReportRowDto(
    string Id,
    string PrimaryLabel,
    string SecondaryLabel,
    Dictionary<string, object?> Fields);

public record SortingReportResultDto(
    string Category,
    string CriterionKey,
    string CriterionLabel,
    string AlgorithmName,
    string Direction,
    string Mode,
    int RecordsProcessed,
    double DataFetchMs,
    double AlgorithmElapsedMs,
    long AllocatedBytes,
    SortingCorrectnessDto Correctness,
    string DatasetInfo,
    DateTime ExecutedAtUtc,
    List<SortingReportRowDto> PreviewRows);

public record SortingComparisonResultDto(
    string Category,
    string CriterionKey,
    string CriterionLabel,
    string Direction,
    int RecordsProcessed,
    double DataFetchMs,
    SortingReportResultDto MergeSort,
    SortingReportResultDto RandomizedQuickSort,
    double SpeedupRatio,
    bool OutputsEquivalent);
