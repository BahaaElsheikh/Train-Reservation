using RailOpt.Analysis.Sorting;
using RailOpt.Application.DTOs;

namespace RailOpt.Visualization.DTOs;

public record NetworkNodeDto(string Id, string Code, string Name, string City);
public record NetworkEdgeDto(string Id, string Source, string Target, string RouteCode, decimal DistanceKm);
public record NetworkGraphDto(List<NetworkNodeDto> Nodes, List<NetworkEdgeDto> Edges);

public record MapStationDto(
    int Id,
    string Code,
    string Name,
    string City,
    double? Latitude,
    double? Longitude,
    bool HasCoordinates,
    bool IsActive);

public record MapRouteStopDto(
    int StationId,
    string Code,
    string Name,
    int Sequence,
    decimal DistanceFromPreviousKm,
    int StopDurationMinutes,
    double? Latitude,
    double? Longitude);

public record MapRouteDto(
    int Id,
    string Code,
    string Name,
    decimal TotalDistanceKm,
    bool IsSchematicGeometry,
    List<MapRouteStopDto> Stops);

public record SimulationStopDto(
    int Sequence,
    int StationId,
    string StationCode,
    string StationName,
    double? Latitude,
    double? Longitude,
    DateTime ArrivalTime,
    DateTime? DepartureTime,
    int StopMinutes,
    decimal CumulativeDistanceKm);

public record ActiveSegmentReservationDto(
    int SeatId,
    int SeatNumber,
    int CarriageNumber,
    int StartSequence,
    int EndSequence);

public record CarriageSeatVisualDto(
    int SeatId,
    int CarriageNumber,
    int SeatNumber,
    int RowNumber,
    int ColumnNumber,
    string SeatType);

public record TripSimulationDto(
    int TrainTripId,
    string TrainNumber,
    string TrainName,
    int RouteId,
    string RouteCode,
    string RouteName,
    decimal BaseSpeedKmh,
    decimal TotalDistanceKm,
    List<SimulationStopDto> Stops,
    List<CarriageSeatVisualDto> Seats,
    List<ActiveSegmentReservationDto> ActiveReservations);

public record SimulationInitRequestDto(
    int SourceStationId,
    int DestinationStationId,
    DateTime TravelDate,
    int SeatCount,
    SortingAlgorithmType SortAlgorithm,
    SortCriterion SortCriterion);

public record SimulationInitResultDto(
    MapStationDto SourceStation,
    MapStationDto DestinationStation,
    List<int> MatchingRouteIds,
    List<int> NonMatchingRouteIds,
    List<TripSearchResultDto> OriginalTrips,
    List<TripSearchResultDto> SortedTrips,
    string AlgorithmName,
    string CriterionName,
    double BackendSortElapsedMs,
    List<SortVisualizationEvent> SortEvents,
    bool IsReadOnlySimulation);

public record OccupancySeatDto(int SeatNumber, int CarriageNumber, int RowNumber, int ColumnNumber, string State);
