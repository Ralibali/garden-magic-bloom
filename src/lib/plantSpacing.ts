export const SPACING_PATH = '/verktyg/vaxtavstand';
export const SPACING_TITLE = 'Växtavstånd för grönsaker – tabell och räknare';
export const SPACING_DESCRIPTION = 'Se plantavstånd och radavstånd för 21 grönsaker och räkna ut hur många plantor som får plats i en pallkrage eller i din egen bädd.';

export const SPACING_SOURCES = {
  ktf: { label: 'Koloniträdgårdsförbundet: Lättodlade grönsaker', url: 'https://koloni.org/wp-content/uploads/2024/03/LOO-nr-07-KTF_Lattodlade-gronsaker_-webb.pdf' },
  sjv: { label: 'Jordbruksverket: Odlingsbeskrivningar för grönsaker', url: 'https://www2.jordbruksverket.se/download/18.6158fe7914f8dfce46a8f47c/1441265400554/p10_12.pdf' },
  gr: { label: 'Gröna rader: Odling av grönsaker', url: 'https://gronarader.se/odla-med-grasklipp/den-nya-biologiska-tradgarden-del-1/odling-av-gronsaker/' },
  grv: { label: 'Gröna rader: Odling i växthus', url: 'https://gronarader.se/odla-med-grasklipp/den-biologiska-tradgarden-del-2/odling-av-gronsaker-i-vaxthus/' },
} as const;

type Range = readonly [number, number];
export type SpacingCrop = { name: string; guide?: string; plant: Range; row: Range; source: keyof typeof SPACING_SOURCES; note?: string };

/** Avstånd i centimeter ur källorna ovan, kontrollerade 2026-12-28. Lägg inte till värden utan källa. */
export const SPACING_CROPS: readonly SpacingCrop[] = [
  { name: 'Blomkål', guide: 'blomkal', plant: [35, 40], row: [50, 75], source: 'sjv', note: 'Tidiga och medelsena sorter' },
  { name: 'Bondböna', guide: 'bondbona', plant: [30, 30], row: [50, 60], source: 'gr' },
  { name: 'Broccoli', guide: 'broccoli', plant: [40, 50], row: [50, 60], source: 'sjv' },
  { name: 'Buskböna', guide: 'bonor', plant: [20, 30], row: [50, 60], source: 'gr' },
  { name: 'Grönkål', guide: 'gronkal', plant: [50, 50], row: [50, 60], source: 'gr', note: 'Förodlade plantor' },
  { name: 'Gurka på friland', guide: 'gurka', plant: [15, 20], row: [100, 150], source: 'sjv' },
  { name: 'Huvudsallat', guide: 'sallat', plant: [25, 30], row: [30, 50], source: 'sjv' },
  { name: 'Kålrabbi', plant: [20, 25], row: [30, 40], source: 'ktf' },
  { name: 'Kålrot', guide: 'kalrot', plant: [15, 20], row: [40, 40], source: 'ktf' },
  { name: 'Lök av sättlök', guide: 'lok', plant: [10, 10], row: [15, 20], source: 'ktf' },
  { name: 'Majs', guide: 'majs', plant: [30, 40], row: [30, 40], source: 'gr', note: 'Plantera i fyrkant för bättre pollinering' },
  { name: 'Mangold', guide: 'mangold', plant: [15, 20], row: [30, 40], source: 'ktf' },
  { name: 'Morot', guide: 'morot', plant: [3, 5], row: [20, 25], source: 'ktf', note: 'Sommarmorötter. Vintermorötter: 8–10 cm' },
  { name: 'Palsternacka', guide: 'palsternacka', plant: [10, 15], row: [30, 40], source: 'ktf' },
  { name: 'Persilja', guide: 'persilja', plant: [8, 10], row: [20, 30], source: 'gr', note: 'Förodlade plantor' },
  { name: 'Purjolök', guide: 'purjolok', plant: [10, 15], row: [35, 40], source: 'ktf' },
  { name: 'Rotselleri', guide: 'selleri', plant: [30, 40], row: [45, 60], source: 'sjv' },
  { name: 'Rödbeta', guide: 'rodbeta', plant: [5, 8], row: [25, 25], source: 'ktf', note: 'Efter gallring' },
  { name: 'Squash', guide: 'squash', plant: [80, 125], row: [100, 150], source: 'sjv', note: 'Sorter som inte rankar' },
  { name: 'Tomat i växthus', guide: 'tomat', plant: [50, 60], row: [70, 80], source: 'grv' },
  { name: 'Vitkål', guide: 'vitkal', plant: [35, 60], row: [45, 75], source: 'sjv' },
];

export const SPACING_BEDS = [
  { id: 'hel', label: 'Hel pallkrage, 120 × 80 cm', length: 115, width: 75 },
  { id: 'halv', label: 'Halv pallkrage, 60 × 80 cm', length: 75, width: 57 },
  { id: 'egen', label: 'Egna mått', length: 300, width: 120 },
] as const;

export const rangeLabel = ([from, to]: Range) => from === to ? `${from} cm` : `${from}–${to} cm`;
export const isBedSide = (n: number) => Number.isFinite(n) && n >= 20 && n <= 2000;

/** Bästa av att lägga raderna längs långsidan eller kortsidan. En planta får alltid plats. */
function fit(length: number, width: number, plant: number, row: number) {
  const along = (a: number, b: number) => ({ rows: Math.max(1, Math.floor(a / row)), perRow: Math.max(1, Math.floor(b / plant)) });
  const long = along(width, length);
  const short = along(length, width);
  return long.rows * long.perRow >= short.rows * short.perRow ? long : short;
}

export function plantsInBed(crop: SpacingCrop, length: number, width: number) {
  const dense = fit(length, width, crop.plant[0], crop.row[0]);
  const sparse = fit(length, width, crop.plant[1], crop.row[1]);
  const max = dense.rows * dense.perRow;
  const min = Math.min(max, sparse.rows * sparse.perRow);
  return { min, max, rows: sparse.rows, label: min === max ? `${max}` : `${min}–${max}` };
}
