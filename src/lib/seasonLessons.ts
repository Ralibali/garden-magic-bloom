/**
 * Säsongens lärdomar → nästa plan.
 *
 * Formuläret frågar om varje gröda som såddes eller skördades på en plats under
 * året. Planeraren läser svaren och väljer grödor efter dem. Allt här är rent:
 * inga anrop, ingen klocka.
 */
import type { Tables } from '@/integrations/supabase/types';
import { sowingMatrix } from '@/data/sowingMatrix';
import { cropId, readCropChoices, type CropChoices } from '@/lib/cropChoices';
import { identityFromSowing } from '@/lib/cropIdentity';
import { formatWeight } from '@/lib/formatNumber';
import { cropNameForSowing, isDateKey, MONTHS_SV, type SeasonPlanItem } from '@/lib/gardenCalendar';
import { findCropForVariety } from '@/lib/harvestForecast';
import { normalizePlantKind } from '@/lib/plantKind';

type Placed = { bed_id: string | null; beds?: { name: string | null } | null };
export type LessonSowing = Pick<Tables<'sowings'>, 'id' | 'variety' | 'sow_date'> & Partial<Pick<Tables<'sowings'>, 'crop_key' | 'variety_name' | 'plant_kind'>> & Placed;
export type LessonHarvest = Pick<Tables<'harvests'>, 'variety' | 'harvest_date' | 'weight_grams' | 'sowing_id'> & Placed;
export type LessonSummary = Pick<Tables<'season_summaries'>, 'year' | 'learnings' | 'crop_choices'> & Placed;
export interface LessonSource {
  sowings: LessonSowing[];
  harvests: LessonHarvest[];
  summaries: LessonSummary[];
}

const bySwedish = (a: string, b: string) => a.localeCompare(b, 'sv');
const listAnd = new Intl.ListFormat('sv', { type: 'conjunction' });
const listOr = new Intl.ListFormat('sv', { type: 'disjunction' });
export const joinAnd = (items: string[]) => listAnd.format(items);

// ─── Det som odlades ──────────────────────────────────────────────────────

/** En gröda på en plats under ett år, med det som är loggat om den. */
export interface GrownCrop {
  crop: string;
  bedId: string | null;
  year: number;
  varieties: string[];
  sowDates: string[];
  /** Prydnadsväxter har ingen skörd att vänta på. */
  edible: boolean;
  harvests: number;
  grams: number;
}

const yearOf = (date: string) => Number(date.slice(0, 4));
const sowingCrop = (sowing: LessonSowing) => cropNameForSowing(sowing) ?? sowing.variety.trim();

/** Med until räknas inget efter den dagen: en sådd med ett senare datum är bara planerad. */
export function cropsGrown({ sowings, harvests }: Pick<LessonSource, 'sowings' | 'harvests'>, until = '9999'): GrownCrop[] {
  const grown = new Map<string, GrownCrop>();
  const entryFor = (crop: string, bedId: string | null, year: number) => {
    const key = `${year}:${bedId ?? ''}:${cropId(crop)}`;
    const entry = grown.get(key) ?? { crop, bedId, year, varieties: [], sowDates: [], edible: false, harvests: 0, grams: 0 };
    grown.set(key, entry);
    return entry;
  };

  for (const sowing of sowings) {
    const crop = sowingCrop(sowing);
    if (!crop || !isDateKey(sowing.sow_date) || sowing.sow_date > until) continue;
    const entry = entryFor(crop, sowing.bed_id, yearOf(sowing.sow_date));
    entry.sowDates.push(sowing.sow_date);
    entry.edible ||= normalizePlantKind(sowing.plant_kind) === 'edible';
    const variety = identityFromSowing(sowing).variety_name;
    if (variety && cropId(variety) !== cropId(crop) && !entry.varieties.includes(variety)) entry.varieties.push(variety);
  }
  const sowingById = new Map(sowings.map((sowing) => [sowing.id, sowing]));
  for (const harvest of harvests) {
    const sowing = harvest.sowing_id ? sowingById.get(harvest.sowing_id) : undefined;
    const crop = sowing ? sowingCrop(sowing) : findCropForVariety(harvest.variety) ?? harvest.variety.trim();
    if (!crop || !isDateKey(harvest.harvest_date) || harvest.harvest_date > until) continue;
    const entry = entryFor(crop, harvest.bed_id ?? sowing?.bed_id ?? null, yearOf(harvest.harvest_date));
    entry.harvests += 1;
    entry.grams += harvest.weight_grams || 0;
  }

  for (const entry of grown.values()) entry.sowDates.sort();
  return [...grown.values()].sort((a, b) => bySwedish(a.crop, b.crop));
}

const dayMonth = (date: string) => `${Number(date.slice(8, 10))} ${MONTHS_SV[Number(date.slice(5, 7)) - 1]}`;

/**
 * Grödorna att fråga om för en plats och ett år. Ett sparat svar styr planen även
 * när loggen är borta, så den grödan måste stå kvar för att svaret ska gå att ändra.
 */
export function cropsToReview(grown: GrownCrop[], bedId: string, year: number, saved: CropChoices): GrownCrop[] {
  const here = grown.filter((item) => item.bedId === bedId && item.year === year);
  const unlogged = Object.keys(saved).filter((crop) => !here.some((item) => cropId(item.crop) === cropId(crop)));
  return [...here, ...unlogged.sort(bySwedish).map((crop) => ({ crop, bedId, year, varieties: [], sowDates: [], edible: false, harvests: 0, grams: 0 }))];
}

/** "Sungold · sådd 14 mars och 2 april · 3,20 kg skördat" */
export function grownFacts({ varieties, sowDates, edible, harvests, grams }: GrownCrop): string {
  if (!sowDates.length && !harvests) return 'finns inte kvar i loggen';
  const sown = sowDates.length > 3
    ? `sådd ${sowDates.length} gånger, ${dayMonth(sowDates[0])}–${dayMonth(sowDates[sowDates.length - 1])}`
    : sowDates.length ? `sådd ${joinAnd([...new Set(sowDates)].map(dayMonth))}` : '';
  // Vikten är valfri i skördeloggen och sparas då som 0.
  const harvested = grams > 0 ? `${formatWeight(grams)} skördat` : harvests ? 'skördad, ingen vikt angiven' : edible ? 'ingen skörd loggad' : '';
  return [varieties.join(', '), sown, harvested].filter(Boolean).join(' · ');
}

/** Från januari till april ser man tillbaka på förra årets säsong, om något odlades då. */
export function lessonSeason({ sowings, harvests }: Pick<LessonSource, 'sowings' | 'harvests'>, today: string): number {
  const year = yearOf(today);
  const grewLastYear = sowings.some((row) => yearOf(row.sow_date) === year - 1) || harvests.some((row) => yearOf(row.harvest_date) === year - 1);
  return Number(today.slice(5, 7)) <= 4 && grewLastYear ? year - 1 : year;
}

// ─── Planen ───────────────────────────────────────────────────────────────

export interface PlacedCrop {
  crop: string;
  year: number;
  places: string[];
}
export interface PlanLessons {
  /** Grödor att förvälja: det användaren har sått eller svarat ja till, utom det som fått nej. */
  crops: string[];
  /** Fick nej på varje plats där de stod senast. */
  skipped: PlacedCrop[];
  /** Ska odlas, men inte på de här platserna igen. */
  moved: PlacedCrop[];
  /** Fleråriga som får stå kvar. De ska inte planteras en gång till. */
  standing: string[];
  /** Viktigaste lärdomen per plats, från den senaste säsongen som har någon. */
  notes: { year: number; place: string; text: string }[];
  /** Antal grödor från förra säsongen utan svar, och en plats att börja svara för. */
  unanswered: { bedId: string; year: number; count: number } | null;
  /** Ja-svar som planeraren saknar såtider för. */
  withoutDates: string[];
}

const PLANNABLE = new Set(sowingMatrix.map((crop) => crop.name));
// Timjan är inte med: den klarar bara vintern i milda lägen.
const PERENNIAL = new Set([...sowingMatrix.filter((crop) => crop.category === 'flerårigt' || crop.category === 'bär').map((crop) => crop.name), 'Gräslök', 'Oregano']);

/**
 * Lärdomarna som gäller planen för ett år. Varje gröda följer svaren från den
 * senaste säsongen före det året. En gröda väljs bara bort om den fick nej på
 * varje plats där den stod, och inte redan är sådd för planåret.
 */
export function lessonsForPlan({ sowings, harvests, summaries }: LessonSource, year: number, today: string): PlanLessons {
  const placeName = new Map<string, string>();
  for (const row of [...sowings, ...harvests, ...summaries]) {
    if (row.bed_id && row.beds?.name) placeName.set(row.bed_id, row.beds.name);
  }
  const names = (bedIds: string[]) => bedIds.flatMap((id) => placeName.get(id) ?? []).sort(bySwedish);

  const grown = cropsGrown({ sowings, harvests });
  const answers = summaries.flatMap((summary) => (summary.bed_id
    ? Object.entries(readCropChoices(summary.crop_choices)).map(([crop, choice]) => ({ crop, bedId: summary.bed_id, year: summary.year, choice }))
    : []));
  const answerFor = (crop: string, bedId: string, season: number) =>
    answers.find((answer) => answer.crop === crop && answer.bedId === bedId && answer.year === season)?.choice;

  const plan: PlanLessons = { crops: [], skipped: [], moved: [], standing: [], notes: [], unanswered: null, withoutDates: [] };
  for (const crop of [...new Set([...grown, ...answers].map((item) => item.crop))].sort(bySwedish)) {
    const seasons = [...grown, ...answers].filter((item) => item.crop === crop && item.year < year);
    const latest = Math.max(...seasons.map((item) => item.year));
    const beds = [...new Set(seasons.flatMap((item) => (item.year === latest && item.bedId ? [item.bedId] : [])))];
    const choices = beds.map((bedId) => answerFor(crop, bedId, latest));
    const wanted = choices.some((choice) => choice === 'yes' || choice === 'move');
    if (!PLANNABLE.has(crop)) {
      if (wanted) plan.withoutDates.push(crop);
      continue;
    }

    const growing = grown.some((item) => item.crop === crop && item.year >= year);
    if (beds.length && !growing && choices.every((choice) => choice === 'no')) {
      plan.skipped.push({ crop, year: latest, places: names(beds) });
      continue;
    }
    if (wanted || grown.some((item) => item.crop === crop && item.sowDates.length)) plan.crops.push(crop);
    const avoid = names(beds.filter((_, index) => choices[index] === 'move' || choices[index] === 'no'));
    if (avoid.length) plan.moved.push({ crop, year: latest, places: avoid });
    if (PERENNIAL.has(crop) && choices.includes('yes') && !choices.includes('move')) plan.standing.push(crop);
  }

  const written = summaries.filter((summary) => summary.year < year && summary.learnings?.trim());
  const latestNote = Math.max(...written.map((summary) => summary.year));
  plan.notes = written.filter((summary) => summary.year === latestNote)
    .map((summary) => ({ year: summary.year, place: summary.beds?.name ?? '', text: summary.learnings.trim() }))
    .sort((a, b) => bySwedish(a.place, b.place));

  const open = cropsGrown({ sowings, harvests }, today).filter((item) => item.year === year - 1 && item.bedId && PLANNABLE.has(item.crop) && !answerFor(item.crop, item.bedId, item.year));
  if (open.length) plan.unanswered = { bedId: open[0].bedId, year: year - 1, count: new Set(open.map((item) => item.crop)).size };
  return plan;
}

const TITLE_LIMIT = 300; // change_garden_reminder tar högst 300 tecken.

/** Tar bort planteringen av det som står kvar, och skriver ut var en gröda inte ska ner i jorden igen. */
export function followLessons(items: SeasonPlanItem[], { moved, standing }: Pick<PlanLessons, 'moved' | 'standing'>): SeasonPlanItem[] {
  return items.filter((item) => item.step === 'skorda' || !standing.includes(item.crop)).map((item) => {
    const avoid = item.step === 'planteraUt' || item.step === 'direktsa' ? moved.find((entry) => entry.crop === item.crop) : undefined;
    return avoid ? { ...item, title: `${item.title} – välj annan plats än ${listOr.format(avoid.places)}`.slice(0, TITLE_LIMIT) } : item;
  });
}
