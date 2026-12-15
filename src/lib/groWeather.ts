export type GroWeatherSource = 'Open-Meteo' | 'MET Norway';

export interface GroWeatherDay {
  date: string;
  minC: number | null;
  maxC: number | null;
  rainMm: number | null;
  rainProbabilityPct: number | null;
  maxWindMs: number | null;
}

export interface GroWeather {
  status: 'available' | 'unavailable';
  source: GroWeatherSource;
  locationName: string;
  locationSource: 'saved' | 'zone' | 'regional';
  fetchedAt: string;
  days: GroWeatherDay[];
  next24Hours: null | { from: string; to: string; minC: number; maxC: number };
  current?: null | { at: string; tempC: number | null; windMs: number | null; weatherCode: null };
}

export interface GroMessage {
  id?: string;
  role: 'user' | 'assistant';
  content: string;
  images?: string[];
  weather?: GroWeather;
}

export const GRO_WEATHER_PROMPT = 'Hur påverkar väderprognosen de närmaste dagarna min odling? Hjälp mig att bedöma frost, vattning och vind utifrån det aktuella väderunderlaget.';

export const GRO_WEATHER_SOURCES: Record<GroWeatherSource, string> = {
  'Open-Meteo': 'https://open-meteo.com/',
  'MET Norway': 'https://www.met.no/',
};

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const numberOrNull = (value: unknown, min: number, max: number) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null;
const isDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const isInstant = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && isDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value));

/** Metadata is display-only: malformed values never become invented zeroes or enter the next AI request. */
export function parseGroWeather(value: unknown): GroWeather | null {
  if (!record(value) || !['available', 'unavailable'].includes(String(value.status))
    || !['Open-Meteo', 'MET Norway'].includes(String(value.source))
    || !['saved', 'zone', 'regional'].includes(String(value.locationSource))
    || typeof value.locationName !== 'string' || value.locationName.length > 200
    || !isInstant(value.fetchedAt) || !Array.isArray(value.days)) return null;

  const days: GroWeatherDay[] = [];
  const seen = new Set<string>();
  if (value.status === 'available') for (const day of value.days.slice(0, 14)) {
    if (!record(day) || !isDate(day.date) || seen.has(day.date)) continue;
    seen.add(day.date);
    let minC = numberOrNull(day.minC, -100, 80);
    let maxC = numberOrNull(day.maxC, -100, 80);
    if (minC !== null && maxC !== null && minC > maxC) { minC = null; maxC = null; }
    days.push({
      date: day.date, minC, maxC,
      rainMm: numberOrNull(day.rainMm, 0, 10_000),
      rainProbabilityPct: numberOrNull(day.rainProbabilityPct, 0, 100),
      maxWindMs: numberOrNull(day.maxWindMs, 0, 150),
    });
  }
  days.sort((a, b) => a.date.localeCompare(b.date));

  let next24Hours: GroWeather['next24Hours'] = null;
  const next = value.next24Hours;
  if (value.status === 'available' && record(next) && isInstant(next.from) && isInstant(next.to)
    && Date.parse(next.from) < Date.parse(next.to)) {
    const minC = numberOrNull(next.minC, -100, 80);
    const maxC = numberOrNull(next.maxC, -100, 80);
    if (minC !== null && maxC !== null && minC <= maxC) next24Hours = { from: next.from, to: next.to, minC, maxC };
  }
  const current = value.status === 'available' && record(value.current) && isInstant(value.current.at)
    ? { at: value.current.at, tempC: numberOrNull(value.current.tempC, -100, 80), windMs: numberOrNull(value.current.windMs, 0, 150), weatherCode: null }
    : null;
  return {
    status: value.status as GroWeather['status'],
    source: value.source as GroWeatherSource,
    locationName: value.locationName.trim(),
    locationSource: value.locationSource as GroWeather['locationSource'],
    fetchedAt: value.fetchedAt,
    days,
    next24Hours,
    ...(value.current !== undefined ? { current } : {}),
  };
}

/** Keep this explicit: message ids, weather and future UI-only properties are not chat history. */
export function groRequestMessages(messages: readonly GroMessage[]) {
  return messages.map(({ role, content, images }) => ({ role, content, ...(images?.length ? { images: [...images] } : {}) }));
}

export class GroStreamError extends Error {
  constructor(message: string, public status?: number, public code?: string) { super(message); this.name = 'GroStreamError'; }
}

function errorFromPayload(value: unknown, status?: number) {
  const body = record(value) ? value : {};
  const upstream = record(body.error) ? body.error : {};
  const message = typeof body.message === 'string' ? body.message : typeof upstream.message === 'string' ? upstream.message
    : typeof body.error === 'string' ? body.error : 'Svaret från Gro avbröts. Försök igen.';
  const code = typeof body.code === 'string' ? body.code : typeof body.error === 'string' ? body.error : undefined;
  return new GroStreamError(message, status, code);
}

const aborted = () => new DOMException('Svaret avbröts', 'AbortError');

/** Reads both the existing OpenAI-style SSE stream and its optional weather metadata event. */
export async function streamGroChat({ url, apiKey, messages, accessToken, onDelta, onWeather, signal }: {
  url: string;
  apiKey: string;
  messages: readonly GroMessage[];
  accessToken: string;
  onDelta: (text: string) => void;
  onWeather: (weather: GroWeather) => void;
  signal: AbortSignal;
}) {
  if (signal.aborted) throw aborted();
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}`, apikey: apiKey },
    body: JSON.stringify({ messages: groRequestMessages(messages) }),
    signal,
  });
  if (signal.aborted) { void response.body?.cancel().catch(() => undefined); throw aborted(); }
  if (!response.ok) throw errorFromPayload(await response.json().catch(() => ({})), response.status);
  if (!response.body) throw new GroStreamError('Tomt svar från Gro');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let data: string[] = [];
  let eventName = '';
  let finished = false;
  let receivedText = false;
  let cutOff = false;
  const cancel = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener('abort', cancel, { once: true });

  const dispatch = () => {
    if (signal.aborted) throw aborted();
    if (!data.length) { eventName = ''; return; }
    const payload = data.join('\n').trim();
    data = [];
    const kind = eventName;
    eventName = '';
    if (payload === '[DONE]') { finished = true; return; }
    let parsed: unknown;
    try { parsed = JSON.parse(payload); } catch { return; }
    if (!record(parsed)) return;
    if (parsed.type === 'weather_context') {
      const weather = parseGroWeather(parsed.weather);
      if (weather) onWeather(weather);
      return;
    }
    if (kind === 'error' || parsed.type === 'error' || parsed.error) throw errorFromPayload(parsed);
    const choice = Array.isArray(parsed.choices) && parsed.choices[0];
    const delta = record(choice) && record(choice.delta) ? choice.delta.content : undefined;
    if (typeof delta === 'string' && delta) { receivedText = true; onDelta(delta); }
    // The gateway still sends [DONE] when the token limit stops the answer, so the reason is the only sign it is unfinished.
    const reason = record(choice) && typeof choice.finish_reason === 'string' ? choice.finish_reason.toLowerCase() : '';
    if (reason === 'length' || reason === 'max_tokens') cutOff = true;
  };
  const line = (value: string) => {
    if (value.endsWith('\r')) value = value.slice(0, -1);
    if (!value) dispatch();
    else if (value.startsWith('data:')) data.push(value.slice(5).replace(/^ /, ''));
    else if (value.startsWith('event:')) eventName = value.slice(6).trim();
  };
  try {
    while (!finished) {
      const { done, value } = await reader.read();
      if (signal.aborted) throw aborted();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      let end: number;
      while (!finished && (end = buffer.indexOf('\n')) !== -1) { line(buffer.slice(0, end)); buffer = buffer.slice(end + 1); }
      if (done) {
        if (!finished && buffer) line(buffer);
        if (!finished) dispatch();
        break;
      }
    }
    if (signal.aborted) throw aborted();
    if (!receivedText) throw new GroStreamError('Gro gav inget svar. Försök igen.');
    if (!finished) throw new GroStreamError('Svaret från Gro avbröts innan det blev klart. Försök igen.');
    if (cutOff) throw new GroStreamError('Svaret blev för långt och klipptes av. Be Gro fortsätta, eller ställ en kortare fråga.', undefined, 'answer_cut_off');
  } finally {
    signal.removeEventListener('abort', cancel);
    cancel();
    reader.releaseLock();
  }
}
