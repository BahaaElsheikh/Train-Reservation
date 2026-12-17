# Decisions and Tradeoffs

## 1. Single `ApplicationUser` Entity for Customers and Admins
- **Decision**: Extend `IdentityUser` as `ApplicationUser` with `FullName`, using ASP.NET Core Identity Roles (`Customer`, `Admin`). (2026-12-16)

## 2. SQL Server Concurrency Strategy (`sp_getapplock` + Transaction)
- **Decision**: Serialize seat allocation per `TrainTripId` using SQL Server `sp_getapplock` (`@LockOwner = 'Transaction'`) inside an EF Core transaction. (2026-12-16)

## 3. SQL Server Express (`.\SQLEXPRESS`) Default Connection
- **Decision**: Use `.\SQLEXPRESS` because LocalDB on the host failed with logon trigger `17892`. (2026-12-16)

## 4. Adapting `RailOpt.Web` In-Place as JSON Web API Host
- **Context**: Migrating the UI to React (`frontend/railopt-client`) while preserving existing EF Core migrations, User Secrets, and startup scripts.
- **Decision**: Add REST API controllers under `src/RailOpt.Web/Controllers/Api/` with cookie auth returning `401`/`403` JSON for `/api/*` and CORS enabled for `http://localhost:5173`, rather than creating a redundant second web host project.
- **Date**: 2026-12-17

## 5. `RailOpt.Application` & `RailOpt.Visualization` Referencing `RailOpt.Analysis`
- **Decision**: Allow `Application` and `Visualization` to reference the independent `RailOpt.Analysis` library so custom sorting and trace event generation stay in services rather than controllers. `RailOpt.Analysis` remains 100% independent with zero project references.
- **Date**: 2026-12-17
