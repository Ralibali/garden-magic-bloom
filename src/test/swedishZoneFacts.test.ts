import { describe, expect, it } from 'vitest';
import { ZONE_FACTS, ZONE_RULES_PROMPT, invertedZoneClaims, zoneValidationErrors } from '../../supabase/functions/_shared/swedishZoneFacts';
import { ZONE_PLACES } from '@/lib/swedishZones';
import { ZONE_LAST_FROST_WEEK, ZONE_SEASON_END_WEEK } from '@/data/sowingMatrix';

describe('svenska zonfakta för AI-texter', () => {
  it('har samma orter och veckor som sajten', () => {
    expect(ZONE_FACTS.map((z) => ({ zone: z.zone, places: z.places }))).toEqual(ZONE_PLACES);
    for (const z of ZONE_FACTS) {
      expect(z.lastFrostWeek).toBe(ZONE_LAST_FROST_WEEK[z.zone]);
      expect(z.seasonEndWeek).toBe(ZONE_SEASON_END_WEEK[z.zone]);
    }
  });

  it('säger att zon 1 är mildast', () => {
    expect(ZONE_RULES_PROMPT).toContain('Zon 1 är MILDAST');
    expect(ZONE_RULES_PROMPT).toContain('Zon 1: Malmö');
    expect(ZONE_RULES_PROMPT).toContain('Zon 8: Kiruna');
    expect(ZONE_RULES_PROMPT).not.toMatch(/zon 8 är mildast/i);
  });
});

describe('invertedZoneClaims', () => {
  it.each([
    'Zon 1 är fjällnära och zon 8 mildast.',
    'Zon 1 är fjällnära, zon 8 är mildast, t.ex. Skånes kustband.',
    'Malmö ligger i zon 8 och Kiruna i zon 1.',
    'I södra Sverige, zon 7–8, kan man så tidigt.',
    'Zon 1 är kallast.',
    'Zon 8 är varmast.',
    '<p>Zon 1 är fjällnära</p><p>Zon 8 är kallast</p>',
    'I södra Sverige (zon 7–8) kan detta vara redan i april, medan man i norra Sverige (zon 1–3) kan behöva vänta.',
    'Morötter sås från april i södra Sverige (zon 7-8) till början av juni i norra Sverige (zon 1-3).',
    'Den kan odlas från Skånes milda kustland (zon 8) till de mer utmanande förhållandena i norr (zon 1-2).',
    'Vårplantering är att föredra i de kallare delarna av Sverige (zon 1-4).',
    'I de mildaste delarna av landet (zon 7–8) kan man fortfarande sätta vitlök.',
    'Ja, i södra och mellersta Sverige (zon 5 och uppåt) går det oftast bra.',
  ])('hittar omvänd zon: %s', (text) => {
    expect(invertedZoneClaims(text)).toHaveLength(1);
  });

  it.each([
    'I södra Sverige (zon 1–2) kan detta vara redan i april, medan man i norra Sverige (zon 6–8) kan behöva vänta.',
    'Rabarber trivs i hela Sverige, från zon 1 i söder till zon 8 i norr.',
    'Zon 1 är mildast och zon 8 är kärvast.',
    'Malmö ligger i zon 1 och Kiruna i zon 8.',
    'I södra Sverige, zon 1–2, kan man så tidigt.',
    'I mellersta och norra Sverige (zon 3 OCH UPPÅT).',
    'Plantera mot en södervägg i zon 6.',
    'Vänta till slutet av månaden, särskilt i mellersta och norra Sverige (zon 3 och uppåt).',
    'Från zon 5 och norrut är det oftast fortfarande full vinter.',
    'I zon 4 sår du i början av maj.',
    '<p>I de kallaste zonerna (6–8) sker detta ofta först i början av juni.</p>',
  ])('godkänner rätt text: %s', (text) => {
    expect(invertedZoneClaims(text)).toEqual([]);
  });
});

describe('zoneValidationErrors', () => {
  it('kontrollerar även frågor, svar och uppgifter utan att blanda fält', () => {
    expect(zoneValidationErrors({
      faq: [{ question: 'Hur är det i söder?', answer: 'Kiruna ligger i zon 1' }],
      tasks: ['Så i södra Sverige (zon 7–8)'],
    })).toHaveLength(2);
  });

  it('kräver ett giltigt intervall i stigande ordning', () => {
    expect(zoneValidationErrors({ zone_min: 8, zone_max: 1 })).toHaveLength(1);
    expect(zoneValidationErrors({ zone_min: 0, zone_max: 9 })).toHaveLength(2);
    expect(zoneValidationErrors({ zone_min: 1, zone_max: 8 })).toEqual([]);
    expect(zoneValidationErrors({ zone_min: 3, zone_max: 3 })).toEqual([]);
  });
});
