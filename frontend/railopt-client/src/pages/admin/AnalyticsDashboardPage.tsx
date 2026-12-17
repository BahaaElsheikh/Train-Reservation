import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiFetch } from '../../services/apiClient';
import type { OperationalAnalyticsBundle } from '../../types/api';
import { Badge, Card, EmptyState, ErrorBanner, LoadingState, StatCard } from '../../components/ui/Primitives';

const PIE_COLORS = ['#10b981', '#ef4444', '#3b82f6', '#f59e0b', '#64748b'];

export function AnalyticsDashboardPage() {
  const [topN, setTopN] = useState(10);
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin-analytics-overview', topN],
    queryFn: () => apiFetch<OperationalAnalyticsBundle>(`/api/admin/analytics/overview?topN=${topN}`),
  });

  if (isLoading) return <LoadingState message="Aggregating operational railway analytics..." />;
  if (error || !data) return <ErrorBanner message={error instanceof Error ? error.message : 'Failed to load analytics.'} />;

  const { overview } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Operational Analytics Dashboard</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Real SQL Server telemetry answering train operations, demand, revenue, and segment-based occupancy questions.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500">Top N:</span>
          <select value={topN} onChange={(e) => setTopN(Number(e.target.value))} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5">
            <option value={5}>Top 5</option>
            <option value={10}>Top 10</option>
            <option value={15}>Top 15</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Avg Journey Duration" value={`${overview.averageJourneyDurationMinutes} min`} hint={`Across ${overview.totalTrips.toLocaleString()} trips`} />
        <StatCard label="Segment Seat Occupancy" value={`${overview.overallSeatOccupancyPercent}%`} hint="Reserved segment-seats / trip segment capacity" tone="emerald" />
        <StatCard label="Active / Cancelled Tickets" value={`${overview.activeTickets.toLocaleString()} / ${overview.cancelledTickets}`} hint={`${overview.confirmedBookings.toLocaleString()} confirmed bookings`} tone="blue" />
        <StatCard label="Confirmed Revenue" value={`${overview.confirmedRevenue.toLocaleString(undefined, { minimumFractionDigits: 2 })} EGP`} hint={`${overview.totalPassengers.toLocaleString()} registered passengers`} tone="amber" />
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <Card title="Booking Activity & Revenue Over Time" subtitle="Confirmed vs. cancelled bookings grouped by trip departure date" className="lg:col-span-2">
          {data.bookingsOverTime.length === 0 ? (
            <EmptyState title="No booking timeline data" />
          ) : (
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.bookingsOverTime}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="dateLabel" tick={{ fontSize: 11 }} />
                  <YAxis />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="confirmedCount" name="Confirmed Bookings" stroke="#2563eb" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="cancelledCount" name="Cancelled Bookings" stroke="#ef4444" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </Card>

        <Card title="Booking Status Proportions" subtitle="Confirmed vs. Cancelled ratio">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={data.bookingStatusBreakdown} dataKey="count" nameKey="status" innerRadius={55} outerRadius={85} paddingAngle={3}>
                  {data.bookingStatusBreakdown.map((_, idx) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card title="Most Frequently Used Routes (Traffic)" subtitle="Horizontal ranking by scheduled trip count & active tickets">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.topRoutesByTraffic} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis type="number" />
                <YAxis type="category" dataKey="routeCode" width={110} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="tripCount" name="Trips" fill="#2563eb" radius={[0, 4, 4, 0]} />
                <Bar dataKey="activeTickets" name="Active Tickets" fill="#10b981" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Trains Operating the Most Trips" subtitle="Fleet utilization across top trains">
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.topTrainsByTrips}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="trainNumber" tick={{ fontSize: 11 }} />
                <YAxis />
                <Tooltip />
                <Legend />
                <Bar dataKey="scheduledTrips" name="Scheduled Trips" fill="#6366f1" radius={[4, 4, 0, 0]} />
                <Bar dataKey="confirmedBookings" name="Confirmed Bookings" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card title="Highest-Demand Trips (Segment Occupancy)" subtitle="Denominator = TotalSeats × (Stops − 1) segments">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Trip / Train</th>
                  <th className="py-2 pr-3">Route</th>
                  <th className="py-2 pr-3">Occupancy</th>
                  <th className="py-2 text-right">Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.topOccupiedTrips.map((t) => (
                  <tr key={t.tripId}>
                    <td className="py-2 pr-3 font-mono font-semibold">#{t.tripId} · {t.trainNumber}</td>
                    <td className="py-2 pr-3">{t.routeCode}</td>
                    <td className="py-2 pr-3"><Badge variant="emerald">{t.segmentOccupancyPercent}%</Badge></td>
                    <td className="py-2 text-right font-mono">{t.revenue.toFixed(0)} EGP</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Trips with Most Available Capacity" subtitle="Lowest segment occupancy across active trips">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Trip / Train</th>
                  <th className="py-2 pr-3">Route</th>
                  <th className="py-2 pr-3">Seats</th>
                  <th className="py-2 text-right">Occupancy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.mostAvailableTrips.map((t) => (
                  <tr key={t.tripId}>
                    <td className="py-2 pr-3 font-mono font-semibold">#{t.tripId} · {t.trainNumber}</td>
                    <td className="py-2 pr-3">{t.routeCode}</td>
                    <td className="py-2 pr-3">{t.totalSeats}</td>
                    <td className="py-2 text-right"><Badge variant="blue">{t.segmentOccupancyPercent}%</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
