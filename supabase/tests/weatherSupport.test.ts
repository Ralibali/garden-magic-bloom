// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWeatherSupportLimiter, createWeatherSupportService, normalizeRainHistory, normalizeWeatherLocations, WEATHER_SUPPORT_TIMEOUT_MS } from '../functions/_shared/weatherSupport';

const at = new Date('2026-12-12T11:00:00Z');
const saved = { location_lat: 58.41, location_lon: 15.62, location_name: 'Private garden' };
const apiKey = 'test-key-never-echo';

function fixture(now = at, rain = [1, 2, 0, 0, 4, 0.2, 0, null]) {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' }).format(now);
  const time = Array.from({ length: 8 }, (_, index) => {
    const date = new Date(`${today}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - 7 + index);
    return date.toISOString().slice(0, 10);
  });
  return { timezone: 'Europe/Stockholm', daily_units: { time: 'iso8601', precipitation_sum: 'mm' }, daily: { time, precipitation_sum: rain } };
}
const locationPayload = { results: [{ name: 'Linköping', latitude: 58.41, longitude: 15.62, admin1: 'Östergötland', country: 'Sverige' }] };
afterEach(() => vi.useRealTimers());

describe('seven complete local model days', () => {
  it('keeps real zeros and ignores today, with dated model provenance', () => {
    expect(normalizeRainHistory(fixture(), at)).toEqual({
      dryDays: 2, totalPrecipitation: 7.2, lastThreeDays: 4.2, source: 'Open-Meteo', data_kind: 'model',
      from: '2026-12-05', to: '2026-12-11', fetched_at: at.toISOString(),
      days: fixture().daily.time.slice(0, 7).map((date, index) => ({ date, rain_mm: fixture().daily.precipitation_sum[index] })),
    });
    const allDry = normalizeRainHistory(fixture(at, [0, 0, 0, 0, 0, 0, 0, 200]), at);
    expect(allDry).toMatchObject({ dryDays: 7, totalPrecipitation: 0, lastThreeDays: 0 });
  });

  it.each([null, '0', -1, NaN, Infinity, 2_001])('rejects missing or unreasonable historical rain: %s', invalid => {
    const data = fixture();
    data.daily.precipitation_sum[4] = invalid as number;
    expect(() => normalizeRainHistory(data, at)).toThrow('inte tillgängligt');
  });

  it.each(['units', 'timezone', 'duplicate', 'missing', 'unsorted', 'stale', 'future', 'bad-date', 'provider-error'])('rejects %s instead of choosing any seven old rows', fault => {
    const data = fixture();
    if (fault === 'units') data.daily_units.precipitation_sum = 'inch';
    if (fault === 'timezone') data.timezone = 'UTC';
    if (fault === 'duplicate') data.daily.time[1] = data.daily.time[0];
    if (fault === 'missing') { data.daily.time.splice(2, 1); data.daily.precipitation_sum.splice(2, 1); }
    if (fault === 'unsorted') [data.daily.time[2], data.daily.time[3]] = [data.daily.time[3], data.daily.time[2]];
    if (fault === 'stale') data.daily.time = fixture(new Date('2026-12-11T11:00:00Z')).daily.time;
    if (fault === 'future') data.daily.time[7] = '2026-12-13';
    if (fault === 'bad-date') data.daily.time[0] = '2026-11-31';
    if (fault === 'provider-error') Object.assign(data, { error: true });
    expect(() => normalizeRainHistory(data, at)).toThrow();
  });

  it.each(['2026-03-29T22:30:00Z', '2026-10-25T23:30:00Z', '2026-12-31T23:30:00Z'])('uses Stockholm calendar dates across DST/year changes: %s', iso => {
    const now = new Date(iso);
    const data = normalizeRainHistory(fixture(now), now);
    expect(data.days).toHaveLength(7);
    expect(data.from).toBe(fixture(now).daily.time[0]);
    expect(data.to).toBe(fixture(now).daily.time[6]);
    expect(data.to).not.toBe(fixture(now).daily.time[7]);
  });
});

describe('commercial-only customer gateway', () => {
  it('fails before any upstream call if the server credential is absent', async () => {
    const fetcher = vi.fn();
    const service = createWeatherSupportService({ getApiKey: () => undefined, fetcher, now: () => at });
    await expect(service.rainHistory(saved)).rejects.toMatchObject({ code: 'provider_not_configured' });
    await expect(service.searchLocations('Linköping')).rejects.toMatchObject({ code: 'provider_not_configured' });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('uses the customer forecast with past_days, fixed units/zone and a server credential', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json(fixture()));
    const service = createWeatherSupportService({ getApiKey: () => apiKey, fetcher, now: () => at });
    const rain = await service.rainHistory({ ...saved, location_lat: 58.4100123 });
    const [url, options] = fetcher.mock.calls[0];
    expect(new URL(url).origin).toBe('https://customer-api.open-meteo.com');
    expect(new URL(url).pathname).toBe('/v1/forecast');
    expect(Object.fromEntries(new URL(url).searchParams)).toEqual({ latitude: '58.4100', longitude: '15.6200', daily: 'precipitation_sum', timezone: 'Europe/Stockholm', precipitation_unit: 'mm', past_days: '7', forecast_days: '1', apikey: apiKey });
    expect(options.redirect).toBe('error');
    expect(rain).toMatchObject({ location_source: 'saved', source: 'Open-Meteo' });
    expect(JSON.stringify(rain)).not.toMatch(/test-key|Private garden|latitude|longitude/);
  });

  it('uses customer geocoding, validates rows, deduplicates and caches case-equivalent queries', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ results: [...locationPayload.results, ...locationPayload.results, { name: 'Bad', latitude: 91, longitude: 15 }] }));
    const service = createWeatherSupportService({ getApiKey: () => apiKey, fetcher, now: () => at });
    const first = await service.searchLocations('  Linköping  ');
    expect(first).toEqual([{ name: 'Linköping', lat: 58.41, lon: 15.62, region: 'Östergötland', country: 'Sverige' }]);
    await expect(service.searchLocations('linköping')).resolves.toEqual(first);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const url = new URL(fetcher.mock.calls[0][0]);
    expect(url.origin).toBe('https://customer-geocoding-api.open-meteo.com');
    expect(Object.fromEntries(url.searchParams)).toEqual({ name: 'Linköping', count: '5', language: 'sv', format: 'json', apikey: apiKey });
  });

  it.each([401, 403, 429, 500, 503])('does not retry the free service or disclose the upstream body on %s', async status => {
    const fetcher = vi.fn().mockImplementation(async () => new Response(`secret ${apiKey}`, { status }));
    const service = createWeatherSupportService({ getApiKey: () => apiKey, fetcher, now: () => at });
    await expect(service.rainHistory(saved)).rejects.toMatchObject({ code: 'provider_unavailable' });
    await service.searchLocations('Linköping').catch(error => expect(`${error.message} ${JSON.stringify(error)}`).not.toContain(apiKey));
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls.every(([url]) => new URL(url).hostname.startsWith('customer-'))).toBe(true);
  });

  it('sanitizes thrown URLs, invalid JSON and provider errors without false empty search results', async () => {
    for (const response of [new Error(`https://host.invalid/?apikey=${apiKey}`), new Response('broken'), Response.json({ error: true, reason: apiKey })]) {
      const fetcher = vi.fn().mockImplementation(async () => { if (response instanceof Error) throw response; return response; });
      const service = createWeatherSupportService({ getApiKey: () => apiKey, fetcher, now: () => at });
      await service.searchLocations('Linköping').then(() => { throw new Error('expected failure'); }, error => {
        expect(error.code).toMatch(/provider/);
        expect(error.message).not.toContain(apiKey);
      });
    }
    expect(normalizeWeatherLocations({})).toEqual([]);
    expect(normalizeWeatherLocations({ results: [] })).toEqual([]);
    expect(() => normalizeWeatherLocations({ results: [{ name: 'invalid' }] })).toThrow();
  });

  it('does not accept arbitrary or oversized searches', async () => {
    const fetcher = vi.fn();
    const service = createWeatherSupportService({ getApiKey: () => apiKey, fetcher });
    for (const query of ['A', '', 'A'.repeat(81), 'Link\u0000öping']) await expect(service.searchLocations(query)).rejects.toMatchObject({ code: 'invalid_request' });
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe('bounded, cancellable shared provider cache', () => {
  it('coalesces reads, preserves each location source, and does not share mutable results', async () => {
    const fetcher = vi.fn().mockImplementation(async () => Response.json(fixture()));
    const service = createWeatherSupportService({ getApiKey: () => apiKey, fetcher, now: () => at });
    const [local, regional] = await Promise.all([service.rainHistory(saved), service.rainHistory({ climate_zone: 3 })]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(local.location_source).toBe('saved');
    expect(regional.location_source).toBe('zone');
    local.days[0].rain_mm = 999;
    expect((await service.rainHistory(saved)).days[0].rain_mm).toBe(1);
  });

  it('expires cache after an hour and rolls over at local midnight without stale history', async () => {
    let now = new Date('2026-12-12T21:59:00Z');
    const fetcher = vi.fn().mockImplementation(async () => Response.json(fixture(now)));
    const service = createWeatherSupportService({ getApiKey: () => apiKey, fetcher, now: () => now });
    await service.rainHistory(saved);
    now = new Date('2026-12-12T22:59:00Z');
    await service.rainHistory(saved);
    expect(fetcher).toHaveBeenCalledTimes(2);
    now = new Date('2026-12-12T23:01:00Z');
    expect((await service.rainHistory(saved)).to).toBe('2026-12-12');
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('rejects a provider response that crosses Stockholm midnight', async () => {
    let now = new Date('2026-12-12T22:59:59Z');
    const payload = fixture(now);
    const fetcher = vi.fn().mockImplementation(async () => { now = new Date('2026-12-12T23:00:01Z'); return Response.json(payload); });
    const service = createWeatherSupportService({ getApiKey: () => apiKey, fetcher, now: () => now });
    await expect(service.rainHistory(saved)).rejects.toMatchObject({ code: 'invalid_provider_data' });
  });

  it('invalidates cached data when credentials are removed or rotated', async () => {
    let key: string | undefined = apiKey;
    const fetcher = vi.fn().mockImplementation(async () => Response.json(fixture()));
    const service = createWeatherSupportService({ getApiKey: () => key, fetcher, now: () => at });
    await service.rainHistory(saved);
    key = undefined;
    await expect(service.rainHistory(saved)).rejects.toMatchObject({ code: 'provider_not_configured' });
    key = 'rotated-test-key';
    await service.rainHistory(saved);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(new URL(fetcher.mock.calls[1][0]).searchParams.get('apikey')).toBe(key);
  });

  it('keeps another reader alive when one account cancels', async () => {
    let finish!: (response: Response) => void;
    let upstream!: AbortSignal;
    const fetcher = vi.fn().mockImplementation((_url, options) => { upstream = options.signal; return new Promise(resolve => { finish = resolve; }); });
    const service = createWeatherSupportService({ getApiKey: () => apiKey, fetcher, now: () => at });
    const first = new AbortController();
    const aborted = service.rainHistory(saved, first.signal);
    const survivor = service.rainHistory(saved);
    first.abort();
    await expect(aborted).rejects.toMatchObject({ name: 'AbortError' });
    expect(upstream.aborted).toBe(false);
    finish(Response.json(fixture()));
    expect((await survivor).lastThreeDays).toBe(4.2);
  });

  it('aborts upstream when all readers leave and allows a clean retry', async () => {
    let upstream!: AbortSignal;
    const fetcher = vi.fn().mockImplementationOnce((_url, options) => {
      upstream = options.signal;
      return new Promise((_resolve, reject) => upstream.addEventListener('abort', () => reject(upstream.reason), { once: true }));
    }).mockImplementation(async () => Response.json(fixture()));
    const service = createWeatherSupportService({ getApiKey: () => apiKey, fetcher, now: () => at });
    const controller = new AbortController();
    const pending = service.rainHistory(saved, controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(upstream.aborted).toBe(true);
    expect((await service.rainHistory(saved)).to).toBe('2026-12-11');
  });

  it('enforces a timeout and never returns cached stale success after a failed refresh', async () => {
    vi.useFakeTimers();
    let now = at;
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json(fixture())).mockImplementation((_url, options) => new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true })));
    const service = createWeatherSupportService({ getApiKey: () => apiKey, fetcher, now: () => now });
    await service.rainHistory(saved);
    now = new Date(at.getTime() + 3_600_001);
    const pending = expect(service.rainHistory(saved)).rejects.toMatchObject({ code: 'provider_unavailable' });
    await vi.advanceTimersByTimeAsync(WEATHER_SUPPORT_TIMEOUT_MS);
    await pending;
    await expect(service.rainHistory(saved)).rejects.toMatchObject({ code: 'provider_unavailable' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('evicts old coordinates when the shared cache reaches its bound', async () => {
    const fetcher = vi.fn().mockImplementation(async () => Response.json(fixture()));
    const service = createWeatherSupportService({ getApiKey: () => apiKey, fetcher, now: () => at });
    await service.rainHistory(saved);
    for (let i = 0; i < 128; i++) await service.rainHistory({ location_lat: 50 + i / 100, location_lon: 10 });
    await service.rainHistory(saved);
    expect(fetcher).toHaveBeenCalledTimes(130);
  });
});

it('rate limits one account without blocking another, and resets after a minute', () => {
  let now = 0;
  const allow = createWeatherSupportLimiter(() => now);
  for (let i = 0; i < 30; i++) expect(allow('one')).toBe(true);
  expect(allow('one')).toBe(false);
  expect(allow('two')).toBe(true);
  now = 60_000;
  expect(allow('one')).toBe(true);
});
