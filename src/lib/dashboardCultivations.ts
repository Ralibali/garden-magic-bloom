import type { Cultivation, CultivationSources } from '@/lib/cultivations';
import { diaryDate, isDiaryDate } from '@/lib/diary';
import { diffDays } from '@/lib/gardenCalendar';

export const dashboardCultivationDate = (date: string) => new Intl.DateTimeFormat('sv-SE', {
  day: 'numeric', month: 'short',
}).format(new Date(`${date}T12:00:00`));

export interface DashboardCultivationStep {
  title: string;
  context: string;
  action: 'reminder' | 'care' | 'sowing' | 'overview';
}

/** Use the gardener's saved task before an estimate derived from the care log. */
export function dashboardCultivationStep(item: Cultivation, today: string): DashboardCultivationStep {
  const due = item.dueReminders.filter(reminder => isDiaryDate(reminder.date) && reminder.date <= today)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (due) return {
    title: due.title,
    context: due.date === today ? 'Din påminnelse · idag' : `Din påminnelse · ${dashboardCultivationDate(due.date)}`,
    action: 'reminder',
  };

  const reason = item.reasons[0];
  if (reason) return {
    title: reason.title,
    context: reason.inferred ? 'Förslag utifrån din logg' : 'Utifrån din egen registrering',
    action: item.plant && item.profile ? 'care' : 'overview',
  };

  const upcoming = item.upcomingReminders.filter(reminder => isDiaryDate(reminder.date) && reminder.date > today)
    .sort((a, b) => a.date.localeCompare(b.date))[0];
  if (upcoming) return {
    title: upcoming.title,
    context: `Nästa påminnelse · ${dashboardCultivationDate(upcoming.date)}`,
    action: 'reminder',
  };

  if (item.status === 'planned' && item.sowing && isDiaryDate(item.sowing.sow_date)) return {
    title: `Sådd planerad ${dashboardCultivationDate(item.sowing.sow_date)}`,
    context: 'Datumet du har valt',
    action: 'sowing',
  };

  if (item.plant && item.profile) {
    const days = item.profile.daysUntilWater;
    return {
      title: typeof days === 'number' && Number.isFinite(days) && days > 0
        ? `Nästa jordkontroll om ${Math.ceil(days)} ${Math.ceil(days) === 1 ? 'dag' : 'dagar'}`
        : 'Titta till jorden och bladen',
      context: 'Uppskattning från din logg · känn efter på plats',
      action: 'care',
    };
  }

  return {
    title: 'Följ utvecklingen i din logg',
    context: item.lastActivity && isDiaryDate(item.lastActivity) ? `Senast loggat ${dashboardCultivationDate(item.lastActivity)}` : 'Spara det du vill minnas',
    action: item.sowing ? 'sowing' : 'overview',
  };
}

/** Only compare real photos of this cultivation from the current account. */
export function dashboardCultivationPhotos(item: Cultivation, photos: CultivationSources['photos'], accountId: string | undefined, today: string) {
  if (!accountId) return { photos: [], daysApart: null };
  const available = photos.filter(photo => {
    const date = diaryDate(photo.taken_at);
    return photo.user_id === accountId && photo.photo_url && date && date <= today
      && ((item.sowing?.id && photo.sowing_id === item.sowing.id) || (item.plant?.id && photo.my_plant_id === item.plant.id));
  }).sort((a, b) => a.taken_at.localeCompare(b.taken_at) || a.id.localeCompare(b.id));
  const seenPaths = new Set<string>();
  const unique = available.filter(photo => {
    if (seenPaths.has(photo.photo_url)) return false;
    seenPaths.add(photo.photo_url);
    return true;
  });
  const first = unique[0];
  const last = unique.at(-1);
  if (!first || !last) return { photos: [], daysApart: null };
  if (first.id === last.id) return { photos: [first], daysApart: null };
  return { photos: [first, last], daysApart: diffDays(diaryDate(first.taken_at), diaryDate(last.taken_at)) };
}
