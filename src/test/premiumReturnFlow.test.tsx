import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Premium from '@/pages/Premium';

const state = vi.hoisted(() => ({
  user: { id: 'A', subscription_status: 'free', access_type: 'free', can_manage_subscription: false } as Record<string, unknown>,
  refreshProfile: vi.fn(), toast: vi.fn(), trackOnce: vi.fn(), trackEvent: vi.fn(), invoke: vi.fn(),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: state.user, refreshProfile: state.refreshProfile }) }));
vi.mock('@/hooks/use-toast', () => ({ toast: state.toast }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: state.invoke } } }));
vi.mock('@/lib/analytics', () => ({ trackEvent: state.trackEvent }));
vi.mock('@/lib/plausible', () => ({ track: vi.fn(), trackOnce: state.trackOnce }));
vi.mock('@/lib/native', () => ({ isNativeApp: () => false }));

function show(success = true) { return render(<MemoryRouter initialEntries={['/app/premium' + (success ? '?success=true' : '')]}><Premium /></MemoryRouter>); }
beforeEach(() => {
  vi.clearAllMocks();
  state.user = { id: 'A', subscription_status: 'free', access_type: 'free', can_manage_subscription: false };
});

describe('return from Plus checkout', () => {
  it('does not confirm a signup trial as a paid checkout and offers a status retry', async () => {
    state.refreshProfile.mockResolvedValue({ id: 'A', access_type: 'trial', is_premium: true, can_manage_subscription: false });
    show();
    expect(await screen.findByText('Vi väntar på betalningsbekräftelsen')).toBeInTheDocument();
    expect(state.toast).not.toHaveBeenCalled();
    expect(state.trackOnce).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Beställ med betalningsskyldighet' })).toBeNull();
    state.refreshProfile.mockResolvedValue({ id: 'A', access_type: 'stripe', is_premium: true, can_manage_subscription: true });
    fireEvent.click(screen.getByRole('button', { name: 'Kontrollera igen' }));
    await waitFor(() => expect(state.toast).toHaveBeenCalledOnce());
    expect(await screen.findByText(/Din Plus-tillgång är uppdaterad/)).toBeInTheDocument();
    expect(state.trackOnce).not.toHaveBeenCalled();
    expect(state.trackEvent).not.toHaveBeenCalled();
  });
  it('shows a service error without revealing backend details and can retry', async () => {
    state.refreshProfile.mockRejectedValue(new Error('private service detail'));
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent('Abonnemanget kunde inte kontrolleras');
    expect(screen.queryByText('private service detail')).toBeNull();
    expect(screen.getByRole('button', { name: 'Kontrollera igen' })).toBeEnabled();
  });
  it('does not act on a verification that finishes after navigation away', async () => {
    let resolve!: (profile: unknown) => void;
    state.refreshProfile.mockReturnValue(new Promise(done => { resolve = done; }));
    const page = show(); page.unmount();
    resolve({ id: 'A', access_type: 'stripe', can_manage_subscription: true });
    await Promise.resolve();
    expect(state.toast).not.toHaveBeenCalled();
    expect(state.trackOnce).not.toHaveBeenCalled();
  });
  it('shows an existing grant without offering an unnecessary new payment', () => {
    state.user = { id: 'A', subscription_status: 'premium', is_premium: true, access_type: 'granted', can_manage_subscription: false };
    show(false);
    expect(screen.getByRole('link', { name: 'Till min odling' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Beställ med betalningsskyldighet' })).toBeNull();
  });
});
