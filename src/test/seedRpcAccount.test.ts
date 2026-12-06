import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { seedRpc } from '@/lib/seedPlans';

const http = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  return { supabase: createClient('https://garden.example.invalid', 'test-anon-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: http },
  }) };
});

function activeSession(id: string): { data: { session: Session }; error: null } {
  return { data: { session: { user: { id }, access_token: id + '-test-token' } as Session }, error: null };
}

beforeEach(() => {
  vi.restoreAllMocks();
  http.mockReset().mockResolvedValue(new Response(JSON.stringify({ id: 'saved-reminder' }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
});

describe('garden RPC requests', () => {
  it('sends the reminder using the real bound RPC client and the account that opened the form', async () => {
    vi.spyOn(supabase.auth, 'getSession')
      .mockResolvedValueOnce(activeSession('gardener'))
      .mockResolvedValue(activeSession('different'));
    const payload = { p_action: 'add', p_item: { id: 'reminder-1' } };
    await expect(seedRpc('change_garden_reminder', payload, 'gardener')).resolves.toEqual({ id: 'saved-reminder' });
    const [url, options] = http.mock.calls[0];
    expect(String(url)).toBe('https://garden.example.invalid/rest/v1/rpc/change_garden_reminder');
    expect(options.method).toBe('POST');
    expect(JSON.parse(options.body)).toEqual(payload);
    expect(new Headers(options.headers).get('Authorization')).toBe('Bearer gardener-test-token');
  });

  it('cancels without sending when the user has already switched', async () => {
    vi.spyOn(supabase.auth, 'getSession').mockResolvedValue(activeSession('different'));
    await expect(seedRpc('change_garden_reminder', {}, 'gardener')).rejects.toThrow('Kontot har ändrats');
    expect(http).not.toHaveBeenCalled();
  });
});
