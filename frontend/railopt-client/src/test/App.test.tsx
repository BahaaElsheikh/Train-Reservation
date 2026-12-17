import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { SortingReportsPage } from '../pages/admin/SortingReportsPage';
import { AdminLayout } from '../layouts/AdminLayout';
import { AuthProvider } from '../hooks/useAuth';

function renderWithProviders(ui: React.ReactElement, initialEntries = ['/']) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={initialEntries}>
        <AuthProvider>{ui}</AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('RailOpt React Admin UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders unified Admin navigation groups with real routes', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          authenticated: true,
          user: { id: '1', fullName: 'Admin', email: 'admin@railopt.local', phoneNumber: '+20100', roles: ['Admin'], isAdmin: true },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    renderWithProviders(<AdminLayout />, ['/admin']);

    expect(screen.getAllByText('RailOpt Admin').length).toBeGreaterThan(0);
    expect(screen.getByText('Railway Management')).toBeInTheDocument();
    expect(screen.getByText('Analytics & Algorithms')).toBeInTheDocument();
    expect(screen.getByText('Sorting Reports')).toBeInTheDocument();
    expect(screen.getByText('Railway Visualization')).toBeInTheDocument();
  });

  it('dynamically updates sorting criteria when entity category changes and renders report output', async () => {
    const metadata = [
      {
        category: 'Trips',
        key: 'Trips',
        label: 'Train Trips',
        description: 'Scheduled trips',
        criteria: [{ key: 'departureTime', label: 'Earliest Departure', description: '', defaultDirection: 'Ascending' }],
      },
      {
        category: 'Passengers',
        key: 'Passengers',
        label: 'Passengers / Customers',
        description: 'Registered accounts',
        criteria: [{ key: 'totalSpending', label: 'Total Spending (EGP)', description: '', defaultDirection: 'Descending' }],
      },
    ];

    const reportResult = {
      category: 'Passengers / Customers',
      criterionKey: 'totalSpending',
      criterionLabel: 'Total Spending (EGP)',
      algorithmName: 'Merge Sort',
      direction: 'Descending',
      mode: 'Operational Sorting (Live SQL Dataset)',
      recordsProcessed: 2,
      dataFetchMs: 4.2,
      algorithmElapsedMs: 0.15,
      allocatedBytes: 2048,
      correctness: {
        isSortedOrderValid: true,
        recordCountPreserved: true,
        noRecordsLostOrDuplicated: true,
        summary: 'Verified: 2 records',
      },
      datasetInfo: 'RailOpt SQL Server',
      executedAtUtc: new Date().toISOString(),
      previewRows: [
        { id: 'u1', primaryLabel: 'Ahmed', secondaryLabel: 'ahmed@test.com', fields: { totalSpending: 500 } },
        { id: 'u2', primaryLabel: 'Sara', secondaryLabel: 'sara@test.com', fields: { totalSpending: 250 } },
      ],
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes('/api/auth/me')) {
        return new Response(JSON.stringify({ authenticated: true, user: { id: '1', fullName: 'Admin', email: 'a@b.c', phoneNumber: '1', roles: ['Admin'], isAdmin: true } }), { status: 200 });
      }
      if (url.includes('/metadata')) {
        return new Response(JSON.stringify(metadata), { status: 200 });
      }
      if (url.includes('/execute')) {
        return new Response(JSON.stringify(reportResult), { status: 200 });
      }
      return new Response('{}', { status: 200 });
    });

    renderWithProviders(<SortingReportsPage />, ['/admin/reports/sorting']);

    const categorySelect = await screen.findByLabelText('Entity Category');
    fireEvent.change(categorySelect, { target: { value: 'Passengers' } });

    await waitFor(() => {
      expect(screen.getByText('Total Spending (EGP)')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Generate Sorting Report'));

    await waitFor(() => {
      expect(screen.getByText('VERIFIED')).toBeInTheDocument();
      expect(screen.getByText('Ahmed')).toBeInTheDocument();
    });
  });
});
