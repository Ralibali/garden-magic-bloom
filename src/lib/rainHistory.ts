import type { RainHistory } from './wateringAdvice';

export interface ModelRainHistory extends RainHistory {
  lastThreeDays: number;
  location_source: 'saved' | 'zone' | 'regional';
  source: 'Open-Meteo';
  data_kind: 'model';
  from: string;
  to: string;
  fetched_at: string;
  days: { date: string; rain_mm: number }[];
}

function dateKey(date: Date): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** Reject missing, duplicated, stale or rearranged days instead of turning them into dry weather. */
export function parseRainHistory(raw: unknown, now = new Date()): ModelRainHistory | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const value = raw as Record<string, unknown>;
  if (value.source !== 'Open-Meteo' || value.data_kind !== 'model'
    || !['saved', 'zone', 'regional'].includes(String(value.location_source))
    || typeof value.fetched_at !== 'string' || !Number.isFinite(Date.parse(value.fetched_at))
    || Date.parse(value.fetched_at) > now.getTime() + 300_000
    || now.getTime() - Date.parse(value.fetched_at) > 2 * 60 * 60_000
    || !Array.isArray(value.days) || value.days.length !== 7) return null;

  const today = new Date(`${dateKey(now)}T12:00:00Z`);
  const days: ModelRainHistory['days'] = [];
  for (let index = 0; index < 7; index++) {
    const expected = new Date(today);
    expected.setUTCDate(expected.getUTCDate() - 7 + index);
    const point = value.days[index] as Record<string, unknown> | null;
    if (!point || typeof point !== 'object' || point.date !== expected.toISOString().slice(0, 10)
      || typeof point.rain_mm !== 'number' || !Number.isFinite(point.rain_mm)
      || point.rain_mm < 0 || point.rain_mm > 1000) return null;
    days.push({ date: point.date, rain_mm: point.rain_mm });
  }
  const totalPrecipitation = days.reduce((sum, day) => sum + day.rain_mm, 0);
  const lastThreeDays = days.slice(-3).reduce((sum, day) => sum + day.rain_mm, 0);
  let dryDays = 0;
  for (let index = days.length - 1; index >= 0 && days[index].rain_mm < 1; index--) dryDays++;
  const equalAmount = (candidate: unknown, expected: number) => typeof candidate === 'number'
    && Number.isFinite(candidate) && Math.abs(candidate - expected) < 0.001;
  if (value.from !== days[0].date || value.to !== days[6].date || value.dryDays !== dryDays
    || !equalAmount(value.totalPrecipitation, totalPrecipitation) || !equalAmount(value.lastThreeDays, lastThreeDays)) return null;
  return { ...value, days } as unknown as ModelRainHistory;
}
