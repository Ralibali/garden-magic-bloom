// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { fetchPublicRows } from '../../scripts/public-content-fetch.mjs';

const config = { url: 'https://example.invalid', key: 'public' };
const response = (rows: unknown[], range: string) =>
  new Response(JSON.stringify(rows), { headers: { 'Content-Range': range } });

describe('CMS pagination at build time', () => {
  it('advances by the actual row count and stops when all rows have been read', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(response([1, 2], '0-1/3')).mockResolvedValueOnce(response([3], '2-2/3'));
    expect(await fetchPublicRows(config, 'blog_posts', { order: 'id.asc' }, fetcher)).toEqual([1, 2, 3]);
    expect(fetcher.mock.calls.map(([url]) => url.searchParams.get('offset'))).toEqual(['0', '2']);
    expect(fetcher.mock.calls[0][1].headers.Prefer).toBe('count=exact');
  });

  it('rejects truncated results instead of publishing an incomplete index', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(response([1], '0-0/2')).mockResolvedValueOnce(response([], '*/2'));
    await expect(fetchPublicRows(config, 'blog_posts', {}, fetcher)).rejects.toThrow('Incomplete');
  });

  it('reports a failing subsequent request', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(response([1], '0-0/2')).mockResolvedValueOnce(new Response('', { status: 503 }));
    await expect(fetchPublicRows(config, 'blog_posts', {}, fetcher)).rejects.toThrow('503');
  });
});
