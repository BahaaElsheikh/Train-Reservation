import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Play } from 'lucide-react';
import { apiFetch } from '../../services/apiClient';
import { Badge, Card, ErrorBanner, LoadingState, StatCard } from '../../components/ui/Primitives';

// ---------------- SELECTION ANALYSIS ----------------
interface SelectionApiResponse {
  benchmark: {
    datasetLabel: string;
    datasetSize: number;
    k: number;
    quickSelectMs: number;
    fullMergeSortMs: number;
    speedupRatio: number;
    selectedValue: number;
    medianValue: number;
    verifiedMatch: boolean;
  };
  kthMostProfitableBooking: number | null;
  liveBookingsSampled: number;
  complexityNote: string;
}

export function SelectionAnalysisPage() {
  const [k, setK] = useState(5);
  const [datasetSize, setDatasetSize] = useState(10000);
  const [useProductDataset, setUseProductDataset] = useState(false);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['selection-analysis', k, datasetSize, useProductDataset],
    queryFn: () =>
      apiFetch<SelectionApiResponse>(
        `/api/admin/algorithms/selection?k=${k}&datasetSize=${datasetSize}&useProductDataset=${useProductDataset}`
      ),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Selection Analysis — Randomized Quickselect vs. Full Sorting</h1>
        <p className="text-sm text-slate-500">Demonstrates why O(n) expected Quickselect outperforms O(n log n) full Merge Sort when finding a single ranked element.</p>
      </div>

      <Card title="Experiment Controls">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Rank K (1-based)</label>
            <input type="number" min={1} max={datasetSize} value={k} onChange={(e) => setK(Number(e.target.value))} className="w-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Dataset Size (n)</label>
            <select value={datasetSize} onChange={(e) => setDatasetSize(Number(e.target.value))} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm">
              <option value={1000}>1,000</option>
              <option value={10000}>10,000</option>
              <option value={50000}>50,000</option>
              <option value={100000}>100,000</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm pb-2">
            <input type="checkbox" checked={useProductDataset} onChange={(e) => setUseProductDataset(e.target.checked)} />
            <span>Use Synthetic Product Dataset (Academic Exam Mode)</span>
          </label>
          <button type="button" onClick={() => refetch()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium">
            <Play className="w-4 h-4" /> Re-Run
          </button>
        </div>
      </Card>

      {isLoading && <LoadingState />}
      {error && <ErrorBanner message="Failed to run selection analysis." />}

      {data && !isLoading && (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label={`${data.benchmark.k}-th Cheapest Item`} value={`${data.benchmark.selectedValue.toFixed(2)} EGP`} hint={data.benchmark.datasetLabel} />
            <StatCard label="Median Value" value={`${data.benchmark.medianValue.toFixed(2)} EGP`} hint="Computed via Quickselect" tone="blue" />
            <StatCard label={`${data.benchmark.k}-th Most Profitable Live Booking`} value={data.kthMostProfitableBooking != null ? `${data.kthMostProfitableBooking.toFixed(2)} EGP` : 'N/A'} hint={`From ${data.liveBookingsSampled.toLocaleString()} SQL bookings`} tone="emerald" />
            <StatCard label="Quickselect Speedup" value={`${data.benchmark.speedupRatio}×`} hint={data.benchmark.verifiedMatch ? 'Exact match verified' : 'Mismatch'} tone="amber" />
          </div>

          <Card title="Quickselect O(n) vs. Full Merge Sort O(n log n)" subtitle={data.complexityNote}>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    { name: 'Randomized Quickselect', ms: data.benchmark.quickSelectMs },
                    { name: 'Full Merge Sort', ms: data.benchmark.fullMergeSortMs },
                  ]}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="name" />
                  <YAxis unit=" ms" />
                  <Tooltip />
                  <Bar dataKey="ms" name="Execution Time (ms)" fill="#10b981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

// ---------------- KNAPSACK OPTIMIZATION ----------------
interface KnapsackApiResponse {
  datasetLabel: string;
  items: { requestId: string; seatsRequired: number; expectedRevenue: number }[];
  maxRevenue: number;
  totalCapacity: number;
  usedCapacity: number;
  remainingCapacity: number;
  selectedRequests: { requestId: string; seatsRequired: number; expectedRevenue: number }[];
  dpTable: number[][] | null;
  standard2DMs: number;
  standard2DBytes: number;
  optimized1DMs: number;
  optimized1DBytes: number;
  resultsMatch: boolean;
  complexityNote: string;
}

export function KnapsackOptimizationPage() {
  const [capacity, setCapacity] = useState(12);
  const [useProductDataset, setUseProductDataset] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ['knapsack-opt', capacity, useProductDataset],
    queryFn: () =>
      apiFetch<KnapsackApiResponse>('/api/admin/algorithms/knapsack', {
        method: 'POST',
        body: JSON.stringify({ capacity, useProductDataset }),
      }),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">0/1 Knapsack Revenue Optimization (2D DP vs. 1D DP)</h1>
        <p className="text-sm text-slate-500">Academic optimization experiment — independent of live segment-based seat booking.</p>
      </div>

      <Card title="Optimization Parameters">
        <div className="flex flex-wrap items-center gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Capacity (W, max 30 for DP table)</label>
            <input type="number" min={1} max={100} value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} className="w-32 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm" />
          </div>
          <label className="flex items-center gap-2 text-sm pt-4">
            <input type="checkbox" checked={useProductDataset} onChange={(e) => setUseProductDataset(e.target.checked)} />
            <span>Use Synthetic Product Dataset (Weight vs. Profit)</span>
          </label>
        </div>
      </Card>

      {isLoading && <LoadingState />}
      {error && <ErrorBanner message="Failed to solve Knapsack DP." />}

      {data && !isLoading && (
        <>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Maximum Achievable Profit" value={`${data.maxRevenue.toFixed(2)} EGP`} hint={data.datasetLabel} tone="emerald" />
            <StatCard label="Capacity Utilization" value={`${data.usedCapacity} / ${data.totalCapacity}`} hint={`Remaining: ${data.remainingCapacity}`} tone="blue" />
            <StatCard label="Standard 2D DP" value={`${data.standard2DMs} ms`} hint={`${(data.standard2DBytes / 1024).toFixed(2)} KB allocated`} />
            <StatCard label="Optimized 1D DP" value={`${data.optimized1DMs} ms`} hint={`${(data.optimized1DBytes / 1024).toFixed(2)} KB · ${data.resultsMatch ? 'Exact Match' : 'Mismatch'}`} tone="amber" />
          </div>

          <Card title="Selected Optimal Items" subtitle={data.complexityNote}>
            <div className="flex flex-wrap gap-2">
              {data.selectedRequests.map((r) => (
                <Badge key={r.requestId} variant="emerald">
                  {r.requestId}: Weight {r.seatsRequired} · Profit {r.expectedRevenue} EGP
                </Badge>
              ))}
            </div>
          </Card>

          {data.dpTable && (
            <Card title="2D Dynamic Programming Table (dp[i][w])">
              <div className="overflow-x-auto max-h-80">
                <table className="w-full text-xs font-mono text-center border-collapse">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-800">
                      <th className="border border-slate-200 dark:border-slate-700 p-1.5">i \ w</th>
                      {data.dpTable[0].map((_, w) => (
                        <th key={w} className="border border-slate-200 dark:border-slate-700 p-1.5">{w}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.dpTable.map((row, i) => (
                      <tr key={i}>
                        <th className="border border-slate-200 dark:border-slate-700 p-1.5 bg-slate-50 dark:bg-slate-800/60">{i}</th>
                        {row.map((val, w) => (
                          <td key={w} className="border border-slate-200 dark:border-slate-700 p-1.5">{val.toFixed(0)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}

// ---------------- BENCHMARKING (MODE B) ----------------
interface BenchmarkApiResponse {
  datasetLabel: string;
  environment: { runtime: string; os: string; processorCount: number };
  executedAtUtc: string;
  results: {
    algorithmName: string;
    datasetSize: number;
    distribution: string;
    measuredIterations: number;
    averageMs: number;
    minMs: number;
    maxMs: number;
    stdDevMs: number;
    averageAllocatedBytes: number;
    isValidSortedOrder: boolean;
  }[];
}

export function BenchmarkingPage() {
  const [include100k, setInclude100k] = useState(false);
  const [data, setData] = useState<BenchmarkApiResponse | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runBenchmarks = async () => {
    setError(null);
    setRunning(true);
    try {
      const sizes = include100k ? [100, 1000, 10000, 100000] : [100, 1000, 10000];
      const res = await apiFetch<BenchmarkApiResponse>('/api/admin/algorithms/benchmarks', {
        method: 'POST',
        body: JSON.stringify({ sizes, warmupIterations: 1, measuredIterations: 3 }),
      });
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Benchmark failed.');
    } finally {
      setRunning(false);
    }
  };

  const scalingSeries = (() => {
    if (!data) return [];
    const randomRows = data.results.filter((r) => r.distribution === 'Random');
    const sizes = [...new Set(randomRows.map((r) => r.datasetSize))].sort((a, b) => a - b);
    return sizes.map((s) => ({
      size: s.toLocaleString(),
      mergeSortMs: randomRows.find((r) => r.datasetSize === s && r.algorithmName === 'Merge Sort')?.averageMs ?? 0,
      quickSortMs: randomRows.find((r) => r.datasetSize === s && r.algorithmName === 'Randomized QuickSort')?.averageMs ?? 0,
    }));
  })();

  const distSeries = (() => {
    if (!data) return [];
    const maxSize = Math.max(...data.results.map((r) => r.datasetSize));
    const rows = data.results.filter((r) => r.datasetSize === maxSize);
    const dists = [...new Set(rows.map((r) => r.distribution))];
    return dists.map((d) => ({
      distribution: d,
      mergeSortMs: rows.find((r) => r.distribution === d && r.algorithmName === 'Merge Sort')?.averageMs ?? 0,
      quickSortMs: rows.find((r) => r.distribution === d && r.algorithmName === 'Randomized QuickSort')?.averageMs ?? 0,
    }));
  })();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Mode B — Controlled Algorithm Benchmarking</h1>
        <p className="text-sm text-slate-500">
          Compares Merge Sort and Randomized QuickSort on identical synthetic datasets across 5 input distributions, excluding DB retrieval and UI rendering from timers.
        </p>
      </div>

      <Card title="Benchmark Controls">
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={include100k} onChange={(e) => setInclude100k(e.target.checked)} />
            <span>Include 100,000-record scale test (100 / 1,000 / 10,000 / 100,000)</span>
          </label>
          <button type="button" disabled={running} onClick={runBenchmarks} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-60">
            <Play className="w-4 h-4" /> {running ? 'Running Benchmarks...' : 'Run Controlled Benchmark'}
          </button>
        </div>
      </Card>

      {error && <ErrorBanner message={error} />}
      {running && <LoadingState message="Executing warm-up and measured trials on backend..." />}

      {data && !running && (
        <>
          <div className="text-xs text-slate-500">
            Environment: {data.environment.runtime} · {data.environment.os} · {data.environment.processorCount} vCPUs · {data.datasetLabel}
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <Card title="Scaling Curve (Random Distribution)" subtitle="Average execution time (ms) as input size increases">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={scalingSeries}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="size" />
                    <YAxis unit=" ms" />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="mergeSortMs" name="Merge Sort (ms)" stroke="#2563eb" strokeWidth={2} />
                    <Line type="monotone" dataKey="quickSortMs" name="Randomized QuickSort (ms)" stroke="#10b981" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card title="Input Distribution Impact (Largest Tested Size)" subtitle="Random, AlreadySorted, ReverseSorted, NearlySorted, DuplicateHeavy">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={distSeries}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                    <XAxis dataKey="distribution" tick={{ fontSize: 10 }} />
                    <YAxis unit=" ms" />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="mergeSortMs" name="Merge Sort (ms)" fill="#2563eb" />
                    <Bar dataKey="quickSortMs" name="Randomized QuickSort (ms)" fill="#10b981" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <Card title="Exact Benchmark Measurements">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left font-mono">
                <thead className="uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 pr-3">Algorithm</th>
                    <th className="py-2 pr-3">Size</th>
                    <th className="py-2 pr-3">Distribution</th>
                    <th className="py-2 pr-3">Avg (ms)</th>
                    <th className="py-2 pr-3">Min / Max</th>
                    <th className="py-2 pr-3">StdDev</th>
                    <th className="py-2 pr-3">Alloc (KB)</th>
                    <th className="py-2">Valid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {data.results.map((r, i) => (
                    <tr key={i}>
                      <td className="py-2 pr-3 font-sans font-medium">{r.algorithmName}</td>
                      <td className="py-2 pr-3">{r.datasetSize.toLocaleString()}</td>
                      <td className="py-2 pr-3 font-sans">{r.distribution}</td>
                      <td className="py-2 pr-3 font-bold">{r.averageMs.toFixed(3)}</td>
                      <td className="py-2 pr-3">{r.minMs.toFixed(2)} / {r.maxMs.toFixed(2)}</td>
                      <td className="py-2 pr-3">{r.stdDevMs.toFixed(3)}</td>
                      <td className="py-2 pr-3">{(r.averageAllocatedBytes / 1024).toFixed(1)}</td>
                      <td className="py-2"><Badge variant={r.isValidSortedOrder ? 'emerald' : 'rose'}>{r.isValidSortedOrder ? 'OK' : 'FAIL'}</Badge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
