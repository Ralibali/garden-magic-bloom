import type { ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Odlingsplan from '@/pages/Odlingsplan';

const state = vi.hoisted(() => ({ user: { id: 'A' }, save: vi.fn(), toast: vi.fn() }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: state.user, loading: false }) }));
vi.mock('@/lib/api', () => ({ api: { saveSowingCalendarForAccount: state.save } }));
vi.mock('@/hooks/use-toast', () => ({ toast: state.toast }));
vi.mock('@/hooks/useSeo', () => ({ Seo: () => null }));
vi.mock('@/components/PublicLayout', () => ({ default: ({ children }: { children: ReactNode }) => children }));
vi.mock('@/components/PublicEmailCapture', () => ({ default: () => null }));
vi.mock('@/components/CalendarCrossLink', () => ({ default: () => null }));

function Page() { const location = useLocation(); return <><output aria-label="adress">{location.pathname}</output><Odlingsplan /></>; }
function show() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const children = () => <QueryClientProvider client={client}><MemoryRouter initialEntries={['/odlingsplan']}><Page /></MemoryRouter></QueryClientProvider>;
  const page = render(children());
  return { ...page, rerender: () => page.rerender(children()) };
}
beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); state.user = { id: 'A' }; vi.spyOn(window, 'scrollTo').mockImplementation(() => {}); });

describe('public plan through a returning account', () => {
  it('unlocks saving for the new account and ignores the old account’s late navigation', async () => {
    let resolve!: (value: unknown) => void;
    state.save.mockReturnValueOnce(new Promise(done => { resolve = done; })).mockResolvedValueOnce({});
    const page = show();
    fireEvent.click(screen.getByRole('button', { name: 'Skapa min odlingsplan' }));
    fireEvent.click(screen.getByRole('button', { name: 'Spara planen i min dagbok' }));
    expect(screen.getByRole('button', { name: 'Sparar…' })).toBeDisabled();
    state.user = { id: 'B' }; page.rerender();
    expect(await screen.findByRole('button', { name: 'Spara planen i min dagbok' })).toBeEnabled();
    await act(async () => { resolve({}); });
    expect(screen.getByLabelText('adress')).toHaveTextContent('/odlingsplan');
    fireEvent.click(screen.getByRole('button', { name: 'Spara planen i min dagbok' }));
    await waitFor(() => expect(screen.getByLabelText('adress')).toHaveTextContent('/app'));
    expect(state.save).toHaveBeenNthCalledWith(1, expect.objectContaining({ type: 'odlingsplan', crops: expect.any(Array) }), 'A');
    expect(state.save).toHaveBeenNthCalledWith(2, expect.objectContaining({ type: 'odlingsplan', crops: expect.any(Array) }), 'B');
  });

  it('does not claim clipboard success when the browser refuses copying', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) } });
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Skapa min odlingsplan' }));
    fireEvent.click(screen.getByRole('button', { name: 'Kopiera text' }));
    expect(await screen.findByText(/Texten kunde inte kopieras automatiskt/)).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('button', { name: 'Kopierat!' })).toBeNull();
  });
});
