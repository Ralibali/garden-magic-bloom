import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { DIARY_SAVE_TIMEOUT_MS, deleteDiaryNote, saveDiaryNote } from '@/lib/diaryApi';
import { getSeasonSummaries, upsertSeasonSummary } from '@/lib/api';
import { DiaryNoteConflict } from '@/lib/diaryDraft';

const http = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', async () => {
  const { createClient } = await import('@supabase/supabase-js');
  return { supabase: createClient('https://garden.example.invalid', 'test-anon-key', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: http },
  }) };
});

const draft = { accountId: 'current-user', clientId: '44953950-4334-490e-92e5-1f112f234ecc', date: '2024-04-19', note: 'Mina frön' };
const stored = { id: draft.clientId, created_at: '2024-04-19T12:00:00+00:00', note: draft.note };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const duplicate = () => json({ code: '23505', message: 'duplicate key' }, 409);

beforeEach(() => {
  vi.restoreAllMocks();
  http.mockReset();
  vi.spyOn(supabase.auth, 'getUser').mockResolvedValue({ data: { user: { id: 'current-user' } as User }, error: null });
});

describe('diary ownership and retried inserts', () => {
  it('stops a draft from being written to a different active session', async () => {
    await expect(saveDiaryNote({ ...draft, accountId: 'previous-user' })).rejects.toThrow();
    expect(http).not.toHaveBeenCalled();
  });

  it('stops a delete after the signed-in account changes', async () => {
    await expect(deleteDiaryNote('previous-note', 'previous-user')).rejects.toThrow();
    expect(http).not.toHaveBeenCalled();
  });

  it('recognizes an already committed insert after the original response was lost', async () => {
    http.mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(duplicate())
      .mockResolvedValueOnce(json([stored]));
    await expect(saveDiaryNote(draft)).rejects.toThrow();
    await expect(saveDiaryNote(draft)).resolves.toEqual({ id: draft.clientId });
    const [first, retry, lookup] = http.mock.calls;
    expect(JSON.parse(first[1].body)).toMatchObject({ id: draft.clientId, user_id: draft.accountId, log_type: 'note', plant_id: null });
    expect(retry[1].body).toBe(first[1].body);
    expect(lookup[1].method).toBe('GET');
    const filters = new URL(lookup[0]).searchParams;
    expect(filters.get('id')).toBe('eq.' + draft.clientId);
    expect(filters.get('user_id')).toBe('eq.' + draft.accountId);
    expect(filters.get('log_type')).toBe('eq.note');
    expect(filters.get('plant_id')).toBe('is.null');
  });

  it.each([
    { scenario: 'changed text', rows: [{ ...stored, note: 'Senare ändring' }] },
    { scenario: 'changed date', rows: [{ ...stored, created_at: '2024-04-20T12:00:00+00:00' }] },
    { scenario: 'no accessible row', rows: [] },
  ])('preserves existing records on $scenario', async ({ rows }) => {
    http.mockResolvedValueOnce(duplicate()).mockResolvedValueOnce(json(rows));
    await expect(saveDiaryNote(draft)).rejects.toBeInstanceOf(DiaryNoteConflict);
    expect(http.mock.calls.map(([, options]) => options.method)).toEqual(['POST', 'GET']);
  });
});


describe('season reflections', () => {
  it('paginates long histories and keeps each request scoped to the chosen account', async () => {
    const first = Array.from({ length: 500 }, (_, i) => ({ id: String(i), year: 2025 }));
    http.mockResolvedValueOnce(json(first)).mockResolvedValueOnce(json([{ id: 'old', year: 2016 }]));
    const history = await getSeasonSummaries(undefined, draft.accountId);
    expect(history).toHaveLength(501);
    expect(history.at(-1)?.year).toBe(2016);
    const urls = http.mock.calls.map(([url]) => new URL(url));
    expect(urls.map(url => url.searchParams.get('offset'))).toEqual(['0', '500']);
    expect(urls.every(url => url.searchParams.get('user_id') === 'eq.' + draft.accountId)).toBe(true);
  });

  it('merges only the submitted fields using the account, bed and year as the unique key', async () => {
    http.mockResolvedValueOnce(json({ id: 'summary' }));
    const patch = { bed_id: 'bed', year: 2024, learnings: 'Mer stöd' };
    await upsertSeasonSummary(patch, draft.accountId);
    const [url, options] = http.mock.calls[0];
    expect(new URL(url).searchParams.get('on_conflict')).toBe('user_id,bed_id,year');
    expect(new Headers(options.headers).get('prefer')).toContain('resolution=merge-duplicates');
    expect(JSON.parse(options.body)).toEqual({ ...patch, user_id: draft.accountId });
  });

  it('stops history reads and saves if the active account changed', async () => {
    await expect(getSeasonSummaries(undefined, 'previous-user')).rejects.toThrow();
    await expect(upsertSeasonSummary({ bed_id: 'bed', year: 2024, learnings: 'Mer stöd' }, 'previous-user')).rejects.toThrow();
    expect(http).not.toHaveBeenCalled();
  });
});

describe('diary save time limit', () => {
  it('stops waiting after the time limit so the gardener can try again', async () => {
    vi.useFakeTimers();
    try {
      http.mockImplementation(() => new Promise(() => {}));
      const pending = saveDiaryNote(draft);
      const result = expect(pending).rejects.toThrow('Det tog för lång tid att spara');
      await vi.advanceTimersByTimeAsync(DIARY_SAVE_TIMEOUT_MS);
      await result;
    } finally {
      vi.useRealTimers();
    }
  });
});
