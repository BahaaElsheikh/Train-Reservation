import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Badge, Card, EmptyState } from '../../components/ui/Primitives';
import type { SimulationHistoryEntry } from './RailwayVisualizationPage';

const HISTORY_KEY = 'railopt-simulation-history';

export function SimulationHistoryPage() {
  const [entries, setEntries] = useState<SimulationHistoryEntry[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
    } catch {
      return [];
    }
  });

  const clearHistory = () => {
    localStorage.removeItem(HISTORY_KEY);
    setEntries([]);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Simulation History</h1>
          <p className="text-sm text-slate-500">Recorded read-only railway simulation runs executed in this browser.</p>
        </div>
        {entries.length > 0 && (
          <button type="button" onClick={clearHistory} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-300 text-rose-600 text-xs font-medium">
            <Trash2 className="w-3.5 h-3.5" /> Clear History
          </button>
        )}
      </div>

      <Card>
        {entries.length === 0 ? (
          <EmptyState title="No simulations recorded yet" description="Run a simulation on the Railway Visualization page to record runs here." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Timestamp</th>
                  <th className="py-2 pr-3">Corridor</th>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Algorithm &amp; Criterion</th>
                  <th className="py-2 pr-3">Routes / Trips</th>
                  <th className="py-2 text-right">Sort Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {entries.map((e) => (
                  <tr key={e.id}>
                    <td className="py-2.5 pr-3 text-xs text-slate-500">{new Date(e.timestamp).toLocaleString()}</td>
                    <td className="py-2.5 pr-3 font-medium">{e.source} → {e.destination}</td>
                    <td className="py-2.5 pr-3 text-xs">{e.travelDate}</td>
                    <td className="py-2.5 pr-3 text-xs"><Badge variant="blue">{e.algorithm}</Badge> · {e.criterion}</td>
                    <td className="py-2.5 pr-3 text-xs">{e.matchingRoutes} routes · {e.eligibleTrips} trips</td>
                    <td className="py-2.5 text-right font-mono text-xs">{e.sortElapsedMs} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
