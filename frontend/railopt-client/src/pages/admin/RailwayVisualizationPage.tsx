import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import L from 'leaflet';
import { motion } from 'framer-motion';
import { apiFetch } from '../../services/apiClient';
import type {
  MapRoute,
  MapStation,
  SimulationInitResult,
  TripSimulationTimeline,
} from '../../types/api';
import { Badge, Card, EmptyState, ErrorBanner, LoadingState } from '../../components/ui/Primitives';

const STAGE_LABELS: Record<number, string> = {
  1: 'Stage 1 — Egypt Railway Map',
  2: 'Stage 2 — Source & Destination Selected',
  3: 'Stage 3 — Valid Routes Highlighted',
  4: 'Stage 4 — Corridor Focus & Zoom',
  5: 'Stage 5 — Eligible Trains on Map',
  6: 'Stage 6 — Eligible Trips Discovered',
  7: 'Stage 7 — Backend Sorting Animation',
  8: 'Stage 8 — Train Movement Simulation',
  9: 'Stage 9 — Synchronized Seat Occupancy',
};

export interface SimulationHistoryEntry {
  id: string;
  timestamp: string;
  source: string;
  destination: string;
  travelDate: string;
  algorithm: string;
  criterion: string;
  matchingRoutes: number;
  eligibleTrips: number;
  sortElapsedMs: number;
}

const HISTORY_KEY = 'railopt-simulation-history';

function saveSimulationHistory(entry: SimulationHistoryEntry) {
  try {
    const existing: SimulationHistoryEntry[] = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    localStorage.setItem(HISTORY_KEY, JSON.stringify([entry, ...existing].slice(0, 50)));
  } catch {
    // ignore storage errors
  }
}

function createTrainDivIcon(trainNumber: string) {
  return L.divIcon({
    className: 'railopt-train-marker',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:34px;height:34px;border-radius:9999px;background:#f59e0b;border:3px solid #ffffff;box-shadow:0 0 0 4px rgba(245,158,11,0.35),0 4px 12px rgba(0,0,0,0.4);color:#0f172a;font-size:15px;">
      <i class="fa-solid fa-train"></i>
    </div>`,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
}

export function RailwayVisualizationPage() {
  const { data: stations = [], isLoading: stLoading } = useQuery({
    queryKey: ['viz-stations'],
    queryFn: () => apiFetch<MapStation[]>('/api/visualization/stations'),
  });
  const { data: routes = [], isLoading: rtLoading } = useQuery({
    queryKey: ['viz-routes'],
    queryFn: () => apiFetch<MapRoute[]>('/api/visualization/routes?maxRoutes=100'),
  });

  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const [sourceId, setSourceId] = useState<number>(0);
  const [destId, setDestId] = useState<number>(0);
  const [travelDate, setTravelDate] = useState<string>(tomorrow);
  const [seatCount, setSeatCount] = useState<number>(2);
  const [sortAlgorithm, setSortAlgorithm] = useState<'MergeSort' | 'RandomizedQuickSort'>('MergeSort');
  const [sortCriterion, setSortCriterion] = useState<string>('LowestPrice');
  const [speed, setSpeed] = useState<number>(1);
  const [followTrain, setFollowTrain] = useState<boolean>(true);

  const [stage, setStage] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [simInit, setSimInit] = useState<SimulationInitResult | null>(null);
  const [sortEventIndex, setSortEventIndex] = useState<number>(0);
  const [selectedTripId, setSelectedTripId] = useState<number | null>(null);
  const [timeline, setTimeline] = useState<TripSimulationTimeline | null>(null);
  const [trainProgress, setTrainProgress] = useState<number>(0);
  const [loadingSim, setLoadingSim] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const routesLayerRef = useRef<L.LayerGroup | null>(null);
  const stationsLayerRef = useRef<L.LayerGroup | null>(null);
  const trainLayerRef = useRef<L.LayerGroup | null>(null);
  const trainMarkerRef = useRef<L.Marker | null>(null);
  const focusedCorridorKeyRef = useRef<string | null>(null);
  const zoomedToTrainRef = useRef<boolean>(false);

  const mappableStations = useMemo(() => stations.filter((s) => s.hasCoordinates), [stations]);

  useEffect(() => {
    if (mappableStations.length >= 2 && sourceId === 0) {
      const cai = mappableStations.find((s) => s.code === 'CAI') ?? mappableStations[0];
      const alx = mappableStations.find((s) => s.code === 'ALX') ?? mappableStations[1];
      setSourceId(cai.id);
      setDestId(alx.id);
    }
  }, [mappableStations, sourceId]);

  // 1. Initialize Leaflet Map once with smooth zoom & fixed geographic projection
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;
    const map = L.map(mapContainerRef.current, {
      center: [27.8, 30.8],
      zoom: 6,
      minZoom: 5,
      maxZoom: 16,
      zoomSnap: 0.5,
      scrollWheelZoom: true,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors | Verified station coordinates',
      maxZoom: 18,
    }).addTo(map);

    routesLayerRef.current = L.layerGroup().addTo(map);
    stationsLayerRef.current = L.layerGroup().addTo(map);
    trainLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    // Pause auto-follow if the user manually drags the map
    map.on('dragstart', () => setFollowTrain(false));

    return () => {
      map.remove();
      mapRef.current = null;
      routesLayerRef.current = null;
      stationsLayerRef.current = null;
      trainLayerRef.current = null;
      trainMarkerRef.current = null;
    };
  }, [stLoading, rtLoading]);

  // 2. Render static/highlighted routes & stations ONLY when topology or stage changes (NEVER on trainProgress!)
  useEffect(() => {
    const map = mapRef.current;
    const routesLayer = routesLayerRef.current;
    const stationsLayer = stationsLayerRef.current;
    if (!map || !routesLayer || !stationsLayer) return;

    routesLayer.clearLayers();
    stationsLayer.clearLayers();

    const matchingSet = new Set(simInit?.matchingRouteIds ?? []);

    routes.forEach((route) => {
      const coords = route.stops
        .filter((s) => s.latitude != null && s.longitude != null)
        .map((s) => [s.latitude!, s.longitude!] as [number, number]);
      if (coords.length < 2) return;

      const isMatch = matchingSet.has(route.id);
      const isSelectedTripRoute = timeline && route.id === timeline.routeId && stage >= 8;
      const highlightActive = stage >= 3 && simInit != null;

      L.polyline(coords, {
        color: isSelectedTripRoute
          ? '#f59e0b'
          : highlightActive
          ? isMatch
            ? '#2563eb'
            : '#94a3b8'
          : '#64748b',
        weight: isSelectedTripRoute ? 5 : highlightActive ? (isMatch ? 4 : 1.5) : 2,
        opacity: isSelectedTripRoute ? 0.95 : highlightActive ? (isMatch ? 0.85 : 0.22) : 0.45,
        dashArray: highlightActive && !isMatch ? '4 6' : undefined,
      })
        .bindTooltip(`${route.code}: ${route.name} (${route.totalDistanceKm} km — schematic segment)`)
        .addTo(routesLayer);
    });

    mappableStations.forEach((st) => {
      const isSource = stage >= 2 && st.id === sourceId;
      const isDest = stage >= 2 && st.id === destId;

      const color = isSource ? '#059669' : isDest ? '#dc2626' : '#1e293b';
      const radius = isSource || isDest ? 9 : 5;

      const marker = L.circleMarker([st.latitude!, st.longitude!], {
        radius,
        color: '#ffffff',
        weight: 2,
        fillColor: color,
        fillOpacity: 0.95,
      }).addTo(stationsLayer);

      const roleTag = isSource ? ' [SOURCE]' : isDest ? ' [DESTINATION]' : '';
      marker.bindTooltip(`${st.name} (${st.code})${roleTag}`, {
        permanent: isSource || isDest,
        direction: 'top',
      });
    });

    // Stage 4: One-shot smooth focus on the selected corridor (never overrides subsequent manual zoom!)
    if (stage >= 4 && simInit?.sourceStation.latitude && simInit?.destinationStation.latitude) {
      const corridorKey = `${simInit.sourceStation.id}-${simInit.destinationStation.id}`;
      if (focusedCorridorKeyRef.current !== corridorKey) {
        focusedCorridorKeyRef.current = corridorKey;
        const bounds = L.latLngBounds(
          [simInit.sourceStation.latitude, simInit.sourceStation.longitude!],
          [simInit.destinationStation.latitude, simInit.destinationStation.longitude!]
        );
        map.flyToBounds(bounds.pad(0.25), { duration: 0.8, maxZoom: 9.5 });
      }
    }
  }, [routes, mappableStations, sourceId, destId, stage, simInit, timeline]);

  // Compute current moving train coordinates
  const currentTrainCoords = useMemo<[number, number] | null>(() => {
    if (stage < 8 || !timeline || timeline.stops.length < 2) return null;
    const validStops = timeline.stops.filter((s) => s.latitude != null && s.longitude != null);
    if (validStops.length < 2) return null;
    const scaled = trainProgress * (validStops.length - 1);
    const idx = Math.min(validStops.length - 2, Math.floor(scaled));
    const frac = scaled - idx;
    const a = validStops[idx];
    const b = validStops[idx + 1];
    return [a.latitude! + (b.latitude! - a.latitude!) * frac, a.longitude! + (b.longitude! - a.longitude!) * frac];
  }, [stage, timeline, trainProgress]);

  // 3. Smoothly update ONLY the moving train marker & optionally follow/zoom without touching route lines!
  useEffect(() => {
    const map = mapRef.current;
    const trainLayer = trainLayerRef.current;
    if (!map || !trainLayer) return;

    if (!currentTrainCoords || !timeline) {
      trainLayer.clearLayers();
      trainMarkerRef.current = null;
      zoomedToTrainRef.current = false;
      return;
    }

    const [lat, lng] = currentTrainCoords;

    if (!trainMarkerRef.current) {
      const marker = L.marker([lat, lng], {
        icon: createTrainDivIcon(timeline.trainNumber),
        zIndexOffset: 1000,
      })
        .bindTooltip(`Train ${timeline.trainNumber} (${Math.round(trainProgress * 100)}%)`, {
          permanent: true,
          direction: 'right',
          offset: [16, 0],
        })
        .addTo(trainLayer);
      trainMarkerRef.current = marker;
    } else {
      trainMarkerRef.current.setLatLng([lat, lng]);
      trainMarkerRef.current.setTooltipContent(`Train ${timeline.trainNumber} (${Math.round(trainProgress * 100)}%)`);
    }

    // Initial zoom-in on the moving train when entering Stage 8, then smoothly pan at user's chosen zoom level!
    if (followTrain) {
      if (!zoomedToTrainRef.current) {
        zoomedToTrainRef.current = true;
        map.flyTo([lat, lng], Math.max(map.getZoom(), 9.5), { duration: 0.7 });
      } else {
        map.panTo([lat, lng], { animate: true, duration: 0.25, noMoveStart: true });
      }
    }
  }, [currentTrainCoords, timeline, trainProgress, followTrain]);

  const zoomToMovingTrain = () => {
    if (!mapRef.current || !currentTrainCoords) return;
    setFollowTrain(true);
    mapRef.current.flyTo(currentTrainCoords, Math.max(mapRef.current.getZoom(), 11), { duration: 0.6 });
  };

  // Deterministic animation clock
  useEffect(() => {
    if (!isPlaying) return;
    const intervalMs = Math.max(120, Math.round(700 / speed));
    const timer = window.setInterval(() => {
      if (stage < 7) {
        setStage((s) => Math.min(9, s + 1));
      } else if (stage === 7 && simInit) {
        if (sortEventIndex < simInit.sortEvents.length - 1) {
          setSortEventIndex((i) => i + 1);
        } else {
          setStage(8);
        }
      } else if (stage >= 8 && timeline) {
        setTrainProgress((p) => {
          const next = p + 0.03 * speed;
          if (next >= 1) {
            setIsPlaying(false);
            setStage(9);
            return 1;
          }
          return next;
        });
      }
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, speed, stage, simInit, sortEventIndex, timeline]);

  const initializeSimulation = async () => {
    setError(null);
    setLoadingSim(true);
    setIsPlaying(false);
    focusedCorridorKeyRef.current = null;
    zoomedToTrainRef.current = false;
    setFollowTrain(true);
    try {
      const res = await apiFetch<SimulationInitResult>('/api/visualization/simulation/initialize', {
        method: 'POST',
        body: JSON.stringify({
          sourceStationId: sourceId,
          destinationStationId: destId,
          travelDate,
          seatCount,
          sortAlgorithm,
          sortCriterion,
        }),
      });
      setSimInit(res);
      setSortEventIndex(0);
      setTrainProgress(0);
      setStage(2);

      saveSimulationHistory({
        id: crypto.randomUUID?.() ?? String(Date.now()),
        timestamp: new Date().toISOString(),
        source: `${res.sourceStation.name} (${res.sourceStation.code})`,
        destination: `${res.destinationStation.name} (${res.destinationStation.code})`,
        travelDate,
        algorithm: res.algorithmName,
        criterion: res.criterionName,
        matchingRoutes: res.matchingRouteIds.length,
        eligibleTrips: res.sortedTrips.length,
        sortElapsedMs: res.backendSortElapsedMs,
      });

      if (res.sortedTrips.length > 0) {
        const firstId = res.sortedTrips[0].trainTripId;
        setSelectedTripId(firstId);
        const tl = await apiFetch<TripSimulationTimeline>(`/api/visualization/simulation/trip/${firstId}`);
        setTimeline(tl);
      } else {
        setSelectedTripId(null);
        setTimeline(null);
      }
      setIsPlaying(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Simulation initialization failed.');
    } finally {
      setLoadingSim(false);
    }
  };

  const selectTripForMovement = async (tripId: number) => {
    setSelectedTripId(tripId);
    setTrainProgress(0);
    zoomedToTrainRef.current = false;
    setFollowTrain(true);
    const tl = await apiFetch<TripSimulationTimeline>(`/api/visualization/simulation/trip/${tripId}`);
    setTimeline(tl);
    setStage(8);
  };

  const resetSimulation = () => {
    setIsPlaying(false);
    setStage(1);
    setSortEventIndex(0);
    setTrainProgress(0);
    setSimInit(null);
    setTimeline(null);
    focusedCorridorKeyRef.current = null;
    zoomedToTrainRef.current = false;
    mapRef.current?.setView([27.8, 30.8], 6);
  };

  const currentStopInfo = useMemo(() => {
    if (!timeline || timeline.stops.length === 0) return null;
    const maxIdx = timeline.stops.length - 1;
    const idx = Math.min(maxIdx, Math.floor(trainProgress * maxIdx));
    const current = timeline.stops[idx];
    const next = idx < maxIdx ? timeline.stops[idx + 1] : null;
    return { current, next, currentSequence: current.sequence };
  }, [timeline, trainProgress]);

  const currentSortEvent = simInit?.sortEvents[Math.min(sortEventIndex, (simInit?.sortEvents.length ?? 1) - 1)];

  if (stLoading || rtLoading) return <LoadingState message="Loading Egypt railway map and verified station coordinates..." />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <i className="fa-solid fa-map-location-dot text-blue-600" />
            Interactive Egypt Railway Map &amp; Staged Simulation
          </h1>
          <p className="text-xs text-slate-500">
            Read-Only Simulation Mode — zoom in/out freely at any time without distorting coordinates or route alignment.
          </p>
        </div>
        <Badge variant="blue">{STAGE_LABELS[stage]}</Badge>
      </div>

      {/* Controls Bar */}
      <Card title="Simulation Controls" subtitle="Select source, destination, date, seats, and sorting algorithm to launch the 9-stage walkthrough.">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Source Station</label>
            <select aria-label="Source station" value={sourceId} onChange={(e) => setSourceId(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm">
              {mappableStations.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Destination Station</label>
            <select aria-label="Destination station" value={destId} onChange={(e) => setDestId(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm">
              {mappableStations.map((s) => (
                <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Travel Date</label>
            <input type="date" value={travelDate} onChange={(e) => setTravelDate(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Seats</label>
            <input type="number" min={1} max={20} value={seatCount} onChange={(e) => setSeatCount(Number(e.target.value))} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Backend Algorithm</label>
            <select value={sortAlgorithm} onChange={(e) => setSortAlgorithm(e.target.value as 'MergeSort' | 'RandomizedQuickSort')} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm">
              <option value="MergeSort">Merge Sort</option>
              <option value="RandomizedQuickSort">Randomized QuickSort</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Criterion</label>
            <select value={sortCriterion} onChange={(e) => setSortCriterion(e.target.value)} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-sm">
              <option value="LowestPrice">Lowest Price</option>
              <option value="EarliestDeparture">Earliest Departure</option>
              <option value="EarliestArrival">Earliest Arrival</option>
              <option value="ShortestDuration">Shortest Duration</option>
              <option value="MostAvailableSeats">Most Available Seats</option>
            </select>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" disabled={loadingSim} onClick={initializeSimulation} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-60">
            <i className="fa-solid fa-play" /> {loadingSim ? 'Initializing...' : 'Run Simulation'}
          </button>

          <button
            type="button"
            disabled={!simInit}
            onClick={() => setIsPlaying((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm disabled:opacity-40"
          >
            <i className={`fa-solid ${isPlaying ? 'fa-pause' : 'fa-play'}`} />
            {isPlaying ? 'Pause' : 'Resume'}
          </button>

          <button type="button" disabled={stage <= 1} onClick={() => setStage((s) => Math.max(1, s - 1))} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm disabled:opacity-40">
            <i className="fa-solid fa-backward-step" /> Back
          </button>

          <button type="button" disabled={!simInit || stage >= 9} onClick={() => setStage((s) => Math.min(9, s + 1))} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm disabled:opacity-40">
            <i className="fa-solid fa-forward-step" /> Next
          </button>

          <button type="button" onClick={resetSimulation} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm">
            <i className="fa-solid fa-rotate-left" /> Reset
          </button>

          {/* Moving Train Camera Controls */}
          <div className="flex items-center gap-2 ml-2 pl-2 border-l border-slate-200 dark:border-slate-700">
            <button
              type="button"
              disabled={!currentTrainCoords}
              onClick={zoomToMovingTrain}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 disabled:opacity-40"
            >
              <i className="fa-solid fa-crosshairs" /> Zoom to Train
            </button>
            <label className="inline-flex items-center gap-1.5 text-xs cursor-pointer select-none">
              <input type="checkbox" checked={followTrain} onChange={(e) => setFollowTrain(e.target.checked)} />
              <span>Auto-Follow Train</span>
            </label>
          </div>

          <div className="flex items-center gap-1.5 ml-auto text-xs">
            <i className="fa-solid fa-gauge-high text-slate-500" />
            <span>Speed:</span>
            {[0.5, 1, 2, 4].map((sp) => (
              <button
                key={sp}
                type="button"
                onClick={() => setSpeed(sp)}
                className={`px-2 py-1 rounded ${speed === sp ? 'bg-blue-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}
              >
                {sp}×
              </button>
            ))}
          </div>
        </div>
      </Card>

      {error && <ErrorBanner message={error} />}

      {/* Map + Side Panel */}
      <div className="grid lg:grid-cols-3 gap-5">
        <Card
          title="Egypt Railway Network (OpenStreetMap + Leaflet)"
          subtitle={`${mappableStations.length} verified stations · Zoom freely with mouse wheel or +/- buttons`}
          actions={
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => mapRef.current?.zoomIn()} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs hover:bg-slate-100 dark:hover:bg-slate-800" title="Zoom In">
                <i className="fa-solid fa-magnifying-glass-plus" />
              </button>
              <button type="button" onClick={() => mapRef.current?.zoomOut()} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs hover:bg-slate-100 dark:hover:bg-slate-800" title="Zoom Out">
                <i className="fa-solid fa-magnifying-glass-minus" />
              </button>
              <button type="button" onClick={() => mapRef.current?.setView([27.8, 30.8], 6)} className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs hover:bg-slate-100 dark:hover:bg-slate-800" title="Reset Egypt View">
                <i className="fa-solid fa-expand" />
              </button>
            </div>
          }
          className="lg:col-span-2"
        >
          <div ref={mapContainerRef} className="h-[480px] w-full rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800" />
          <div className="mt-2.5 flex flex-wrap gap-4 text-xs text-slate-500">
            <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-emerald-600 inline-block" /> Source Station</span>
            <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-full bg-rose-600 inline-block" /> Destination Station</span>
            <span className="flex items-center gap-1.5"><span className="w-4 h-1 bg-blue-600 inline-block" /> Matching Route</span>
            <span className="flex items-center gap-1.5"><span className="w-4 h-1 bg-amber-500 inline-block" /> Active Simulated Route</span>
            <span className="flex items-center gap-1.5"><i className="fa-solid fa-train text-amber-500" /> Moving Train</span>
          </div>
        </Card>

        <div className="space-y-4">
          <Card title="Discovery & Sorting Panel" subtitle={simInit ? `${simInit.matchingRouteIds.length} matching routes · ${simInit.sortedTrips.length} eligible trips` : 'Run simulation to inspect'}>
            {!simInit ? (
              <EmptyState title="Simulation ready" description="Click Run Simulation to discover valid corridors and animate backend sorting." />
            ) : (
              <div className="space-y-3">
                <div className="text-xs p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                  <div><strong>Backend Algorithm:</strong> {simInit.algorithmName}</div>
                  <div><strong>Criterion:</strong> {simInit.criterionName}</div>
                  <div><strong>Backend Sort Time:</strong> {simInit.backendSortElapsedMs} ms</div>
                </div>

                {stage === 7 && currentSortEvent && (
                  <div className="p-2.5 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/30 text-xs">
                    <div className="font-semibold text-blue-700 dark:text-blue-300 mb-1">
                      Trace Step {currentSortEvent.step} ({currentSortEvent.operation})
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {currentSortEvent.orderSnapshot.slice(0, 8).map((lbl, idx) => (
                        <span key={idx} className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">
                          {lbl}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {stage >= 6 && (
                  <div className="space-y-1.5 max-h-80 overflow-y-auto">
                    {(stage >= 7 ? simInit.sortedTrips : simInit.originalTrips).slice(0, 15).map((t) => (
                      <motion.button
                        key={t.trainTripId}
                        layout
                        type="button"
                        onClick={() => selectTripForMovement(t.trainTripId)}
                        className={`w-full text-left p-2.5 rounded-lg border text-xs transition-colors ${
                          selectedTripId === t.trainTripId
                            ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex justify-between font-semibold">
                          <span className="flex items-center gap-1.5"><i className="fa-solid fa-train text-blue-600" /> {t.trainNumber}</span>
                          <span>{t.ticketPrice.toFixed(2)} EGP</span>
                        </div>
                        <div className="text-slate-500 mt-0.5 flex justify-between">
                          <span>{new Date(t.departureTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} → {new Date(t.arrivalTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          <span>{t.availableSeats} seats</span>
                        </div>
                      </motion.button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Stage 8 & 9: Train Movement Timeline & Synchronized Segment Seat Occupancy */}
      {timeline && stage >= 8 && (
        <div className="grid lg:grid-cols-2 gap-5">
          <Card title={`Stage 8 — Train ${timeline.trainNumber} Movement`} subtitle={`${timeline.routeName} · ${timeline.baseSpeedKmh} km/h · ${timeline.totalDistanceKm} km`}>
            <div className="space-y-3">
              <div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={trainProgress}
                  onChange={(e) => setTrainProgress(Number(e.target.value))}
                  className="w-full"
                />
                {currentStopInfo && (
                  <div className="flex justify-between text-xs mt-1">
                    <span><strong>Current Stop (#{currentStopInfo.current.sequence}):</strong> {currentStopInfo.current.stationName}</span>
                    <span><strong>Next:</strong> {currentStopInfo.next ? `${currentStopInfo.next.stationName} (${currentStopInfo.next.stopMinutes}m stop)` : 'Final Destination'}</span>
                  </div>
                )}
              </div>

              <div className="space-y-1 max-h-56 overflow-y-auto text-xs">
                {timeline.stops.map((s) => {
                  const passed = currentStopInfo ? s.sequence < currentStopInfo.currentSequence : false;
                  const active = currentStopInfo?.currentSequence === s.sequence;
                  return (
                    <div
                      key={s.sequence}
                      className={`flex justify-between p-2 rounded ${
                        active ? 'bg-amber-100 dark:bg-amber-950/50 font-semibold' : passed ? 'text-slate-400' : 'bg-slate-50 dark:bg-slate-800/40'
                      }`}
                    >
                      <span>#{s.sequence} {s.stationName} ({s.stationCode})</span>
                      <span className="font-mono">{new Date(s.arrivalTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {s.cumulativeDistanceKm} km</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </Card>

          <Card
            title="Stage 9 — Synchronized Segment Seat Occupancy"
            subtitle={`Active interval check at station sequence #${currentStopInfo?.currentSequence ?? 1}: reservations ending at or before #${currentStopInfo?.currentSequence ?? 1} are released for subsequent segments (simulation only).`}
          >
            <div className="flex flex-wrap gap-3 text-xs mb-3">
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-500 inline-block" /> Available</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-rose-500 inline-block" /> Reserved (Active Segment)</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-400 inline-block" /> Released After Earlier Stop</span>
            </div>

            <div className="space-y-3 max-h-64 overflow-y-auto">
              {[...new Set(timeline.seats.map((s) => s.carriageNumber))].map((cNum) => {
                const cSeats = timeline.seats.filter((s) => s.carriageNumber === cNum);
                const curSeq = currentStopInfo?.currentSequence ?? 1;
                return (
                  <div key={cNum} className="rounded border border-slate-200 dark:border-slate-800 p-2.5">
                    <div className="text-xs font-semibold mb-1.5">Carriage {cNum}</div>
                    <div className="flex flex-wrap gap-1">
                      {cSeats.map((seat) => {
                        const seatRes = timeline.activeReservations.filter((r) => r.seatId === seat.seatId);
                        const occupiedNow = seatRes.some((r) => r.startSequence < curSeq + 1 && curSeq < r.endSequence);
                        const releasedEarlier = !occupiedNow && seatRes.some((r) => r.endSequence <= curSeq);

                        const cls = occupiedNow
                          ? 'bg-rose-600 text-white'
                          : releasedEarlier
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-400/50';

                        return (
                          <span
                            key={seat.seatId}
                            title={`Seat #${seat.seatNumber} (Row ${seat.rowNumber}, Col ${seat.columnNumber})`}
                            className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${cls}`}
                          >
                            #{seat.seatNumber}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
