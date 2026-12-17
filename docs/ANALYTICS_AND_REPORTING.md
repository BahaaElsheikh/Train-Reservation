# Analytics and Reporting

## 1. Dynamic Sorting Reports (`SortingReportService`)
- **Categories**: `Trips`, `Trains`, `Passengers`, `Tickets`.
- **Dynamic Criteria**: Driven by `/api/admin/reports/sorting/metadata`.
- **Mode A (Operational Sorting)**: Executes `MergeSortAlgorithm` or `RandomizedQuickSortAlgorithm` in memory on fetched SQL records, separating `DataFetchMs` from pure `AlgorithmElapsedMs`, measuring `AllocatedBytes`, and verifying sorted order + zero record loss/duplication. Supports side-by-side comparison and CSV export.
- **Mode B (Controlled Benchmarking)**: `/api/admin/algorithms/benchmarks` runs warm-up and measured iterations on identical synthetic datasets (`100` to `100,000`) across 5 distributions (`Random`, `AlreadySorted`, `ReverseSorted`, `NearlySorted`, `DuplicateHeavy`).

## 2. Operational Analytics (`AnalyticsService`)
- Aggregates SQL Server metrics: overview KPIs, bookings over time, status proportions, top routes by traffic, top trains by trips, average journey duration, and **segment-based seat occupancy** (`ReservedSegmentUnits / (TotalSeats * (Stops - 1))`).

## 3. Academic Algorithm Analytics
- **Selection Analysis**: Compares `QuickSelectAlgorithm` ($O(n)$ expected) vs full `MergeSortAlgorithm` ($O(n \log n)$) on both synthetic railway and synthetic product datasets, plus live SQL `K`-th most profitable booking.
- **Knapsack Optimization**: Compares standard 2D DP ($O(nW)$ space with DP table & reconstruction) vs space-optimized 1D DP ($O(W)$ space) on railway segment requests or synthetic products.
