import { isDiaryDate, type DiaryEvent } from '@/lib/diary';
import { localDateKey } from '@/lib/gardenToday';

export interface GardenProgress {
  title: string;
  detail: string;
  label: string;
  path: string;
  state?: Record<string, unknown>;
}

/** Progress follows real events and a shared plant identity; it never rewards daily visits. */
export function gardenProgress(events: readonly DiaryEvent[], accountId: string, today = localDateKey()): GardenProgress | null {
  if (!accountId) return null;
  const actual = events.filter(event => isDiaryDate(event.date) && event.date <= today).sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  const photosBySubject = new Map<string, DiaryEvent[]>();
  for (const event of actual) {
    if (event.kind !== 'photo' || !event.subjectId) continue;
    const related = photosBySubject.get(event.subjectId) ?? [];
    if (!related.some(item => item.sourceId === event.sourceId)) related.push(event);
    photosBySubject.set(event.subjectId, related);
  }
  for (const [subjectId, photos] of photosBySubject) {
    if (photos.length < 2) continue;
    const first = photos[photos.length - 1], latest = photos[0];
    const name = latest.subject || first.subject || 'din odling';
    return { title: `Se hur ${name} har förändrats`, detail: `${photos.length} egna foton, från ${shortDate(first.date)} till ${shortDate(latest.date)}.`,
      label: 'Jämför dina foton', path: '/app/photos', state: { sourceAccountId: accountId, ...photoFilter(subjectId) } };
  }
  const photo = actual.find(event => event.kind === 'photo' && event.subjectId);
  if (photo) return { title: 'Du har en bild att återvända till', detail: 'När något har förändrats kan du lägga till nästa foto och jämföra.',
    label: 'Fortsätt fotodagboken', path: '/app/photos', state: { sourceAccountId: accountId, ...photoFilter(photo.subjectId!), openUpload: true } };
  const first = actual.find(event => event.subjectId && ['sowing', 'care', 'harvest'].includes(event.kind));
  if (first) return { title: `${first.subject || 'Din odling'} finns i dagboken`, detail: 'Spara ett foto när du vill börja följa utvecklingen.',
    label: 'Lägg till ett första foto', path: '/app/photos', state: { sourceAccountId: accountId, ...photoFilter(first.subjectId!), openUpload: true } };
  return null;
}

function photoFilter(subjectId: string) {
  if (subjectId.startsWith('sowing:')) return { filterSowing: subjectId.slice(7) };
  if (subjectId.startsWith('plant:')) return { filterPlant: subjectId.slice(6) };
  return {};
}

function shortDate(value: string) {
  return new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(value + 'T12:00:00Z'));
}
