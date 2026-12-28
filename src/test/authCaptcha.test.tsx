import type { ReactNode } from 'react';
import { readFileSync } from 'node:fs';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authCaptchaSiteKey } from '@/lib/authCaptcha';
import { allowTurnstile, turnstileEnabled } from '../../scripts/turnstile-csp';

const mocks = vi.hoisted(() => ({
  siteKey: null as string | null,
  login: vi.fn(), register: vi.fn(), resend: vi.fn(), resetPasswordForEmail: vi.fn(), rpc: vi.fn(),
}));
vi.mock('@/lib/authCaptcha', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/authCaptcha')>();
  return { ...actual, authCaptchaSiteKey: (env?: Parameters<typeof actual.authCaptchaSiteKey>[0]) => env ? actual.authCaptchaSiteKey(env) : mocks.siteKey };
});
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false, loading: false, login: mocks.login, register: mocks.register }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc, auth: { resend: mocks.resend, resetPasswordForEmail: mocks.resetPasswordForEmail } } }));
vi.mock('@/integrations/lovable/index', () => ({ lovable: { auth: {} } }));
vi.mock('@/hooks/useSeo', () => ({ Seo: () => null }));
vi.mock('@/components/PublicLayout', () => ({ default: ({ children }: { children: ReactNode }) => <>{children}</> }));
import Login from '@/pages/Login';

// A local stand-in for Cloudflare's widget: no network request is made.
let solve: (token: string) => void = () => undefined;
const turnstile = { render: vi.fn(), reset: vi.fn(), remove: vi.fn() };
const openPage = (path: string) => render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/login" element={<Login />} /></Routes></MemoryRouter>);
async function passCheck(token: string) {
  await waitFor(() => expect(turnstile.render).toHaveBeenCalled());
  act(() => solve(token));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.siteKey = 'site-key';
  turnstile.render.mockImplementation((_element: HTMLElement, options: { callback: (token: string) => void }) => { solve = options.callback; return 'widget-1'; });
  window.turnstile = turnstile;
  mocks.login.mockResolvedValue(undefined);
  mocks.register.mockResolvedValue({ session: null, user: { id: 'new' } });
  mocks.resend.mockResolvedValue({ error: null });
  mocks.resetPasswordForEmail.mockResolvedValue({ error: null });
});
afterEach(() => { delete window.turnstile; });

describe('Turnstile on the login page', () => {
  it('waits for the check, sends the token with login and asks for a new one', async () => {
    openPage('/login?mode=login');
    fireEvent.change(screen.getByLabelText('E-post'), { target: { value: 'test@example.se' } });
    fireEvent.change(screen.getByLabelText('Lösenord'), { target: { value: 'lösenfras' } });
    expect(screen.getByRole('button', { name: 'Logga in' })).toBeDisabled();
    await passCheck('token-1');
    fireEvent.click(screen.getByRole('button', { name: 'Logga in' }));
    await waitFor(() => expect(mocks.login).toHaveBeenCalledWith('test@example.se', 'lösenfras', 'token-1'));
    await waitFor(() => expect(turnstile.reset).toHaveBeenCalledWith('widget-1'));
  });

  it('sends the token and the referral code with registration, then the token with resend', async () => {
    openPage('/login?mode=register&ref=abc123');
    fireEvent.change(screen.getByLabelText('Förnamn'), { target: { value: 'Ny' } });
    fireEvent.change(screen.getByLabelText('E-post'), { target: { value: 'ny@example.se' } });
    fireEvent.change(screen.getByLabelText('Lösenord'), { target: { value: 'lösenfras1' } });
    await passCheck('token-2');
    fireEvent.click(screen.getByRole('button', { name: /Skapa gratis konto/ }));
    await waitFor(() => expect(mocks.register).toHaveBeenCalledWith('ny@example.se', 'lösenfras1', 'Ny', { referralCode: 'ABC123', captchaToken: 'token-2' }));
    expect(mocks.rpc).not.toHaveBeenCalled();

    const resend = await screen.findByRole('button', { name: 'Skicka en ny bekräftelselänk' });
    await passCheck('token-3');
    fireEvent.click(resend);
    await waitFor(() => expect(mocks.resend).toHaveBeenCalledWith(expect.objectContaining({
      options: expect.objectContaining({ captchaToken: 'token-3' }),
    })));
  });

  it('sends the token with a password reset request', async () => {
    openPage('/login?mode=forgot');
    fireEvent.change(screen.getByLabelText('E-post'), { target: { value: 'test@example.se' } });
    await passCheck('token-4');
    fireEvent.click(screen.getByRole('button', { name: 'Skicka återställningslänk' }));
    await waitFor(() => expect(mocks.resetPasswordForEmail).toHaveBeenCalledWith('test@example.se', expect.objectContaining({ captchaToken: 'token-4' })));
  });

  it('loads nothing and works as before when CAPTCHA is off', async () => {
    mocks.siteKey = null;
    openPage('/login?mode=login');
    fireEvent.change(screen.getByLabelText('E-post'), { target: { value: 'test@example.se' } });
    fireEvent.change(screen.getByLabelText('Lösenord'), { target: { value: 'lösenfras' } });
    fireEvent.click(screen.getByRole('button', { name: 'Logga in' }));
    await waitFor(() => expect(mocks.login).toHaveBeenCalledWith('test@example.se', 'lösenfras', null));
    expect(turnstile.render).not.toHaveBeenCalled();
  });
});

describe('Turnstile configuration', () => {
  it('is off unless the flag is true and a site key is set', () => {
    expect(authCaptchaSiteKey({})).toBeNull();
    expect(authCaptchaSiteKey({ VITE_AUTH_CAPTCHA_ENABLED: 'false', VITE_TURNSTILE_SITE_KEY: 'k' })).toBeNull();
    expect(authCaptchaSiteKey({ VITE_AUTH_CAPTCHA_ENABLED: 'true', VITE_TURNSTILE_SITE_KEY: '' })).toBeNull();
    expect(authCaptchaSiteKey({ VITE_AUTH_CAPTCHA_ENABLED: 'true', VITE_TURNSTILE_SITE_KEY: 'k' })).toBe('k');
    expect(turnstileEnabled({ VITE_TURNSTILE_SITE_KEY: 'k' })).toBe(false);
    expect(turnstileEnabled({ VITE_AUTH_CAPTCHA_ENABLED: 'true', VITE_TURNSTILE_SITE_KEY: 'k' })).toBe(true);
  });

  it.each(['index.html', 'native.html'])('lets the %s CSP load Turnstile and changes nothing else', (name) => {
    const html = readFileSync(name, 'utf8');
    const policy = (source: string) => /http-equiv="Content-Security-Policy"\s+content="([^"]*)"/i.exec(source)![1]
      .split(';').map((part) => part.trim()).filter(Boolean);
    const before = policy(html);
    const after = policy(allowTurnstile(html));
    const directive = (list: string[], name: string) => list.find((part) => part.startsWith(`${name} `)) ?? '';
    expect(directive(after, 'script-src')).toContain('https://challenges.cloudflare.com');
    expect(directive(after, 'frame-src')).toContain('https://challenges.cloudflare.com');
    expect(directive(after, 'frame-src')).not.toContain("'none'");
    const untouched = (list: string[]) => list.filter((part) => !/^(script|frame)-src /.test(part));
    expect(untouched(after)).toEqual(untouched(before));
    expect(allowTurnstile(allowTurnstile(html))).toBe(allowTurnstile(html));
  });
});
