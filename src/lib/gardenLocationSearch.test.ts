import { afterEach, describe, expect, it, vi } from 'vitest';
import { gardenLocationLabel, onboardingLocationPatch, searchGardenLocations } from './gardenLocationSearch';

afterEach(() => vi.unstubAllGlobals());

describe('optional onboarding place search', () => {
  it('only searches on a useful query and forwards cancellation to the existing provider', async () => {
    const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) });
    vi.stubGlobal('fetch', fetcher);
    await expect(searchGardenLocations(' ')).resolves.toEqual([]);
    await expect(searchGardenLocations('A')).resolves.toEqual([]);
    expect(fetcher).not.toHaveBeenCalled();
    const controller = new AbortController();
    await searchGardenLocations('  Linköping  ', controller.signal);
    const [url, options] = fetcher.mock.calls[0];
    expect(new URL(url).origin).toBe('https://geocoding-api.open-meteo.com');
    expect(Object.fromEntries(new URL(url).searchParams)).toEqual({ name: 'Linköping', count: '5', language: 'sv' });
    expect(options.signal).toBe(controller.signal);
  });

  it('disambiguates place names and rejects invalid or duplicate coordinates', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: [
      { name: 'Linköping', latitude: 58.41, longitude: 15.62, admin1: 'Östergötland', country: 'Sverige' },
      { name: 'Linköping', latitude: 58.41, longitude: 15.62 },
      { name: 'Invalid latitude', latitude: 91, longitude: 15 },
      { name: 'Invalid longitude', latitude: 58, longitude: -181 },
      { name: 'Not numbers', latitude: '58.4', longitude: '15.6' },
      { name: ' ', latitude: 58, longitude: 15 },
    ] }) }));
    const results = await searchGardenLocations('Linköping');
    expect(results).toHaveLength(1);
    expect(gardenLocationLabel(results[0])).toBe('Linköping, Östergötland, Sverige');
    expect(onboardingLocationPatch(results[0])).toEqual({ location_name: 'Linköping', location_lat: 58.41, location_lon: 15.62 });
    expect(onboardingLocationPatch(results[0])).not.toHaveProperty('climate_zone');
    expect(onboardingLocationPatch(null)).toEqual({});
  });

  it('treats a failed response as an error rather than an empty result', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    await expect(searchGardenLocations('Linköping')).rejects.toThrow('inte tillgänglig');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ results: 'bad response' }) }));
    await expect(searchGardenLocations('Linköping')).rejects.toThrow('kunde inte läsas');
  });
});
