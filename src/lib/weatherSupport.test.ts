import { beforeEach, describe, expect, it, vi } from 'vitest';
import { invokeWeatherSupport } from './weatherSupport';

const calls = vi.hoisted(() => ({ invoke: vi.fn(), getSession: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { getSession: calls.getSession }, functions: { invoke: calls.invoke } } }));
const session = (id: string) => ({ data: { session: { user: { id }, access_token: `token-${id}` } }, error: null });
const body = { intent: 'rain_history' } as const;
beforeEach(() => {
  vi.clearAllMocks();
  calls.getSession.mockResolvedValue(session('A'));
  calls.invoke.mockResolvedValue({ data: { rain: {} }, error: null });
});

describe('account-bound weather gateway', () => {
  it('pins the starting JWT, forwards cancellation, and reads only the server response', async () => {
    const controller = new AbortController();
    await expect(invokeWeatherSupport(body, { expectedAccountId: 'A', signal: controller.signal })).resolves.toEqual({ rain: {} });
    expect(calls.invoke).toHaveBeenCalledWith('weather-support', {
      body, headers: { Authorization: 'Bearer token-A' }, signal: controller.signal, timeout: 15_000,
    });
    expect(calls.getSession).toHaveBeenCalledTimes(2);
  });

  it.each(['missing', 'changed', 'failed'])('never invokes the provider when the starting session is %s', async mode => {
    calls.getSession.mockResolvedValue(mode === 'missing'
      ? { data: { session: null }, error: null }
      : mode === 'failed' ? { ...session('A'), error: new Error('failed') } : session('B'));
    await expect(invokeWeatherSupport(body, { expectedAccountId: 'A' })).rejects.toThrow('Logga in igen');
    expect(calls.invoke).not.toHaveBeenCalled();
  });

  it.each([{ intent: 'rain_history' } as const, { intent: 'search_locations', query: 'Linköping' } as const])('discards a late $intent response after an account switch', async request => {
    calls.getSession.mockResolvedValueOnce(session('A')).mockResolvedValueOnce(session('B'));
    await expect(invokeWeatherSupport(request)).rejects.toThrow('Kontot ändrades');
  });

  it('honors cancellation before auth and after a transport that ignores abort', async () => {
    const before = new AbortController();
    before.abort();
    await expect(invokeWeatherSupport(body, { signal: before.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls.getSession).not.toHaveBeenCalled();
    const during = new AbortController();
    calls.invoke.mockImplementationOnce(async () => { during.abort(); return { data: { rain: {} }, error: null }; });
    await expect(invokeWeatherSupport(body, { signal: during.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('does not expose provider details or fall back when the gateway is unavailable', async () => {
    calls.invoke.mockResolvedValueOnce({ data: { error: 'private URL?apikey=secret', code: 'provider_not_configured' }, error: new Error('private URL?apikey=secret') });
    await expect(invokeWeatherSupport(body)).rejects.toThrow(/^Nederbördsunderlaget är inte tillgängligt just nu\.$/);
    expect(calls.invoke).toHaveBeenCalledTimes(1);
  });
});
