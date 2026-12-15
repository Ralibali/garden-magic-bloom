import type { Tables } from '@/integrations/supabase/types';
import { isDiaryDate } from '@/lib/diary';
import { normalizePlantKind } from '@/lib/plantKind';

export type ComparisonSowing = Pick<Tables<'sowings'>,
  'id' | 'user_id' | 'variety' | 'variety_name' | 'sow_date' | 'bed_id' | 'plant_kind'>
  & { beds?: { name: string } | null };
export type ComparisonHarvest = Pick<Tables<'harvests'>, 'id' | 'user_id' | 'sowing_id' | 'harvest_date'>
  & { weight_grams: number | null | undefined };

export interface SowingComparisonEntry {
  sowing: ComparisonSowing;
  identifier: string;
  name: string;
  place: string;
  label: string;
  validSowDate: boolean;
  planned: boolean;
  harvestCount: number;
  firstHarvestDate: string | null;
  daysToFirstHarvest: number | null;
  invalidDateCount: number;
  futureDateCount: number;
  beforeSowingCount: number;
  knownWeightGrams: number | null;
  knownWeightCount: number;
  unknownWeightCount: number;
}

/** Count linked log records, never infer a harvest from a crop name or bed.
 * An empty log means "not recorded", not a zero yield. */
export function buildSowingComparison(
  accountId: string,
  sowings: ComparisonSowing[],
  harvests: ComparisonHarvest[],
  today: string,
): SowingComparisonEntry[] {
  if (!accountId) return [];
  if (!isDiaryDate(today)) throw new Error('Jämförelsen behöver ett giltigt dagens datum.');
  const owned = [...new Map(sowings
    .filter(sowing => sowing.user_id === accountId && normalizePlantKind(sowing.plant_kind) === 'edible')
    .map(sowing => [sowing.id, sowing])).values()];
  const bySowing = new Map<string, ComparisonHarvest[]>();
  const seen = new Set<string>();
  for (const harvest of harvests) {
    if (harvest.user_id !== accountId || !harvest.sowing_id || seen.has(harvest.id)) continue;
    seen.add(harvest.id);
    const linked = bySowing.get(harvest.sowing_id) ?? [];
    linked.push(harvest);
    bySowing.set(harvest.sowing_id, linked);
  }
  const shortIds = new Map<string, number>();
  for (const sowing of owned) shortIds.set(sowing.id.slice(0, 8), (shortIds.get(sowing.id.slice(0, 8)) ?? 0) + 1);

  return owned.map(sowing => {
    const logs = bySowing.get(sowing.id) ?? [];
    const validSowDate = isDiaryDate(sowing.sow_date);
    const invalidDateCount = logs.filter(log => !isDiaryDate(log.harvest_date)).length;
    const dated = logs.filter(log => isDiaryDate(log.harvest_date));
    const futureDateCount = dated.filter(log => log.harvest_date > today).length;
    const beforeSowingCount = validSowDate ? dated.filter(log => log.harvest_date < sowing.sow_date).length : 0;
    // Unknown/future dates prevent us from claiming which logged harvest was
    // first. A date before sowing stays visible, but never yields negative days.
    const firstHarvestDate = invalidDateCount || futureDateCount ? null
      : dated.map(log => log.harvest_date).sort()[0] ?? null;
    const daysToFirstHarvest = validSowDate && firstHarvestDate && !beforeSowingCount
      ? Math.round((Date.parse(`${firstHarvestDate}T00:00:00Z`) - Date.parse(`${sowing.sow_date}T00:00:00Z`)) / 86_400_000)
      : null;
    // The existing Harvests form stores a blank weight as 0. Treat zero as
    // unknown here; there is no separate "weighed zero" flag in these records.
    const weighted = logs.filter(log => typeof log.weight_grams === 'number'
      && Number.isFinite(log.weight_grams) && log.weight_grams > 0);
    const sum = weighted.reduce((total, log) => total + log.weight_grams!, 0);
    const knownWeightGrams = weighted.length && Number.isFinite(sum) ? sum : null;
    const name = [sowing.variety, sowing.variety_name && sowing.variety_name !== sowing.variety ? sowing.variety_name : ''].filter(Boolean).join(' · ') || 'Namnlös sådd';
    const place = sowing.beds?.name || (sowing.bed_id ? 'Bäddens namn saknas' : 'Ingen bädd vald');
    const identifier = shortIds.get(sowing.id.slice(0, 8))! > 1 ? sowing.id : sowing.id.slice(0, 8);
    return {
      sowing, name, place, identifier,
      label: `${name} · ${validSowDate ? sowing.sow_date : 'Sådatum saknas eller är ogiltigt'} · ${place} · #${identifier}`,
      validSowDate, planned: validSowDate && sowing.sow_date > today,
      harvestCount: logs.length, firstHarvestDate, daysToFirstHarvest,
      invalidDateCount, futureDateCount, beforeSowingCount,
      knownWeightGrams, knownWeightCount: weighted.length, unknownWeightCount: logs.length - weighted.length,
    };
  }).sort((a, b) => Number(b.validSowDate) - Number(a.validSowDate)
    || b.sowing.sow_date.localeCompare(a.sowing.sow_date) || a.sowing.id.localeCompare(b.sowing.id));
}
