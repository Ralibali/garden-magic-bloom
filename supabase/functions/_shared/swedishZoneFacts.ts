// Svenska odlingszoner för AI-genererat innehåll.
// Zon 1 är mildast (Skånes kust) och zon 8 kallast (fjällen och Lappland).
// Orter och veckor ska stämma med src/lib/swedishZones.ts och src/data/sowingMatrix.ts;
// src/test/swedishZoneFacts.test.ts kontrollerar det.

export type ZoneFact = {
  zone: number;
  places: string[];
  /** ISO-vecka för ungefärlig sista vårfrost, samma som såkalendern. */
  lastFrostWeek: number;
  /** ISO-vecka då odlingssäsongen ungefär tar slut, samma som såkalendern. */
  seasonEndWeek: number;
};

export const ZONE_FACTS: ZoneFact[] = [
  { zone: 1, places: ['Malmö', 'Helsingborg', 'Ystad', 'Trelleborg'], lastFrostWeek: 16, seasonEndWeek: 42 },
  { zone: 2, places: ['Göteborg', 'Kalmar', 'Karlskrona', 'Halmstad', 'Växjö'], lastFrostWeek: 17, seasonEndWeek: 41 },
  { zone: 3, places: ['Stockholm', 'Linköping', 'Örebro', 'Norrköping'], lastFrostWeek: 19, seasonEndWeek: 40 },
  { zone: 4, places: ['Västerås', 'Gävle', 'Karlstad', 'Eskilstuna', 'Borlänge'], lastFrostWeek: 20, seasonEndWeek: 39 },
  { zone: 5, places: ['Falun', 'Sundsvall', 'Hudiksvall'], lastFrostWeek: 22, seasonEndWeek: 37 },
  { zone: 6, places: ['Östersund', 'Umeå', 'Härnösand', 'Sollefteå'], lastFrostWeek: 23, seasonEndWeek: 35 },
  { zone: 7, places: ['Luleå', 'Skellefteå', 'Piteå'], lastFrostWeek: 24, seasonEndWeek: 33 },
  { zone: 8, places: ['Kiruna', 'Gällivare', 'Jokkmokk', 'Arvidsjaur'], lastFrostWeek: 25, seasonEndWeek: 32 },
];

const zoneLines = ZONE_FACTS.map((z) =>
  `- Zon ${z.zone}: ${z.places.join(', ')}. Sista vårfrost runt vecka ${z.lastFrostWeek}, säsongen slutar runt vecka ${z.seasonEndWeek}.`,
).join('\n');

/** Regler om zoner som skickas med i varje prompt. */
export const ZONE_RULES_PROMPT = `VIKTIGA REGLER OM ZONER:
- Använd ENBART det svenska odlingszonsystemet (zon 1 till zon 8).
- Zon 1 är MILDAST (Skånes kust) och zon 8 är KALLAST (fjällen och Lappland). Ju HÖGRE zonnummer, desto KALLARE klimat och kortare säsong.
- Använd Malmö som exempel på zon 1 och Kiruna på zon 8. En landsdel kan rymma flera zoner. Ta hänsyn till lokalklimatet.
- Zonkartan beskriver vedartade växters härdighet. För ettåriga grödor är såkalenderns zoner ungefärliga planeringsstöd. Utgå även från jordtemperatur, frost och sortens utvecklingstid.
- Nämn ALDRIG USDA-zoner, "hardiness zone" eller amerikanska zonnummer.
- Använd dessa exempelorter och veckor, samma som Odlingsdagbokens såkalender:
${zoneLines}
- En sort som anges som härdig "till zon 5" rekommenderas normalt för zon 1–5.`;

// "södervägg" och "sydvänd" handlar om läge, inte landsdel, och räknas inte.
const SOUTH = /(\bsöder\b|söderut|\bsödra|sydligaste|sydsverige|sydkust|skåne|skånsk|malmö|halland|blekinge|öland|gotland|västkust|\bmild|varmast|\bsyd\b|varmare (?:zon|del|klimat))/i;
const NORTH = /(\bnorr\b|norrut|\bnorra|nordligaste|norrland|norrländ|fjäll|lappland|kiruna|gällivare|kallare|kallast|kalla (?:zon|del)|kärv|tuffare|tuffaste förh)/i;
// "zon 7", "zon 7-8", "zon 7–8", "zonerna 1-3", "odlingszon 8", "zonerna (1-3)", "zon 3 och uppåt"
const ZONE_REF = /zon(?:en|er|erna)?\s*\(?\s*([1-8])(?!\d)(?:\s*[-–—]\s*([1-8])(?!\d))?(?:\s+och\s+(uppåt|norrut|nedåt|söderut))?/gi;

/**
 * Letar efter meningar som har zonerna omvända, till exempel
 * "södra Sverige (zon 7–8)" eller "norra Sverige (zon 1–3)".
 * Kontrollen tittar på varje led i meningen för sig, så "från zon 1 i söder
 * till zon 8 i norr" godkänns.
 */
export function invertedZoneClaims(text: string): string[] {
  const plain = text.replace(/<\/(?:p|li|h[1-6]|td)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&[nm]dash;/gi, '–')
    .replace(/[^\S\n]+/g, ' ');
  const found: string[] = [];
  for (const sentence of plain.split(/(?<=[.!?])\s+|\n+/)) {
    // Behåll "södra Sverige, zon 7" som ett led, men dela "zon 1 ... och zon 8 ...".
    const clauses = sentence
      .replace(/(Sverige|Skåne|Malmö|Kiruna|söder|norr|Norrland),\s*(?=(?:odlings)?zon(?:en|er|erna)?\s*\(?\s*[1-8])/gi, '$1 ')
      .split(/[,;]|\soch\s+(?=(?:odlings)?zon(?:en|er|erna)?\s*\(?\s*[1-8]|malmö|kiruna|södra Sverige|norra Sverige)|\s(?:till|medan|men|och i|upp till|ner till|ända upp till)\s/i);
    for (const clause of clauses) {
      const zones: number[] = [];
      for (const m of clause.matchAll(ZONE_REF)) {
        zones.push(Number(m[1]));
        if (m[2]) zones.push(Number(m[2]));
        if (m[3]?.toLowerCase() === 'uppåt' || m[3]?.toLowerCase() === 'norrut') zones.push(8);
        if (m[3]?.toLowerCase() === 'nedåt' || m[3]?.toLowerCase() === 'söderut') zones.push(1);
      }
      if (zones.length === 0) continue;
      const south = SOUTH.test(clause);
      const north = NORTH.test(clause);
      if (south === north) continue;
      if (south && Math.min(...zones) >= 5) found.push(sentence.trim());
      else if (north && Math.max(...zones) <= 4) found.push(sentence.trim());
    }
  }
  return [...new Set(found)];
}

/** Granska varje textfält för sig så att ett annat fält inte döljer ett fel. */
export function zoneValidationErrors(generated: Record<string, unknown>): string[] {
  const errors = new Set<string>();
  function visit(value: unknown) {
    if (typeof value === 'string') {
      for (const claim of invertedZoneClaims(value)) {
        errors.add(`Omvänd zon (zon 1 är mildast, zon 8 kallast): ${claim.slice(0, 160)}`);
      }
    } else if (value && typeof value === 'object') {
      Object.values(value).forEach(visit);
    }
  }
  visit(generated);

  for (const key of ['zone_min', 'zone_max']) {
    const n = generated[key];
    if (n != null && (typeof n !== 'number' || !Number.isInteger(n) || n < 1 || n > 8)) {
      errors.add(`${key} måste vara ett heltal mellan 1 och 8`);
    }
  }
  const { zone_min, zone_max } = generated;
  if (typeof zone_min === 'number' && typeof zone_max === 'number' && zone_min > zone_max) {
    errors.add('Omvänt zonintervall. zone_min får inte vara högre än zone_max.');
  }
  return [...errors];
}
