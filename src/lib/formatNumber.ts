/** All user-facing kilogram values use the same Swedish precision. */
export const formatKg = (kg: number): string =>
  kg.toLocaleString('sv-SE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Vikt i den enhet som är lättast att läsa: "250 g" eller "3,20 kg". */
export const formatWeight = (grams: number): string =>
  grams >= 1000 ? `${formatKg(grams / 1000)} kg` : `${grams.toLocaleString('sv-SE')} g`;
