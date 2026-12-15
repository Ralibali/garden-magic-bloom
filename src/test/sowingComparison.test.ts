import { describe, expect, it } from 'vitest';
import { buildSowingComparison, type ComparisonHarvest, type ComparisonSowing } from '@/lib/sowingComparison';

const today = '2026-12-14';
const sowing = (patch: Partial<ComparisonSowing> = {}): ComparisonSowing => ({
  id: 'sowing-a', user_id: 'a', variety: 'Tomat', variety_name: 'Gardeners Delight',
  sow_date: '2026-03-28', bed_id: 'bed-1', plant_kind: 'edible', beds: { name: 'Växthuset' }, ...patch,
});
const harvest = (patch: Partial<ComparisonHarvest> = {}): ComparisonHarvest => ({
  id: 'harvest-1', user_id: 'a', sowing_id: 'sowing-a', harvest_date: '2026-07-01', weight_grams: 100, ...patch,
});

describe('sowing comparison uses the recorded evidence', () => {
  it('keeps same-named batches separate by id and account, never by bed or variety', () => {
    const [first, second] = buildSowingComparison('a', [sowing(), sowing({ id: 'sowing-b' }), sowing({ id: 'other', user_id: 'b' })], [
      harvest(), harvest({ id: 'second', sowing_id: 'sowing-b', weight_grams: 250 }),
      harvest({ id: 'unlinked', sowing_id: null, weight_grams: 999 }),
      harvest({ id: 'foreign', user_id: 'b', weight_grams: 999 }),
    ], today);
    expect(first.knownWeightGrams).toBe(100);
    expect(second.knownWeightGrams).toBe(250);
    expect(first.harvestCount).toBe(1);
    expect(first.label).not.toBe(second.label);
    expect(buildSowingComparison('', [sowing()], [harvest()], today)).toEqual([]);
  });

  it('counts log records, including two on the same day, but not repeated ids', () => {
    const [result] = buildSowingComparison('a', [sowing(), sowing()], [harvest(), harvest(), harvest({ id: 'second' })], today);
    expect(result.harvestCount).toBe(2);
    expect(result.knownWeightGrams).toBe(200);
    expect(result.firstHarvestDate).toBe('2026-07-01');
  });

  it('finds the first dated log across years and uses calendar days across daylight saving', () => {
    const [spring] = buildSowingComparison('a', [sowing()], [harvest({ harvest_date: '2026-03-30' })], today);
    expect(spring.daysToFirstHarvest).toBe(2);
    const [winter] = buildSowingComparison('a', [sowing({ sow_date: '2024-12-30' })], [
      harvest({ harvest_date: '2025-02-01' }), harvest({ id: 'earlier', harvest_date: '2025-01-02' }),
    ], today);
    expect(winter.firstHarvestDate).toBe('2025-01-02');
    expect(winter.daysToFirstHarvest).toBe(3);
  });

  it('shows no logs and unknown weights as missing evidence, not zero yield', () => {
    const [empty] = buildSowingComparison('a', [sowing()], [], today);
    expect(empty).toMatchObject({ harvestCount: 0, firstHarvestDate: null, daysToFirstHarvest: null, knownWeightGrams: null });
    const [unknown] = buildSowingComparison('a', [sowing()], [
      harvest({ weight_grams: 0 }), harvest({ id: 'null', weight_grams: null }),
      harvest({ id: 'negative', weight_grams: -20 }), harvest({ id: 'nan', weight_grams: NaN }),
      harvest({ id: 'inf', weight_grams: Infinity }), harvest({ id: 'undefined', weight_grams: undefined }),
    ], today);
    expect(unknown).toMatchObject({ harvestCount: 6, knownWeightGrams: null, unknownWeightCount: 6 });
  });

  it('reports the known subtotal and its coverage when only some weights are present', () => {
    const [result] = buildSowingComparison('a', [sowing()], [harvest(), harvest({ id: 'none', weight_grams: 0 }), harvest({ id: 'known', weight_grams: 250 })], today);
    expect(result).toMatchObject({ knownWeightGrams: 350, knownWeightCount: 2, unknownWeightCount: 1, harvestCount: 3 });
  });

  it('does not turn a pre-sowing harvest into a negative or zero growth time', () => {
    const [result] = buildSowingComparison('a', [sowing()], [harvest({ harvest_date: '2026-03-01' }), harvest({ id: 'later' })], today);
    expect(result).toMatchObject({ firstHarvestDate: '2026-03-01', beforeSowingCount: 1, daysToFirstHarvest: null, knownWeightGrams: 200 });
  });

  it.each(['2026-02-30', '', '2026-7-1', 'invalid'])('does not claim a first harvest or duration when a log date is %s', invalid => {
    const [result] = buildSowingComparison('a', [sowing()], [harvest(), harvest({ id: 'invalid', harvest_date: invalid })], today);
    expect(result).toMatchObject({ invalidDateCount: 1, firstHarvestDate: null, daysToFirstHarvest: null, harvestCount: 2 });
  });

  it('keeps invalid sow dates and future dates visible as limits on the comparison', () => {
    const [badSowing] = buildSowingComparison('a', [sowing({ sow_date: '2026-02-30' })], [harvest()], today);
    expect(badSowing).toMatchObject({ validSowDate: false, firstHarvestDate: '2026-07-01', daysToFirstHarvest: null });
    const [future] = buildSowingComparison('a', [sowing({ sow_date: '2027-01-01' })], [harvest({ harvest_date: '2027-05-01' })], today);
    expect(future).toMatchObject({ planned: true, futureDateCount: 1, firstHarvestDate: null, daysToFirstHarvest: null });
  });

  it('excludes ornamental sowings and makes duplicate names/dates/short ids distinguishable', () => {
    const rows = buildSowingComparison('a', [sowing({ id: 'samehead-one' }), sowing({ id: 'samehead-two' }), sowing({ id: 'flower', plant_kind: 'ornamental' })], [], today);
    expect(rows).toHaveLength(2);
    expect(rows[0].identifier).toBe('samehead-one');
    expect(rows[1].identifier).toBe('samehead-two');
    expect(rows[0].label).not.toBe(rows[1].label);
  });

  it('includes the oldest linked record beyond a single API page', () => {
    const logs = Array.from({ length: 1001 }, (_, i) => harvest({ id: String(i), harvest_date: i === 1000 ? '2026-03-28' : '2026-07-01', weight_grams: 1 }));
    const [result] = buildSowingComparison('a', [sowing()], logs, today);
    expect(result).toMatchObject({ harvestCount: 1001, knownWeightGrams: 1001, firstHarvestDate: '2026-03-28', daysToFirstHarvest: 0 });
  });
});
