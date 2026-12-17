namespace RailOpt.Application.DTOs;

public record AnalyticsOverviewDto(
    int TotalStations,
    int StationsWithCoordinates,
    int TotalRoutes,
    int TotalTrains,
    int TotalCarriages,
    int TotalSeats,
    int TotalTrips,
    int ScheduledTrips,
    int TotalPassengers,
    int ConfirmedBookings,
    int CancelledBookings,
    int ActiveTickets,
    int CancelledTickets,
    decimal ConfirmedRevenue,
    double AverageJourneyDurationMinutes,
    double OverallSeatOccupancyPercent);

public record TrainOperationMetricDto(
    int TrainId,
    string TrainNumber,
    string TrainName,
    int CarriageCount,
    int TotalSeats,
    int ScheduledTrips,
    int ConfirmedBookings);

public record RouteTrafficMetricDto(
    int RouteId,
    string RouteCode,
    string RouteName,
    int StationCount,
    decimal TotalDistanceKm,
    int TripCount,
    int ActiveTickets,
    double AverageOccupancyPercent);

public record BookingTrendPointDto(
    string DateLabel,
    int ConfirmedCount,
    int CancelledCount,
    decimal Revenue);

public record TripDemandMetricDto(
    int TripId,
    string TrainNumber,
    string RouteCode,
    string RouteName,
    DateTime DepartureTime,
    int TotalSeats,
    int ActiveReservedSeatUnits,
    int SegmentCount,
    double SegmentOccupancyPercent,
    int ConfirmedBookings,
    decimal Revenue);

public record StatusBreakdownDto(string Status, int Count);

public record OperationalAnalyticsBundleDto(
    AnalyticsOverviewDto Overview,
    List<TrainOperationMetricDto> TopTrainsByTrips,
    List<RouteTrafficMetricDto> TopRoutesByTraffic,
    List<BookingTrendPointDto> BookingsOverTime,
    List<TripDemandMetricDto> TopOccupiedTrips,
    List<TripDemandMetricDto> MostAvailableTrips,
    List<StatusBreakdownDto> BookingStatusBreakdown,
    List<StatusBreakdownDto> TripStatusBreakdown);
