import type { QueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { DiarySources } from '@/lib/diary';
import { readAll } from '@/lib/diaryApi';
import { diffDays } from '@/lib/gardenCalendar';
import { ownedPhotoPath } from '../../supabase/functions/_shared/ownedPhotoPath';

type AlbumRow = DiarySources['photos'][number];
export type PhotoAlbumEntry = AlbumRow & { display_url: string; storage_path: string | null };
type PhotoPair = [PhotoAlbumEntry, PhotoAlbumEntry];

const albumDateFormat = new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
export const photoDate = (date: string) => albumDateFormat.format(new Date(`${date}T12:00:00Z`));

export async function invalidatePhotoAlbum(client: QueryClient): Promise<void> {
  const keys = ['plant-photos', 'garden-diary', 'cultivations', 'plant-weekly-summary', 'sowing-photo-counts', 'dashboard-photos'];
  await Promise.all(keys.map(key => client.invalidateQueries({ queryKey: [key] })));
}

export async function getPhotoAlbum(userId: string): Promise<PhotoAlbumEntry[]> {
  if (!userId) throw new Error('Logga in för att öppna fotodagboken.');
  const rows = await readAll((from, to) => supabase.from('plant_photos')
    .select('*, beds(name), sowings(variety), my_plants(custom_name, plants(name_sv))')
    .eq('user_id', userId)
    .order('taken_at', { ascending: false }).order('created_at', { ascending: false }).order('id')
    .range(from, to));

  const photos = rows.map(row => {
    const storage_path = ownedPhotoPath(row.photo_url, userId, import.meta.env.VITE_SUPABASE_URL);
    const display_url = !storage_path && /^https?:\/\//i.test(row.photo_url) ? row.photo_url : '';
    return { ...row, storage_path, display_url };
  });
  const paths = [...new Set(photos.map(photo => photo.storage_path).filter((path): path is string => !!path))];
  const urls = new Map<string, string>();
  for (let start = 0; start < paths.length; start += 100) {
    const { data, error } = await supabase.storage.from('plant-photos').createSignedUrls(paths.slice(start, start + 100), 3600);
    if (error) throw new Error('Bilderna kunde inte hämtas. Försök igen.');
    for (const item of data) {
      if (!item.error && item.path && item.signedUrl) urls.set(item.path, item.signedUrl);
    }
  }
  return photos.map(photo => ({ ...photo, display_url: urls.get(photo.storage_path) || photo.display_url }));
}

function plantName(photo: PhotoAlbumEntry) {
  return photo.my_plants?.custom_name || photo.my_plants?.plants?.name_sv || '';
}

export function photoSubject(photo: PhotoAlbumEntry): string {
  return photo.sowings?.variety || plantName(photo);
}

export function sharedPhotoSubject(first: PhotoAlbumEntry, second: PhotoAlbumEntry): string {
  if (first.sowing_id && first.sowing_id === second.sowing_id) {
    return first.sowings?.variety || second.sowings?.variety || '';
  }
  if (first.my_plant_id && first.my_plant_id === second.my_plant_id) return plantName(first) || plantName(second);
  return '';
}

function chronological(first: PhotoAlbumEntry, second: PhotoAlbumEntry): number {
  return first.taken_at.localeCompare(second.taken_at) || first.created_at.localeCompare(second.created_at) || first.id.localeCompare(second.id);
}

export function orderPhotoPair(first: PhotoAlbumEntry, second: PhotoAlbumEntry): PhotoPair {
  return chronological(first, second) <= 0 ? [first, second] : [second, first];
}

export function photoDayDistance(firstDate: string, secondDate: string): number {
  return Math.abs(diffDays(firstDate, secondDate));
}

/** Compare the most recently photographed subject with its first available photo. */
export function defaultPhotoPair(photos: readonly PhotoAlbumEntry[]): PhotoPair | null {
  const available = photos.filter(photo => photo.display_url).sort(chronological);
  const firstSowing = new Map<string, PhotoAlbumEntry>();
  const firstPlant = new Map<string, PhotoAlbumEntry>();
  let related: PhotoPair | null = null;
  for (const photo of available) {
    const sowing = firstSowing.get(photo.sowing_id);
    const plant = firstPlant.get(photo.my_plant_id);
    const earlier = sowing && plant ? orderPhotoPair(sowing, plant)[0] : sowing || plant;
    if (earlier && earlier.id !== photo.id) related = [earlier, photo];
    if (photo.sowing_id && !sowing) firstSowing.set(photo.sowing_id, photo);
    if (photo.my_plant_id && !plant) firstPlant.set(photo.my_plant_id, photo);
  }
  if (related) return related;
  const earliest = available[0];
  const latest = available[available.length - 1];
  return earliest && latest && earliest.id !== latest.id ? [earliest, latest] : null;
}
