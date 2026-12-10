export interface GardenLocation {
  lat: number;
  lon: number;
  name: string;
  region?: string;
  country?: string;
}

const LOCATION_SEARCH_URL = 'https://geocoding-api.open-meteo.com/v1/search';

function label(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.trim().slice(0, 120) || undefined;
}

/** Use the same place-search provider as Settings. Never infer a Swedish growing zone from a coordinate. */
export async function searchGardenLocations(query: string, signal?: AbortSignal): Promise<GardenLocation[]> {
  const search = query.trim().slice(0, 80);
  if (search.length < 2) return [];
  const url = new URL(LOCATION_SEARCH_URL);
  url.searchParams.set('name', search);
  url.searchParams.set('count', '5');
  url.searchParams.set('language', 'sv');
  const response = await fetch(url.toString(), { signal });
  if (!response.ok) throw new Error('Ortsökningen är inte tillgänglig just nu.');
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== 'object') throw new Error('Ortsökningen kunde inte läsas.');
  const rows = (payload as { results?: unknown }).results;
  if (rows === undefined) return [];
  if (!Array.isArray(rows)) throw new Error('Ortsökningen kunde inte läsas.');
  const places: GardenLocation[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const record = row as Record<string, unknown>;
    const name = label(record.name);
    const lat = record.latitude;
    const lon = record.longitude;
    if (!name || typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const key = `${lat}:${lon}:${name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    places.push({ lat, lon, name, region: label(record.admin1), country: label(record.country) });
    if (places.length === 5) break;
  }
  return places;
}

export function gardenLocationLabel(location: GardenLocation): string {
  return Array.from(new Set([location.name, location.region, location.country].filter(Boolean))).join(', ');
}

/** No choice means no location patch, preserving any location already stored on the profile. */
export function onboardingLocationPatch(location: GardenLocation | null) {
  return location ? { location_lat: location.lat, location_lon: location.lon, location_name: location.name } : {};
}
