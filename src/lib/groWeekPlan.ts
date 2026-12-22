import { isDiaryDate } from './diary';
import { getFrostWarning } from './frostWarning';
import {
  addDays, buildCalendarEvents, exposedToFrost, forecastByDate,
  getWeekGuide, isoWeekOfKey, type CalendarSowing,
} from './gardenCalendar';
import { localDateKey } from './gardenToday';
import type { adaptGardenForecast } from './gardenWeather';

type Forecast = ReturnType<typeof adaptGardenForecast>;
type Sowing = CalendarSowing & { bed_id?: string | null };
type Inputs = {
  now: Date;
  zone?: number | null;
  forecast?: Forecast | null;
  sowings: Sowing[];
  beds: { id: string; name: string }[];
};

export type GroDraft = { title: string; date: string };
type Step = GroDraft & { reason: string };

export function readGroDraft(value: unknown, today: string): GroDraft | null {
  if (!value || typeof value !== 'object' || !('title' in value) || !('date' in value)) return null;
  const { title, date } = value;
  if (typeof title !== 'string' || !title.trim() || title.length > 300) return null;
  if (typeof date !== 'string' || !isDiaryDate(date) || date < today || date > addDays(today, 6)) return null;
  return { title: title.trim(), date };
}

export function hasGroReminder(draft: GroDraft, reminders: (GroDraft & { done?: boolean })[]) {
  return reminders.some(item => item.title === draft.title && (!item.done || item.date === draft.date));
}

/** The calendar can span seven days. Only the dated local forecast can contribute weather. */
export function buildGroWeekPlan({ now, zone, forecast, sowings, beds }: Inputs) {
  const today = localDateKey(now);
  const end = addDays(today, 6);
  const names = new Map(beds.map(bed => [bed.id, bed.name]));
  const growing = sowings.filter(s => s.status !== 'done' && s.status !== 'overwintering'
    && s.variety?.trim() && isDiaryDate(s.sow_date) && s.sow_date <= today)
    .map(s => ({
      ...s, beds: s.beds ?? { name: names.get(s.bed_id ?? '') },
      transplant_date: s.transplant_date && s.transplant_date <= today ? s.transplant_date : null,
    }));
  if (!growing.length) return null;

  const knownZone = typeof zone === 'number' && Number.isInteger(zone) && zone >= 1 && zone <= 8;
  const age = now.getTime() - Date.parse(forecast?.fetched_at ?? '');
  const fresh = forecast?.status === 'available' && age >= 0 && age < 6 * 3600_000;
  const local = fresh && forecast.location_source === 'saved' ? forecast : null;
  const frost = getFrostWarning(local, now);
  const days = [...forecastByDate(local).values()].filter(day => day.date > today && day.date <= end);
  const weatherNote = fresh && !local ? 'Regional prognos. Kontrollera vädret på plats.'
    : frost || days.some(day => day.min !== null || day.precip !== null)
      ? 'Lokal prognos för de närmaste dagarna.'
      : 'Aktuell lokal prognos saknas. Kontrollera vädret på plats.';

  const steps: Step[] = [];
  function add(date: string, title: string, reason: string) {
    const label = title.slice(0, 300).trim();
    if (steps.length < 3 && !steps.some(step => step.title === label)) {
      steps.push({ date, title: label, reason });
    }
  }

  if (frost) {
    const outdoor = exposedToFrost(growing);
    if (outdoor.length) {
      const varieties = [...new Set(outdoor.map(s => s.variety))].slice(0, 3).join(', ');
      add(today, 'Kontrollera frostskyddet för ' + varieties, frost.headline + '. Se över skyddet där plantorna står ute.');
    }
  }

  if (knownZone) {
    const events = buildCalendarEvents({ zone, from: today, to: end, today, sowings: growing });
    const byId = new Map(growing.map(s => [s.id, s]));
    for (const event of events) {
      if (!event.estimated || event.warning) continue;
      const sowing = byId.get(event.sowingId ?? '');
      if (event.kind === 'plant-out-due' && sowing) {
        add(event.date, 'Kontrollera om ' + sowing.variety + ' kan flytta ut', frost
          ? 'Låga temperaturer väntas. Vänta med utplanteringen och kontrollera prognosen igen.'
          : 'Beräknat från sådden i zon ' + zone + '. Kontrollera avhärdning och lokal nattemperatur först.');
      } else if (event.kind === 'harvest-expected' && sowing) {
        add(event.date, 'Titta efter mognad hos ' + sowing.variety,
          'Beräknad skördestart i zon ' + zone + '. Kontrollera hur långt plantan kommit.');
      } else if (event.kind === 'succession' && event.cropName && !frost) {
        const window = getWeekGuide(zone, isoWeekOfKey(event.date)).direktsa;
        if (window.some(crop => crop.name === event.cropName)) {
          add(event.date, 'Planera nästa omgång ' + event.cropName.toLowerCase(),
            'Såperioden i zon ' + zone + ' är öppen. Kontrollera jordtemperaturen före sådd.');
        }
      }
    }
  }

  const outside = exposedToFrost(growing)[0] ?? growing.find(s => s.type === 'direct');
  const rain = days.find(day => day.precip !== null && day.precip > 0);
  const first = outside ?? growing[0];
  add(rain && outside ? rain.date : today, 'Känn på jorden vid ' + first.variety,
    rain && outside ? 'Regn finns i prognosen. Känn efter om fukten når rötterna, särskilt under tak.'
      : 'Kontrollera fukten under ytan innan du bestämmer om du ska vattna.');
  const last = growing.at(-1)!;
  add(end, 'Följ upp ' + last.variety + ' i dagboken',
    'Ta ett foto och anteckna vad som har ändrats sedan förra gången.');

  return {
    zone: knownZone ? zone : null, weatherNote,
    steps: steps.sort((a, b) => a.date.localeCompare(b.date)),
  };
}
