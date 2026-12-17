export interface UserInfo {
  id: string;
  fullName: string;
  email: string;
  phoneNumber: string;
  roles: string[];
  isAdmin: boolean;
}

export interface AuthMeResponse {
  authenticated: boolean;
  user: UserInfo | null;
}

export interface StationDto {
  id: number;
  name: string;
  code: string;
  city: string;
  latitude?: number | null;
  longitude?: number | null;
  isActive: boolean;
}

export interface RouteSummaryDto {
  id: number;
  name: string;
  code: string;
  description?: string | null;
  isActive: boolean;
  stationCount: number;
  totalDistanceKm: number;
}

export interface TrainSummaryDto {
  id: number;
  trainNumber: string;
  name: string;
  description?: string | null;
  isActive: boolean;
  carriageCount: number;
  totalSeats: number;
}

export interface TripSummaryDto {
  id: number;
  trainNumber: string;
  trainName: string;
  routeName: string;
  routeCode: string;
  departureDateTime: string;
  baseSpeedKmh: number;
  status: string;
  confirmedBookingCount: number;
}

export interface TripSearchResult {
  trainTripId: number;
  trainNumber: string;
  trainName: string;
  routeCode: string;
  routeName: string;
  sourceStationId: number;
  sourceStationName: string;
  destinationStationId: number;
  destinationStationName: string;
  sourceSequence: number;
  destinationSequence: number;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
  journeyDistanceKm: number;
  ticketPrice: number;
  availableSeats: number;
  status: string;
}

export interface SeatLayoutItem {
  seatId: number;
  carriageNumber: number;
  seatNumber: number;
  rowNumber: number;
  columnNumber: number;
  seatType: string;
  isAvailable: boolean;
  isProposed: boolean;
}

export interface ProposedAllocation {
  trip: TripSearchResult;
  requestedSeats: number;
  selectedSeats: SeatLayoutItem[];
  allSeatsLayout: SeatLayoutItem[];
  totalPrice: number;
}

export interface SortingCriterionOption {
  key: string;
  label: string;
  description: string;
  defaultDirection: 'Ascending' | 'Descending';
}

export interface SortingCategoryMetadata {
  category: 'Trips' | 'Trains' | 'Passengers' | 'Tickets';
  key: string;
  label: string;
  description: string;
  criteria: SortingCriterionOption[];
}

export interface SortingCorrectness {
  isSortedOrderValid: boolean;
  recordCountPreserved: boolean;
  noRecordsLostOrDuplicated: boolean;
  summary: string;
}

export interface SortingReportRow {
  id: string;
  primaryLabel: string;
  secondaryLabel: string;
  fields: Record<string, unknown>;
}

export interface SortingReportResult {
  category: string;
  criterionKey: string;
  criterionLabel: string;
  algorithmName: string;
  direction: string;
  mode: string;
  recordsProcessed: number;
  dataFetchMs: number;
  algorithmElapsedMs: number;
  allocatedBytes: number;
  correctness: SortingCorrectness;
  datasetInfo: string;
  executedAtUtc: string;
  previewRows: SortingReportRow[];
}

export interface SortingComparisonResult {
  category: string;
  criterionKey: string;
  criterionLabel: string;
  direction: string;
  recordsProcessed: number;
  dataFetchMs: number;
  mergeSort: SortingReportResult;
  randomizedQuickSort: SortingReportResult;
  speedupRatio: number;
  outputsEquivalent: boolean;
}

export interface OperationalAnalyticsBundle {
  overview: {
    totalStations: number;
    stationsWithCoordinates: number;
    totalRoutes: number;
    totalTrains: number;
    totalCarriages: number;
    totalSeats: number;
    totalTrips: number;
    scheduledTrips: number;
    totalPassengers: number;
    confirmedBookings: number;
    cancelledBookings: number;
    activeTickets: number;
    cancelledTickets: number;
    confirmedRevenue: number;
    averageJourneyDurationMinutes: number;
    overallSeatOccupancyPercent: number;
  };
  topTrainsByTrips: {
    trainId: number;
    trainNumber: string;
    trainName: string;
    carriageCount: number;
    totalSeats: number;
    scheduledTrips: number;
    confirmedBookings: number;
  }[];
  topRoutesByTraffic: {
    routeId: number;
    routeCode: string;
    routeName: string;
    stationCount: number;
    totalDistanceKm: number;
    tripCount: number;
    activeTickets: number;
    averageOccupancyPercent: number;
  }[];
  bookingsOverTime: {
    dateLabel: string;
    confirmedCount: number;
    cancelledCount: number;
    revenue: number;
  }[];
  topOccupiedTrips: {
    tripId: number;
    trainNumber: string;
    routeCode: string;
    routeName: string;
    departureTime: string;
    totalSeats: number;
    activeReservedSeatUnits: number;
    segmentCount: number;
    segmentOccupancyPercent: number;
    confirmedBookings: number;
    revenue: number;
  }[];
  mostAvailableTrips: {
    tripId: number;
    trainNumber: string;
    routeCode: string;
    routeName: string;
    departureTime: string;
    totalSeats: number;
    activeReservedSeatUnits: number;
    segmentCount: number;
    segmentOccupancyPercent: number;
    confirmedBookings: number;
    revenue: number;
  }[];
  bookingStatusBreakdown: { status: string; count: number }[];
  tripStatusBreakdown: { status: string; count: number }[];
}

export interface MapStation {
  id: number;
  code: string;
  name: string;
  city: string;
  latitude: number | null;
  longitude: number | null;
  hasCoordinates: boolean;
  isActive: boolean;
}

export interface MapRouteStop {
  stationId: number;
  code: string;
  name: string;
  sequence: number;
  distanceFromPreviousKm: number;
  stopDurationMinutes: number;
  latitude: number | null;
  longitude: number | null;
}

export interface MapRoute {
  id: number;
  code: string;
  name: string;
  totalDistanceKm: number;
  isSchematicGeometry: boolean;
  stops: MapRouteStop[];
}

export interface SortVisualizationEvent {
  step: number;
  operation: string;
  indexA: number;
  indexB: number;
  pivotIndex: number | null;
  orderSnapshot: string[];
}

export interface SimulationInitResult {
  sourceStation: MapStation;
  destinationStation: MapStation;
  matchingRouteIds: number[];
  nonMatchingRouteIds: number[];
  originalTrips: TripSearchResult[];
  sortedTrips: TripSearchResult[];
  algorithmName: string;
  criterionName: string;
  backendSortElapsedMs: number;
  sortEvents: SortVisualizationEvent[];
  isReadOnlySimulation: boolean;
}

export interface TripSimulationTimeline {
  trainTripId: number;
  trainNumber: string;
  trainName: string;
  routeId: number;
  routeCode: string;
  routeName: string;
  baseSpeedKmh: number;
  totalDistanceKm: number;
  stops: {
    sequence: number;
    stationId: number;
    stationCode: string;
    stationName: string;
    latitude: number | null;
    longitude: number | null;
    arrivalTime: string;
    departureTime: string | null;
    stopMinutes: number;
    cumulativeDistanceKm: number;
  }[];
  seats: {
    seatId: number;
    carriageNumber: number;
    seatNumber: number;
    rowNumber: number;
    columnNumber: number;
    seatType: string;
  }[];
  activeReservations: {
    seatId: number;
    seatNumber: number;
    carriageNumber: number;
    startSequence: number;
    endSequence: number;
  }[];
}
