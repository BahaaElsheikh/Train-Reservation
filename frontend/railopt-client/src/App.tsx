import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { AdminLayout } from './layouts/AdminLayout';
import { CustomerLayout } from './layouts/CustomerLayout';
import { LoadingState } from './components/ui/Primitives';
import { LoginPage, ProfilePage, RegisterPage } from './pages/auth/AuthPages';
import { HomeSearchPage } from './pages/customer/HomeSearchPage';
import { SeatAllocationPage } from './pages/customer/SeatAllocationPage';
import { BookingDetailsPage, CustomerBookingsPage, TicketPrintPage } from './pages/customer/CustomerBookingsPage';
import { AdminDashboardPage } from './pages/admin/AdminDashboardPage';
import {
  AdminOperationsTablePage,
  AdminRoutesPage,
  AdminStationsPage,
  AdminTrainsPage,
  AdminTripsPage,
} from './pages/admin/AdminManagementPages';
import { SortingReportsPage } from './pages/admin/SortingReportsPage';
import { AnalyticsDashboardPage } from './pages/admin/AnalyticsDashboardPage';
import { BenchmarkingPage, KnapsackOptimizationPage, SelectionAnalysisPage } from './pages/admin/AlgorithmPages';
import { RailwayVisualizationPage } from './pages/admin/RailwayVisualizationPage';
import { SimulationHistoryPage } from './pages/admin/SimulationHistoryPage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { refetchOnWindowFocus: false, retry: 1 },
  },
});

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <LoadingState message="Checking session..." />;
  if (!isAuthenticated) return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isAdmin, isLoading } = useAuth();
  const location = useLocation();
  if (isLoading) return <LoadingState message="Verifying admin access..." />;
  if (!isAuthenticated || !isAdmin) return <Navigate to="/admin/login" state={{ from: location.pathname }} replace />;
  return <>{children}</>;
}

export function AppRoutes() {
  return (
    <Routes>
      {/* Customer & Public Routes */}
      <Route element={<CustomerLayout />}>
        <Route path="/" element={<HomeSearchPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/admin/login" element={<LoginPage isAdminMode />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/profile" element={<RequireAuth><ProfilePage /></RequireAuth>} />
        <Route path="/book/:tripId" element={<RequireAuth><SeatAllocationPage /></RequireAuth>} />
        <Route path="/bookings" element={<RequireAuth><CustomerBookingsPage /></RequireAuth>} />
        <Route path="/bookings/:id" element={<RequireAuth><BookingDetailsPage /></RequireAuth>} />
        <Route path="/tickets/:id" element={<RequireAuth><TicketPrintPage /></RequireAuth>} />
      </Route>

      {/* Admin Console Routes */}
      <Route path="/admin" element={<RequireAdmin><AdminLayout /></RequireAdmin>}>
        <Route index element={<AdminDashboardPage />} />
        <Route path="stations" element={<AdminStationsPage />} />
        <Route path="routes" element={<AdminRoutesPage />} />
        <Route path="trains" element={<AdminTrainsPage />} />
        <Route path="trips" element={<AdminTripsPage />} />
        <Route path="bookings" element={<AdminOperationsTablePage entity="bookings" />} />
        <Route path="tickets" element={<AdminOperationsTablePage entity="tickets" />} />
        <Route path="customers" element={<AdminOperationsTablePage entity="customers" />} />
        <Route path="analytics" element={<AnalyticsDashboardPage />} />
        <Route path="reports/sorting" element={<SortingReportsPage />} />
        <Route path="algorithms/selection" element={<SelectionAnalysisPage />} />
        <Route path="algorithms/knapsack" element={<KnapsackOptimizationPage />} />
        <Route path="algorithms/benchmarks" element={<BenchmarkingPage />} />
        <Route path="visualization" element={<RailwayVisualizationPage />} />
        <Route path="simulation-history" element={<SimulationHistoryPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
