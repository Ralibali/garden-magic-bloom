// @vitest-environment node
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const { select, upsert } = vi.hoisted(() => ({ select: vi.fn(), upsert: vi.fn() }));
vi.mock('https://esm.sh/@supabase/supabase-js@2', () => ({ createClient: () => ({ from: () => ({ select, upsert }) }) }));
vi.mock('https://esm.sh/zod@3.23.8', () => ({ z }));

type Handler = (req: Request) => Promise<Response>;
let ping: Handler;
let sync: Handler;
const serviceHeaders = { Authorization: 'Bearer test-key', 'Content-Type': 'application/json' };
const request = () => new Request('https://test.invalid', { method: 'POST', headers: serviceHeaders, body: JSON.stringify({ paths: ['/vaxter/gurka'] }) });
const article = { slug: 'odla-gurka', isoDate: '2026-12-01' };
const source = () => new Response('var SORO_ARTICLES = ' + JSON.stringify([article]) + ';');

beforeAll(async () => {
  const serve = vi.fn();
  vi.stubGlobal('Deno', { serve, env: { get: () => 'test-key' } });
  await import('../functions/indexnow-ping/index');
  ping = serve.mock.calls[0][0];
  await import('../functions/soro-indexnow-sync/index');
  sync = serve.mock.calls[1][0];
});
afterEach(() => { vi.clearAllMocks(); });

describe('IndexNow delivery', () => {
  it.each([200, 202])('retains acceptance on HTTP %s without sending twice', async status => {
    const send = vi.fn().mockResolvedValue(new Response(null, { status }));
    vi.stubGlobal('fetch', send);
    const response = await ping(request());
    expect(response.status).toBe(200);
    expect((await response.json()).pinged).toEqual(['https://odlingsdagboken.com/vaxter/gurka']);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('returns an HTTP error and reports no delivered URLs if neither engine accepts', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(new Response(null, { status: 204 })));
    const response = await ping(request());
    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ pinged: [], results: [{ status: 0, ok: false }, { status: 204, ok: false }] });
  });

  it('retries the next sync after total failure, records partial success, then skips the accepted revision', async () => {
    select.mockResolvedValue({ data: [], error: null });
    upsert.mockResolvedValue({ error: null });
    const send = vi.fn().mockResolvedValueOnce(source())
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }));
    vi.stubGlobal('fetch', send);
    const failed = await sync(request());
    expect(failed.status).toBe(502);
    expect((await failed.json()).pinged_count).toBe(0);
    expect(upsert).not.toHaveBeenCalled();
    send.mockResolvedValueOnce(source()).mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(new Response(null, { status: 202 }));
    const retried = await sync(request());
    expect(retried.status).toBe(200);
    expect(await retried.json()).toMatchObject({ pinged_slugs: [article.slug], results: [{ ok: false }, { ok: true }] });
    expect(JSON.parse(send.mock.calls[5][1].body).urlList).toEqual(['https://odlingsdagboken.com/vaxter/gurka']);
    const checkpoint = [{ slug: article.slug, last_iso_date: article.isoDate }];
    expect(upsert).toHaveBeenCalledWith(checkpoint, { onConflict: 'slug' });
    select.mockResolvedValue({ data: checkpoint, error: null });
    send.mockResolvedValueOnce(source());
    expect((await sync(request())).status).toBe(200);
    expect(send).toHaveBeenCalledTimes(7);
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  it('preserves service-role access on both handlers', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    for (const handler of [sync, ping]) {
      const response = await handler(new Request('https://test.invalid', { method: 'POST' }));
      expect(response.status).toBe(401);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not resubmit the whole feed when the previous state cannot be read', async () => {
    select.mockResolvedValue({ data: null, error: new Error('database unavailable') });
    const fetchMock = vi.fn().mockResolvedValueOnce(source());
    vi.stubGlobal('fetch', fetchMock);
    expect((await sync(request())).status).toBe(500);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('reports accepted URLs separately from a failed database checkpoint', async () => {
    select.mockResolvedValue({ data: [], error: null });
    upsert.mockResolvedValue({ error: 'write failed' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(source()).mockResolvedValueOnce(new Response(null, { status: 200 })));
    const response = await sync(request());
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ pinged_count: 1, results: [{ ok: true }] });
  });
});
