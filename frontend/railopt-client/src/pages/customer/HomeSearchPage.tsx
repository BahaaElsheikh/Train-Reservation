import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Clock, Search, Ticket } from 'lucide-react';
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
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xs">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
          Egypt Railway Search &amp; Booking
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Search segment-based seat availability and compare custom Merge Sort vs. Randomized QuickSort on live trips.
        </p>

        <form onSubmit={handleSearch} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 mt-5">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">From Station</label>
            <select value={sourceStationId} onChange={(e) => setSourceStationId(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              {stations.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">To Station</label>
            <select value={destinationStationId} onChange={(e) => setDestinationStationId(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              {stations.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Travel Date</label>
            <input type="date" value={travelDate} onChange={(e) => setTravelDate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Passengers</label>
            <input type="number" min={1} max={20} value={seatCount} onChange={(e) => setSeatCount(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Sorting Algorithm</label>
            <select value={sortAlgorithm} onChange={(e) => setSortAlgorithm(e.target.value as 'MergeSort' | 'RandomizedQuickSort')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value="MergeSort">Merge Sort</option>
              <option value="RandomizedQuickSort">Randomized QuickSort</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Sort Criterion</label>
            <select value={sortCriterion} onChange={(e) => setSortCriterion(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value="EarliestDeparture">Earliest Departure</option>
              <option value="EarliestArrival">Earliest Arrival</option>
              <option value="ShortestDuration">Shortest Duration</option>
              <option value="LowestPrice">Lowest Price</option>
              <option value="MostAvailableSeats">Most Available Seats</option>
            </select>
          </div>

          <div className="sm:col-span-2 lg:col-span-6 flex justify-end">
            <button type="submit" disabled={loading} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-60">
              <Search className="w-4 h-4" />
              {loading ? 'Searching...' : 'Search Trips'}
            </button>
          </div>
        </form>
      </div>

      {error && <ErrorBanner message={error} />}
      {loading && <LoadingState message="Searching trips and running backend sorting algorithm..." />}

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
                          <div className="font-semibold">{trip.trainNumber}</div>
                          <div className="text-xs text-slate-500">{trip.trainName}</div>
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-1.5 font-medium">
                            <span>{trip.sourceStationName}</span>
                            <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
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
                          <div className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {hrs}h {mins}m</div>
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
                            <Ticket className="w-3.5 h-3.5" />
                            Select &amp; Book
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
    </div>
  );
}
