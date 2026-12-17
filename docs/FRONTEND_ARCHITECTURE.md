# Frontend Architecture (`frontend/railopt-client`)

## Stack
- **React 19 + TypeScript + Vite 6**
- **Routing**: React Router v7 (`CustomerLayout` and role-protected `AdminLayout`)
- **Server State**: TanStack Query v5 (`apiFetch` with `credentials: 'include'`)
- **Styling**: Tailwind CSS v4 with light & dark mode support
- **Charts**: Recharts (Line, Bar, Horizontal Bar, Donut/Pie)
- **Maps**: Leaflet + OpenStreetMap tiles
- **Animation**: Framer Motion
- **Testing**: Vitest + React Testing Library + jsdom

## Folder Structure
- `src/components/ui/Primitives.tsx`: Design system (`Card`, `StatCard`, `Badge`, `LoadingState`, `EmptyState`, `ErrorBanner`, `SuccessBanner`).
- `src/layouts/`: `AdminLayout` (collapsible enterprise sidebar + mobile drawer) & `CustomerLayout`.
- `src/hooks/useAuth.tsx`: Session & role state + dark/light theme persistence.
- `src/pages/auth/`: Customer Login, Admin Login, Registration, Profile & Password management.
- `src/pages/customer/`: Trip Search (with backend Merge Sort / QuickSort), Proposed Seat Allocation, My Bookings, Booking Details (Modify/Cancel), Printable Ticket.
- `src/pages/admin/`: Dashboard, Stations (with GPS editor), Routes, Trains & Carriages/Seats, Trips & Schedules, Bookings/Tickets/Customers, Analytics Dashboard, Sorting Reports, Selection Analysis, Knapsack Optimization, Benchmarking, Railway Visualization, Simulation History.
