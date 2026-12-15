import { afterEach, describe, expect, it, vi } from 'vitest';
import { groRequestMessages, parseGroWeather, streamGroChat, type GroWeather } from './groWeather';

const weather: GroWeather = {
  status: 'available', source: 'MET Norway', locationName: 'Ljungsbro', locationSource: 'saved', fetchedAt: '2026-12-10T12:05:00Z',
  days: [{ date: '2026-12-11', minC: 0, maxC: 3, rainMm: 0, rainProbabilityPct: null, maxWindMs: 0 }],
  next24Hours: { from: '2026-12-10T13:00:00Z', to: '2026-12-11T13:00:00Z', minC: -1, maxC: 3 },
};
const event = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`;
const delta = (content: string) => event({ choices: [{ delta: { content } }] });
function response(text: string, splitEvery = 100_000) {
  const bytes = new TextEncoder().encode(text);
  return new Response(new ReadableStream({ start(controller) {
    for (let i = 0; i < bytes.length; i += splitEvery) controller.enqueue(bytes.slice(i, i + splitEvery));
    controller.close();
  } }));
}
function run(overrides: Partial<Parameters<typeof streamGroChat>[0]> = {}) {
  return streamGroChat({ url: 'https://example.test/coach', apiKey: 'public', accessToken: 'test-token', messages: [], signal: new AbortController().signal, onDelta: vi.fn(), onWeather: vi.fn(), ...overrides });
}
afterEach(() => vi.unstubAllGlobals());

describe('Gro weather metadata', () => {
  it('preserves zero separately from missing or invalid values, including optional current forecasts', () => {
    const parsed = parseGroWeather({ ...weather, current: { at: '2026-12-10T13:00:00Z', tempC: 0, windMs: 0, weatherCode: null },
      days: [{ ...weather.days[0], maxC: '0', rainProbabilityPct: 120 }] });
    expect(parsed?.days[0]).toEqual({ date: '2026-12-11', minC: 0, maxC: null, rainMm: 0, rainProbabilityPct: null, maxWindMs: 0 });
    expect(parsed?.current).toEqual({ at: '2026-12-10T13:00:00Z', tempC: 0, windMs: 0, weatherCode: null });
  });

  it('rejects invalid sources, dates and top-level shapes without inventing metadata', () => {
    expect(parseGroWeather({ ...weather, source: 'https://untrusted.test' })).toBeNull();
    expect(parseGroWeather({ ...weather, fetchedAt: '2026-02-30T12:00:00Z' })).toBeNull();
    expect(parseGroWeather({ ...weather, fetchedAt: '2026-12-10T12:05:00' })).toBeNull();
    expect(parseGroWeather({ ...weather, days: {} })).toBeNull();
    expect(parseGroWeather(null)).toBeNull();
    expect(parseGroWeather({ ...weather, days: [{ ...weather.days[0], date: '2026-02-30' }] })?.days).toEqual([]);
  });

  it('keeps only real future dates, supports no complete days, and removes values from unavailable forecasts', () => {
    expect(parseGroWeather({ ...weather, days: [] })?.days).toEqual([]);
    expect(parseGroWeather({ ...weather, days: [] })?.next24Hours).toEqual(weather.next24Hours);
    expect(parseGroWeather({ ...weather, status: 'unavailable' })).toMatchObject({ status: 'unavailable', days: [], next24Hours: null });
    expect(parseGroWeather({ ...weather, source: 'Open-Meteo' })?.source).toBe('Open-Meteo');
  });

  it('only sends role, content and images back to the AI', () => {
    const messages = [{ id: 'reply-1', role: 'assistant' as const, content: 'Råd', weather, interrupted: true }, { id: 'question-2', role: 'user' as const, content: 'Och den här?', images: ['data:image/jpeg;base64,abc'] }];
    expect(groRequestMessages(messages)).toEqual([{ role: 'assistant', content: 'Råd' }, { role: 'user', content: 'Och den här?', images: ['data:image/jpeg;base64,abc'] }]);
  });
});

describe('Gro SSE transport', () => {
  it('reads split UTF-8 bytes and CRLF frames, attaching metadata before text', async () => {
    const fetch = vi.fn().mockResolvedValue(response((event({ type: 'weather_context', weather }) + delta('Vänta på vårvärmen 🌱') + 'data: [DONE]\n\n').replaceAll('\n', '\r\n'), 1));
    vi.stubGlobal('fetch', fetch);
    const seen: string[] = [];
    await run({ messages: [{ id: 'local-only', role: 'assistant', content: 'Tidigare råd', weather }], onWeather: value => { expect(value).toEqual(weather); seen.push('weather'); }, onDelta: value => seen.push(value) });
    expect(seen).toEqual(['weather', 'Vänta på vårvärmen 🌱']);
    expect(JSON.parse(fetch.mock.calls[0][1].body).messages).toEqual([{ role: 'assistant', content: 'Tidigare råd' }]);
  });

  it('accepts the older content-only stream and an EOF without a trailing newline', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response('data:{"choices":[{"delta":{"content":"Äldre svar"}}]}\n\ndata: [DONE]', 7)));
    const onWeather = vi.fn(); const onDelta = vi.fn();
    await run({ onWeather, onDelta });
    expect(onDelta).toHaveBeenCalledWith('Äldre svar');
    expect(onWeather).not.toHaveBeenCalled();
  });

  it('rejects a truncated answer even if some text was received', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(delta('Ett halvt svar'))));
    const onDelta = vi.fn();
    await expect(run({ onDelta })).rejects.toThrow('innan det blev klart');
    expect(onDelta).toHaveBeenCalledWith('Ett halvt svar');
  });

  it('rejects an answer the token limit stopped, even though the stream ended with [DONE]', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(delta('1. Vattna tomaterna') + event({ choices: [{ delta: {}, finish_reason: 'length' }] }) + 'data: [DONE]\n\n')));
    const onDelta = vi.fn();
    await expect(run({ onDelta })).rejects.toMatchObject({ code: 'answer_cut_off', message: expect.stringContaining('klipptes av') });
    expect(onDelta).toHaveBeenCalledWith('1. Vattna tomaterna');
  });

  it('accepts a normal stop reason', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(delta('Klart svar') + event({ choices: [{ delta: {}, finish_reason: 'stop' }] }) + 'data: [DONE]\n\n')));
    await expect(run()).resolves.toBeUndefined();
  });

  it('ignores malformed optional metadata without losing the normal answer', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(event({ type: 'weather_context', weather: { ...weather, fetchedAt: 'bad' } }) + delta('Vanligt svar') + 'data: [DONE]\n\n')));
    const onWeather = vi.fn(); const onDelta = vi.fn();
    await run({ onWeather, onDelta });
    expect(onWeather).not.toHaveBeenCalled(); expect(onDelta).toHaveBeenCalledWith('Vanligt svar');
  });

  it('reports an upstream error after a partial answer and cancels the reader', async () => {
    const cancel = vi.fn();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode(delta('Början på svaret') + event({ type: 'error', message: 'Leverantören avbröt svaret' }))); }, cancel }))));
    const onDelta = vi.fn();
    await expect(run({ onDelta })).rejects.toThrow('Leverantören avbröt svaret');
    expect(onDelta).toHaveBeenCalledWith('Början på svaret'); expect(cancel).toHaveBeenCalledOnce();
  });

  it('propagates read errors instead of claiming the answer completed', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new ReadableStream({ start(controller) { controller.error(new Error('Bruten anslutning')); } }))));
    await expect(run()).rejects.toThrow('Bruten anslutning');
  });

  it('cancels a pending reader when aborted and emits no late text', async () => {
    const cancel = vi.fn(); const onDelta = vi.fn(); const abort = new AbortController();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(new ReadableStream({ cancel }))));
    const pending = run({ signal: abort.signal, onDelta });
    await Promise.resolve(); await Promise.resolve();
    abort.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(cancel).toHaveBeenCalledOnce(); expect(onDelta).not.toHaveBeenCalled();
  });

  it('does not deliver more frames after a callback cancels the request', async () => {
    const abort = new AbortController(); const onDelta = vi.fn();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(event({ type: 'weather_context', weather }) + delta('För sent') + 'data: [DONE]\n\n')));
    await expect(run({ signal: abort.signal, onWeather: () => abort.abort(), onDelta })).rejects.toMatchObject({ name: 'AbortError' });
    expect(onDelta).not.toHaveBeenCalled();
  });

  it('preserves quota error information and rejects an empty answer', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ error: 'free_limit_reached', message: 'Dagskvoten är slut' }), { status: 429 })).mockResolvedValueOnce(response(event({ type: 'weather_context', weather }) + 'data: [DONE]\n\n')));
    await expect(run()).rejects.toMatchObject({ status: 429, code: 'free_limit_reached' });
    await expect(run()).rejects.toThrow('Gro gav inget svar');
  });
});
