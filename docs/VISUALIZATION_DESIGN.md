# Railway Visualization & Staged Simulation Engine

## Geographic Data (`EgyptStationCoordinates.cs`)
- `Station` includes nullable `Latitude` and `Longitude` (`AddStationCoordinates` migration).
- Verified WGS84 coordinates for all 52 Egyptian railway stations (North to South: Marsa Matruh to High Dam) are backfilled idempotently in `DbSeeder` and editable in `/admin/stations`.
- Stations without coordinates are filtered gracefully from map markers while remaining editable.
- Route polylines connect ordered `RouteStation` sequences and are explicitly labeled as **schematic station-to-station segments**.

## 9-Stage Simulation (`RailwayVisualizationPage.tsx` & `RailwayVisualizationService.cs`)
1. **Stage 1**: Initial OpenStreetMap Leaflet map of Egypt with verified stations and routes.
2. **Stage 2**: Highlighted Source (`[SOURCE]`, emerald) and Destination (`[DESTINATION]`, rose).
3. **Stage 3**: Matching routes (valid forward `sourceSequence < destinationSequence`) highlighted; non-matching subdued.
4. **Stage 4**: Smooth `flyToBounds` zoom onto the selected corridor.
5. **Stage 5 & 6**: Real eligible `TrainTrip`s discovered and rendered in an animated list.
6. **Stage 7**: Real backend `MergeSortAlgorithm` / `RandomizedQuickSortAlgorithm` trace events animated step-by-step alongside measured backend execution time.
7. **Stage 8**: Deterministic train movement clock (Play, Pause/Resume, Reset, Step Back, Step Forward, `0.5x`–`4x` speed) interpolating train position along ordered stops.
8. **Stage 9**: Synchronized physical carriage seat layout (`Carriage × Row × Column`) applying the exact half-open interval rule (`startSequence < curSeq + 1 && curSeq < endSequence`). Reservations ending at or before `curSeq` visually release for subsequent segments without mutating real SQL Server bookings.
