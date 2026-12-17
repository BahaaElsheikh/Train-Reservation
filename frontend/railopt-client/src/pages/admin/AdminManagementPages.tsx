import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { apiFetch } from '../../services/apiClient';
import type { RouteSummaryDto, StationDto, TrainSummaryDto, TripSummaryDto } from '../../types/api';
import { Badge, Card, EmptyState, ErrorBanner, LoadingState, SuccessBanner } from '../../components/ui/Primitives';

// ---------------- STATIONS ----------------
export function AdminStationsPage() {
  const qc = useQueryClient();
  const { data = [], isLoading, error } = useQuery({
    queryKey: ['admin-stations'],
    queryFn: () => apiFetch<StationDto[]>('/api/admin/stations'),
  });

  const [editing, setEditing] = useState<StationDto | null>(null);
  const [form, setForm] = useState({ name: '', code: '', city: '', latitude: '', longitude: '', isActive: true });
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const startEdit = (s: StationDto) => {
    setEditing(s);
    setForm({
      name: s.name,
      code: s.code,
      city: s.city,
      latitude: s.latitude != null ? String(s.latitude) : '',
      longitude: s.longitude != null ? String(s.longitude) : '',
      isActive: s.isActive,
    });
  };

  const resetForm = () => {
    setEditing(null);
    setForm({ name: '', code: '', city: '', latitude: '', longitude: '', isActive: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    const payload = {
      name: form.name,
      code: form.code,
      city: form.city,
      isActive: form.isActive,
      latitude: form.latitude.trim() === '' ? null : Number(form.latitude),
      longitude: form.longitude.trim() === '' ? null : Number(form.longitude),
    };
    try {
      if (editing) {
        await apiFetch(`/api/admin/stations/${editing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        setMsg(`Updated station ${payload.code}.`);
      } else {
        await apiFetch('/api/admin/stations', { method: 'POST', body: JSON.stringify(payload) });
        setMsg(`Created station ${payload.code}.`);
      }
      resetForm();
      await qc.invalidateQueries({ queryKey: ['admin-stations'] });
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Save failed.');
    }
  };

  const toggleStatus = async (id: number) => {
    await apiFetch(`/api/admin/stations/${id}/toggle`, { method: 'POST' });
    await qc.invalidateQueries({ queryKey: ['admin-stations'] });
  };

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorBanner message="Failed to load stations." />;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Stations &amp; Geographic Coordinates</h1>
      {msg && <SuccessBanner message={msg} />}
      {err && <ErrorBanner message={err} />}

      <Card title={editing ? `Edit Station: ${editing.code}` : 'Add New Station'} subtitle="WGS84 Latitude & Longitude are used by the Egypt Railway Map.">
        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium mb-1">Code</label>
            <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div className="lg:col-span-2">
            <label className="block text-xs font-medium mb-1">Station Name</label>
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">City</label>
            <input required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Latitude</label>
            <input type="number" step="0.0001" placeholder="30.0636" value={form.latitude} onChange={(e) => setForm({ ...form, latitude: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Longitude</label>
            <input type="number" step="0.0001" placeholder="31.2470" value={form.longitude} onChange={(e) => setForm({ ...form, longitude: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div className="lg:col-span-6 flex gap-2">
            <button type="submit" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700">
              <Plus className="w-4 h-4" /> {editing ? 'Save Changes' : 'Add Station'}
            </button>
            {editing && (
              <button type="button" onClick={resetForm} className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm">Cancel</button>
            )}
          </div>
        </form>
      </Card>

      <Card title={`All Stations (${data.length})`}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2 pr-4">Code</th>
                <th className="py-2 pr-4">Name</th>
                <th className="py-2 pr-4">City</th>
                <th className="py-2 pr-4">Coordinates (Lat, Lng)</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.map((s) => (
                <tr key={s.id}>
                  <td className="py-2.5 pr-4 font-mono font-semibold">{s.code}</td>
                  <td className="py-2.5 pr-4">{s.name}</td>
                  <td className="py-2.5 pr-4 text-slate-500">{s.city}</td>
                  <td className="py-2.5 pr-4 font-mono text-xs">
                    {s.latitude != null && s.longitude != null ? (
                      <span>{s.latitude.toFixed(4)}, {s.longitude.toFixed(4)}</span>
                    ) : (
                      <Badge variant="amber">Missing GPS</Badge>
                    )}
                  </td>
                  <td className="py-2.5 pr-4"><Badge variant={s.isActive ? 'emerald' : 'slate'}>{s.isActive ? 'Active' : 'Inactive'}</Badge></td>
                  <td className="py-2.5 text-right space-x-2">
                    <button type="button" onClick={() => startEdit(s)} className="text-xs text-blue-600 hover:underline">Edit</button>
                    <button type="button" onClick={() => toggleStatus(s.id)} className="text-xs text-amber-600 hover:underline">{s.isActive ? 'Deactivate' : 'Activate'}</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

// ---------------- ROUTES ----------------
export function AdminRoutesPage() {
  const { data: routes = [], isLoading } = useQuery({
    queryKey: ['admin-routes'],
    queryFn: () => apiFetch<RouteSummaryDto[]>('/api/admin/routes'),
  });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const { data: detail } = useQuery({
    queryKey: ['admin-route-detail', selectedId],
    queryFn: () =>
      apiFetch<{
        id: number;
        code: string;
        name: string;
        totalDistanceKm: number;
        stations: { sequence: number; stationCode: string; stationName: string; distanceFromPreviousKm: number; stopDurationMinutes: number }[];
      }>(`/api/admin/routes/${selectedId}`),
    enabled: selectedId != null,
  });

  if (isLoading) return <LoadingState />;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Routes &amp; Ordered Station Sequences</h1>
      <div className="grid lg:grid-cols-3 gap-6">
        <Card title={`Routes (${routes.length})`} className="lg:col-span-2">
          <div className="overflow-x-auto max-h-[600px]">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Code</th>
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Stops</th>
                  <th className="py-2 pr-3">Distance</th>
                  <th className="py-2 text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {routes.map((r) => (
                  <tr key={r.id} className={selectedId === r.id ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''}>
                    <td className="py-2.5 pr-3 font-mono text-xs font-semibold">{r.code}</td>
                    <td className="py-2.5 pr-3">{r.name}</td>
                    <td className="py-2.5 pr-3">{r.stationCount}</td>
                    <td className="py-2.5 pr-3">{r.totalDistanceKm.toFixed(1)} km</td>
                    <td className="py-2.5 text-right">
                      <button type="button" onClick={() => setSelectedId(r.id)} className="text-xs text-blue-600 hover:underline">View Stops</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title={detail ? `${detail.code} Stops` : 'Route Details'} subtitle={detail ? `Total: ${detail.totalDistanceKm.toFixed(1)} km` : 'Select a route to inspect its ordered stations'}>
          {!detail ? (
            <EmptyState title="No route selected" />
          ) : (
            <ol className="space-y-2 text-sm">
              {detail.stations.map((s) => (
                <li key={s.sequence} className="flex items-center justify-between p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                  <div>
                    <span className="font-mono text-xs text-slate-400 mr-2">#{s.sequence}</span>
                    <span className="font-medium">{s.stationName}</span>
                    <span className="text-xs text-slate-500 ml-1">({s.stationCode})</span>
                  </div>
                  <div className="text-xs text-slate-500">+{s.distanceFromPreviousKm} km · {s.stopDurationMinutes}m</div>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}

// ---------------- TRAINS & SEATS ----------------
export function AdminTrainsPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [selectedTrainId, setSelectedTrainId] = useState<number | null>(null);
  const [newTrain, setNewTrain] = useState({ trainNumber: '', name: '', initialCarriages: 2, carriageCapacity: 60 });
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-trains', search],
    queryFn: () => apiFetch<{ total: number; items: TrainSummaryDto[] }>(`/api/admin/trains?pageSize=50&search=${encodeURIComponent(search)}`),
  });

  const { data: layout, refetch: refetchLayout } = useQuery({
    queryKey: ['admin-train-layout', selectedTrainId],
    queryFn: () =>
      apiFetch<{
        id: number;
        trainNumber: string;
        name: string;
        carriages: { id: number; carriageNumber: number; capacity: number; seats: { id: number; seatNumber: number; rowNumber: number; columnNumber: number }[] }[];
      }>(`/api/admin/trains/${selectedTrainId}`),
    enabled: selectedTrainId != null,
  });

  const createTrain = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setMsg(null);
    try {
      await apiFetch('/api/admin/trains', { method: 'POST', body: JSON.stringify({ ...newTrain, isActive: true }) });
      setNewTrain({ trainNumber: '', name: '', initialCarriages: 2, carriageCapacity: 60 });
      setMsg('Train created with global sequential seat numbering.');
      await qc.invalidateQueries({ queryKey: ['admin-trains'] });
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to create train.');
    }
  };

  const addCarriage = async () => {
    if (!selectedTrainId) return;
    await apiFetch(`/api/admin/trains/${selectedTrainId}/carriages`, { method: 'POST', body: JSON.stringify({ capacity: 60 }) });
    await refetchLayout();
    await qc.invalidateQueries({ queryKey: ['admin-trains'] });
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Trains, Carriages &amp; Global Seat Numbering</h1>
      {msg && <SuccessBanner message={msg} />}
      {err && <ErrorBanner message={err} />}

      <Card title="Add Train">
        <form onSubmit={createTrain} className="grid sm:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium mb-1">Train #</label>
            <input required placeholder="EG-9901" value={newTrain.trainNumber} onChange={(e) => setNewTrain({ ...newTrain, trainNumber: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium mb-1">Name</label>
            <input required placeholder="Nile Express" value={newTrain.name} onChange={(e) => setNewTrain({ ...newTrain, name: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Carriages × Seats</label>
            <div className="flex gap-1.5">
              <input type="number" min={1} max={20} value={newTrain.initialCarriages} onChange={(e) => setNewTrain({ ...newTrain, initialCarriages: Number(e.target.value) })} className="w-1/2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-sm" />
              <input type="number" min={4} max={120} value={newTrain.carriageCapacity} onChange={(e) => setNewTrain({ ...newTrain, carriageCapacity: Number(e.target.value) })} className="w-1/2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-2 text-sm" />
            </div>
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700">Create Train</button>
        </form>
      </Card>

      <div className="grid lg:grid-cols-2 gap-6">
        <Card
          title={`Fleet (${data?.total ?? 0})`}
          actions={
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search trains..." className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
            </div>
          }
        >
          {isLoading ? (
            <LoadingState />
          ) : (
            <div className="overflow-x-auto max-h-[500px]">
              <table className="w-full text-sm text-left">
                <thead className="text-xs uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-3">Train #</th>
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Carriages</th>
                    <th className="py-2 pr-3">Seats</th>
                    <th className="py-2 text-right">Layout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(data?.items ?? []).map((t) => (
                    <tr key={t.id} className={selectedTrainId === t.id ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''}>
                      <td className="py-2.5 pr-3 font-mono font-semibold">{t.trainNumber}</td>
                      <td className="py-2.5 pr-3">{t.name}</td>
                      <td className="py-2.5 pr-3">{t.carriageCount}</td>
                      <td className="py-2.5 pr-3">{t.totalSeats}</td>
                      <td className="py-2.5 text-right">
                        <button type="button" onClick={() => setSelectedTrainId(t.id)} className="text-xs text-blue-600 hover:underline">Inspect</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card
          title={layout ? `${layout.trainNumber} Physical Layout` : 'Carriage & Seat Inspector'}
          actions={layout && <button type="button" onClick={addCarriage} className="px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium">+ Add Carriage (60)</button>}
        >
          {!layout ? (
            <EmptyState title="Select a train" description="Inspect global sequential seat numbering across carriages." />
          ) : (
            <div className="space-y-4 max-h-[500px] overflow-y-auto">
              {layout.carriages.map((c) => (
                <div key={c.id} className="rounded-lg border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-xs font-semibold mb-2">
                    Carriage {c.carriageNumber} (Seats #{c.seats[0]?.seatNumber}–#{c.seats[c.seats.length - 1]?.seatNumber})
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {c.seats.map((s) => (
                      <span key={s.id} title={`Row ${s.rowNumber}, Col ${s.columnNumber}`} className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px]">
                        #{s.seatNumber}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

// ---------------- TRIPS & SCHEDULES ----------------
export function AdminTripsPage() {
  const [search, setSearch] = useState('');
  const [selectedTripId, setSelectedTripId] = useState<number | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-trips', search],
    queryFn: () => apiFetch<{ total: number; items: TripSummaryDto[] }>(`/api/admin/trips?pageSize=50&search=${encodeURIComponent(search)}`),
  });

  const { data: detail } = useQuery({
    queryKey: ['admin-trip-detail', selectedTripId],
    queryFn: () =>
      apiFetch<{
        id: number;
        trainNumber: string;
        routeName: string;
        baseSpeedKmh: number;
        schedules: { sequence: number; stationCode: string; stationName: string; arrivalDateTime: string; departureDateTime: string | null; cumulativeDistanceKm: number }[];
      }>(`/api/admin/trips/${selectedTripId}`),
    enabled: selectedTripId != null,
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Train Trips &amp; Calculated Schedules</h1>
      <div className="grid lg:grid-cols-3 gap-6">
        <Card
          title={`Scheduled Trips (${data?.total ?? 0})`}
          className="lg:col-span-2"
          actions={
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter by train or route..." className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
          }
        >
          {isLoading ? (
            <LoadingState />
          ) : (
            <div className="overflow-x-auto max-h-[560px]">
              <table className="w-full text-sm text-left">
                <thead className="text-xs uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-3">Train</th>
                    <th className="py-2 pr-3">Route</th>
                    <th className="py-2 pr-3">Departure</th>
                    <th className="py-2 pr-3">Speed</th>
                    <th className="py-2 pr-3">Bookings</th>
                    <th className="py-2 text-right">Schedule</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(data?.items ?? []).map((t) => (
                    <tr key={t.id} className={selectedTripId === t.id ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''}>
                      <td className="py-2.5 pr-3 font-mono font-semibold">{t.trainNumber}</td>
                      <td className="py-2.5 pr-3">{t.routeCode}</td>
                      <td className="py-2.5 pr-3 text-xs">{new Date(t.departureDateTime).toLocaleString()}</td>
                      <td className="py-2.5 pr-3">{t.baseSpeedKmh} km/h</td>
                      <td className="py-2.5 pr-3"><Badge variant="blue">{t.confirmedBookingCount}</Badge></td>
                      <td className="py-2.5 text-right">
                        <button type="button" onClick={() => setSelectedTripId(t.id)} className="text-xs text-blue-600 hover:underline">View</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title={detail ? `Trip #${detail.id} Schedule` : 'Schedule Inspector'} subtitle={detail ? `${detail.trainNumber} · ${detail.baseSpeedKmh} km/h` : 'Select a trip'}>
          {!detail ? (
            <EmptyState title="No trip selected" />
          ) : (
            <div className="space-y-2 text-xs">
              {detail.schedules.map((s) => (
                <div key={s.sequence} className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 flex justify-between">
                  <div>
                    <div className="font-semibold">#{s.sequence} {s.stationName} ({s.stationCode})</div>
                    <div className="text-slate-500">{s.cumulativeDistanceKm} km</div>
                  </div>
                  <div className="text-right font-mono">
                    <div>Arr {new Date(s.arrivalDateTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                    <div className="text-slate-500">Dep {s.departureDateTime ? new Date(s.departureDateTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Final'}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

// ---------------- OPERATIONS: BOOKINGS, TICKETS, CUSTOMERS ----------------
export function AdminOperationsTablePage({ entity }: { entity: 'bookings' | 'tickets' | 'customers' }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: [`admin-${entity}`, page, search],
    queryFn: () =>
      apiFetch<{ total: number; page: number; pageSize: number; items: Record<string, unknown>[] }>(
        `/api/admin/${entity}?page=${page}&pageSize=30&search=${encodeURIComponent(search)}`
      ),
  });

  const titles = {
    bookings: 'Booking Oversight',
    tickets: 'Issued Tickets Directory',
    customers: 'Customers / Passengers Directory',
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{titles[entity]}</h1>
      <Card
        title={`Records (${data?.total?.toLocaleString() ?? 0})`}
        actions={
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={`Search ${entity}...`}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          />
        }
      >
        {isLoading ? (
          <LoadingState />
        ) : !data?.items?.length ? (
          <EmptyState title={`No ${entity} found`} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    {Object.keys(data.items[0]).filter((k) => k !== 'id').map((col) => (
                      <th key={col} className="py-2 pr-4">{col}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.items.map((row, idx) => (
                    <tr key={String(row.id ?? idx)}>
                      {Object.entries(row).filter(([k]) => k !== 'id').map(([k, v]) => (
                        <td key={k} className="py-2 pr-4 text-xs">{String(v ?? '—')}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex items-center justify-between text-xs text-slate-500">
              <span>Page {page} of {Math.max(1, Math.ceil((data.total || 0) / 30))}</span>
              <div className="space-x-2">
                <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40">Previous</button>
                <button type="button" disabled={page * 30 >= (data.total || 0)} onClick={() => setPage((p) => p + 1)} className="px-3 py-1 rounded border border-slate-300 dark:border-slate-700 disabled:opacity-40">Next</button>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
