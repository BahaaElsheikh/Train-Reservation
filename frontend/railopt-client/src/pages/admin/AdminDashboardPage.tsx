import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownUp, BarChart3, BookOpen, CalendarClock, Map, MapPin, Route as RouteIcon, Ticket, Train, Users } from 'lucide-react';
import { apiFetch } from '../../services/apiClient';
import { Card, ErrorBanner, LoadingState, StatCard } from '../../components/ui/Primitives';

interface AdminDashboardStats {
  stationCount: number;
  stationsWithCoordinates: number;
  routeCount: number;
  trainCount: number;
  tripCount: number;
  customerCount: number;
  confirmedBookingCount: number;
  activeTicketCount: number;
  totalRevenue: number;
}

export function AdminDashboardPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => apiFetch<AdminDashboardStats>('/api/admin/dashboard'),
  });

  if (isLoading) return <LoadingState message="Loading dashboard overview..." />;
  if (error || !data) return <ErrorBanner message={error instanceof Error ? error.message : 'Failed to load dashboard.'} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Operations Overview</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">Live snapshot of Egypt railway infrastructure, bookings, and analytics.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard label="Stations" value={data.stationCount} hint={`${data.stationsWithCoordinates} with GPS coordinates`} icon={<MapPin className="w-5 h-5" />} tone="blue" />
        <StatCard label="Routes" value={data.routeCount} hint="Ordered station corridors" icon={<RouteIcon className="w-5 h-5" />} tone="slate" />
        <StatCard label="Trains" value={data.trainCount} hint="Active rolling stock" icon={<Train className="w-5 h-5" />} tone="blue" />
        <StatCard label="Train Trips" value={data.tripCount.toLocaleString()} hint="Scheduled operations" icon={<CalendarClock className="w-5 h-5" />} tone="amber" />
        <StatCard label="Passengers" value={data.customerCount.toLocaleString()} hint="Registered Identity accounts" icon={<Users className="w-5 h-5" />} tone="slate" />
        <StatCard label="Confirmed Bookings" value={data.confirmedBookingCount.toLocaleString()} icon={<BookOpen className="w-5 h-5" />} tone="emerald" />
        <StatCard label="Active Tickets" value={data.activeTicketCount.toLocaleString()} hint="1:1 with active reservations" icon={<Ticket className="w-5 h-5" />} tone="emerald" />
        <StatCard label="Confirmed Revenue" value={`${data.totalRevenue.toLocaleString(undefined, { minimumFractionDigits: 2 })} EGP`} icon={<BarChart3 className="w-5 h-5" />} tone="blue" />
      </div>

      <div className="grid md:grid-cols-3 gap-4">
        <Card title="Analytics & Reporting" subtitle="Operational KPIs & Academic Algorithm Experiments">
          <div className="space-y-2 text-sm">
            <Link to="/admin/analytics" className="flex items-center gap-2 p-2.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 font-medium">
              <BarChart3 className="w-4 h-4 text-blue-600" /> Open Analytics Dashboard
            </Link>
            <Link to="/admin/reports/sorting" className="flex items-center gap-2 p-2.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 font-medium">
              <ArrowDownUp className="w-4 h-4 text-emerald-600" /> Dynamic Sorting Reports
            </Link>
          </div>
        </Card>

        <Card title="Egypt Map & Simulation" subtitle="Interactive Leaflet map + 9-stage railway simulation">
          <div className="space-y-2 text-sm">
            <Link to="/admin/visualization" className="flex items-center gap-2 p-2.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 font-medium">
              <Map className="w-4 h-4 text-blue-600" /> Launch Railway Visualization
            </Link>
            <Link to="/admin/simulation-history" className="flex items-center gap-2 p-2.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 font-medium">
              <CalendarClock className="w-4 h-4 text-amber-600" /> View Simulation History
            </Link>
          </div>
        </Card>

        <Card title="Infrastructure Management" subtitle="Stations, Routes, Trains, Trips">
          <div className="grid grid-cols-2 gap-2 text-sm">
            <Link to="/admin/stations" className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-center font-medium">Stations</Link>
            <Link to="/admin/routes" className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-center font-medium">Routes</Link>
            <Link to="/admin/trains" className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-center font-medium">Trains</Link>
            <Link to="/admin/trips" className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-center font-medium">Trips</Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
