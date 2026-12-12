import { invokeWeatherSupport } from './weatherSupport';

export interface GardenLocation {
  lat: number;
  lon: number;
  name: string;
  region?: string;
  country?: string;
}

function label(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.trim().slice(0, 120) || undefined;
}

/** Authenticated server search shared by onboarding and Settings. Never infer a zone from a coordinate. */
export async function searchGardenLocations(query: string, signal?: AbortSignal, expectedAccountId?: string): Promise<GardenLocation[]> {
  const search = query.trim().slice(0, 80);
  if (search.length < 2) return [];
  const payload = await invokeWeatherSupport({ intent: 'search_locations', query: search }, { signal, expectedAccountId });
  if (!payload || typeof payload !== 'object' || (payload as { source?: unknown }).source !== 'Open-Meteo') throw new Error('Ortsökningen kunde inte läsas.');
  const rows = (payload as { locations?: unknown }).locations;
  if (!Array.isArray(rows)) throw new Error('Ortsökningen kunde inte läsas.');
  const places: GardenLocation[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const name = label(record.name);
    const lat = record.lat;
    const lon = record.lon;
    if (!name || typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const key = `${lat}:${lon}:${name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    places.push({ lat, lon, name, region: label(record.region), country: label(record.country) });
    if (places.length === 5) break;
  }
  if (rows.length > 0 && places.length === 0) throw new Error('Ortsökningen kunde inte läsas.');
  return places;
}

export function gardenLocationLabel(location: GardenLocation): string {
  return Array.from(new Set([location.name, location.region, location.country].filter(Boolean))).join(', ');
}

/** No choice means no location patch, preserving any location already stored on the profile. */
export function onboardingLocationPatch(location: GardenLocation | null) {
  return location ? { location_lat: location.lat, location_lon: location.lon, location_name: location.name } : {};
}
