import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NotificationsSettings from '@/components/NotificationsSettings';
import type { GardenLocation } from '@/lib/gardenLocationSearch';

const state = vi.hoisted(() => ({
  account: 'A', search: vi.fn(), profile: vi.fn(), getSession: vi.fn(), update: vi.fn(), single: vi.fn(), toast: vi.fn(), eq: vi.fn(),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: state.account } }) }));
vi.mock('@/hooks/use-toast', () => ({ toast: state.toast }));
vi.mock('@/hooks/usePushNotifications', () => ({ usePushNotifications: () => ({ supported: false, permission: 'default', isSubscribed: false, loading: false }) }));
vi.mock('@/components/WeeklyEmailSettings', () => ({ default: () => null }));
vi.mock('@/components/NativePushSettings', () => ({ default: () => null }));
vi.mock('@/lib/native', () => ({ isNativeApp: () => false }));
vi.mock('@/lib/api', () => ({ api: { getProfileForAccount: state.profile } }));
vi.mock('@/lib/gardenLocationSearch', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/gardenLocationSearch')>(), searchGardenLocations: state.search,
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  auth: { getSession: state.getSession }, from: () => ({ update: state.update }),
} }));

const linkoping: GardenLocation = { name: 'Linköping', lat: 58.41, lon: 15.62, region: 'Östergötland', country: 'Sverige' };
const umea: GardenLocation = { name: 'Umeå', lat: 63.83, lon: 20.26, region: 'Västerbotten', country: 'Sverige' };
function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const element = () => <QueryClientProvider client={client}><NotificationsSettings /></QueryClientProvider>;
  const view = render(element());
  return { ...view, client, refresh: () => view.rerender(element()) };
}
function search(query = 'Linköping') {
  fireEvent.change(screen.getByRole('searchbox', { name: 'Sök ort' }), { target: { value: query } });
  fireEvent.click(screen.getByRole('button', { name: 'Sök' }));
}

beforeEach(() => {
  vi.resetAllMocks();
  state.account = 'A';
  state.search.mockResolvedValue([linkoping]);
  state.profile.mockImplementation(async (id: string) => ({ user_id: id, location_name: id === 'A' ? 'Tidigare ort' : 'Annat kontos ort' }));
  state.getSession.mockImplementation(async () => ({ data: { session: { user: { id: state.account } } }, error: null }));
  state.update.mockReturnValue({ eq: state.eq });
  state.eq.mockReturnValue({ select: () => ({ single: state.single }) });
  state.single.mockResolvedValue({ data: { user_id: 'A' }, error: null });
});
afterEach(cleanup);

describe('settings shares the authenticated place search', () => {
  it('searches explicitly with the account, then only confirms a saved location after the database accepts it', async () => {
    const view = show();
    await screen.findByText('(nu: Tidigare ort)');
    expect(state.search).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sök' })).toBeDisabled();
    search();
    const match = await screen.findByRole('button', { name: 'Linköping, Östergötland, Sverige' });
    expect(state.search).toHaveBeenCalledWith('Linköping', expect.any(AbortSignal), 'A');
    expect(state.update).not.toHaveBeenCalled();
    state.profile.mockResolvedValue({ user_id: 'A', location_name: 'Linköping' });
    const invalidate = vi.spyOn(view.client, 'invalidateQueries');
    fireEvent.click(match);
    await waitFor(() => expect(state.toast).toHaveBeenCalledWith({ title: 'Ort satt till Linköping' }));
    expect(state.update).toHaveBeenCalledWith({ location_name: 'Linköping', location_lat: 58.41, location_lon: 15.62 });
    expect(state.eq).toHaveBeenCalledWith('user_id', 'A');
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['garden-forecast', 'A'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['rain-history', 'A'] });
    expect(screen.getByText('(nu: Linköping)')).toBeInTheDocument();
  });

  it('keeps the previous saved place and retryable results on a failed or empty database update', async () => {
    state.single.mockResolvedValue({ data: null, error: null });
    show();
    await screen.findByText('(nu: Tidigare ort)');
    search();
    fireEvent.click(await screen.findByRole('button', { name: 'Linköping, Östergötland, Sverige' }));
    await waitFor(() => expect(state.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Orten kunde inte sparas' })));
    expect(screen.getByText('(nu: Tidigare ort)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Linköping, Östergötland, Sverige' })).toBeEnabled();
    expect(state.toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Ort satt till Linköping' }));
  });

  it('cancels a changed query and ignores a late provider response', async () => {
    let first!: (places: GardenLocation[]) => void;
    state.search.mockImplementationOnce(() => new Promise(resolve => { first = resolve; })).mockResolvedValueOnce([umea]);
    show();
    search();
    const firstSignal = state.search.mock.calls[0][1] as AbortSignal;
    fireEvent.keyDown(screen.getByRole('searchbox'), { key: 'Enter' });
    expect(state.search).toHaveBeenCalledTimes(1);
    search('Umeå');
    expect(firstSignal.aborted).toBe(true);
    await screen.findByRole('button', { name: 'Umeå, Västerbotten, Sverige' });
    await act(async () => { first([linkoping]); });
    expect(screen.queryByRole('button', { name: 'Linköping, Östergötland, Sverige' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Umeå, Västerbotten, Sverige' })).toBeInTheDocument();
  });

  it('discards results after account change and aborts when unmounted', async () => {
    let finish!: (places: GardenLocation[]) => void;
    state.search.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const view = show();
    search();
    const signal = state.search.mock.calls[0][1] as AbortSignal;
    state.account = 'B';
    view.refresh();
    expect(signal.aborted).toBe(true);
    await act(async () => { finish([linkoping]); });
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Linköping, Östergötland, Sverige' })).not.toBeInTheDocument();
    state.search.mockImplementationOnce(() => new Promise(() => {}));
    search('Umeå');
    const nextSignal = state.search.mock.calls[1][1] as AbortSignal;
    view.unmount();
    expect(nextSignal.aborted).toBe(true);
  });

  it('rejects a save if auth has moved to another account before the mutation', async () => {
    state.getSession.mockResolvedValue({ data: { session: { user: { id: 'B' } } }, error: null });
    show();
    search();
    fireEvent.click(await screen.findByRole('button', { name: 'Linköping, Östergötland, Sverige' }));
    await waitFor(() => expect(state.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Orten kunde inte sparas' })));
    expect(state.update).not.toHaveBeenCalled();
  });

  it('ignores a save completion after the account changes', async () => {
    let finish!: (result: unknown) => void;
    state.single.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const view = show();
    search();
    fireEvent.click(await screen.findByRole('button', { name: 'Linköping, Östergötland, Sverige' }));
    await waitFor(() => expect(state.single).toHaveBeenCalledOnce());
    state.account = 'B';
    view.refresh();
    await act(async () => { finish({ data: { user_id: 'A' }, error: null }); });
    expect(state.toast).not.toHaveBeenCalled();
    expect(screen.queryByText('(nu: Linköping)')).not.toBeInTheDocument();
  });

  it('distinguishes provider failure from an empty search', async () => {
    state.search.mockRejectedValueOnce(new Error('private upstream details')).mockResolvedValueOnce([]);
    show();
    search();
    expect(await screen.findByRole('alert')).toHaveTextContent('inte tillgänglig');
    expect(screen.queryByText(/private upstream/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sök' }));
    expect(await screen.findByText('Ingen ort hittades. Prova ett annat namn.')).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
