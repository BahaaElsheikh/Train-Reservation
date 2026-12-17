import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../services/apiClient';
import type { StationDto, TripSearchResult } from '../../types/api';
import { Badge, Card, EmptyState, ErrorBanner, LoadingState } from '../../components/ui/Primitives';

interface SearchApiResponse {
  results: TripSearchResult[];
  algorithmName: string;
  criterion: string;
  sortElapsedMs: number;
  count: number;
}

const POPULAR_CORRIDORS = [
  { fromCode: 'CAI', toCode: 'ALX', label: 'Cairo → Alexandria', desc: 'Delta Express Corridor · 208 km', icon: 'fa-water' },
  { fromCode: 'CAI', toCode: 'LXR', label: 'Cairo → Luxor', desc: 'Nile Valley Heritage Line · 685 km', icon: 'fa-landmark' },
  { fromCode: 'CAI', toCode: 'ASW', label: 'Cairo → Aswan', desc: 'Upper Egypt Sleeper & Express · 900 km', icon: 'fa-sun' },
];

export function HomeSearchPage() {
  const navigate = useNavigate();
  const { data: stations = [] } = useQuery({
    queryKey: ['public-stations'],
    queryFn: () => apiFetch<StationDto[]>('/api/stations'),
  });

  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const [sourceStationId, setSourceStationId] = useState<number>(0);
  const [destinationStationId, setDestinationStationId] = useState<number>(0);
  const [travelDate, setTravelDate] = useState<string>(tomorrow);
  const [seatCount, setSeatCount] = useState<number>(1);
  const [sortAlgorithm, setSortAlgorithm] = useState<'MergeSort' | 'RandomizedQuickSort'>('MergeSort');
  const [sortCriterion, setSortCriterion] = useState('EarliestDeparture');

  const [searchResponse, setSearchResponse] = useState<SearchApiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (stations.length >= 2 && sourceStationId === 0) {
      const cai = stations.find((s) => s.code === 'CAI') ?? stations[0];
      const alx = stations.find((s) => s.code === 'ALX') ?? stations[1];
      setSourceStationId(cai.id);
      setDestinationStationId(alx.id);
    }
  }, [stations, sourceStationId]);

  const applyQuickCorridor = (fromCode: string, toCode: string) => {
    const src = stations.find((s) => s.code === fromCode);
    const dst = stations.find((s) => s.code === toCode);
    if (src && dst) {
      setSourceStationId(src.id);
      setDestinationStationId(dst.id);
    }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const params = new URLSearchParams({
        sourceStationId: String(sourceStationId),
        destinationStationId: String(destinationStationId),
        travelDate,
        seatCount: String(seatCount),
        sortAlgorithm,
        sortCriterion,
      });
      const data = await apiFetch<SearchApiResponse>(`/api/trips/search?${params.toString()}`);
      setSearchResponse(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Cinematic Railway Hero Banner */}
      <section className="relative rounded-3xl overflow-hidden shadow-xl border border-slate-200 dark:border-slate-800">
        <div
          className="absolute inset-0 bg-cover bg-center"
          style={{ backgroundImage: `url('/images/hero-egypt-train.jpg')` }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/75 to-slate-900/55" />

        <div className="relative z-10 p-6 sm:p-10 lg:p-12 space-y-6">
          <div className="max-w-2xl space-y-3">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-xs font-semibold tracking-wide">
              <i className="fa-solid fa-train-subway" />
              EGYPT NATIONAL RAIL NETWORK · 52 STATIONS · 100 CORRIDORS
            </span>
            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight text-white leading-tight">
              Travel Across Egypt with Precision &amp; Speed
            </h1>
            <p className="text-sm sm:text-base text-slate-200">
              Segment-based seat reservation, atomic SQL Server booking protection, and real-time comparison of Merge Sort vs. Randomized QuickSort.
            </p>
          </div>

          {/* Glassmorphic Search Form */}
          <form
            onSubmit={handleSearch}
            className="rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-5 shadow-2xl border border-white/20 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                <i className="fa-solid fa-location-dot text-emerald-600 mr-1" /> From Station
              </label>
              <select value={sourceStationId} onChange={(e) => setSourceStationId(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                {stations.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                <i className="fa-solid fa-flag-checkered text-rose-600 mr-1" /> To Station
              </label>
              <select value={destinationStationId} onChange={(e) => setDestinationStationId(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                {stations.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                <i className="fa-regular fa-calendar text-blue-600 mr-1" /> Travel Date
              </label>
              <input type="date" value={travelDate} onChange={(e) => setTravelDate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                <i className="fa-solid fa-user-group text-amber-600 mr-1" /> Passengers
              </label>
              <input type="number" min={1} max={20} value={seatCount} onChange={(e) => setSeatCount(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                <i className="fa-solid fa-microchip text-indigo-600 mr-1" /> Algorithm
              </label>
              <select value={sortAlgorithm} onChange={(e) => setSortAlgorithm(e.target.value as 'MergeSort' | 'RandomizedQuickSort')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="MergeSort">Merge Sort</option>
                <option value="RandomizedQuickSort">Randomized QuickSort</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                <i className="fa-solid fa-arrow-down-short-wide text-blue-600 mr-1" /> Sort By
              </label>
              <select value={sortCriterion} onChange={(e) => setSortCriterion(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
                <option value="EarliestDeparture">Earliest Departure</option>
                <option value="EarliestArrival">Earliest Arrival</option>
                <option value="ShortestDuration">Shortest Duration</option>
                <option value="LowestPrice">Lowest Price</option>
                <option value="MostAvailableSeats">Most Available Seats</option>
              </select>
            </div>

            <div className="sm:col-span-2 lg:col-span-6 flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-medium">Quick Corridors:</span>
                {POPULAR_CORRIDORS.map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    onClick={() => applyQuickCorridor(c.fromCode, c.toCode)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <i className={`fa-solid ${c.icon} text-blue-600`} /> {c.label}
                  </button>
                ))}
              </div>
              <button type="submit" disabled={loading} className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 shadow-md disabled:opacity-60">
                <i className="fa-solid fa-magnifying-glass" />
                {loading ? 'Searching...' : 'Search Trains'}
              </button>
            </div>
          </form>
        </div>
      </section>

      {error && <ErrorBanner message={error} />}
      {loading && <LoadingState message="Searching trips and running backend sorting algorithm..." />}

      {/* Search Results */}
      {searchResponse && !loading && (
        <Card
          title={`Available Trips (${searchResponse.count})`}
          subtitle={`Sorted by backend ${searchResponse.algorithmName} (${searchResponse.criterion}) in ${searchResponse.sortElapsedMs} ms`}
        >
          {searchResponse.results.length === 0 ? (
            <EmptyState
              title="No matching trips found"
              description="Try another date or station pair. Only trips traveling in the requested forward direction with sufficient segment capacity are returned."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-xs uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2.5 pr-4">Train</th>
                    <th className="py-2.5 pr-4">Journey</th>
                    <th className="py-2.5 pr-4">Departure / Arrival</th>
                    <th className="py-2.5 pr-4">Duration &amp; Distance</th>
                    <th className="py-2.5 pr-4">Price / Seat</th>
                    <th className="py-2.5 pr-4">Available</th>
                    <th className="py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {searchResponse.results.map((trip) => {
                    const hrs = Math.floor(trip.durationMinutes / 60);
                    const mins = Math.round(trip.durationMinutes % 60);
                    return (
                      <tr key={trip.trainTripId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-3 pr-4">
                          <div className="font-semibold flex items-center gap-1.5">
                            <i className="fa-solid fa-train text-blue-600" /> {trip.trainNumber}
                          </div>
                          <div className="text-xs text-slate-500">{trip.trainName}</div>
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-1.5 font-medium">
                            <span>{trip.sourceStationName}</span>
                            <i className="fa-solid fa-arrow-right-long text-slate-400 text-xs" />
                            <span>{trip.destinationStationName}</span>
                          </div>
                          <div className="text-xs text-slate-500">{trip.routeCode}</div>
                        </td>
                        <td className="py-3 pr-4">
                          <div>{new Date(trip.departureTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
                          <div className="text-xs text-slate-500">
                            Arr {new Date(trip.arrivalTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-xs">
                          <div className="flex items-center gap-1.5"><i className="fa-regular fa-clock text-slate-400" /> {hrs}h {mins}m</div>
                          <div className="text-slate-500">{trip.journeyDistanceKm.toFixed(1)} km</div>
                        </td>
                        <td className="py-3 pr-4 font-bold">{trip.ticketPrice.toFixed(2)} EGP</td>
                        <td className="py-3 pr-4"><Badge variant="emerald">{trip.availableSeats} seats</Badge></td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              navigate(
                                `/book/${trip.trainTripId}?sourceStationId=${trip.sourceStationId}&destinationStationId=${trip.destinationStationId}&seatCount=${seatCount}`
                              )
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
                          >
                            <i className="fa-solid fa-ticket" /> Select &amp; Book
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Visual Feature Showcase & Station Imagery */}
      <section className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 shadow-sm min-h-[240px] flex items-end">
          <div
            className="absolute inset-0 bg-cover bg-center"
            style={{ backgroundImage: `url('/images/station-express.jpg')` }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent" />
          <div className="relative z-10 p-6 text-white space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-300 uppercase tracking-wider">
              <i className="fa-solid fa-route" /> Smart Segment-Based Allocation
            </div>
            <h2 className="text-xl sm:text-2xl font-bold">Automatic First-K Seating &amp; Individual Printable Tickets</h2>
            <p className="text-xs sm:text-sm text-slate-200 max-w-xl">
              Every passenger seat is allocated atomically with SQL Server lock protection, physical carriage row/column mapping, and non-overlapping segment reuse.
            </p>
          </div>
        </div>

        <div className="grid grid-rows-3 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center gap-3.5 shadow-xs">
            <div className="w-11 h-11 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center text-lg shrink-0">
              <i className="fa-solid fa-bolt" />
            </div>
            <div>
              <div className="font-semibold text-sm">Real-Time Academic Sorting</div>
              <div className="text-xs text-slate-500">Compare Merge Sort vs. Randomized QuickSort on live trips.</div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center gap-3.5 shadow-xs">
            <div className="w-11 h-11 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center text-lg shrink-0">
              <i className="fa-solid fa-shield-halved" />
            </div>
            <div>
              <div className="font-semibold text-sm">Zero Double-Booking Guarantee</div>
              <div className="text-xs text-slate-500">Protected by SQL Server transactions &amp; sp_getapplock.</div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex items-center gap-3.5 shadow-xs">
            <div className="w-11 h-11 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center text-lg shrink-0">
              <i className="fa-solid fa-chair" />
            </div>
            <div>
              <div className="font-semibold text-sm">Flexible Seat Modification</div>
              <div className="text-xs text-slate-500">Increase, decrease, or cancel bookings before departure.</div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
