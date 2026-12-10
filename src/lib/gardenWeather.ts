import { parseGroWeather, type GroWeather } from './groWeather';
import { addDaysToDateKey, localDateKey } from './gardenToday';

export type GardenLocationSource = 'saved' | 'zone' | 'regional';

export interface GardenLocationInput {
  lat?: number | null;
  lon?: number | null;
}

export interface ResolvedGardenLocation {
  lat: number;
  lon: number;
  label: string;
  location_source: GardenLocationSource;
}

function coordinatesForZone(zone: number | null | undefined) {
  switch (zone) {
    case 1: return { lat: 55.60, lon: 13.00, label: 'Malmöregionen' };
    case 2: return { lat: 57.71, lon: 11.97, label: 'Göteborgsregionen' };
    case 3: return { lat: 58.41, lon: 15.62, label: 'Mellansverige' };
    case 4: return { lat: 60.67, lon: 15.63, label: 'Dalarna' };
    case 5: return { lat: 62.39, lon: 17.31, label: 'Södra Norrland' };
    case 6: return { lat: 63.83, lon: 20.26, label: 'Västerbotten' };
    case 7: return { lat: 65.58, lon: 17.54, label: 'Inre Norrland' };
    case 8: return { lat: 67.86, lon: 20.22, label: 'Fjäll- och nordområde' };
    default: return { lat: 58.41, lon: 15.62, label: 'Mellansverige' };
  }
}

function isUsableCoordinate(value: number | null | undefined, maxAbs: number) {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= maxAbs;
}

/** Saved approximate lat/lon if present, else climate-zone centroid. Never log these to analytics. */
export function resolveGardenLocation(
  climateZone?: number | null,
  location?: GardenLocationInput | null,
): ResolvedGardenLocation {
  const zone = coordinatesForZone(climateZone);
  if (isUsableCoordinate(location?.lat, 90) && isUsableCoordinate(location?.lon, 180)) {
    return {
      lat: location!.lat as number,
      lon: location!.lon as number,
      label: 'Sparad plats',
      location_source: 'saved',
    };
  }
  const knownZone = typeof climateZone === 'number' && Number.isInteger(climateZone) && climateZone >= 1 && climateZone <= 8;
  return { ...zone, location_source: knownZone ? 'zone' : 'regional' };
}

/** Safe analytics payload — never includes coordinates. */
export function weatherAnalyticsSafe(location: ResolvedGardenLocation, climateZone?: number | null) {
  return {
    weather_source: location.location_source,
    climate_zone: climateZone ?? null,
  };
}

/** Preserve the calendar's dated format while sharing Gro's server-verified source. */
export function adaptGardenForecast(weather: GroWeather, climateZone?: number | null, today = localDateKey()) {
  const dates = [0, 1, 2].map(offset => addDaysToDateKey(today, offset));
  const days = new Map(weather.days.map(day => [day.date, day]));
  const current = weather.status === 'available' ? weather.current : null;
  const availableDays = weather.status === 'available' ? days : new Map();
  return {
    source: weather.source,
    status: weather.status,
    fetched_at: weather.fetchedAt,
    location_label: weather.locationName,
    location_source: weather.locationSource,
    climate_zone: climateZone ?? 3,
    next24Hours: weather.status === 'available' ? weather.next24Hours : null,
    current: {
      time: current?.at,
      temperature_2m: current?.tempC ?? undefined,
      wind_speed_10m: current?.windMs == null ? undefined : current.windMs * 3.6,
      weather_code: current?.weatherCode ?? undefined,
    },
    daily: {
      time: dates,
      temperature_2m_min: dates.map(date => availableDays.get(date)?.minC ?? null),
      temperature_2m_max: dates.map(date => availableDays.get(date)?.maxC ?? null),
      precipitation_sum: dates.map(date => availableDays.get(date)?.rainMm ?? null),
      precipitation_probability_max: dates.map(date => availableDays.get(date)?.rainProbabilityPct ?? null),
      // Existing garden/calendar consumers use km/h; Gro's facts use m/s.
      wind_speed_10m_max: dates.map(date => {
        const wind = availableDays.get(date)?.maxWindMs;
        return wind == null ? null : wind * 3.6;
      }),
      weather_code: dates.map(() => null),
    },
  };
}

/** No AI call: the authenticated server selects the profile's actual saved place. */
export async function getGardenForecast(
  climateZone?: number | null,
  _location?: GardenLocationInput | null,
  expectedAccountId?: string,
) {
  const { supabase } = await import('@/integrations/supabase/client');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session || (expectedAccountId && session.user.id !== expectedAccountId)) throw new Error('Logga in för att hämta ditt lokala väder.');
  const accountId = session.user.id;
  const { data, error } = await supabase.functions.invoke('gardening-coach', {
    body: { intent: 'weather_context' },
    timeout: 15_000,
  });
  const { data: { session: currentSession } } = await supabase.auth.getSession();
  if (currentSession?.user.id !== accountId) throw new Error('Kontot ändrades medan vädret hämtades.');
  if (error) throw new Error('Kunde inte hämta väderprognosen.');
  const weather = parseGroWeather(data?.weather);
  if (!weather) throw new Error('Väderunderlaget kunde inte verifieras.');
  return adaptGardenForecast(weather, climateZone);
}

export function weatherDescription(code?: number) {
  if (code === 0) return 'Klart';
  if (code === 1 || code === 2) return 'Mest klart';
  if (code === 3) return 'Mulet';
  if (code === 45 || code === 48) return 'Dimma';
  if (code && code >= 51 && code <= 67) return 'Regn';
  if (code && code >= 71 && code <= 77) return 'Snö';
  if (code && code >= 80 && code <= 82) return 'Regnskurar';
  if (code && code >= 95) return 'Åska';
  return 'Växlande väder';
}
