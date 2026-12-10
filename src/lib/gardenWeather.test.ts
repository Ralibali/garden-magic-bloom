import { describe, expect, it, vi, beforeEach } from 'vitest';
import { resolveGardenLocation, getGardenForecast, weatherAnalyticsSafe, adaptGardenForecast } from './gardenWeather';
import type { GroWeather } from './groWeather';

const mocks = vi.hoisted(() => ({ session: vi.fn(), invoke: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { getSession: mocks.session }, functions: { invoke: mocks.invoke } } }));

const weather: GroWeather = {
  status: 'available', source: 'MET Norway', locationName: 'Ljungsbro', locationSource: 'saved',
  fetchedAt: '2026-12-10T19:00:00Z',
  days: [{ date: '2026-12-11', minC: -2, maxC: 4, rainMm: 0, rainProbabilityPct: null, maxWindMs: 10 }],
  next24Hours: { from: '2026-12-10T20:00:00Z', to: '2026-12-11T19:00:00Z', minC: -2, maxC: 4 },
  current: { at: '2026-12-10T19:00:00Z', tempC: 0, windMs: 5, weatherCode: null },
};
beforeEach(() => {
  vi.clearAllMocks();
  mocks.session.mockResolvedValue({ data: { session: { user: { id: 'account-a' } } } });
  mocks.invoke.mockResolvedValue({ data: { weather }, error: null });
});

describe('resolveGardenLocation', () => {
  it('prefers saved approximate coordinates over the zone centroid', () => {
    const resolved = resolveGardenLocation(3, { lat: 59.12, lon: 18.05 });
    expect(resolved.location_source).toBe('saved');
    expect(resolved.lat).toBe(59.12);
    expect(resolved.lon).toBe(18.05);
  });

  it('falls back to the climate zone when coords are missing or invalid', () => {
    expect(resolveGardenLocation(3, null).location_source).toBe('zone');
    expect(resolveGardenLocation(3, { lat: 999, lon: 18 }).location_source).toBe('zone');
    expect(resolveGardenLocation(1, {}).lat).toBe(55.6);
    expect(resolveGardenLocation(null, null).location_source).toBe('regional');
    expect(resolveGardenLocation(2.5, null).location_source).toBe('regional');
  });

  it('never puts coordinates in the analytics-safe payload', () => {
    const resolved = resolveGardenLocation(3, { lat: 59.12, lon: 18.05 });
    expect(JSON.stringify(weatherAnalyticsSafe(resolved, 3))).not.toMatch(/59\.|18\./);
    expect(weatherAnalyticsSafe(resolved, 3)).toEqual({ weather_source: 'saved', climate_zone: 3 });
  });
});

describe('getGardenForecast', () => {
  it('uses the authenticated weather-only mode without trusting client coordinates', async () => {
    const forecast = await getGardenForecast(3, { lat: 59.12, lon: 18.05 }, 'account-a');
    expect(mocks.invoke).toHaveBeenCalledWith('gardening-coach', { body: { intent: 'weather_context' }, timeout: 15_000 });
    expect(JSON.stringify(mocks.invoke.mock.calls)).not.toMatch(/59\.12|18\.05/);
    expect(forecast.source).toBe('MET Norway');
    expect(forecast.location_source).toBe('saved');
    expect(forecast.location_label).toBe('Ljungsbro');
  });

  it('preserves actual dates, unknown values and zero, and converts wind only for legacy consumers', () => {
    const forecast = adaptGardenForecast(weather, 3, '2026-12-10');
    expect(forecast.daily.time).toEqual(['2026-12-10', '2026-12-11', '2026-12-12']);
    expect(forecast.daily.temperature_2m_min).toEqual([null, -2, null]);
    expect(forecast.daily.precipitation_sum).toEqual([null, 0, null]);
    expect(forecast.daily.precipitation_probability_max).toEqual([null, null, null]);
    expect(forecast.daily.wind_speed_10m_max).toEqual([null, 36, null]);
    expect(forecast.current.temperature_2m).toBe(0);
    expect(forecast.current.wind_speed_10m).toBe(18);
    expect(forecast.current.weather_code).toBeUndefined();
  });

  it('drops all numerical weather when the server says unavailable', () => {
    const forecast = adaptGardenForecast({ ...weather, status: 'unavailable' }, 3, '2026-12-10');
    expect(forecast.current.temperature_2m).toBeUndefined();
    expect(forecast.next24Hours).toBeNull();
    expect(forecast.daily.precipitation_sum).toEqual([null, null, null]);
  });

  it('does not request another account’s forecast', async () => {
    await expect(getGardenForecast(3, null, 'account-b')).rejects.toThrow('Logga in');
    expect(mocks.invoke).not.toHaveBeenCalled();
  });

  it('discards the response if the account changes while waiting', async () => {
    mocks.session.mockResolvedValueOnce({ data: { session: { user: { id: 'account-a' } } } })
      .mockResolvedValueOnce({ data: { session: { user: { id: 'account-b' } } } });
    await expect(getGardenForecast(3, null, 'account-a')).rejects.toThrow('Kontot ändrades');
  });

  it('does not replace a failed or malformed response with fabricated weather', async () => {
    mocks.invoke.mockResolvedValueOnce({ data: null, error: new Error('offline') });
    await expect(getGardenForecast()).rejects.toThrow('Kunde inte hämta');
    mocks.invoke.mockResolvedValueOnce({ data: { weather: { current: { temperature_2m: -5 } } }, error: null });
    await expect(getGardenForecast()).rejects.toThrow('kunde inte verifieras');
  });
});
