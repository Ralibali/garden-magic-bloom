import { supabase } from '@/integrations/supabase/client';
import { DiaryNoteConflict } from '@/lib/diaryDraft';
import { buildDiary, validateDiaryNote } from '@/lib/diary';
import { track } from '@/lib/plausible';
import { withDeadline } from '@/lib/deadline';

/** Hur länge dagboken väntar på svar innan den ger upp och låter odlaren försöka igen. */
export const DIARY_SAVE_TIMEOUT_MS = 20_000;
const SLOW_SAVE = 'Det tog för lång tid att spara. Din text finns kvar – försök igen.';
const SLOW_DELETE = 'Det tog för lång tid att ta bort anteckningen. Försök igen.';

interface Page<T> { data: T[] | null; error: { message: string } | null }
// Supabase caps individual reads. Page through history rather than silently
// dropping the oldest seasons when a gardener passes that limit.
export async function readAll<T>(fetchPage: (from: number, to: number) => PromiseLike<Page<T>>): Promise<T[]> {
  const result: T[] = [];
  for (let start = 0; ; start += 500) {
    const { data, error } = await fetchPage(start, start + 499);
    if (error) throw new Error(error.message);
    result.push(...(data || []));
    if (!data || data.length < 500) return result;
  }
}

export async function getDiary() {
  const [sowings, harvests, photos, notes, care, pests, seasons] = await Promise.all([
    readAll((from, to) => supabase.from('sowings').select('*, beds(name)').order('id').range(from, to)),
    readAll((from, to) => supabase.from('harvests').select('*, beds(name)').order('id').range(from, to)),
    readAll((from, to) => supabase.from('plant_photos').select('*, beds(name), sowings(variety), my_plants(custom_name, plants(name_sv))').order('id').range(from, to)),
    readAll((from, to) => supabase.from('plant_logs').select('*').is('plant_id', null).eq('log_type', 'note').order('id').range(from, to)),
    readAll((from, to) => supabase.from('plant_care_events').select('*, my_plants(custom_name, plants(name_sv))').order('id').range(from, to)),
    readAll((from, to) => supabase.from('pest_logs').select('*, beds(name)').order('id').range(from, to)),
    readAll((from, to) => supabase.from('season_summaries').select('*, beds(name)').order('id').range(from, to)),
  ]);
  return buildDiary({ sowings, harvests, photos, notes, care, pests, seasons });
}

async function userId(accountId: string) {
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user || user.id !== accountId) throw new Error('Logga in igen för att spara i dagboken.');
  return user.id;
}

type DiaryNoteInput = { id?: string; clientId?: string; note: string; date: string; accountId: string };

// Ett nytt försök med samma clientId känner igen en sparning som hann bli klar,
// så det är säkert att sluta vänta och låta odlaren trycka igen.
export function saveDiaryNote(input: DiaryNoteInput) {
  return withDeadline(saveDiaryNoteNow(input), DIARY_SAVE_TIMEOUT_MS, SLOW_SAVE);
}

async function saveDiaryNoteNow({ id, clientId, note, date, accountId }: DiaryNoteInput) {
  const validation = validateDiaryNote(note, date);
  if (validation) throw new Error(validation);
  const user_id = await userId(accountId);
  const record = { note: note.trim(), created_at: new Date(`${date}T12:00:00Z`).toISOString() };
  if (id) {
    const { data, error } = await supabase.from('plant_logs').update(record)
      .eq('id', id).eq('user_id', user_id).is('plant_id', null).eq('log_type', 'note').select('id').single();
    if (error) throw new Error(error.message);
    return data;
  }
  if (!clientId) throw new Error('Utkastet saknar ett id.');
  const { data, error } = await supabase.from('plant_logs').insert({
    ...record, id: clientId, user_id, plant_id: null, log_type: 'note',
  }).select('id').single();
  if (!error) {
    if (data) track('Diary Note Created', {});
    return data;
  }
  if (error.code !== '23505') throw new Error(error.message);

  // A previous submission may have succeeded while its response was lost.
  const previous = await supabase.from('plant_logs').select('id,note,created_at')
    .eq('id', clientId).eq('user_id', user_id).eq('log_type', 'note').is('plant_id', null).maybeSingle();
  if (previous.error) throw new Error(previous.error.message);
  if (!previous.data) throw new DiaryNoteConflict('Utkastets tidigare id kan inte användas. Ditt utkast finns kvar.');
  if (previous.data.note === record.note && Date.parse(previous.data.created_at) === Date.parse(record.created_at)) {
    return { id: previous.data.id };
  }
  throw new DiaryNoteConflict();
}

export function deleteDiaryNote(id: string, accountId: string) {
  return withDeadline(deleteDiaryNoteNow(id, accountId), DIARY_SAVE_TIMEOUT_MS, SLOW_DELETE);
}

async function deleteDiaryNoteNow(id: string, accountId: string) {
  const user_id = await userId(accountId);
  const { data, error } = await supabase.from('plant_logs').delete().eq('id', id).eq('user_id', user_id).is('plant_id', null).eq('log_type', 'note').select('id').single();
  if (error) throw new Error(error.message);
  return data;
}

export async function getDiaryPhotoUrl(path: string) {
  if (/^https:\/\//i.test(path)) return path;
  const { data, error } = await supabase.storage.from('plant-photos').createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) throw new Error('Bilden kunde inte hämtas.');
  return data.signedUrl;
}
