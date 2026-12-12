import { resolveForecastLocation, stockholmDate, type ForecastProfile } from './gardenForecast.ts';

/** These fixed customer hosts are intentional. Never fall back to the non-commercial service. */
const RAIN_ENDPOINT = 'https://customer-api.open-meteo.com/v1/forecast';
const SEARCH_ENDPOINT = 'https://customer-geocoding-api.open-meteo.com/v1/search';
export const WEATHER_SUPPORT_TIMEOUT_MS = 9_000;
const CACHE_LIMIT = 128;
const RAIN_CACHE_MS = 60 * 60_000;
const SEARCH_CACHE_MS = 24 * 60 * 60_000;
const ERROR_CACHE_MS = 30_000;

export type WeatherSupportErrorCode = 'provider_not_configured' | 'provider_unavailable' | 'invalid_provider_data' | 'invalid_request';
export class WeatherSupportError extends Error {
  constructor(public readonly code: WeatherSupportErrorCode) {
    // Never propagate provider URLs, response bodies, API keys or raw network errors.
    super(code === 'invalid_request' ? 'Sökningen kunde inte läsas.' : 'Väderunderlaget är inte tillgängligt just nu.');
    this.name = 'WeatherSupportError';
  }
}

export interface WeatherLocation {
  lat: number;
  lon: number;
  name: string;
  region?: string;
  country?: string;
}
export interface RainDay { date: string; rain_mm: number }
export interface RainHistory {
  dryDays: number;
  totalPrecipitation: number;
  lastThreeDays: number;
  source: 'Open-Meteo';
  data_kind: 'model';
  from: string;
  to: string;
  fetched_at: string;
  days: RainDay[];
  location_source: 'saved' | 'zone' | 'regional';
}
type RainModel = Omit<RainHistory, 'location_source'>;
type ObjectValue = Record<string, unknown>;

function object(value: unknown): ObjectValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as ObjectValue : {};
}
function previousDate(today: string, days: number) {
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}
function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
const roundMm = (value: number) => Math.round(value * 1_000) / 1_000;

/** Archived model output, not station observations. Only seven complete local dates are accepted. */
export function normalizeRainHistory(raw: unknown, now: Date): RainModel {
  const payload = object(raw);
  const daily = object(payload.daily);
  const units = object(payload.daily_units);
  const times = daily.time;
  const values = daily.precipitation_sum;
  const today = stockholmDate(now);
  if (payload.error === true || payload.timezone !== 'Europe/Stockholm' || units.time !== 'iso8601' || units.precipitation_sum !== 'mm'
    || !Array.isArray(times) || !Array.isArray(values) || times.length !== values.length || times.length < 7 || times.length > 8
    || times.some((date, index) => !validDate(date) || (index > 0 && date <= times[index - 1]))) {
    throw new WeatherSupportError('invalid_provider_data');
  }
  const expected = Array.from({ length: 7 }, (_, index) => previousDate(today, 7 - index));
  // An optional eighth value for today is not a finished day, and is never used.
  if (times.some((date, index) => date !== (index < 7 ? expected[index] : today))) throw new WeatherSupportError('invalid_provider_data');
  const days = expected.map((date, index) => {
    const value = values[index];
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1_000) throw new WeatherSupportError('invalid_provider_data');
    return { date, rain_mm: value };
  });
  let dryDays = 0;
  for (let i = days.length - 1; i >= 0 && days[i].rain_mm < 1; i--) dryDays++;
  return {
    dryDays, totalPrecipitation: roundMm(days.reduce((sum, day) => sum + day.rain_mm, 0)),
    lastThreeDays: roundMm(days.slice(-3).reduce((sum, day) => sum + day.rain_mm, 0)),
    source: 'Open-Meteo', data_kind: 'model', from: expected[0], to: expected[6], fetched_at: now.toISOString(), days,
  };
}

function label(value: unknown): string | undefined {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || undefined : undefined;
}

export function normalizeWeatherLocations(raw: unknown): WeatherLocation[] {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw new WeatherSupportError('invalid_provider_data');
  const payload = object(raw);
  if (payload.error === true) throw new WeatherSupportError('invalid_provider_data');
  if (payload.results === undefined) return [];
  if (!Array.isArray(payload.results) || payload.results.length > 100) throw new WeatherSupportError('invalid_provider_data');
  const locations: WeatherLocation[] = [];
  const seen = new Set<string>();
  for (const rawRow of payload.results) {
    const row = object(rawRow);
    const name = label(row.name);
    const lat = row.latitude;
    const lon = row.longitude;
    if (!name || typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const key = `${lat}:${lon}:${name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    locations.push({ lat, lon, name, region: label(row.admin1), country: label(row.country) });
    if (locations.length === 5) break;
  }
  if (payload.results.length > 0 && locations.length === 0) throw new WeatherSupportError('invalid_provider_data');
  return locations;
}

function waitForReader<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => { signal.removeEventListener('abort', abort); reject(signal.reason); };
    signal.addEventListener('abort', abort, { once: true });
    promise.then(value => { signal.removeEventListener('abort', abort); resolve(value); }, error => { signal.removeEventListener('abort', abort); reject(error); });
  });
}

/** Bounded meteorology/search cache only: no account/profile metadata, JWTs or credentials. */
export function createWeatherSupportService(options: {
  getApiKey: () => string | undefined;
  fetcher?: typeof fetch;
  now?: () => Date;
}) {
  type Value = RainModel | WeatherLocation[];
  type Entry = { value?: Value; error?: WeatherSupportErrorCode; expiresAt: number };
  type Flight = { controller: AbortController; promise: Promise<Value>; readers: number; settled: boolean };
  const cache = new Map<string, Entry>();
  const flights = new Map<string, Flight>();
  const now = options.now ?? (() => new Date());
  let activeKey: string | undefined;

  function configuredKey() {
    const key = options.getApiKey()?.trim();
    if (key !== activeKey) {
      cache.clear();
      for (const flight of flights.values()) flight.controller.abort();
      flights.clear();
      activeKey = key;
    }
    if (!key) throw new WeatherSupportError('provider_not_configured');
    return key;
  }

  async function request(url: URL, apiKey: string, signal: AbortSignal): Promise<unknown> {
    signal.throwIfAborted();
    const controller = new AbortController();
    const abort = () => controller.abort(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => controller.abort(new DOMException('Weather request timed out', 'TimeoutError')), WEATHER_SUPPORT_TIMEOUT_MS);
    url.searchParams.set('apikey', apiKey);
    try {
      const response = await (options.fetcher ?? fetch)(url.toString(), {
        headers: { Accept: 'application/json' }, signal: controller.signal,
        // A redirect must never forward a customer credential to another service.
        redirect: 'error',
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new WeatherSupportError('provider_unavailable');
      }
      let payload: unknown;
      try { payload = await response.json(); } catch { throw new WeatherSupportError('invalid_provider_data'); }
      controller.signal.throwIfAborted();
      return payload;
    } catch (error) {
      signal.throwIfAborted();
      if (controller.signal.aborted) throw new WeatherSupportError('provider_unavailable');
      throw error instanceof WeatherSupportError ? error : new WeatherSupportError('provider_unavailable');
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    }
  }

  async function cached<T extends Value>(key: string, ttl: number, apiKey: string, loader: (signal: AbortSignal) => Promise<T>, signal?: AbortSignal): Promise<T> {
    signal?.throwIfAborted();
    const existing = cache.get(key);
    if (existing && existing.expiresAt > now().getTime()) {
      cache.delete(key);
      cache.set(key, existing);
      if (existing.error) throw new WeatherSupportError(existing.error);
      return structuredClone(existing.value) as T;
    }
    let flight = flights.get(key);
    if (!flight) {
      const controller = new AbortController();
      const created: Flight = { controller, readers: 0, settled: false, promise: Promise.resolve([]) };
      const save = (entry: Entry) => {
        if (controller.signal.aborted || apiKey !== activeKey) return;
        cache.delete(key);
        cache.set(key, entry);
        while (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
      };
      created.promise = loader(controller.signal).then(value => {
        save({ value, expiresAt: now().getTime() + ttl });
        return value;
      }, error => {
        if (error instanceof WeatherSupportError) save({ error: error.code, expiresAt: now().getTime() + ERROR_CACHE_MS });
        throw error;
      }).finally(() => { created.settled = true; if (flights.get(key) === created) flights.delete(key); });
      flights.set(key, created);
      flight = created;
    }
    flight.readers++;
    try { return structuredClone(await waitForReader(flight.promise, signal)) as T; }
    finally {
      flight.readers--;
      if (flight.readers === 0 && !flight.settled) {
        flight.controller.abort();
        if (flights.get(key) === flight) flights.delete(key);
      }
    }
  }

  return {
    async rainHistory(profile: ForecastProfile, signal?: AbortSignal): Promise<RainHistory> {
      signal?.throwIfAborted();
      const apiKey = configuredKey();
      const location = resolveForecastLocation(profile);
      const date = stockholmDate(now());
      const lat = location.lat.toFixed(4);
      const lon = location.lon.toFixed(4);
      const data = await cached(`rain:${lat},${lon}:${date}`, RAIN_CACHE_MS, apiKey, async upstreamSignal => {
        const url = new URL(RAIN_ENDPOINT);
        url.search = new URLSearchParams({ latitude: lat, longitude: lon, daily: 'precipitation_sum', timezone: 'Europe/Stockholm', precipitation_unit: 'mm', past_days: '7', forecast_days: '1' }).toString();
        const raw = await request(url, apiKey, upstreamSignal);
        // A request crossing local midnight must not attach old days to the new date.
        if (date !== stockholmDate(now())) throw new WeatherSupportError('invalid_provider_data');
        return normalizeRainHistory(raw, now());
      }, signal);
      return { ...data, location_source: location.locationSource };
    },
    async searchLocations(query: string, signal?: AbortSignal): Promise<WeatherLocation[]> {
      signal?.throwIfAborted();
      const search = query.trim();
      if (search.length < 2 || search.length > 80 || /[\u0000-\u001f\u007f]/.test(search)) throw new WeatherSupportError('invalid_request');
      const apiKey = configuredKey();
      return await cached(`search:${search.toLocaleLowerCase('sv-SE')}`, SEARCH_CACHE_MS, apiKey, async upstreamSignal => {
        const url = new URL(SEARCH_ENDPOINT);
        url.search = new URLSearchParams({ name: search, count: '5', language: 'sv', format: 'json' }).toString();
        return normalizeWeatherLocations(await request(url, apiKey, upstreamSignal));
      }, signal);
    },
  };
}

/** Per-instance backstop, not a distributed quota. No persistent profile or usage changes. */
export function createWeatherSupportLimiter(now = () => Date.now()) {
  const windows = new Map<string, { startedAt: number; count: number }>();
  return (accountId: string): boolean => {
    const at = now();
    const previous = windows.get(accountId);
    const current = previous && at - previous.startedAt < 60_000 ? previous : { startedAt: at, count: 0 };
    if (current.count >= 30) return false;
    current.count++;
    windows.delete(accountId);
    windows.set(accountId, current);
    while (windows.size > 512) windows.delete(windows.keys().next().value!);
    return true;
  };
}
