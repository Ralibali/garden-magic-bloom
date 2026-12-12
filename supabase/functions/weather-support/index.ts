import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { createWeatherSupportLimiter, createWeatherSupportService, WeatherSupportError } from '../_shared/weatherSupport.ts';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Expose-Headers': 'X-Weather-Support-Version',
  'X-Weather-Support-Version': '2026-12-12-customer-v1',
  'Cache-Control': 'no-store',
};
const provider = createWeatherSupportService({ getApiKey: () => Deno.env.get('OPEN_METEO_API_KEY') });
const allowRequest = createWeatherSupportLimiter();
const json = (body: unknown, status = 200, extraHeaders = {}) => Response.json(body, { status, headers: { ...headers, ...extraHeaders } });

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response(null, { headers });
  if (req.method !== 'POST') return json({ error: 'Metoden stöds inte.', code: 'invalid_request' }, 405, { Allow: 'POST, OPTIONS' });
  const authorization = req.headers.get('Authorization');
  if (!authorization || !/^Bearer \S+$/i.test(authorization)) return json({ error: 'Logga in för att fortsätta.', code: 'unauthorized' }, 401);

  try {
    const url = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    if (!url || !anonKey) return json({ error: 'Tjänsten är inte tillgänglig just nu.', code: 'service_unavailable' }, 503);
    // User client and RLS: no service-role key and no client-supplied user/coordinate selectors.
    const client = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError || !user) return json({ error: 'Logga in för att fortsätta.', code: 'unauthorized' }, 401);
    req.signal.throwIfAborted();
    if (!allowRequest(user.id)) return json({ error: 'Vänta en minut och försök igen.', code: 'rate_limited' }, 429, { 'Retry-After': '60' });

    if (Number(req.headers.get('Content-Length') ?? 0) > 2048) return json({ error: 'Förfrågan är för stor.', code: 'invalid_request' }, 413);
    const text = await req.text();
    if (text.length > 2048) return json({ error: 'Förfrågan är för stor.', code: 'invalid_request' }, 413);
    let body: Record<string, unknown>;
    try {
      const parsed: unknown = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid');
      body = parsed as Record<string, unknown>;
    } catch { return json({ error: 'Förfrågan kunde inte läsas.', code: 'invalid_request' }, 400); }

    if (body.intent === 'search_locations' && typeof body.query === 'string') {
      const locations = await provider.searchLocations(body.query, req.signal);
      return json({ locations, source: 'Open-Meteo', attribution: 'Ortsdata: GeoNames via Open-Meteo (CC BY 4.0).' });
    }
    if (body.intent === 'rain_history') {
      const { data: profile, error } = await client.from('profiles').select('climate_zone, location_lat, location_lon').eq('user_id', user.id).maybeSingle();
      if (error || !profile) return json({ error: 'Din sparade plats kunde inte hämtas. Försök igen.', code: 'profile_unavailable' }, 503);
      req.signal.throwIfAborted();
      const rain = await provider.rainHistory(profile, req.signal);
      return json({ rain });
    }
    return json({ error: 'Förfrågan kunde inte läsas.', code: 'invalid_request' }, 400);
  } catch (error) {
    if (req.signal.aborted) return json({ error: 'Förfrågan avbröts.', code: 'request_cancelled' }, 499);
    if (error instanceof WeatherSupportError) {
      const status = error.code === 'invalid_request' ? 400 : error.code === 'invalid_provider_data' ? 502 : 503;
      return json({ error: error.message, code: error.code }, status);
    }
    // Intentionally do not log raw provider/auth errors: they can contain credentials or location data.
    return json({ error: 'Tjänsten är inte tillgänglig just nu.', code: 'service_unavailable' }, 503);
  }
});
