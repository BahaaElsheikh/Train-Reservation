import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Printer, Ticket } from 'lucide-react';
import { apiFetch } from '../../services/apiClient';
import { Badge, Card, EmptyState, ErrorBanner, LoadingState, SuccessBanner } from '../../components/ui/Primitives';

interface MyBookingItem {
  id: number;
  bookingReference: string;
  trainNumber: string;
  trainName: string;
  sourceStation: string;
  destinationStation: string;
  departureTime: string;
  numberOfSeats: number;
  activeTicketCount: number;
  totalPrice: number;
  status: string;
}

export function CustomerBookingsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['my-bookings'],
    queryFn: () => apiFetch<MyBookingItem[]>('/api/bookings/my'),
  });

  if (isLoading) return <LoadingState message="Loading your bookings..." />;
  if (error) return <ErrorBanner message={error instanceof Error ? error.message : 'Failed to load bookings.'} />;

  const bookings = data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">My Bookings &amp; Trips</h1>
        <Link to="/" className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700">Book New Trip</Link>
      </div>

      <Card>
        {bookings.length === 0 ? (
          <EmptyState title="No bookings yet" description="Search for a train to create your first reservation." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="py-2.5 pr-4">Reference</th>
                  <th className="py-2.5 pr-4">Train</th>
                  <th className="py-2.5 pr-4">Journey</th>
                  <th className="py-2.5 pr-4">Departure</th>
                  <th className="py-2.5 pr-4">Seats / Active Tickets</th>
                  <th className="py-2.5 pr-4">Total</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {bookings.map((b) => (
                  <tr key={b.id}>
                    <td className="py-3 pr-4 font-mono font-semibold">{b.bookingReference}</td>
                    <td className="py-3 pr-4">{b.trainNumber}</td>
                    <td className="py-3 pr-4">{b.sourceStation} → {b.destinationStation}</td>
                    <td className="py-3 pr-4">{new Date(b.departureTime).toLocaleString()}</td>
                    <td className="py-3 pr-4">{b.numberOfSeats} / {b.activeTicketCount}</td>
                    <td className="py-3 pr-4 font-semibold">{b.totalPrice.toFixed(2)} EGP</td>
                    <td className="py-3 pr-4">
                      <Badge variant={b.status === 'Confirmed' ? 'emerald' : 'slate'}>{b.status}</Badge>
                    </td>
                    <td className="py-3 text-right">
                      <Link to={`/bookings/${b.id}`} className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium hover:bg-slate-200">
                        Manage &amp; Tickets
                      </Link>
                    </td>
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

interface BookingDetailDto {
  id: number;
  bookingReference: string;
  customerNameSnapshot: string;
  trainNumber: string;
  trainName: string;
  sourceStation: string;
  destinationStation: string;
  departureTime: string;
  arrivalTime?: string;
  numberOfSeats: number;
  totalPrice: number;
  status: string;
  tickets: {
    id: number;
    ticketNumber: string;
    carriageNumber: number;
    seatNumber: number;
    rowNumber: number;
    columnNumber: number;
    price: number;
    status: string;
  }[];
}

export function BookingDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [newSeats, setNewSeats] = useState<number>(1);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['booking-detail', id],
    queryFn: async () => {
      const res = await apiFetch<BookingDetailDto>(`/api/bookings/${id}`);
      setNewSeats(res.numberOfSeats);
      return res;
    },
  });

  const handleModify = async () => {
    setErr(null);
    setMsg(null);
    try {
      await apiFetch(`/api/bookings/${id}/modify`, {
        method: 'PUT',
        body: JSON.stringify({ newSeatCount: newSeats }),
      });
      setMsg(`Seat count updated to ${newSeats}.`);
      await refetch();
      await qc.invalidateQueries({ queryKey: ['my-bookings'] });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to modify booking.');
    }
  };

  const handleCancel = async () => {
    if (!window.confirm('Are you sure you want to cancel this entire booking and release all seats?')) return;
    setErr(null);
    try {
      await apiFetch(`/api/bookings/${id}/cancel`, { method: 'POST' });
      await qc.invalidateQueries({ queryKey: ['my-bookings'] });
      navigate('/bookings');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Cancellation failed.');
    }
  };

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorBanner message={error instanceof Error ? error.message : 'Booking not found.'} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Booking {data.bookingReference}</h1>
          <p className="text-sm text-slate-500">
            {data.trainNumber} ({data.trainName}) · {data.sourceStation} → {data.destinationStation}
          </p>
        </div>
        <Badge variant={data.status === 'Confirmed' ? 'emerald' : 'slate'}>{data.status}</Badge>
      </div>

      {msg && <SuccessBanner message={msg} />}
      {err && <ErrorBanner message={err} />}

      {data.status === 'Confirmed' && (
        <Card title="Modify or Cancel Booking">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">Seat Count (Increase or Decrease)</label>
              <input
                type="number"
                min={1}
                max={20}
                value={newSeats}
                onChange={(e) => setNewSeats(Number(e.target.value))}
                className="w-28 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
              />
            </div>
            <button type="button" onClick={handleModify} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700">
              Update Seats
            </button>
            <button type="button" onClick={handleCancel} className="px-4 py-2 rounded-lg bg-rose-600 text-white text-sm font-medium hover:bg-rose-700 ml-auto">
              Cancel Entire Booking
            </button>
          </div>
        </Card>
      )}

      <Card title={`Individual Tickets (${data.tickets.length})`} subtitle={`Active Total: ${data.totalPrice.toFixed(2)} EGP`}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-xs uppercase text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2 pr-4">Ticket #</th>
                <th className="py-2 pr-4">Carriage</th>
                <th className="py-2 pr-4">Seat Position</th>
                <th className="py-2 pr-4">Price</th>
                <th className="py-2 pr-4">Status</th>
                <th className="py-2 text-right">Print</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.tickets.map((t) => (
                <tr key={t.id}>
                  <td className="py-2.5 pr-4 font-mono font-medium">{t.ticketNumber}</td>
                  <td className="py-2.5 pr-4">Carriage {t.carriageNumber}</td>
                  <td className="py-2.5 pr-4">Seat #{t.seatNumber} (Row {t.rowNumber}, Col {t.columnNumber})</td>
                  <td className="py-2.5 pr-4">{t.price.toFixed(2)} EGP</td>
                  <td className="py-2.5 pr-4"><Badge variant={t.status === 'Active' ? 'emerald' : 'slate'}>{t.status}</Badge></td>
                  <td className="py-2.5 text-right">
                    <Link to={`/tickets/${t.id}`} className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-xs font-medium">
                      <Ticket className="w-3.5 h-3.5" /> View / Print
                    </Link>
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

interface TicketDetailDto {
  id: number;
  ticketNumber: string;
  bookingId: number;
  bookingReference: string;
  passengerName: string;
  trainNumber: string;
  trainName: string;
  sourceStation: string;
  sourceCode: string;
  destinationStation: string;
  destinationCode: string;
  departureTime: string;
  arrivalTime?: string;
  carriageNumber: number;
  seatNumber: number;
  rowNumber: number;
  columnNumber: number;
  price: number;
  status: string;
}

export function TicketPrintPage() {
  const { id } = useParams();
  const { data, isLoading, error } = useQuery({
    queryKey: ['ticket-detail', id],
    queryFn: () => apiFetch<TicketDetailDto>(`/api/bookings/tickets/${id}`),
  });

  if (isLoading) return <LoadingState />;
  if (error || !data) return <ErrorBanner message="Ticket not found." />;

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="flex justify-between items-center no-print">
        <Link to={`/bookings/${data.bookingId}`} className="text-sm text-blue-600 hover:underline">← Back to Booking</Link>
        <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium">
          <Printer className="w-4 h-4" /> Print Ticket
        </button>
      </div>
      <div className="rounded-xl border-2 border-slate-900 dark:border-slate-200 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="bg-slate-900 text-white px-6 py-4 flex justify-between items-center">
          <span className="font-bold">RailOpt — Official Railway Ticket</span>
          <span className="font-mono text-sm">{data.ticketNumber}</span>
        </div>
        <div className="p-6 grid sm:grid-cols-2 gap-4 text-sm">
          <div className="space-y-1.5">
            <div><span className="text-slate-500">Passenger:</span> <strong>{data.passengerName}</strong></div>
            <div><span className="text-slate-500">Booking Ref:</span> <strong className="font-mono">{data.bookingReference}</strong></div>
            <div><span className="text-slate-500">Train:</span> <strong>{data.trainNumber} — {data.trainName}</strong></div>
            <div><span className="text-slate-500">From:</span> <strong>{data.sourceStation} ({data.sourceCode})</strong></div>
            <div><span className="text-slate-500">To:</span> <strong>{data.destinationStation} ({data.destinationCode})</strong></div>
          </div>
          <div className="space-y-1.5">
            <div><span className="text-slate-500">Departure:</span> <strong>{new Date(data.departureTime).toLocaleString()}</strong></div>
            {data.arrivalTime && <div><span className="text-slate-500">Arrival:</span> <strong>{new Date(data.arrivalTime).toLocaleString()}</strong></div>}
            <div><span className="text-slate-500">Carriage:</span> <strong>#{data.carriageNumber}</strong></div>
            <div><span className="text-slate-500">Seat:</span> <strong>#{data.seatNumber} (Row {data.rowNumber}, Col {data.columnNumber})</strong></div>
            <div><span className="text-slate-500">Price:</span> <strong>{data.price.toFixed(2)} EGP</strong> · <Badge variant={data.status === 'Active' ? 'emerald' : 'slate'}>{data.status}</Badge></div>
          </div>
        </div>
      </div>
    </div>
  );
}
