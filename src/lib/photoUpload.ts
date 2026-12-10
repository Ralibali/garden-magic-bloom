import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { track } from '@/lib/plausible';

type PhotoDetails = Pick<Tables<'plant_photos'>, 'caption' | 'taken_at' | 'sowing_id' | 'my_plant_id' | 'bed_id'>;

export function preparePhotoUpload(accountId: string, file: File) {
  const extension = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'jpg';
  return {
    id: crypto.randomUUID(), path: accountId + '/' + crypto.randomUUID() + '.' + extension,
    accountId, file, stored: false, insertUnconfirmed: false,
  };
}

async function sameContents(first: Blob, second: Blob): Promise<boolean> {
  if (first.size !== second.size) return false;
  const [one, two] = await Promise.all([first.arrayBuffer(), second.arrayBuffer()]);
  const other = new Uint8Array(two);
  return new Uint8Array(one).every((byte, index) => byte === other[index]);
}

export async function savePhotoUpload(attempt: ReturnType<typeof preparePhotoUpload>, details: PhotoDetails) {
  const { id, path, accountId, file } = attempt;
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || user?.id !== accountId) throw new Error('Logga in igen för att spara fotot.');
  const storage = supabase.storage.from('plant-photos');
  if (!attempt.stored) {
    const { error } = await storage.upload(path, file, { contentType: file.type, upsert: false });
    if (error) {
      // Storage may have accepted the bytes before the upload response was lost.
      const existing = await storage.download(path);
      if (existing.error || !existing.data) throw error;
      if (!await sameContents(file, existing.data)) throw new Error('En annan bild finns redan på den här platsen. Välj din bild igen.');
    }
    attempt.stored = true;
  }

  const hadUnconfirmedInsert = attempt.insertUnconfirmed;
  attempt.insertUnconfirmed = true;
  const inserted = await supabase.from('plant_photos').insert({ id, user_id: accountId, photo_url: path, ...details }).select('id').single();
  if (!inserted.error && inserted.data?.id) {
    track('Garden Photo Uploaded', {});
    return inserted.data;
  }
  const insertError = inserted.error || new Error('Fotot kunde inte bekräftas som sparat. Försök igen.');

  // A retry uses the same primary key. Resolve a lost response and any edits
  // the gardener made before retrying against the original record only.
  const previous = await supabase.from('plant_photos').select('photo_url,caption,taken_at,sowing_id,my_plant_id,bed_id')
    .eq('id', id).eq('user_id', accountId).maybeSingle();
  if (previous.error) throw insertError;
  if (!previous.data) {
    // Only a definite SQL rejection of our first write leaves a disposable
    // object. A timed-out earlier request may still commit after this read.
    if (!hadUnconfirmedInsert && /^(22...|23502|23503|23514|42501)$/.test(inserted.error?.code || '')) {
      attempt.insertUnconfirmed = false;
      attempt.stored = false;
      await storage.remove([path]);
    }
    throw insertError;
  }
  const saved = previous.data;
  if (saved.photo_url !== path) throw new Error('Fotot kunde inte kopplas till den här uppladdningen. Välj din bild igen.');
  if (Object.entries(details).every(([key, value]) => saved[key] === value)) return { id };
  const updated = await supabase.from('plant_photos').update(details)
    .eq('id', id).eq('user_id', accountId).eq('photo_url', path).select('id').single();
  if (updated.error) throw updated.error;
  if (!updated.data?.id) throw new Error('Fotots ändringar kunde inte bekräftas. Försök igen.');
  return updated.data;
}
