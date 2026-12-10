import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mocks = vi.hoisted(() => ({
  account: 'grower-a', sowings: vi.fn(), create: vi.fn(), beds: vi.fn(), profile: vi.fn(), toast: vi.fn(), activity: vi.fn(), trackOnce: vi.fn(),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: mocks.account, subscription_status: 'premium' } }) }));
vi.mock('@/hooks/use-toast', () => ({ toast: mocks.toast }));
vi.mock('@/lib/analytics', () => ({ recordProductActivity: mocks.activity }));
vi.mock('@/lib/plausible', () => ({ trackOnce: mocks.trackOnce }));
vi.mock('@/lib/api', () => ({ api: { getSowings: mocks.sowings, createSowing: mocks.create, getBeds: mocks.beds, getProfileForAccount: mocks.profile } }));
vi.mock('@/lib/native', () => ({ isNativeApp: () => false }));
vi.mock('@/components/animations', () => ({
  FadeIn: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  StaggerContainer: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  StaggerItem: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('@/components/AskGroButton', () => ({ default: () => null }));
vi.mock('@/components/ConfirmDeleteButton', () => ({ default: () => null }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => {
  const query = {
    select: () => query, eq: () => query,
    order: async () => ({ data: [], error: null }), not: async () => ({ data: [], error: null }),
  };
  return query;
} } }));
import Sowings from '@/pages/Sowings';

type Saved = { id: string; user_id: string; variety: string; bed_id: string | null; sow_date: string; type: string; status: string; plant_kind: string };
const saved = (id = 'saved-sowing', user_id = 'grower-a'): Saved => ({ id, user_id, variety: 'Tomat Sungold', bed_id: 'bed-a', sow_date: '2026-04-28', type: 'indoor', status: 'sown', plant_kind: 'edible' });
let rows: Saved[];
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function Destination() {
  const location = useLocation();
  return <pre data-testid="destination">{JSON.stringify({ path: location.pathname, state: location.state })}</pre>;
}
function show(state: Record<string, unknown> = { sourceAccountId: 'grower-a', prefill: { variety: 'Tomat Sungold', bed_id: 'bed-a', type: 'indoor', sow_date: '2026-04-28' } }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  function App() {
    return <QueryClientProvider client={client}><MemoryRouter initialEntries={[{ pathname: '/app/sowings', state }]}><Routes>
      <Route path="/app/sowings" element={<Sowings />} /><Route path="*" element={<Destination />} />
    </Routes></MemoryRouter></QueryClientProvider>;
  }
  const view = render(<App />);
  return { client, switchAccount: (id: string) => { mocks.account = id; view.rerender(<App />); } };
}
async function loaded(client: QueryClient, account = 'grower-a') {
  await waitFor(() => {
    expect(client.getQueryState(['sowings', account])?.status).toBe('success');
    expect(client.getQueryState(['sowings', account])?.fetchStatus).toBe('idle');
  });
}
beforeEach(() => {
  vi.clearAllMocks(); mocks.account = 'grower-a'; rows = [];
  mocks.sowings.mockImplementation(async () => [...rows]);
  mocks.beds.mockResolvedValue([{ id: 'bed-a', user_id: 'grower-a', name: 'Växthuset' }]);
  mocks.profile.mockImplementation(async (id: string) => ({ user_id: id, climate_zone: 3 }));
  mocks.create.mockImplementation(async () => { const result = saved(); rows.push(result); return result; });
});
afterEach(cleanup);

describe('optional first photo after a saved sowing', () => {
  it('only offers a photo after confirmation and preserves the exact saved identity and account', async () => {
    const pending = deferred<Saved>();
    mocks.create.mockReturnValue(pending.promise);
    const { client } = show(); await loaded(client);
    fireEvent.click(screen.getByRole('button', { name: 'Spara sådd' }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ variety: 'Tomat Sungold', bed_id: 'bed-a' }), 'grower-a');
    expect(screen.queryByRole('heading', { name: 'Första sådden sparad' })).not.toBeInTheDocument();
    const result = { ...saved('canonical-id'), bed_id: 'saved-bed', variety: 'Sparad Sungold' };
    rows.push(result); await act(async () => { pending.resolve(result); });
    expect(await screen.findByRole('heading', { name: 'Första sådden sparad' })).toBeVisible();
    expect(screen.getByText(/Sparad Sungold · 28 april 2026/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Lägg till foto' }));
    expect(JSON.parse((await screen.findByTestId('destination')).textContent!)).toEqual({ path: '/app/photos', state: {
      sourceAccountId: 'grower-a', openUpload: true, filterSowing: 'canonical-id', prefill: { sowing_id: 'canonical-id', bed_id: 'saved-bed' },
    } });
  });

  it('makes Later dismiss the optional step without navigation or another save', async () => {
    const { client } = show(); await loaded(client);
    fireEvent.click(screen.getByRole('button', { name: 'Spara sådd' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Senare' }));
    expect(screen.queryByRole('heading', { name: 'Första sådden sparad' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('destination')).not.toBeInTheDocument();
    await act(async () => { await client.invalidateQueries({ queryKey: ['sowings'] }); });
    expect(screen.queryByRole('button', { name: 'Senare' })).not.toBeInTheDocument();
    expect(mocks.create).toHaveBeenCalledOnce();
  });

  it('counts earlier finished sowings even when they are hidden by the Active filter', async () => {
    rows = [{ ...saved('last-year'), status: 'done' }];
    const { client } = show(); await loaded(client);
    fireEvent.click(screen.getByRole('button', { name: 'Spara sådd' }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith({ title: 'Sådd registrerad! 🌱' }));
    expect(screen.queryByRole('heading', { name: 'Första sådden sparad' })).not.toBeInTheDocument();
    expect(mocks.trackOnce).not.toHaveBeenCalled();
  });

  it('does not interpret a failed history read as an empty garden', async () => {
    mocks.sowings.mockRejectedValue(new Error('offline'));
    const { client } = show();
    await waitFor(() => expect(client.getQueryState(['sowings', 'grower-a'])?.status).toBe('error'));
    fireEvent.click(screen.getByRole('button', { name: 'Spara sådd' }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith({ title: 'Sådd registrerad! 🌱' }));
    expect(screen.queryByRole('heading', { name: 'Första sådden sparad' })).not.toBeInTheDocument();
  });

  it('does not call it the first sowing if another saved sowing arrives while this save is pending', async () => {
    const pending = deferred<Saved>(); mocks.create.mockReturnValue(pending.promise);
    const { client } = show(); await loaded(client);
    fireEvent.click(screen.getByRole('button', { name: 'Spara sådd' }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());
    rows.push(saved('from-another-tab'));
    await act(async () => { await client.invalidateQueries({ queryKey: ['sowings'] }); });
    rows.push(saved()); await act(async () => { pending.resolve(saved()); });
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith({ title: 'Sådd registrerad! 🌱' }));
    expect(screen.queryByRole('heading', { name: 'Första sådden sparad' })).not.toBeInTheDocument();
  });

  it('ignores a read started before the save instead of replacing the confirmed new row with old empty data', async () => {
    const oldRead = deferred<Saved[]>(); mocks.sowings.mockReturnValueOnce(oldRead.promise);
    const { client } = show();
    fireEvent.click(screen.getByRole('button', { name: 'Spara sådd' }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith({ title: 'Sådd registrerad! 🌱' }));
    await loaded(client);
    await act(async () => { oldRead.resolve([]); });
    expect(client.getQueryData<Saved[]>(['sowings', 'grower-a'])?.map(row => row.id)).toEqual(['saved-sowing']);
    expect(screen.queryByRole('heading', { name: 'Första sådden sparad' })).not.toBeInTheDocument();
  });

  it('keeps the draft on failure and offers a photo only after a successful retry', async () => {
    mocks.create.mockRejectedValueOnce(new Error('save failed'));
    const { client } = show(); await loaded(client);
    fireEvent.click(screen.getByRole('button', { name: 'Spara sådd' }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Kunde inte spara sådden' })));
    expect(screen.getByLabelText('Sort')).toHaveValue('Tomat Sungold');
    expect(screen.queryByRole('heading', { name: 'Första sådden sparad' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Spara sådd' }));
    expect(await screen.findByRole('heading', { name: 'Första sådden sparad' })).toBeVisible();
    expect(mocks.create).toHaveBeenCalledTimes(2);
  });

  it('blocks a double click before React can disable the save button', async () => {
    const pending = deferred<Saved>(); mocks.create.mockReturnValue(pending.promise);
    const { client } = show(); await loaded(client);
    const button = screen.getByRole('button', { name: 'Spara sådd' });
    act(() => { button.click(); button.click(); });
    await waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());
    expect(screen.getByLabelText('Sort')).toBeDisabled();
    rows.push(saved()); await act(async () => { pending.resolve(saved()); });
    expect(await screen.findByRole('heading', { name: 'Första sådden sparad' })).toBeVisible();
  });

  it('ignores A’s late success after switching to B and clears the old form', async () => {
    const pending = deferred<Saved>(); mocks.create.mockReturnValue(pending.promise);
    const { client, switchAccount } = show(); await loaded(client);
    fireEvent.click(screen.getByRole('button', { name: 'Spara sådd' }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledOnce());
    switchAccount('grower-b'); await loaded(client, 'grower-b');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    rows.push(saved()); await act(async () => { pending.resolve(saved()); });
    expect(screen.queryByRole('heading', { name: 'Första sådden sparad' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('destination')).not.toBeInTheDocument();
    expect(mocks.toast).not.toHaveBeenCalled();
    expect(mocks.activity).not.toHaveBeenCalled();
  });

  it('removes a visible first-photo prompt on an account switch', async () => {
    const { client, switchAccount } = show(); await loaded(client);
    fireEvent.click(screen.getByRole('button', { name: 'Spara sådd' }));
    await screen.findByRole('heading', { name: 'Första sådden sparad' });
    switchAccount('grower-b'); await loaded(client, 'grower-b');
    expect(screen.queryByRole('button', { name: 'Lägg till foto' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Tomat Sungold/)).not.toBeInTheDocument();
  });

  it('ignores a mismatched account returned from a save', async () => {
    mocks.create.mockResolvedValue(saved('wrong-owner', 'grower-b'));
    const { client } = show(); await loaded(client);
    fireEvent.click(screen.getByRole('button', { name: 'Spara sådd' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Spara sådd' })).toBeEnabled());
    expect(mocks.create).toHaveBeenCalledOnce();
    expect(screen.queryByRole('heading', { name: 'Första sådden sparad' })).not.toBeInTheDocument();
    expect(mocks.activity).not.toHaveBeenCalled();
  });

  it('hides an obsolete offer when the saved sowing no longer exists', async () => {
    const { client } = show(); await loaded(client);
    fireEvent.click(screen.getByRole('button', { name: 'Spara sådd' }));
    await screen.findByRole('heading', { name: 'Första sådden sparad' });
    rows = [];
    await act(async () => { await client.invalidateQueries({ queryKey: ['sowings'] }); });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Lägg till foto' })).not.toBeInTheDocument());
  });
});
