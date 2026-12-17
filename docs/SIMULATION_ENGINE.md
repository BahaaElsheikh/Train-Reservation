# Simulation Engine Contract

See [VISUALIZATION_DESIGN.md](VISUALIZATION_DESIGN.md) for the full 9-stage walkthrough and geographic coordinate policy.

- **Strict Read-Only Guarantee**: `RailwayVisualizationService` uses `.AsNoTracking()` queries exclusively and never calls `SaveChangesAsync()`.
- **Simulation History**: Recorded per run in browser `localStorage` (`railopt-simulation-history`) and viewable at `/admin/simulation-history`.
