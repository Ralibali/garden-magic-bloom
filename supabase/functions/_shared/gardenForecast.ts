import { summarizeNotificationWeather } from './gardenNotificationForecast.ts';

export type ForecastLocationSource = "saved" | "zone" | "regional";

export interface GardenForecastDay {
  date: string;
  minC: number | null;
  maxC: number | null;
  rainMm: number | null;
  rainProbabilityPct: number | null;
  maxWindMs: number | null;
}

/** Public provenance only. Coordinates and the provider response stay on the server. */
export interface GardenForecast {
  status: "available" | "unavailable";
  source: "MET Norway";
  locationName: string;
  locationSource: ForecastLocationSource;
  fetchedAt: string;
  days: GardenForecastDay[];
  current: null | { at: string; tempC: number | null; windMs: number | null; weatherCode: null };
  next24Hours: null | { from: string; to: string; minC: number; maxC: number };
}

export interface ForecastProfile {
  climate_zone?: unknown;
  location_lat?: unknown;
  location_lon?: unknown;
  location_name?: unknown;
}

type Location = Pick<GardenForecast, "locationName" | "locationSource">;
type ObjectValue = Record<string, unknown>;
type Hour = { at: number; tempC: number | null; windMs: number | null; rainMm: number | null; hourlyPeriod: boolean };
type ProviderForecast = { updatedAt: number; hours: Hour[] };
type CacheEntry = { forecast: ProviderForecast | null; usable: boolean; fetchedAt: Date; nextFetchAt: number; lastModified: string | null };
const TIMEZONE = "Europe/Stockholm";
const HOUR_MS = 3_600_000;
const MIN_CACHE_MS = 30 * 60_000;
const GLOBAL_CACHE_MS = 3 * HOUR_MS;
const MAX_CACHE_ENTRIES = 64;
const MAX_PROVIDER_AGE_MS = 6 * HOUR_MS;
export const FORECAST_TIMEOUT_MS = 9_000;

const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit",
});
const hourFormatter = new Intl.DateTimeFormat("en-GB", { timeZone: TIMEZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function stockholmDate(date: Date): string {
  const parts = Object.fromEntries(dateFormatter.formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function validClimateZone(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 8 ? value : null;
}

function finiteInRange(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : null;
}

function object(value: unknown): ObjectValue {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as ObjectValue : {};
}

export function resolveForecastLocation(profile: ForecastProfile): Location & { lat: number; lon: number } {
  const lat = finiteInRange(profile.location_lat, -90, 90);
  const lon = finiteInRange(profile.location_lon, -180, 180);
  if (lat !== null && lon !== null) {
    const name = typeof profile.location_name === "string"
      ? profile.location_name.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120)
      : "";
    return { lat, lon, locationName: name || "Sparad plats", locationSource: "saved" };
  }
  // Same representative coordinates and labels as src/lib/gardenWeather.ts.
  const zones = [
    { lat: 55.60, lon: 13.00, locationName: "Malmöregionen" },
    { lat: 57.71, lon: 11.97, locationName: "Göteborgsregionen" },
    { lat: 58.41, lon: 15.62, locationName: "Mellansverige" },
    { lat: 60.67, lon: 15.63, locationName: "Dalarna" },
    { lat: 62.39, lon: 17.31, locationName: "Södra Norrland" },
    { lat: 63.83, lon: 20.26, locationName: "Västerbotten" },
    { lat: 65.58, lon: 17.54, locationName: "Inre Norrland" },
    { lat: 67.86, lon: 20.22, locationName: "Fjäll- och nordområde" },
  ];
  const zone = validClimateZone(profile.climate_zone);
  return { ...zones[(zone ?? 3) - 1], locationSource: zone === null ? "regional" : "zone" };
}

function unavailable(location: Location, at: Date): GardenForecast {
  return {
    status: "unavailable", source: "MET Norway", locationName: location.locationName,
    locationSource: location.locationSource, fetchedAt: at.toISOString(), days: [], current: null, next24Hours: null,
  };
}

function nextDate(date: string, offset: number): string {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
}

function utcTime(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)) return null;
  const millis = Date.parse(value);
  return Number.isFinite(millis) && new Date(millis).toISOString().slice(0, 19) === value.slice(0, 19) ? millis : null;
}

function readProviderForecast(raw: unknown): ProviderForecast | null {
  const properties = object(object(raw).properties);
  const meta = object(properties.meta);
  const units = object(meta.units);
  const updatedAt = utcTime(meta.updated_at);
  if (updatedAt === null || units.air_temperature !== "celsius" || units.precipitation_amount !== "mm" || units.wind_speed !== "m/s") return null;
  if (!Array.isArray(properties.timeseries) || properties.timeseries.length === 0 || properties.timeseries.length > 300) return null;
  const hours: Hour[] = [];
  for (const rawPoint of properties.timeseries) {
    const point = object(rawPoint);
    const at = utcTime(point.time);
    if (at === null || at % HOUR_MS !== 0 || (hours.length > 0 && at <= hours[hours.length - 1].at)) return null;
    const data = object(point.data);
    const instant = object(object(data.instant).details);
    const period = object(data.next_1_hours);
    hours.push({
      at, tempC: finiteInRange(instant.air_temperature, -90, 65), windMs: finiteInRange(instant.wind_speed, 0, 150),
      rainMm: finiteInRange(object(period.details).precipitation_amount, 0, 1000),
      hourlyPeriod: data.next_1_hours !== null && typeof data.next_1_hours === "object" && !Array.isArray(data.next_1_hours),
    });
  }
  return { updatedAt, hours };
}

function summarizeForecast(data: ProviderForecast | null, location: Location, now: Date, fetchedAt: Date): GardenForecast {
  const result = unavailable(location, fetchedAt);
  const nowMs = now.getTime();
  if (!data || data.updatedAt > nowMs + 5 * 60_000 || nowMs - data.updatedAt > MAX_PROVIDER_AGE_MS) return result;
  const current = data.hours.filter(hour => hour.at <= nowMs && hour.at >= nowMs - 2 * HOUR_MS).at(-1);
  if (current && (current.tempC !== null || current.windMs !== null)) {
    result.current = { at: new Date(current.at).toISOString(), tempC: current.tempC, windMs: current.windMs, weatherCode: null };
  }

  const firstHour = Math.floor(nowMs / HOUR_MS) * HOUR_MS + HOUR_MS;
  const byTime = new Map(data.hours.map(hour => [hour.at, hour]));
  const future = Array.from({ length: 24 }, (_, index) => byTime.get(firstHour + index * HOUR_MS)?.tempC ?? null);
  if (future.every((temperature): temperature is number => temperature !== null)) {
    result.next24Hours = { from: new Date(firstHour).toISOString(), to: new Date(firstHour + 23 * HOUR_MS).toISOString(), minC: Math.min(...future), maxC: Math.max(...future) };
  }

  const today = stockholmDate(now);
  // Partial today is deliberately absent. A full future local day has 23, 24 or 25 one-hour intervals.
  for (let offset = 1; offset <= 2; offset++) {
    const date = nextDate(today, offset);
    const hours = data.hours.filter(hour => stockholmDate(new Date(hour.at)) === date);
    if (!hours.length || hourFormatter.format(new Date(hours[0].at)) !== "00:00") continue;
    const end = new Date(hours[hours.length - 1].at + HOUR_MS);
    if (stockholmDate(end) !== nextDate(date, 1) || hourFormatter.format(end) !== "00:00" ||
        !hours.every((hour, index) => hour.hourlyPeriod && (index === 0 || hour.at === hours[index - 1].at + HOUR_MS))) continue;
    const temps = hours.map(hour => hour.tempC);
    const winds = hours.map(hour => hour.windMs);
    const rains = hours.map(hour => hour.rainMm);
    const day: GardenForecastDay = {
      date,
      minC: temps.every((value): value is number => value !== null) ? Math.min(...temps) : null,
      maxC: temps.every((value): value is number => value !== null) ? Math.max(...temps) : null,
      rainMm: rains.every((value): value is number => value !== null) ? Math.round(rains.reduce((sum, value) => sum + value, 0) * 1000) / 1000 : null,
      rainProbabilityPct: null,
      maxWindMs: winds.every((value): value is number => value !== null) ? Math.max(...winds) : null,
    };
    if ([day.minC, day.maxC, day.rainMm, day.maxWindMs].some(value => value !== null)) result.days.push(day);
  }
  if (result.current || result.next24Hours || result.days.length) result.status = "available";
  return result;
}

/** Pure normalization for provider fixtures; no model-generated values can enter this contract. */
export function normalizeGardenForecast(raw: unknown, location: Location, now: Date): GardenForecast {
  return summarizeForecast(readProviderForecast(raw), location, now, now);
}

function waitForRequest<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => { signal.removeEventListener("abort", abort); reject(signal.reason); };
    signal.addEventListener("abort", abort, { once: true });
    promise.then(value => { signal.removeEventListener("abort", abort); resolve(value); }, error => { signal.removeEventListener("abort", abort); reject(error); });
  });
}

function nextProviderFetch(response: Response | undefined, checkedAt: Date, lat: string, lon: string): number {
  const expires = Date.parse(response?.headers.get("Expires") ?? "");
  // Conservative inner Nordic area used by this Swedish app, not an official MET boundary.
  // MET permits 30 min in the Nordic region and 3 h elsewhere. Unknown/border areas get 3 h.
  const innerNordic = Number(lat) >= 55 && Number(lat) <= 69 && Number(lon) >= 11 && Number(lon) <= 24;
  const minimum = innerNordic ? MIN_CACHE_MS : GLOBAL_CACHE_MS;
  return Math.max(checkedAt.getTime() + minimum, Number.isFinite(expires) ? expires : 0);
}

/** Per-isolate bounded meteorological cache. Never caches a profile, account id or location label. */
export function createGardenForecastService(options: { fetcher?: typeof fetch; now?: () => Date } = {}) {
  const now = options.now ?? (() => new Date());
  const cache = new Map<string, CacheEntry>();
  type Flight = { controller: AbortController; users: number; settled: boolean; promise: Promise<CacheEntry> };
  const flights = new Map<string, Flight>();

  async function load(lat: string, lon: string, cached: CacheEntry | undefined, signal: AbortSignal): Promise<CacheEntry> {
    const controller = new AbortController();
    const abort = () => controller.abort(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => controller.abort(new DOMException("Weather timed out", "TimeoutError")), FORECAST_TIMEOUT_MS);
    let response: Response | undefined;
    try {
      signal.throwIfAborted();
      const headers = new Headers({ "User-Agent": "Odlingsdagboken/1.0 (+https://odlingsdagboken.com)", Accept: "application/json" });
      if (cached?.lastModified) headers.set("If-Modified-Since", cached.lastModified);
      response = await (options.fetcher ?? fetch)(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat}&lon=${lon}`, { headers, signal: controller.signal });
      const forecast = response.status === 304 && cached?.forecast
        ? cached.forecast
        : response.ok ? readProviderForecast(await response.json()) : null;
      if (!response.ok && response.status !== 304) await response.body?.cancel();
      controller.signal.throwIfAborted();
      const checkedAt = now();
      return {
        forecast: forecast ?? cached?.forecast ?? null, usable: forecast !== null, fetchedAt: checkedAt,
        nextFetchAt: nextProviderFetch(response, checkedAt, lat, lon),
        // A validator belongs to the accepted payload, never to a malformed/error response.
        lastModified: forecast === null ? cached?.lastModified ?? null
          : response.status === 304 ? response.headers.get("Last-Modified") ?? cached?.lastModified ?? null
          : response.headers.get("Last-Modified"),
      };
    } catch {
      signal.throwIfAborted();
      const checkedAt = now();
      return { forecast: cached?.forecast ?? null, usable: false, fetchedAt: checkedAt, nextFetchAt: nextProviderFetch(response, checkedAt, lat, lon), lastModified: cached?.lastModified ?? null };
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    }
  }

  async function read<T>(profile: ForecastProfile, request: { signal?: AbortSignal }, summarize: (data: ProviderForecast | null, location: Location, now: Date, fetchedAt: Date) => T): Promise<T> {
    request.signal?.throwIfAborted();
    const location = resolveForecastLocation(profile);
    // MET requires at most four decimals; equivalent positions share a cache and a single request.
    const lat = location.lat.toFixed(4);
    const lon = location.lon.toFixed(4);
    const key = `${lat},${lon}`;
    let entry = cache.get(key);
    if (!entry || entry.nextFetchAt <= now().getTime()) {
      let flight = flights.get(key);
      if (!flight) {
        const controller = new AbortController();
        const created: Flight = { controller, users: 0, settled: false, promise: Promise.resolve(null as unknown as CacheEntry) };
        created.promise = load(lat, lon, entry, controller.signal).then(result => {
          if (!controller.signal.aborted) {
            cache.delete(key);
            cache.set(key, result);
            while (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value!);
          }
          return result;
        }).finally(() => { created.settled = true; if (flights.get(key) === created) flights.delete(key); });
        flights.set(key, created);
        flight = created;
      }
      flight.users++;
      try { entry = await waitForRequest(flight.promise, request.signal); }
      finally {
        flight.users--;
        if (flight.users === 0 && !flight.settled) {
          flight.controller.abort(new DOMException("No weather readers remain", "AbortError"));
          if (flights.get(key) === flight) flights.delete(key);
        }
      }
    } else {
      cache.delete(key);
      cache.set(key, entry);
    }
    request.signal?.throwIfAborted();
    return summarize(entry.usable ? entry.forecast : null, location, now(), entry.fetchedAt);
  }
  const forecast = (profile: ForecastProfile, request: { signal?: AbortSignal } = {}) => read(profile, request, summarizeForecast);
  return Object.assign(forecast, {
    notifications: (profile: ForecastProfile, request: { signal?: AbortSignal } = {}) => read(profile, request, summarizeNotificationWeather),
  });
}

export const fetchGardenForecast = createGardenForecastService();
export const fetchGardenNotificationForecast = fetchGardenForecast.notifications;

export function formatGardenForecast(forecast: GardenForecast): string {
  const provenance = `Källa: ${forecast.source}. Hämtat/kontrollerat: ${forecast.fetchedAt}. Plats: ${JSON.stringify(forecast.locationName)}. Platsunderlag: ${forecast.locationSource === "saved" ? "användarens sparade ort" : "grov regional schablon, inte användarens lokala väder"}.`;
  if (forecast.status === "unavailable") {
    return `${provenance}\nIngen verifierad väderprognos finns för detta anrop. Ange INTE temperatur, regnmängd, regnrisk, vind eller frostprognos. Tidigare chattmeddelanden får inte fylla luckan. Be användaren kontrollera lokal prognos om vädret behövs för ett råd.`;
  }
  const number = (value: number | null, unit: string) => value === null ? "uppgift saknas" : `${value} ${unit}`;
  const current = forecast.current ? `Senaste timprognos ${forecast.current.at}: ${number(forecast.current.tempC, "°C")}, vind ${number(forecast.current.windMs, "m/s")}. Detta är prognosvärden, inte observationer.` : "Aktuell timprognos saknas.";
  const days = forecast.days.map(day => `- ${day.date} (hela framtida kalenderdygnet, beräknat från kompletta timvärden): min ${number(day.minC, "°C")}, max ${number(day.maxC, "°C")}, prognostiserad nederbörd ${number(day.rainMm, "mm")}, maxvind ${number(day.maxWindMs, "m/s")}.`).join("\n") || "Inga kompletta framtida kalenderdygn finns i timunderlaget.";
  const hours = forecast.next24Hours;
  const next24 = hours
    ? `Timprognos inom kommande 24 timmar, ${hours.from} till ${hours.to}: ${hours.minC}–${hours.maxC} °C, beräknat från 24 sammanhängande framtida timpunkter. Detta är inte en särskild nattprognos.`
    : "Ingen komplett timprognos finns för kommande 24 timmar. Ange därför ingen lägsta temperatur för kommande 24 timmar eller inatt.";
  return `${provenance}\n${current}\n${days}\n${next24}\nDagens hela kalenderdygn är inte beräknat från ofullständiga framtida timmar. Ange ingen regnsumma eller dygnsminimum för idag. Kalla aldrig ett kalenderdygns minimum 'inatt'. Regnsannolikhet saknas i denna källa. Saknade värden är okända, inte noll. Återge enbart dessa verifierade siffror med rätt datum och enhet.`;
}
