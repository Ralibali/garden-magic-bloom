import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PlatformOverview from '@/components/admin/PlatformOverview';
import UserActivityFeed from '@/components/admin/UserActivityFeed';
import AnalyticsDashboard from '@/components/admin/AnalyticsDashboard';

const mocks = vi.hoisted(() => ({ read: vi.fn(), rpc: vi.fn(), from: vi.fn(), accountId: 'admin-a' }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: mocks.from, rpc: mocks.rpc } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: mocks.accountId } }) }));
vi.mock('recharts', async importOriginal => ({
  ...await importOriginal<typeof import('recharts')>(),
  ResponsiveContainer: () => null,
}));

function renderQuery(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(children, { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.accountId = 'admin-a';
  mocks.read.mockResolvedValue({ data: [], error: null });
  mocks.rpc.mockResolvedValue({ data: [], error: null });
  mocks.from.mockImplementation((table: string) => {
    let readKey = table;
    const request = {
      select: () => request,
      order: () => request,
      limit: () => request,
      gte: () => request,
      lt: () => { readKey = `${table}:previous`; return request; },
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => mocks.read(readKey).then(resolve, reject),
    };
    return request;
  });
});

afterEach(cleanup);

describe('admin metrics depend on observed data', () => {
  it.each(['page_views', 'page_views:previous', 'click_events'])('does not present traffic metrics when %s is unavailable', async failedRead => {
    mocks.read.mockImplementation((read: string) => Promise.resolve(read === failedRead
      ? { data: null, error: new Error('Offline') }
      : { data: [], error: null }));
    renderQuery(<AnalyticsDashboard />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Webbtrafiken kunde inte hämtas');
    expect(screen.queryByText('Uppmätta sessioner')).not.toBeInTheDocument();

    mocks.read.mockResolvedValue({ data: [], error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Försök igen' }));
    expect(await screen.findByText('Uppmätta sessioner')).toBeInTheDocument();
    expect(screen.getByText('Samtyckesbaserad trafik på publika webbsidor.', { exact: false })).toBeInTheDocument();
    expect(mocks.read.mock.calls.filter(([read]) => read === failedRead)).toHaveLength(2);
  });

  it('does not reuse another account’s observed traffic while the new account is loading', async () => {
    const view = renderQuery(<AnalyticsDashboard />);
    expect(await screen.findByText('Uppmätta sessioner')).toBeInTheDocument();
    mocks.accountId = 'admin-b';
    mocks.read.mockImplementation(() => new Promise(() => {}));
    view.rerender(<AnalyticsDashboard />);
    expect(screen.getByRole('status', { name: 'Hämtar webbtrafik' })).toBeInTheDocument();
    expect(screen.queryByText('Uppmätta sessioner')).not.toBeInTheDocument();
  });

  it.each(['profiles', 'page_views', 'sowings', 'harvests', 'blog_posts', 'feedback'])('does not replace a failed %s read with zero metrics', async failedTable => {
    mocks.read.mockImplementation((table: string) => Promise.resolve(table === failedTable
      ? { data: null, error: new Error('Offline') }
      : { data: [], error: null }));
    renderQuery(<PlatformOverview />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Plattformsöversikten kunde inte hämtas');
    expect(screen.queryByText('Användare totalt')).not.toBeInTheDocument();
    expect(screen.queryByText('Kontostatus')).not.toBeInTheDocument();

    mocks.read.mockResolvedValue({ data: [], error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Försök igen' }));
    expect(await screen.findByText('Användare totalt')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(mocks.read.mock.calls.filter(([table]) => table === failedTable)).toHaveLength(2);
  });

  it('waits for all requested sources before presenting their counts', async () => {
    let finishHarvests!: (value: { data: never[]; error: null }) => void;
    const harvestRequest = new Promise(resolve => { finishHarvests = resolve; });
    mocks.read.mockImplementation((table: string) => table === 'harvests'
      ? harvestRequest
      : Promise.resolve({ data: [], error: null }));
    renderQuery(<PlatformOverview />);
    expect(await screen.findByRole('status', { name: 'Hämtar plattformsöversikt' })).toBeInTheDocument();
    expect(screen.queryByText('Total skörd')).not.toBeInTheDocument();
    finishHarvests({ data: [], error: null });
    expect(await screen.findByText('Total skörd')).toBeInTheDocument();
  });

  it('does not label a failed activity read as no activity and retries the request', async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: new Error('Offline') });
    renderQuery(<UserActivityFeed />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Aktiviteten kunde inte hämtas');
    expect(screen.queryByText('Händelser idag')).not.toBeInTheDocument();
    expect(screen.queryByText('Inga händelser matchar filtret.')).not.toBeInTheDocument();

    mocks.rpc.mockResolvedValue({ data: [{ activity_id: 'sowing-a', user_id: 'user-a', activity_type: 'sowing', title: 'Rädisor', display_name: 'Lina', occurred_at: new Date().toISOString() }], error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Försök igen' }));
    expect(await screen.findByText('Lina')).toBeInTheDocument();
    expect(screen.getByText('Användare i urvalet')).toBeInTheDocument();
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
  });
});
