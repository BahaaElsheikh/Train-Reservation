import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownUp, CheckCircle2, Download, Play, Scale } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { apiFetch, downloadCsv } from '../../services/apiClient';
import type { SortingCategoryMetadata, SortingComparisonResult, SortingReportResult } from '../../types/api';
import { Badge, Card, EmptyState, ErrorBanner, LoadingState, StatCard } from '../../components/ui/Primitives';

export function SortingReportsPage() {
  const { data: metadata = [], isLoading: metaLoading } = useQuery({
    queryKey: ['sorting-report-metadata'],
    queryFn: () => apiFetch<SortingCategoryMetadata[]>('/api/admin/reports/sorting/metadata'),
  });

  const [category, setCategory] = useState<'Trips' | 'Trains' | 'Passengers' | 'Tickets'>('Trips');
  const [criterionKey, setCriterionKey] = useState<string>('departureTime');
  const [algorithm, setAlgorithm] = useState<'MergeSort' | 'RandomizedQuickSort'>('MergeSort');
  const [direction, setDirection] = useState<'Ascending' | 'Descending'>('Ascending');
  const [maxRecords, setMaxRecords] = useState<number>(500);

  const [report, setReport] = useState<SortingReportResult | null>(null);
  const [comparison, setComparison] = useState<SortingComparisonResult | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeCategoryMeta = metadata.find((m) => m.category === category);

  useEffect(() => {
    if (activeCategoryMeta && activeCategoryMeta.criteria.length > 0) {
      const exists = activeCategoryMeta.criteria.some((c) => c.key === criterionKey);
      if (!exists) {
        setCriterionKey(activeCategoryMeta.criteria[0].key);
        setDirection(activeCategoryMeta.criteria[0].defaultDirection);
      }
    }
  }, [activeCategoryMeta, criterionKey]);

  const executeReport = async () => {
    setError(null);
    setRunning(true);
    setComparison(null);
    try {
      const res = await apiFetch<SortingReportResult>('/api/admin/reports/sorting/execute', {
        method: 'POST',
        body: JSON.stringify({ category, criterionKey, algorithm, direction, maxRecords, previewLimit: 100 }),
      });
      setReport(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Report execution failed.');
    } finally {
      setRunning(false);
    }
  };

  const compareBoth = async () => {
    setError(null);
    setRunning(true);
    try {
      const res = await apiFetch<SortingComparisonResult>('/api/admin/reports/sorting/compare', {
        method: 'POST',
        body: JSON.stringify({ category, criterionKey, direction, maxRecords, previewLimit: 50 }),
      });
      setComparison(res);
      setReport(res.mergeSort);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Comparison failed.');
    } finally {
      setRunning(false);
    }
  };

  const exportCsv = () => {
    if (!report || report.previewRows.length === 0) return;
    const fieldKeys = Object.keys(report.previewRows[0].fields);
    const headers = ['Id', 'PrimaryLabel', 'SecondaryLabel', ...fieldKeys];
    const rows = report.previewRows.map((r) => [
      r.id,
      r.primaryLabel,
      r.secondaryLabel,
      ...fieldKeys.map((k) => String(r.fields[k] ?? '')),
    ]);
    downloadCsv(`railopt-sorting-${report.category.toLowerCase()}-${report.criterionKey}.csv`, headers, rows);
  };

  if (metaLoading) return <LoadingState message="Loading sorting categories..." />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Sorting Reports — Dynamic Entity Analysis</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Mode A (Operational Sorting): Execute custom backend Merge Sort or Randomized QuickSort on live SQL Server entities. Database fetch time is measured separately from pure algorithm time.
        </p>
      </div>

      <Card title="Report Configuration" subtitle="Criteria update dynamically based on the selected entity category.">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          <div>
            <label htmlFor="sort-category" className="block text-xs font-medium text-slate-500 mb-1">Entity Category</label>
            <select
              id="sort-category"
              value={category}
              onChange={(e) => setCategory(e.target.value as 'Trips' | 'Trains' | 'Passengers' | 'Tickets')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              {metadata.map((m) => (
                <option key={m.category} value={m.category}>{m.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sort-criterion" className="block text-xs font-medium text-slate-500 mb-1">Sorting Criterion</label>
            <select
              id="sort-criterion"
              value={criterionKey}
              onChange={(e) => setCriterionKey(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              {(activeCategoryMeta?.criteria ?? []).map((c) => (
                <option key={c.key} value={c.key}>{c.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="sort-algorithm" className="block text-xs font-medium text-slate-500 mb-1">Algorithm</label>
            <select
              id="sort-algorithm"
              value={algorithm}
              onChange={(e) => setAlgorithm(e.target.value as 'MergeSort' | 'RandomizedQuickSort')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="MergeSort">Merge Sort — O(n log n)</option>
              <option value="RandomizedQuickSort">Randomized QuickSort — Expected O(n log n)</option>
            </select>
          </div>

          <div>
            <label htmlFor="sort-direction" className="block text-xs font-medium text-slate-500 mb-1">Direction</label>
            <select
              id="sort-direction"
              value={direction}
              onChange={(e) => setDirection(e.target.value as 'Ascending' | 'Descending')}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            >
              <option value="Ascending">Ascending</option>
              <option value="Descending">Descending</option>
            </select>
          </div>

          <div>
            <label htmlFor="sort-max" className="block text-xs font-medium text-slate-500 mb-1">Record Limit</label>
            <input
              id="sort-max"
              type="number"
              min={10}
              max={10000}
              value={maxRecords}
              onChange={(e) => setMaxRecords(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" disabled={running} onClick={executeReport} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-60">
            <Play className="w-4 h-4" /> {running ? 'Running...' : 'Generate Sorting Report'}
          </button>
          <button type="button" disabled={running} onClick={compareBoth} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-60">
            <Scale className="w-4 h-4" /> Compare Merge Sort vs QuickSort
          </button>
          {report && (
            <button type="button" onClick={exportCsv} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-medium ml-auto">
              <Download className="w-4 h-4" /> Export CSV
            </button>
          )}
        </div>
      </Card>

      {error && <ErrorBanner message={error} />}
      {running && <LoadingState message="Executing custom sorting algorithm on backend..." />}

      {comparison && !running && (
        <Card title="Side-by-Side Algorithm Comparison (Identical Input)" subtitle={`${comparison.recordsProcessed.toLocaleString()} ${comparison.category} sorted by ${comparison.criterionLabel} (${comparison.direction})`}>
          <div className="grid md:grid-cols-2 gap-6 items-center">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    { name: 'Merge Sort', timeMs: comparison.mergeSort.algorithmElapsedMs, kb: Math.round(comparison.mergeSort.allocatedBytes / 1024) },
                    { name: 'Randomized QuickSort', timeMs: comparison.randomizedQuickSort.algorithmElapsedMs, kb: Math.round(comparison.randomizedQuickSort.allocatedBytes / 1024) },
                  ]}
                >
                  <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                  <XAxis dataKey="name" />
                  <YAxis unit=" ms" />
                  <Tooltip />
                  <Bar dataKey="timeMs" name="Algorithm Time (ms)" fill="#2563eb" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2 text-sm">
              <div><strong>DB Fetch Time (excluded from algorithm timer):</strong> {comparison.dataFetchMs} ms</div>
              <div><strong>Merge Sort Time / Alloc:</strong> {comparison.mergeSort.algorithmElapsedMs} ms / {(comparison.mergeSort.allocatedBytes / 1024).toFixed(1)} KB</div>
              <div><strong>Randomized QuickSort Time / Alloc:</strong> {comparison.randomizedQuickSort.algorithmElapsedMs} ms / {(comparison.randomizedQuickSort.allocatedBytes / 1024).toFixed(1)} KB</div>
              <div><strong>Speedup Ratio (Merge / Quick):</strong> {comparison.speedupRatio}×</div>
              <div>
                <strong>Output Equivalence:</strong>{' '}
                <Badge variant={comparison.outputsEquivalent ? 'emerald' : 'rose'}>
                  {comparison.outputsEquivalent ? 'Verified Equivalent Order' : 'Mismatch'}
                </Badge>
              </div>
            </div>
          </div>
        </Card>
      )}

      {report && !running && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard label="Algorithm" value={report.algorithmName} hint={`${report.category} · ${report.criterionLabel}`} icon={<ArrowDownUp className="w-4 h-4" />} />
            <StatCard label="Pure Sort Time" value={`${report.algorithmElapsedMs} ms`} hint={`DB Fetch (separate): ${report.dataFetchMs} ms`} tone="emerald" />
            <StatCard label="Records Processed" value={report.recordsProcessed.toLocaleString()} hint={`Memory: ${(report.allocatedBytes / 1024).toFixed(1)} KB`} tone="blue" />
            <StatCard
              label="Correctness"
              value={report.correctness.isSortedOrderValid && report.correctness.noRecordsLostOrDuplicated ? 'VERIFIED' : 'FAILED'}
              hint={report.correctness.summary}
              icon={<CheckCircle2 className="w-4 h-4" />}
              tone={report.correctness.isSortedOrderValid ? 'emerald' : 'rose'}
            />
          </div>

          <Card title={`Sorted Result Preview (Top ${report.previewRows.length} of ${report.recordsProcessed})`} subtitle={`${report.datasetInfo} · Executed ${new Date(report.executedAtUtc).toLocaleString()}`}>
            {report.previewRows.length === 0 ? (
              <EmptyState title="No records to preview" />
            ) : (
              <div className="overflow-x-auto max-h-[520px]">
                <table className="w-full text-sm text-left">
                  <thead className="text-xs uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800 sticky top-0 bg-white dark:bg-slate-900">
                    <tr>
                      <th className="py-2 pr-3">#</th>
                      <th className="py-2 pr-3">Entity</th>
                      {Object.keys(report.previewRows[0].fields).map((k) => (
                        <th key={k} className="py-2 pr-3">{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {report.previewRows.map((row, idx) => (
                      <tr key={row.id}>
                        <td className="py-2 pr-3 text-xs text-slate-400">{idx + 1}</td>
                        <td className="py-2 pr-3">
                          <div className="font-medium text-xs">{row.primaryLabel}</div>
                          <div className="text-[11px] text-slate-500">{row.secondaryLabel}</div>
                        </td>
                        {Object.entries(row.fields).map(([k, v]) => (
                          <td key={k} className="py-2 pr-3 text-xs font-mono">
                            {k === report.criterionKey ? <strong className="text-blue-600 dark:text-blue-400">{String(v ?? '')}</strong> : String(v ?? '—')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </div>
  );
}
