import { getCropTiming, sowingMatrix } from '@/data/sowingMatrix';
import { addDays, buildSeasonPlan, isoWeekMonday, type SeasonPlanItem } from '@/lib/gardenCalendar';
import { isDiaryDate } from '@/lib/diary';
import { localDateKey } from '@/lib/gardenToday';

export interface StarterPlanStep {
  id: string;
  crop: string;
  title: string;
  date: string;
  windowEnd: string;
  kind: 'indoor' | 'direct' | 'plant';
  note?: string;
}

export interface StarterPlan {
  version: 1;
  createdOn: string;
  zone: number;
  crops: string[];
  steps: StarterPlanStep[];
}

/** A saved intention. These steps never create sowings, completed tasks or notifications. */
export function buildStarterPlan({ crops, zone, today = localDateKey(), season }: {
  crops: readonly string[];
  zone: number;
  today?: string;
  season?: unknown;
}): StarterPlan | null {
  if (!isDiaryDate(today) || !Number.isInteger(zone) || zone < 1 || zone > 8) return null;
  const selected = [...new Set(crops.filter(crop => typeof crop === 'string').map(crop => crop.trim()).filter(Boolean))].slice(0, 30);
  if (!selected.length) return null;
  const currentYear = Number(today.slice(0, 4));
  const requestedYear = Number(season);
  const firstYear = Number.isInteger(requestedYear) && requestedYear >= currentYear && requestedYear <= currentYear + 1 ? requestedYear : currentYear;
  const steps: StarterPlanStep[] = [];
  for (const name of selected) {
    const crop = sowingMatrix.find(item => item.name.toLocaleLowerCase('sv-SE') === name.toLocaleLowerCase('sv-SE'))?.name;
    if (!crop) continue;
    const timing = getCropTiming(crop, zone);
    if (!timing) continue;
    const windows = [
      { kind: 'indoor' as const, start: timing.preStart, end: timing.preEnd, title: `Förodla ${crop.toLowerCase()}` },
      { kind: 'direct' as const, start: timing.directSowStart, end: timing.directSowEnd, title: `Direktså ${crop.toLowerCase()}` },
      // Planting is the starting action only for crops without a sowing window.
      ...(!timing.preStart && !timing.directSowStart ? [{ kind: 'plant' as const, start: timing.plantOutStart, end: timing.plantOutEnd, title: `Plantera ${crop.toLowerCase()}` }] : []),
    ];
    for (let year = firstYear; year <= currentYear + 1; year++) {
      const candidates = windows.flatMap(window => {
        if (window.start == null || window.end == null) return [];
        const start = isoWeekMonday(year, window.start);
        const end = addDays(isoWeekMonday(window.end < window.start ? year + 1 : year, window.end), 6);
        if (end < today) return [];
        return [{ id: `starter:${year}:${crop}:${window.kind}`, crop, title: window.title,
          date: start < today ? today : start, windowEnd: end, kind: window.kind, ...(timing.note ? { note: timing.note } : {}) }];
      }).sort((a, b) => a.date.localeCompare(b.date));
      if (candidates.length) { steps.push(candidates[0]); break; }
    }
  }
  return { version: 1, createdOn: today, zone, crops: selected, steps: steps.sort((a, b) => a.date.localeCompare(b.date) || a.crop.localeCompare(b.crop, 'sv')) };
}

/** Ignore malformed older preferences instead of presenting invented dates. */
export function readStarterPlan(value: unknown): StarterPlan | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const plan = value as StarterPlan;
  if (plan.version !== 1 || !isDiaryDate(plan.createdOn) || !Number.isInteger(plan.zone) || plan.zone < 1 || plan.zone > 8 || !Array.isArray(plan.crops) || !Array.isArray(plan.steps)) return null;
  if (!plan.crops.every(crop => typeof crop === 'string') || !plan.steps.every(step => step && typeof step.id === 'string' && typeof step.crop === 'string' && typeof step.title === 'string' && isDiaryDate(step.date) && isDiaryDate(step.windowEnd) && step.windowEnd >= step.date && ['indoor', 'direct', 'plant'].includes(step.kind))) return null;
  return plan;
}

export function nextStarterStep(plan: StarterPlan | null, today = localDateKey()): StarterPlanStep | null {
  return plan?.steps.find(step => step.windowEnd >= today) ?? null;
}

/** Keep an open sowing window when the user turns their saved plan into reminders. */
export function buildPlanWithCurrentWindows(crops: string[], zone: number, year: number, today: string): SeasonPlanItem[] {
  const plan = buildSeasonPlan(crops, zone, year, today);
  const start = buildStarterPlan({ crops, zone, season: year, today });
  for (const item of start?.steps ?? []) {
    if (item.date !== today || Number(item.date.slice(0, 4)) !== year) continue;
    const step = item.kind === 'indoor' ? 'forodla' : item.kind === 'direct' ? 'direktsa' : 'planteraUt';
    const key = `season-plan:${year}:${item.crop}:${step}`;
    if (!plan.some(existing => existing.key === key)) plan.push({ key, crop: item.crop, step, title: item.title, date: item.date, type: item.kind === 'plant' ? 'transplant' : 'sowing' });
  }
  return plan.sort((a, b) => a.date.localeCompare(b.date) || a.crop.localeCompare(b.crop, 'sv'));
}
