type WeatherSupportRequest =
  | { intent: 'search_locations'; query: string }
  | { intent: 'rain_history' };

/** The provider key stays on the server. Every request belongs to the account that started it. */
export async function invokeWeatherSupport(
  body: WeatherSupportRequest,
  options: { signal?: AbortSignal; expectedAccountId?: string } = {},
): Promise<unknown> {
  const { signal, expectedAccountId } = options;
  signal?.throwIfAborted();
  const { supabase } = await import('@/integrations/supabase/client');
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  signal?.throwIfAborted();
  if (sessionError || !session || (expectedAccountId && session.user.id !== expectedAccountId)) {
    throw new Error('Logga in igen för att hämta väder och orter.');
  }
  const accountId = session.user.id;
  const { data, error } = await supabase.functions.invoke('weather-support', {
    body,
    headers: { Authorization: `Bearer ${session.access_token}` },
    signal,
    timeout: 15_000,
  });
  signal?.throwIfAborted();
  const { data: { session: currentSession }, error: currentSessionError } = await supabase.auth.getSession();
  signal?.throwIfAborted();
  if (currentSessionError || currentSession?.user.id !== accountId) {
    throw new Error('Kontot ändrades medan underlaget hämtades.');
  }
  // Never display raw transport/provider errors: they can include URLs or implementation details.
  if (error || !data || typeof data !== 'object' || Array.isArray(data) || 'error' in data) {
    throw new Error(body.intent === 'search_locations'
      ? 'Ortsökningen är inte tillgänglig just nu. Försök igen senare.'
      : 'Nederbördsunderlaget är inte tillgängligt just nu.');
  }
  return data;
}
