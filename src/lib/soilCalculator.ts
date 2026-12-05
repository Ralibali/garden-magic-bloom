export const SOIL_PATH = '/verktyg/jordkalkylator-pallkrage';
export const SOIL_TITLE = 'Jordkalkylator för pallkrage';
export const SOIL_DESCRIPTION = 'Räkna ut jordmängden till dina pallkragar i liter. Jämför hur många 40-, 50- och 60-literssäckar du behöver och hur mycket jord som blir över.';

export interface SoilBed {
  length: number;
  width: number;
  depth: number;
  layers: number;
  beds: number;
}

export function isSoilBed(value: unknown): value is SoilBed {
  if (!value || typeof value !== 'object') return false;
  const bed = value as Partial<SoilBed>;
  const within = (n: unknown, max: number) => typeof n === 'number' && Number.isFinite(n) && n >= 0.1 && n <= max;
  return within(bed.length, 1000) && within(bed.width, 1000) && within(bed.depth, 100)
    && within(bed.layers, 10) && Number.isInteger(bed.layers)
    && within(bed.beds, 100) && Number.isInteger(bed.beds);
}

export function soilBags(litres: number, bagSize: number) {
  return Math.ceil(litres / bagSize);
}

export function soilEstimate(bed: SoilBed) {
  const litres = bed.length * bed.width * bed.depth * bed.layers * bed.beds / 1000;
  return { litres, bags: soilBags(litres, 50), lightKg: litres * 0.45, heavyKg: litres };
}

export const soilNumber = (n: number) => n.toLocaleString('sv-SE', { maximumFractionDigits: 1 });

export function soilBedDraft(bed: SoilBed) {
  const { litres, bags } = soilEstimate(bed);
  return {
    name: bed.beds === 1 ? 'Pallkrage' : `Pallkragar (${bed.beds} bäddar)`,
    description: `${bed.beds} bädd${bed.beds > 1 ? 'ar' : ''} à ${soilNumber(bed.length)} × ${soilNumber(bed.width)} cm. ${bed.layers} ${bed.layers === 1 ? 'krage' : 'kragar'} på höjden, ${soilNumber(bed.depth)} cm jord per lager. Totalt cirka ${soilNumber(litres)} liter jord (${bags} säckar à 50 liter).`,
  };
}
