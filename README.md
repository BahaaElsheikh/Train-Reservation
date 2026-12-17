# RailOpt — Railway Management, Analytics & Interactive Visualization Platform

RailOpt is a full-stack **React + TypeScript** and **ASP.NET Core (.NET 10) + SQL Server** railway booking, operations management, academic algorithm analysis, and interactive Egypt railway visualization platform.

## Technology Stack

- **Backend**: C#, ASP.NET Core Web API (.NET 10), Entity Framework Core 10, SQL Server, ASP.NET Core Identity, xUnit
- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS v4, React Router v7, TanStack Query, Recharts, Leaflet (OpenStreetMap), Framer Motion, Vitest

## Running Backend & React Frontend

### 1. Backend API (`https://localhost:7093`)
```powershell
dotnet ef database update --project src/RailOpt.Infrastructure --startup-project src/RailOpt.Web
dotnet run --project src/RailOpt.Web --launch-profile https
```

### 2. React Frontend (`http://localhost:5173`)
```powershell
cd frontend/railopt-client
npm install
npm run dev
```
Vite automatically proxies `/api/*` requests to `https://localhost:7093` with cookie authentication preserved.

### 3. Running Tests
```powershell
# Backend xUnit tests (includes SQL Server concurrency & analytics integration tests)
dotnet test

# Frontend Vitest tests & TypeScript production build
cd frontend/railopt-client
npm run build
npm test
```

## Documentation
- [Architecture](docs/ARCHITECTURE.md) | [Frontend Architecture](docs/FRONTEND_ARCHITECTURE.md)
- [API & Service Contracts](docs/API_AND_SERVICE_CONTRACTS.md) | [Database Design](docs/DATABASE_DESIGN.md)
- [Analytics & Reporting](docs/ANALYTICS_AND_REPORTING.md) | [Visualization & Simulation](docs/VISUALIZATION_DESIGN.md)
- [Algorithms & Complexity](docs/ALGORITHMS.md) | [Business Rules](docs/BUSINESS_RULES.md)
- [Decisions & Tradeoffs](docs/DECISIONS_AND_TRADEOFFS.md) | [Development Status](docs/DEVELOPMENT_STATUS.md)
- [Team Handoff](docs/TEAM_HANDOFF.md) | [Future Enhancements](docs/FUTURE_ENHANCEMENTS.md)
