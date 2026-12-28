import { CROP_FAMILIES } from './gardenPlanner';

export const ROTATION_PATH = '/verktyg/vaxtfoljd';
export const ROTATION_TITLE = 'Växtföljd – schema för fyra år och koll av dina bäddar';
export const ROTATION_DESCRIPTION = 'Se ett färdigt schema för växtföljd i fyra bäddar. Skriv vad som växte i fjol och få veta om samma växtfamilj hamnar två år i rad.';

const ROTATION_GROUPS = ['Ärtor, bönor', 'Kål', 'Potatis, squash', 'Morot, lök'];
/** Rad = år, kolumn = bädd. Varje bädd går genom grupperna i samma ordning. */
export const ROTATION_SCHEDULE = ROTATION_GROUPS.map((_, year) => ROTATION_GROUPS.map((__, bed) => ROTATION_GROUPS[(bed + year) % ROTATION_GROUPS.length]));

/** Common crops per family, so users can find the right family without knowing botany. */
export const FAMILY_EXAMPLES: Record<string, string> = {
  brassica: 'kål, broccoli, blomkål, grönkål, rädisa, ruccola',
  nightshade: 'potatis, tomat, chili',
  legume: 'ärtor, bönor, sockerärtor, bondbönor',
  allium: 'lök, vitlök, purjolök, gräslök',
  apiaceae: 'morot, dill, palsternacka, selleri, persilja',
  cucurbit: 'gurka, squash, pumpa',
};

export const ROTATION_FAMILIES = CROP_FAMILIES.map(f => {
  const examples = FAMILY_EXAMPLES[f.family] ?? '';
  // Short enough to show in full in a closed select on a phone.
  const option = examples ? `${f.label}: ${examples.split(', ').slice(0, 2).join(', ')}` : f.label;
  return { ...f, examples, option };
});

export interface BedInput { name: string; lastYear: string; thisYear: string }

export type BedResult =
  | { status: 'same'; family: string; alternatives: string[] }
  | { status: 'ok'; family: string }
  | { status: 'choose'; alternatives: string[] }
  | { status: 'unknown' };

const label = (family: string) => ROTATION_FAMILIES.find(f => f.family === family)?.label ?? family;

/** Same rule as the app: warn when a bed gets the same family as last year. */
export function checkBed(bed: BedInput): BedResult {
  const others = (family: string) => ROTATION_FAMILIES.filter(f => f.family !== family).map(f => f.label);
  if (!bed.lastYear) return bed.thisYear ? { status: 'ok', family: label(bed.thisYear) } : { status: 'unknown' };
  if (!bed.thisYear) return { status: 'choose', alternatives: others(bed.lastYear) };
  if (bed.thisYear === bed.lastYear) return { status: 'same', family: label(bed.thisYear), alternatives: others(bed.lastYear) };
  return { status: 'ok', family: label(bed.thisYear) };
}

/** Families planned in more than one bed this year are fine; this only counts conflicts. */
export function countConflicts(beds: BedInput[]): number {
  return beds.filter(bed => checkBed(bed).status === 'same').length;
}
