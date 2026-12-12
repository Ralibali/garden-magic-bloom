import { beforeEach, describe, expect, it, vi } from 'vitest';
import { gardenLocationLabel, onboardingLocationPatch, searchGardenLocations } from './gardenLocationSearch';

const calls = vi.hoisted(() => ({ invoke: vi.fn(), getSession: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { getSession: calls.getSession }, functions: { invoke: calls.invoke } } }));
const places = (locations: unknown) => ({ data: { source: 'Open-Meteo', locations }, error: null });
beforeEach(() => {
  vi.clearAllMocks();
  calls.getSession.mockResolvedValue({ data: { session: { user: { id: 'account-a' }, access_token: 'test-token' } }, error: null });
  calls.invoke.mockResolvedValue(places([]));
});

describe('shared authenticated place search', () => {
  it('only searches useful queries and forwards cancellation and the starting account JWT to the gateway', async () => {
    await expect(searchGardenLocations(' ')).resolves.toEqual([]);
    await expect(searchGardenLocations('A')).resolves.toEqual([]);
    expect(calls.invoke).not.toHaveBeenCalled();
    const controller = new AbortController();
    await searchGardenLocations('  Linköping  ', controller.signal, 'account-a');
    expect(calls.invoke).toHaveBeenCalledWith('weather-support', {
      body: { intent: 'search_locations', query: 'Linköping' }, headers: { Authorization: 'Bearer test-token' }, signal: controller.signal, timeout: 15_000,
    });
  });

  it('disambiguates place names and rejects invalid or duplicate coordinates', async () => {
    calls.invoke.mockResolvedValue(places([
      { name: 'Linköping', lat: 58.41, lon: 15.62, region: 'Östergötland', country: 'Sverige' },
      { name: 'Linköping', lat: 58.41, lon: 15.62 },
      { name: 'Invalid latitude', lat: 91, lon: 15 },
      { name: 'Invalid longitude', lat: 58, lon: -181 },
      { name: 'Not numbers', lat: '58.4', lon: '15.6' },
      { name: ' ', lat: 58, lon: 15 },
    ]));
    const results = await searchGardenLocations('Linköping');
    expect(results).toHaveLength(1);
    expect(gardenLocationLabel(results[0])).toBe('Linköping, Östergötland, Sverige');
    expect(onboardingLocationPatch(results[0])).toEqual({ location_name: 'Linköping', location_lat: 58.41, location_lon: 15.62 });
    expect(onboardingLocationPatch(results[0])).not.toHaveProperty('climate_zone');
    expect(onboardingLocationPatch(null)).toEqual({});
  });

  it('does not turn a provider failure, missing list or malformed results into no matching places', async () => {
    calls.invoke.mockResolvedValueOnce({ data: null, error: new Error('private upstream URL') });
    await expect(searchGardenLocations('Linköping')).rejects.toThrow('inte tillgänglig');
    for (const response of [{}, { source: 'Open-Meteo' }, { source: 'Open-Meteo', locations: 'bad response' }, { source: 'unexpected', locations: [] }]) {
      calls.invoke.mockResolvedValueOnce({ data: response, error: null });
      await expect(searchGardenLocations('Linköping')).rejects.toThrow('kunde inte läsas');
    }
    calls.invoke.mockResolvedValueOnce(places([{ name: 'Bad', lat: null, lon: 15 }]));
    await expect(searchGardenLocations('Linköping')).rejects.toThrow('kunde inte läsas');
    calls.invoke.mockResolvedValueOnce(places([]));
    await expect(searchGardenLocations('No match')).resolves.toEqual([]);
  });

  it('accepts legitimate zero coordinates and limits displayed matches', async () => {
    calls.invoke.mockResolvedValue(places(Array.from({ length: 8 }, (_, index) => ({ name: `Ort ${index}`, lat: index, lon: 0 }))));
    const matches = await searchGardenLocations('Orter');
    expect(matches).toHaveLength(5);
    expect(matches[0]).toMatchObject({ lat: 0, lon: 0 });
  });
});
