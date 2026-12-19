import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';

const mocks = vi.hoisted(() => ({
  listener: undefined as ((event: AuthChangeEvent, session: Session | null) => void) | undefined,
  getSession: vi.fn(),
  getUser: vi.fn(),
  getAccess: vi.fn(),
  signInWithPassword: vi.fn(),
  signUp: vi.fn(),
  clear: vi.fn(),
  trackEvent: vi.fn(),
  plausibleEvent: vi.fn(),
  sendAnalyticsEvent: vi.fn(),
  isNativeApp: vi.fn(),
}));

vi.mock('@tanstack/react-query', () => {
  const queryClient = { clear: mocks.clear };
  return { useQueryClient: () => queryClient };
});
vi.mock('@/lib/native', () => ({ isNativeApp: mocks.isNativeApp, authWebOrigin: () => 'https://odlingsdagboken.com' }));
vi.mock('@/lib/ga4Runtime', () => ({ sendAnalyticsEvent: mocks.sendAnalyticsEvent }));
vi.mock('@/lib/analytics', () => ({ trackEvent: mocks.trackEvent, markLeadConverted: vi.fn() }));
vi.mock('@/lib/plausible', () => ({ plausibleEvent: mocks.plausibleEvent, track: vi.fn(), trackOnce: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    auth: {
      getSession: mocks.getSession,
      getUser: mocks.getUser,
      signInWithPassword: mocks.signInWithPassword,
      signUp: mocks.signUp,
      onAuthStateChange: (listener: typeof mocks.listener) => {
        mocks.listener = listener;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
    functions: { invoke: mocks.getAccess },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
  },
}));

import { AuthProvider, useAuth } from './useAuth';

const user = { id: 'user-test', email: 'private@example.com', user_metadata: {} } as User;
const session = { user } as Session;
const completed = () => mocks.plausibleEvent.mock.calls.filter(([event]) => event === 'Login Completed');

async function mountAuth() {
  const hook = renderHook(useAuth, { wrapper: ({ children }) => <AuthProvider>{children}</AuthProvider> });
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isNativeApp.mockReturnValue(false);
  mocks.getAccess.mockReset().mockResolvedValue({ data: null });
  mocks.getSession.mockResolvedValue({ data: { session: null } });
  mocks.getUser.mockResolvedValue({ data: { user }, error: null });
  mocks.trackEvent.mockResolvedValue(undefined);
  mocks.signInWithPassword.mockResolvedValue({ data: { user, session }, error: null });
});

describe('login completion telemetry', () => {
  it('restores a session and handles repeated SIGNED_IN without recording a login', async () => {
    mocks.getSession.mockResolvedValue({ data: { session } });
    const hook = await mountAuth();
    await act(async () => {
      mocks.listener?.('INITIAL_SESSION', session);
      mocks.listener?.('SIGNED_IN', session);
      mocks.listener?.('TOKEN_REFRESHED', session);
      mocks.listener?.('SIGNED_IN', session);
    });
    expect(hook.result.current.isAuthenticated).toBe(true);
    expect(completed()).toEqual([]);
    expect(mocks.trackEvent).not.toHaveBeenCalledWith('login_completed', expect.anything());
    expect(mocks.sendAnalyticsEvent).not.toHaveBeenCalled();
  });

  it('records one completion only after a successful explicit password login', async () => {
    const hook = await mountAuth();
    mocks.signInWithPassword.mockImplementationOnce(async () => {
      mocks.listener?.('SIGNED_IN', session);
      expect(completed()).toEqual([]);
      return { data: { user, session }, error: null };
    });
    await act(async () => { await hook.result.current.login(user.email, 'password'); });
    await act(async () => { mocks.listener?.('SIGNED_IN', session); });
    expect(hook.result.current.user?.id).toBe(user.id);
    expect(completed()).toEqual([['Login Completed', { method: 'email' }]]);
    expect(mocks.trackEvent.mock.calls.filter(([event]) => event === 'login_completed'))
      .toEqual([['login_completed', { method: 'email' }]]);
    expect(mocks.sendAnalyticsEvent).toHaveBeenCalledExactlyOnceWith('login', { props: { method: 'email' } });
  });

  it('does not label an OAuth session as an email login', async () => {
    const hook = await mountAuth();
    await act(async () => {
      mocks.listener?.('SIGNED_IN', { ...session, user: { ...user, app_metadata: { provider: 'google' } } });
    });
    expect(hook.result.current.isAuthenticated).toBe(true);
    expect(completed()).toEqual([]);
    expect(mocks.sendAnalyticsEvent).not.toHaveBeenCalled();
  });

  it('preserves a failed login and sends no completion', async () => {
    mocks.signInWithPassword.mockResolvedValue({ data: { user: null, session: null }, error: { message: 'Invalid password' } });
    const hook = await mountAuth();
    await act(async () => {
      await expect(hook.result.current.login(user.email, 'wrong')).rejects.toThrow('Invalid password');
    });
    expect(hook.result.current.isAuthenticated).toBe(false);
    expect(completed()).toEqual([]);
    expect(mocks.sendAnalyticsEvent).not.toHaveBeenCalled();
  });

  it('requires a returned session before recording a completion', async () => {
    mocks.signInWithPassword.mockResolvedValue({ data: { user, session: null }, error: null });
    const hook = await mountAuth();
    await act(async () => { await hook.result.current.login(user.email, 'password'); });
    expect(completed()).toEqual([]);
    expect(mocks.sendAnalyticsEvent).not.toHaveBeenCalled();
  });

  it('does not send the browser login event in the native app', async () => {
    mocks.isNativeApp.mockReturnValue(true);
    const hook = await mountAuth();
    await act(async () => { await hook.result.current.login(user.email, 'password'); });
    expect(hook.result.current.isAuthenticated).toBe(true);
    expect(mocks.sendAnalyticsEvent).not.toHaveBeenCalled();
  });
});

describe('kontoåterställning och abonnemang', () => {
  it('behåller känd Plus-tillgång om en uttrycklig statuskontroll misslyckas', async () => {
    mocks.getAccess.mockResolvedValue({ data: { subscribed: true, access_type: 'stripe', can_manage_subscription: true } });
    mocks.getSession.mockResolvedValue({ data: { session } });
    const hook = await mountAuth();
    await waitFor(() => expect(hook.result.current.user?.is_premium).toBe(true));
    mocks.getAccess.mockResolvedValue({ data: null, error: new Error('offline') });
    await act(async () => { await expect(hook.result.current.refreshProfile()).rejects.toThrow('Abonnemanget kunde inte kontrolleras'); });
    expect(hook.result.current.user?.access_type).toBe('stripe');
    expect(hook.result.current.user?.is_premium).toBe(true);
  });

  it('låter en bekräftad uppdatering vinna över äldre profilhämtning', async () => {
    let resolveOld!: (value: unknown) => void;
    mocks.getAccess.mockReturnValueOnce(new Promise(done => { resolveOld = done; }));
    mocks.getSession.mockResolvedValue({ data: { session } });
    const hook = await mountAuth();
    await waitFor(() => expect(mocks.getAccess).toHaveBeenCalledOnce());
    mocks.getAccess.mockResolvedValue({ data: { subscribed: true, access_type: 'stripe', can_manage_subscription: true } });
    await act(async () => { await hook.result.current.refreshProfile(); });
    await act(async () => { resolveOld({ data: { subscribed: false, access_type: 'free', can_manage_subscription: false } }); });
    expect(hook.result.current.user?.is_premium).toBe(true);
    expect(hook.result.current.user?.access_type).toBe('stripe');
  });

  it('låter en bekräftad uppdatering vinna över äldre lösenordsinloggning', async () => {
    let resolveOld!: (value: unknown) => void;
    mocks.getAccess.mockReturnValueOnce(new Promise(done => { resolveOld = done; }));
    const hook = await mountAuth();
    await act(async () => { await hook.result.current.login(user.email, 'password'); });
    mocks.getAccess.mockResolvedValue({ data: { subscribed: true, access_type: 'stripe', can_manage_subscription: true } });
    await act(async () => { await hook.result.current.refreshProfile(); });
    await act(async () => { resolveOld({ data: { subscribed: false, access_type: 'free', can_manage_subscription: false } }); });
    expect(hook.result.current.user?.is_premium).toBe(true);
    expect(hook.result.current.user?.access_type).toBe('stripe');
  });
  it('ignorerar ett försenat lagringssvar efter inloggning', async () => {
    let resolveInitial!: (value: unknown) => void;
    mocks.getSession.mockReturnValue(new Promise(resolve => { resolveInitial = resolve; }));
    const hook = renderHook(useAuth, { wrapper: ({ children }) => <AuthProvider>{children}</AuthProvider> });
    await act(async () => { mocks.listener?.('SIGNED_IN', session); });
    await act(async () => { resolveInitial({ data: { session: null } }); });
    expect(hook.result.current.user?.id).toBe(user.id);
  });

  it('återskapar inte användaren efter utloggning när ett sessionssvar kommer sent', async () => {
    let resolveInitial!: (value: unknown) => void;
    mocks.getSession.mockReturnValue(new Promise(resolve => { resolveInitial = resolve; }));
    const hook = renderHook(useAuth, { wrapper: ({ children }) => <AuthProvider>{children}</AuthProvider> });
    await act(async () => { mocks.listener?.('SIGNED_OUT', null); });
    await act(async () => { resolveInitial({ data: { session } }); });
    expect(hook.result.current.isAuthenticated).toBe(false);
  });

  it('behåller användarens Plus-status när samma token förnyas', async () => {
    mocks.getAccess.mockResolvedValue({ data: { subscribed: true, access_type: 'grant' } });
    mocks.getSession.mockResolvedValue({ data: { session } });
    const hook = await mountAuth();
    await waitFor(() => expect(hook.result.current.user?.is_premium).toBe(true));
    await act(async () => { mocks.listener?.('TOKEN_REFRESHED', session); });
    expect(hook.result.current.user?.is_premium).toBe(true);
  });

  it('nollställer behörigheter när ett annat konto blir aktivt', async () => {
    mocks.getAccess.mockResolvedValueOnce({ data: { subscribed: true, access_type: 'grant' } });
    mocks.getSession.mockResolvedValue({ data: { session } });
    const hook = await mountAuth();
    await waitFor(() => expect(hook.result.current.user?.is_premium).toBe(true));
    await act(async () => { mocks.listener?.('SIGNED_IN', { ...session, user: { ...user, id: 'other-user' } }); });
    expect(hook.result.current.user?.id).toBe('other-user');
    expect(hook.result.current.user?.is_premium).toBe(false);
  });

  it('låter e-postinloggning slutföras när statistiktjänsten fallerar', async () => {
    mocks.trackEvent.mockRejectedValue(new Error('unavailable'));
    const hook = await mountAuth();
    await act(() => hook.result.current.login(user.email, 'password'));
    expect(hook.result.current.user?.id).toBe(user.id);
  });
});

describe('registration referral and CAPTCHA', () => {
  const created = { data: { user: { id: 'new-user', email: 'new@example.test', identities: [{ id: 'i' }] }, session: null }, error: null };

  it('sends the referral code as sign-up metadata so the database can pay it after confirmation', async () => {
    mocks.signUp.mockResolvedValue(created);
    const hook = await mountAuth();
    await act(() => hook.result.current.register('new@example.test', 'lösenfras', 'Ny', { referralCode: 'ABC123' }));
    expect(mocks.signUp).toHaveBeenCalledWith({
      email: 'new@example.test', password: 'lösenfras',
      options: { data: { name: 'Ny', referral_code: 'ABC123' }, emailRedirectTo: 'https://odlingsdagboken.com/auth/confirm' },
    });
  });

  it('sends exactly the previous request without a referral code or CAPTCHA token', async () => {
    mocks.signUp.mockResolvedValue(created);
    const hook = await mountAuth();
    await act(() => hook.result.current.register('new@example.test', 'lösenfras', 'Ny'));
    expect(mocks.signUp).toHaveBeenCalledWith({
      email: 'new@example.test', password: 'lösenfras',
      options: { data: { name: 'Ny' }, emailRedirectTo: 'https://odlingsdagboken.com/auth/confirm' },
    });
  });

  it('passes a Turnstile token to sign-up and password login', async () => {
    mocks.signUp.mockResolvedValue(created);
    mocks.signInWithPassword.mockResolvedValue({ data: { user, session }, error: null });
    const hook = await mountAuth();
    await act(() => hook.result.current.register('new@example.test', 'lösenfras', 'Ny', { captchaToken: 'token-1' }));
    expect(mocks.signUp.mock.calls[0][0].options.captchaToken).toBe('token-1');
    await act(() => hook.result.current.login('private@example.com', 'lösenfras', 'token-2'));
    expect(mocks.signInWithPassword).toHaveBeenCalledWith({ email: 'private@example.com', password: 'lösenfras', options: { captchaToken: 'token-2' } });
  });
});

