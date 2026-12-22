/**
 * Svaren på "Vad vill du odla igen?" i Säsongens lärdomar.
 * Sparas per plats och år i season_summaries.crop_choices, till exempel
 * {"Tomat": "yes", "Gurka": "no"}. Obesvarade grödor saknas.
 */
import { fold } from '@/lib/cropIdentity';

export const CROP_CHOICES = [
  { value: 'yes', label: 'Ja' },
  { value: 'move', label: 'Ja, på annan plats' },
  { value: 'no', label: 'Nej' },
] as const;
export type CropChoice = (typeof CROP_CHOICES)[number]['value'];
export type CropChoices = Record<string, CropChoice>;

/** Samma gröda oavsett stor bokstav och prickar. fold() tömmer text i andra alfabet. */
export const cropId = (crop: string) => fold(crop) || crop.trim().toLowerCase();

export function readCropChoices(value: unknown): CropChoices {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, answer]) => CROP_CHOICES.some((choice) => choice.value === answer)));
}

export function cropChoice(choices: CropChoices, crop: string): CropChoice | undefined {
  return Object.entries(choices).find(([name]) => cropId(name) === cropId(crop))?.[1];
}

/** Sätter ett svar, eller tar bort det när choice utelämnas. */
export function withCropChoice(choices: CropChoices, crop: string, choice?: CropChoice): CropChoices {
  const others = Object.entries(choices).filter(([name]) => cropId(name) !== cropId(crop));
  return Object.fromEntries(choice ? [...others, [crop, choice]] : others);
}

export function sameChoices(a: CropChoices, b: CropChoices): boolean {
  const names = Object.keys(a);
  return names.length === Object.keys(b).length && names.every((name) => a[name] === b[name]);
}

/** Rader till dagbokens kort om säsongen. */
export function describeCropChoices(value: unknown): string[] {
  const answers = Object.entries(readCropChoices(value));
  const line = (label: string, choice: CropChoice) => {
    const crops = answers.filter(([, answer]) => answer === choice).map(([crop]) => crop);
    return crops.length ? `${label}: ${crops.sort((a, b) => a.localeCompare(b, 'sv')).join(', ')}` : '';
  };
  return [line('Odla igen', 'yes'), line('Odla igen på annan plats', 'move'), line('Odla inte igen', 'no')].filter(Boolean);
}
