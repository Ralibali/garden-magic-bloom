/**
 * Veckorundan: en kort koll på odlingen en gång i veckan.
 * Allt räknas fram ur dagboken, såloggen och fröförrådet. Inget eget sparas vid sidan av.
 */
import { sowingMatrix } from '@/data/sowingMatrix';
import type { Cultivation } from '@/lib/cultivations';
import { DIARY_LABELS, type DiaryEvent } from '@/lib/diary';
import {
  addDays, buildCalendarEvents, cropNameForSowing, diffDays, isDateKey, isoWeekOfKey, mondayOf,
  type CalendarEvent, type CalendarHarvest, type CalendarSowing,
} from '@/lib/gardenCalendar';

export type RoundAnswer = 'good' | 'check';
const ROUND_PREFIX = 'Veckorunda v. ';

/** Vecka 44–9 vilar de flesta odlingar. En tom vintervecka bryter inte följden. */
export const isRestWeek = (week: number) => week >= 44 || week <= 9;

export function weekRoundDone(events: readonly DiaryEvent[], today: string): boolean {
  const monday = mondayOf(today);
  return events.some(event => event.kind === 'note' && event.date >= monday && event.date <= today
    && (event.body || event.title).startsWith(ROUND_PREFIX));
}

export interface WeekHistory { weeks: { monday: string; week: number; active: boolean; rest: boolean; current: boolean }[]; streak: number }

/** De senaste veckorna och hur många veckor i följd som har något i dagboken. */
export function weekHistory(events: readonly DiaryEvent[], today: string, shown = 8): WeekHistory {
  const active = new Set(events.filter(event => isDateKey(event.date) && event.date <= today).map(event => mondayOf(event.date)));
  const current = mondayOf(today);
  const weeks = Array.from({ length: shown }, (_, index) => {
    const monday = addDays(current, (index - shown + 1) * 7);
    const week = isoWeekOfKey(monday);
    return { monday, week, active: active.has(monday), rest: isRestWeek(week), current: monday === current };
  });
  let streak = 0;
  for (let index = 0; index < 520; index++) {
    const monday = addDays(current, -index * 7);
    if (active.has(monday)) streak++;
    else if (index > 0 && !isRestWeek(isoWeekOfKey(monday))) break;
  }
  return { weeks, streak };
}

export function roundNote(today: string, answers: { name: string; answer: RoundAnswer }[], text: string): string {
  const names = (answer: RoundAnswer) => answers.filter(item => item.answer === answer).map(item => item.name).join(', ');
  const good = names('good'), check = names('check');
  return [
    `${ROUND_PREFIX}${isoWeekOfKey(today)}`,
    good && `Mår bra: ${good}`,
    check && `Behöver en koll: ${check}`,
    text.trim(),
  ].filter(Boolean).join('\n').slice(0, 5000);
}

/** Högst åtta, med det som behöver tillsyn först. */
export function roundItems(items: readonly Cultivation[]): Cultivation[] {
  return items.filter(item => item.status === 'attention' || item.status === 'growing')
    .sort((a, b) => Number(b.status === 'attention') - Number(a.status === 'attention') || a.name.localeCompare(b.name, 'sv'))
    .slice(0, 8);
}

/** Det du gjorde ungefär samma dagar tidigare år. Räknar dagar, för vecka 53 finns bara vissa år. */
export function sameWeekMemories(events: readonly DiaryEvent[], today: string, limit = 3): (DiaryEvent & { yearsAgo: number })[] {
  return events.flatMap(event => {
    if (!isDateKey(event.date)) return [];
    const days = diffDays(event.date, today);
    const yearsAgo = Math.round(days / 365.25);
    return yearsAgo >= 1 && Math.abs(days - yearsAgo * 365.25) <= 4 ? [{ ...event, yearsAgo }] : [];
  })
    .sort((a, b) => a.yearsAgo - b.yearsAgo || Number(b.kind === 'photo') - Number(a.kind === 'photo') || b.date.localeCompare(a.date))
    .slice(0, limit);
}

export const memoryLabel = (event: DiaryEvent & { yearsAgo: number }) =>
  `${event.yearsAgo === 1 ? 'Förra året' : `För ${event.yearsAgo} år sedan`} · ${DIARY_LABELS[event.kind].toLowerCase()}`;

/** En anteckning har samma rubrik varje gång. Då säger första raden mer. */
export const memoryText = (event: DiaryEvent) => event.kind === 'note' && event.body ? event.body.split('\n')[0] : event.title;

export interface SowWindow { kind: 'indoor' | 'direct'; weeksUntil: number; startWeek: number; endWeek: number }

/** Nästa gång grödan kan sås i zonen. 0 betyder att det går den här veckan. */
export function nextSowWindow(cropName: string, zone: number, today: string): SowWindow | null {
  const timing = sowingMatrix.find(crop => crop.name === cropName)?.zones[zone];
  if (!timing) return null;
  const week = Math.min(isoWeekOfKey(today), 52);
  const windows: SowWindow[] = [];
  for (const [kind, start, end] of [['indoor', timing.preStart, timing.preEnd], ['direct', timing.directSowStart, timing.directSowEnd]] as const) {
    if (start == null || end == null) continue;
    windows.push({ kind, startWeek: start, endWeek: end, weeksUntil: week >= start && week <= end ? 0 : (start - week + 52) % 52 });
  }
  return windows.sort((a, b) => a.weeksUntil - b.weeksUntil)[0] ?? null;
}

export interface SowAgain { cropName: string; variety: string; lastSown: string; harvestedGrams: number; window: SowWindow }

/** Det du odlade förra säsongen och inte har sått än, i den ordning det är dags. */
export function sowAgain(sowings: readonly CalendarSowing[], harvests: readonly CalendarHarvest[], zone: number, today: string, horizon = 10): SowAgain[] {
  const latest = new Map<string, CalendarSowing>();
  for (const sowing of sowings) {
    const crop = cropNameForSowing(sowing);
    if (!crop || !isDateKey(sowing.sow_date) || sowing.sow_date > today) continue;
    if (!latest.has(crop) || sowing.sow_date > latest.get(crop)!.sow_date) latest.set(crop, sowing);
  }
  const result: SowAgain[] = [];
  for (const [cropName, sowing] of latest) {
    const age = diffDays(sowing.sow_date, today);
    if (age < 200 || age > 800) continue;
    const window = nextSowWindow(cropName, zone, today);
    if (!window || window.weeksUntil > horizon) continue;
    const harvestedGrams = harvests.filter(harvest => harvest.harvest_date >= sowing.sow_date && cropNameForSowing({ variety: harvest.variety }) === cropName)
      .reduce((sum, harvest) => sum + (Number(harvest.weight_grams) || 0), 0);
    result.push({ cropName, variety: sowing.variety, lastSown: sowing.sow_date, harvestedGrams, window });
  }
  return result.sort((a, b) => a.window.weeksUntil - b.window.weeksUntil || b.harvestedGrams - a.harvestedGrams).slice(0, 3);
}

export interface SeedTurn { id: string; variety: string; brand?: string | null; window: SowWindow }

/** Fröpåsarna du redan har, med dem som kan sås först överst. */
export function seedTurns(seeds: readonly { id: string; variety: string; brand?: string | null; quantity?: string | null }[], zone: number, today: string, horizon = 10): SeedTurn[] {
  return seeds.filter(seed => !/^0(?:\s|$)/.test(seed.quantity?.trim() ?? '')).flatMap(seed => {
    const crop = cropNameForSowing({ variety: seed.variety });
    const window = crop ? nextSowWindow(crop, zone, today) : null;
    return window && window.weeksUntil <= horizon ? [{ id: seed.id, variety: seed.variety, brand: seed.brand, window }] : [];
  }).sort((a, b) => a.window.weeksUntil - b.window.weeksUntil || a.variety.localeCompare(b.variety, 'sv')).slice(0, 4);
}

/** Det som kan sås först i zonen. För den som ännu inte har egna frön eller sådder att utgå från. */
export function zoneStarts(zone: number, today: string, limit = 3): { cropName: string; window: SowWindow }[] {
  return sowingMatrix.flatMap(crop => {
    const window = nextSowWindow(crop.name, zone, today);
    return window ? [{ cropName: crop.name, window }] : [];
  }).sort((a, b) => a.window.weeksUntil - b.window.weeksUntil || a.cropName.localeCompare(b.cropName, 'sv')).slice(0, limit);
}

/** Utplantering och skörd som väntar, räknat från dina egna sådder. */
export function comingUp(sowings: CalendarSowing[], zone: number, today: string, limit = 3): CalendarEvent[] {
  return buildCalendarEvents({ zone, from: today, to: addDays(today, 240), today, sowings })
    .filter(event => event.estimated && !event.warning && (event.kind === 'plant-out-due' || event.kind === 'harvest-expected'))
    .slice(0, limit);
}

export function whenLabel(weeks: number): string {
  return weeks <= 0 ? 'nu' : weeks === 1 ? 'nästa vecka' : `om ${weeks} veckor`;
}
export const weeksTo = (date: string, today: string) => Math.max(0, Math.round(diffDays(mondayOf(today), mondayOf(date)) / 7));
