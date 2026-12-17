import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../../services/apiClient';
import type { ProposedAllocation, SeatLayoutItem } from '../../types/api';
import { Badge, Card, ErrorBanner, LoadingState } from '../../components/ui/Primitives';

export function SeatAllocationPage() {
  const { tripId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();

  const sourceStationId = Number(params.get('sourceStationId'));
  const destinationStationId = Number(params.get('destinationStationId'));
  const seatCount = Number(params.get('seatCount') || 1);

  const [confirming, setConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['propose-seats', tripId, sourceStationId, destinationStationId, seatCount],
    queryFn: () =>
      apiFetch<ProposedAllocation>(
        `/api/bookings/propose?tripId=${tripId}&sourceStationId=${sourceStationId}&destinationStationId=${destinationStationId}&seatCount=${seatCount}`
      ),
  });

  const handleConfirm = async () => {
    setConfirmError(null);
    setConfirming(true);
    try {
      const res = await apiFetch<{ bookingId: number }>('/api/bookings/confirm', {
        method: 'POST',
        body: JSON.stringify({
          trainTripId: Number(tripId),
          sourceStationId,
          destinationStationId,
          seatCount,
        }),
      });
      navigate(`/bookings/${res.bookingId}`);
    } catch (err) {
      setConfirmError(err instanceof Error ? err.message : 'Booking confirmation failed.');
      await refetch();
    } finally {
      setConfirming(false);
    }
  };

  if (isLoading) return <LoadingState message="Calculating segment-based seat availability..." />;
  if (error || !data) return <ErrorBanner message={error instanceof Error ? error.message : 'Unable to load seats.'} />;

  const byCarriage = data.allSeatsLayout.reduce<Record<number, SeatLayoutItem[]>>((acc, s) => {
    (acc[s.carriageNumber] ||= []).push(s);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Proposed Seat Allocation</h1>
          <p className="text-sm text-slate-500">
            {data.trip.trainNumber} — {data.trip.sourceStationName} → {data.trip.destinationStationName}
          </p>
        </div>
        <div className="text-right">
          <div className="text-2xl font-bold text-blue-600">{data.totalPrice.toFixed(2)} EGP</div>
          <div className="text-xs text-slate-500">{data.requestedSeats} seat(s) × {data.trip.ticketPrice.toFixed(2)} EGP</div>
        </div>
      </div>

      {confirmError && <ErrorBanner message={confirmError} />}

      <Card title="Automatic First-K Allocation" subtitle="Proposed seats are revalidated inside a SQL Server transaction upon confirmation.">
        <div className="flex flex-wrap gap-2 mb-4">
          {data.selectedSeats.map((s) => (
            <Badge key={s.seatId} variant="blue">
              Carriage {s.carriageNumber} · Seat #{s.seatNumber} (Row {s.rowNumber}, Col {s.columnNumber})
            </Badge>
          ))}
        </div>

        <div className="flex flex-wrap gap-4 text-xs mb-4">
          <span className="flex items-center gap-1.5"><span className="w-3.5 h-3.5 rounded bg-blue-600 inline-block" /> Proposed</span>
          <span className="flex items-center gap-1.5"><span className="w-3.5 h-3.5 rounded bg-emerald-100 border border-emerald-400 inline-block" /> Available</span>
          <span className="flex items-center gap-1.5"><span className="w-3.5 h-3.5 rounded bg-slate-400 inline-block" /> Reserved on Overlapping Segment</span>
        </div>

        <div className="space-y-4">
          {Object.entries(byCarriage).map(([cNum, seats]) => {
            const byRow = seats.reduce<Record<number, SeatLayoutItem[]>>((acc, s) => {
              (acc[s.rowNumber] ||= []).push(s);
              return acc;
            }, {});
            return (
              <div key={cNum} className="rounded-lg border border-slate-200 dark:border-slate-800 p-4">
                <div className="font-semibold text-sm mb-3">Carriage {cNum} (Physical Row × Column Layout)</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {Object.entries(byRow).map(([rNum, rowSeats]) => (
                    <div key={rNum} className="flex items-center gap-1.5 text-xs">
                      <span className="w-10 text-slate-400">R{rNum}</span>
                      {rowSeats.sort((a, b) => a.columnNumber - b.columnNumber).map((s) => (
                        <span
                          key={s.seatId}
                          title={`Seat #${s.seatNumber} (${s.seatType})`}
                          className={`px-2 py-1 rounded font-mono text-[11px] min-w-[42px] text-center ${
                            s.isProposed
                              ? 'bg-blue-600 text-white font-semibold'
                              : s.isAvailable
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800'
                              : 'bg-slate-300 dark:bg-slate-700 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          #{s.seatNumber}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={confirming}
            onClick={handleConfirm}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60"
          >
            <CheckCircle2 className="w-4 h-4" />
            {confirming ? 'Confirming...' : `Confirm Booking (${data.totalPrice.toFixed(2)} EGP)`}
          </button>
          <button type="button" onClick={() => navigate('/')} className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-sm">
            Back to Search
          </button>
        </div>
      </Card>
    </div>
  );
}
