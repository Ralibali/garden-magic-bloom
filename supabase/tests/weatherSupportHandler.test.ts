// @vitest-environment node
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { WeatherSupportError } from '../functions/_shared/weatherSupport';

const mocks = vi.hoisted(() => ({ serve: vi.fn(), env: vi.fn(), createClient: vi.fn(), getUser: vi.fn(), from: vi.fn(), search: vi.fn(), rain: vi.fn() }));
vi.mock('https://esm.sh/@supabase/supabase-js@2', () => ({ createClient: mocks.createClient }));
vi.mock('../functions/_shared/weatherSupport', async original => ({
  ...await original<typeof import('../functions/_shared/weatherSupport')>(),
  createWeatherSupportService: () => ({ searchLocations: mocks.search, rainHistory: mocks.rain }),
}));

let handler: (request: Request) => Promise<Response>;
const profile = { climate_zone: 3, location_lat: 58.41, location_lon: 15.62 };
let profileResult: { data: unknown; error: unknown };
let filters: [string, unknown][];
let accountSequence = 0;
const request = (body: unknown, signal?: AbortSignal) => new Request('https://example.invalid/weather-support', { method: 'POST', headers: { Authorization: 'Bearer test-user-token' }, body: JSON.stringify(body), signal });

beforeAll(async () => {
  vi.stubGlobal('Deno', { serve: mocks.serve, env: { get: mocks.env } });
  await import('../functions/weather-support/index');
  handler = mocks.serve.mock.calls[0][0];
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('Deno', { serve: mocks.serve, env: { get: mocks.env } });
  mocks.env.mockImplementation(key => key === 'SUPABASE_URL' ? 'https://test.invalid' : key === 'SUPABASE_ANON_KEY' ? 'test-anon' : undefined);
  mocks.getUser.mockResolvedValue({ data: { user: { id: `owner-${++accountSequence}` } }, error: null });
  mocks.createClient.mockReturnValue({ auth: { getUser: mocks.getUser }, from: mocks.from });
  filters = [];
  profileResult = { data: profile, error: null };
  mocks.from.mockImplementation(() => {
    const query = { select: vi.fn(() => query), eq: (field: string, value: unknown) => { filters.push([field, value]); return query; }, maybeSingle: async () => profileResult };
    return query;
  });
  mocks.search.mockResolvedValue([{ name: 'Linköping', lat: 58.41, lon: 15.62 }]);
  mocks.rain.mockResolvedValue({ source: 'Open-Meteo', data_kind: 'model', dryDays: 0 });
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('No live network in regression tests'); }));
});
afterEach(() => vi.unstubAllGlobals());

describe('authenticated weather support', () => {
  it('supports a versioned no-store preflight without accessing a profile, AI or upstream', async () => {
    const response = await handler(new Request('https://example.invalid', { method: 'OPTIONS' }));
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('X-Weather-Support-Version')).toBe('2026-12-12-customer-v1');
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it('rejects unsupported methods and missing/expired authentication before provider access', async () => {
    expect((await handler(new Request('https://example.invalid'))).status).toBe(405);
    expect((await handler(new Request('https://example.invalid', { method: 'POST', body: '{}' }))).status).toBe(401);
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: new Error('expired') });
    expect((await handler(request({ intent: 'rain_history' }))).status).toBe(401);
    expect(mocks.rain).not.toHaveBeenCalled();
    expect(mocks.search).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('uses only the verified account profile, ignoring forged selectors and provider URLs', async () => {
    const response = await handler(request({ intent: 'rain_history', user_id: 'victim', latitude: 0, longitude: 0, endpoint: 'https://untrusted.invalid', apikey: 'attacker' }));
    expect(response.status).toBe(200);
    expect(filters).toEqual([['user_id', `owner-${accountSequence}`]]);
    expect(mocks.rain).toHaveBeenCalledWith(profile, expect.any(AbortSignal));
    expect(mocks.createClient).toHaveBeenCalledWith('https://test.invalid', 'test-anon', { global: { headers: { Authorization: 'Bearer test-user-token' } } });
    expect(mocks.env).not.toHaveBeenCalledWith('SUPABASE_SERVICE_ROLE_KEY');
    expect(mocks.env).not.toHaveBeenCalledWith('LOVABLE_API_KEY');
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toMatchObject({ rain: { source: 'Open-Meteo' } });
  });

  it('allows authenticated onboarding searches without a saved profile', async () => {
    const response = await handler(request({ intent: 'search_locations', query: 'Linköping' }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ source: 'Open-Meteo', locations: [{ name: 'Linköping' }], attribution: expect.stringContaining('GeoNames') });
    expect(mocks.search).toHaveBeenCalledWith('Linköping', expect.any(AbortSignal));
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.rain).not.toHaveBeenCalled();
  });

  it.each([null, new Error('database connection includes private details')])('does not replace a missing/unreadable profile with a fabricated local place', async error => {
    profileResult = { data: null, error };
    const response = await handler(request({ intent: 'rain_history' }));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: 'profile_unavailable' });
    expect(mocks.rain).not.toHaveBeenCalled();
  });

  it.each(['provider_not_configured', 'provider_unavailable', 'invalid_provider_data'] as const)('reports %s without provider detail or free-service fallback', async code => {
    mocks.rain.mockRejectedValue(new WeatherSupportError(code));
    const response = await handler(request({ intent: 'rain_history' }));
    expect(response.status).toBe(code === 'invalid_provider_data' ? 502 : 503);
    expect(await response.json()).toEqual({ error: 'Väderunderlaget är inte tillgängligt just nu.', code });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sanitizes unexpected provider errors and keeps missing data out of successful results', async () => {
    mocks.search.mockRejectedValue(new Error('https://customer-host/?apikey=secret-value'));
    const response = await handler(request({ intent: 'search_locations', query: 'Linköping' }));
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('secret-value');
  });

  it('rejects malformed, oversized and unknown requests before upstream', async () => {
    for (const body of [null, [], { intent: 'other' }, { intent: 'search_locations', query: 3 }]) expect((await handler(request(body))).status).toBe(400);
    const malformed = new Request('https://example.invalid', { method: 'POST', headers: { Authorization: 'Bearer test-user-token' }, body: '{' });
    expect((await handler(malformed)).status).toBe(400);
    expect((await handler(request({ query: 'a'.repeat(2048) }))).status).toBe(413);
    expect(mocks.search).not.toHaveBeenCalled();
    expect(mocks.rain).not.toHaveBeenCalled();
  });

  it('does not perform provider work for a cancelled authenticated request', async () => {
    const controller = new AbortController();
    controller.abort();
    expect((await handler(request({ intent: 'rain_history' }, controller.signal))).status).toBe(499);
    expect(mocks.rain).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('limits bursts by verified user ID and exposes retry timing', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'rate-test-account' } }, error: null });
    for (let i = 0; i < 30; i++) expect((await handler(request({ intent: 'search_locations', query: 'Linköping' }))).status).toBe(200);
    const response = await handler(request({ intent: 'search_locations', query: 'Linköping', user_id: 'new-id' }));
    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('60');
    expect(mocks.search).toHaveBeenCalledTimes(30);
  });
});
