import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { getHarvestsForAccount, getSowingsForAccount } from '@/lib/api';

const http = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  return { supabase: createClient('https://garden.example.invalid', 'test-anon-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: http },
  }) };
});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const user = (id: string) => ({ data: { user: { id } as User }, error: null });

beforeEach(() => {
  vi.restoreAllMocks();
  http.mockReset();
  vi.spyOn(supabase.auth, 'getUser').mockResolvedValue(user('account-a'));
});

describe.each([
  { table: 'sowings', read: getSowingsForAccount },
  { table: 'harvests', read: getHarvestsForAccount },
])('complete account-scoped $table for comparison', ({ table, read }) => {
  it('reads past the API page limit and scopes every page to the captured account', async () => {
    const first = Array.from({ length: 500 }, (_, i) => ({ id: String(i), user_id: 'account-a' }));
    http.mockResolvedValueOnce(json(first)).mockResolvedValueOnce(json([{ id: 'oldest', user_id: 'account-a' }]));
    const rows = await read('account-a');
    expect(rows).toHaveLength(501);
    expect(rows.at(-1)?.id).toBe('oldest');
    const urls = http.mock.calls.map(([url]) => new URL(url));
    expect(urls.every(url => url.pathname.endsWith('/' + table))).toBe(true);
    expect(urls.map(url => url.searchParams.get('offset'))).toEqual(['0', '500']);
    expect(urls.every(url => url.searchParams.get('limit') === '500')).toBe(true);
    expect(urls.every(url => url.searchParams.get('user_id') === 'eq.account-a')).toBe(true);
    expect(urls.every(url => url.searchParams.get('order')?.includes('id'))).toBe(true);
    expect(supabase.auth.getUser).toHaveBeenCalledTimes(2);
  });

  it('rejects a missing or changed account before requesting records', async () => {
    await expect(read('')).rejects.toThrow();
    await expect(read('account-b')).rejects.toThrow('Kontot har ändrats');
    expect(http).not.toHaveBeenCalled();
  });

  it('rejects a result if the account changed while the pages were read', async () => {
    vi.mocked(supabase.auth.getUser).mockResolvedValueOnce(user('account-a')).mockResolvedValueOnce(user('account-b'));
    http.mockResolvedValueOnce(json([{ id: 'a', user_id: 'account-a' }]));
    await expect(read('account-a')).rejects.toThrow('Kontot har ändrats');
  });

  it('rejects a failed later page instead of returning a misleading partial total', async () => {
    http.mockResolvedValueOnce(json(Array.from({ length: 500 }, (_, i) => ({ id: String(i) }))))
      .mockResolvedValueOnce(json({ message: 'second page failed' }, 403));
    await expect(read('account-a')).rejects.toThrow('second page failed');
  });
});
