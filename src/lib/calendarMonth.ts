import type { CropEntry } from '@/data/sowingMatrix';
import { buildMonthGrid, getWeekGuide } from '@/lib/gardenCalendar';
import { guideSeasonYear } from '@/lib/guideRoutes';
import { monthCrops } from '../../supabase/functions/_shared/monthCrops';
import { getWinterTasks, type SeasonTask } from '@/data/winterTasks';
import { MONTH_NAMES_SV } from '@/lib/seoData';

export type CalendarActivity = 'forodla' | 'direktsa' | 'planteraUt' | 'skorda';

export const ACTIVITY_LABEL: Record<CalendarActivity, string> = {
  forodla: 'Förodla inomhus',
  direktsa: 'Direktså på plats',
  planteraUt: 'Plantera ut',
  skorda: 'Skörda',
};

export type CalendarCrop = {
  name: string;
  category?: CropEntry['category'];
  /** ISO-veckor för aktiviteten i den valda zonen. */
  startWeek: number;
  endWeek: number;
  weekLabel: string;
  note?: string;
};

export type MonthActivities = {
  month: number;
  monthName: string;
  zone: number;
  forodla: CalendarCrop[];
  direktsa: CalendarCrop[];
  planteraUt: CalendarCrop[];
  skorda: CalendarCrop[];
  other: SeasonTask[];
  totalCrops: number;
};

/**
 * Vilka grödor som ska förodlas, direktsås, planteras ut och skördas
 * under en given månad i en given klimatzon (1–8).
 */
export function getMonthActivities(monthNumber: number, zone: number, year = guideSeasonYear()): MonthActivities {
  const month = Math.min(12, Math.max(1, Math.round(monthNumber)));
  const safeZone = Math.min(8, Math.max(1, Math.round(zone)));

  const weeks = buildMonthGrid(year, month).map(({ week }) => getWeekGuide(safeZone, week));
  const { forodla, direktsa, planteraUt, skorda } = monthCrops(weeks);

  return {
    month,
    monthName: MONTH_NAMES_SV[month - 1],
    zone: safeZone,
    forodla,
    direktsa,
    planteraUt,
    skorda,
    other: getWinterTasks(month, safeZone),
    totalCrops: forodla.length + direktsa.length + planteraUt.length + skorda.length,
  };
}

export const CALENDAR_SECTIONS: { key: CalendarActivity; heading: (month: string) => string }[] = [
  { key: 'forodla', heading: m => `Förodla inomhus i ${m}` },
  { key: 'direktsa', heading: m => `Direktså i ${m}` },
  { key: 'planteraUt', heading: m => `Plantera ut i ${m}` },
  { key: 'skorda', heading: m => `Skörda i ${m}` },
];

export function activityCrops(data: MonthActivities, key: CalendarActivity): CalendarCrop[] {
  return data[key];
}
