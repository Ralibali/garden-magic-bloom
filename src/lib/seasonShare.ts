import { formatKg } from '@/lib/formatNumber';
import { isDiaryDate } from '@/lib/diary';
import { localDateKey } from '@/lib/gardenToday';
/**
 * Bygger en delbar säsongsrapport (text) för sociala medier och utskrift.
 */

export interface SeasonShareInput {
  year: number;
  totalGrams: number;
  harvestCount: number;
  sowingsCount: number;
  bedsCount: number;
  /** Toppgrödor sorterade fallande efter vikt */
  topCrops: { variety: string; grams: number }[];
  /** Uppskattat butiksvärde i SEK, 0 om okänt */
  valueSek?: number;
  climateZone?: number | null;
}

export function firstHarvestForSharing(harvests: readonly { user_id: string; harvest_date: string; variety: string; weight_grams: number }[] | undefined, accountId: string, today = localDateKey()): { season: SeasonShareInput; date: string } | null {
  if (!accountId || harvests?.length !== 1) return null;
  const harvest = harvests[0];
  if (harvest.user_id !== accountId || !isDiaryDate(harvest.harvest_date) || harvest.harvest_date > today || !Number.isFinite(harvest.weight_grams) || harvest.weight_grams <= 0) return null;
  return { date: harvest.harvest_date, season: { year: Number(harvest.harvest_date.slice(0, 4)), totalGrams: harvest.weight_grams, harvestCount: 1, sowingsCount: 0, bedsCount: 0, topCrops: [{ variety: harvest.variety, grams: harvest.weight_grams }] } };
}

const fmtKg = (grams: number) =>
  formatKg(grams / 1000);

/** Bygger den delbara säsongsrapporten som ren text. */
export function buildSeasonSummary(input: SeasonShareInput): string {
  const lines: string[] = [];
  lines.push(`🌱 Min odlingssäsong ${input.year}`);
  lines.push('');

  if (input.totalGrams > 0) {
    lines.push(`🥕 Skördat ${fmtKg(input.totalGrams)} kg över ${input.harvestCount} ${input.harvestCount === 1 ? 'tillfälle' : 'tillfällen'}`);
  }
  if (input.sowingsCount > 0) {
    const bedText = input.bedsCount > 0 ? ` i ${input.bedsCount} ${input.bedsCount === 1 ? 'bädd' : 'bäddar'}` : '';
    lines.push(`🌿 ${input.sowingsCount} ${input.sowingsCount === 1 ? 'sådd' : 'sådder'}${bedText}`);
  }
  const tops = input.topCrops.filter((c) => c.grams > 0).slice(0, 3);
  if (tops.length > 0) {
    lines.push(`🏆 ${tops.map((c) => `${c.variety} ${fmtKg(c.grams)} kg`).join(' · ')}`);
  }
  if (input.valueSek && input.valueSek > 0) {
    lines.push(`💰 Skördens värde: ca ${input.valueSek.toLocaleString('sv-SE')} kr (uppskattat)`);
  }
  if (input.climateZone) {
    lines.push(`📍 Odlat i klimatzon ${input.climateZone}`);
  }

  lines.push('');
  lines.push('Loggat med Odlingsdagboken 🌿 https://odlingsdagboken.com');
  return lines.join('\n');
}

/** Delar texten via Web Share API om möjligt, annars urklipp. Returnerar hur det delades. */
export async function shareSeasonText(text: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  try {
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({ title: 'Min odlingssäsong', text });
      return 'shared';
    }
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch (error: any) {
    // Användaren avbröt delningsdialogen — räkna inte som fel
    if (error?.name === 'AbortError' || /\b(cancelled|canceled|avbruten)\b/i.test(error?.message ?? '')) return 'cancelled';
    try {
      await navigator.clipboard.writeText(text);
      return 'copied';
    } catch {
      return 'failed';
    }
  }
}
