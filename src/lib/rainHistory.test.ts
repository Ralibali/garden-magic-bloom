import { describe, expect, it } from 'vitest';
import { parseRainHistory, type ModelRainHistory } from './rainHistory';

const now = new Date('2026-03-30T00:30:00+02:00');
function fixture(): ModelRainHistory {
  return {
    source: 'Open-Meteo', data_kind: 'model', location_source: 'saved',
    from: '2026-03-23', to: '2026-03-29', fetched_at: '2026-03-29T22:10:00Z',
    dryDays: 3, totalPrecipitation: 3.3, lastThreeDays: 0.3,
    days: [0, 1, 0, 2, 0.2, 0.1, 0].map((rain_mm, index) => ({ date: `2026-03-${23 + index}`, rain_mm })),
  };
}

describe('verified recent model precipitation', () => {
  it('accepts a complete seven-day period across DST and Stockholm midnight, including genuine zero rain', () => {
    expect(parseRainHistory(fixture(), now)).toEqual(fixture());
    expect(parseRainHistory(fixture(), now)?.days.at(-1)?.rain_mm).toBe(0);
  });

  it.each([
    ['missing day', (rain: ModelRainHistory) => { rain.days.splice(2, 1); }],
    ['duplicate date', (rain: ModelRainHistory) => { rain.days[2].date = rain.days[1].date; }],
    ['wrong order', (rain: ModelRainHistory) => { rain.days.reverse(); }],
    ['future day', (rain: ModelRainHistory) => { rain.days[6].date = '2026-03-30'; }],
    ['invalid date', (rain: ModelRainHistory) => { rain.days[0].date = '2026-02-31'; }],
    ['negative rain', (rain: ModelRainHistory) => { rain.days[0].rain_mm = -1; }],
    ['non-finite rain', (rain: ModelRainHistory) => { rain.days[0].rain_mm = NaN; }],
    ['wrong sum', (rain: ModelRainHistory) => { rain.totalPrecipitation = 0; }],
    ['wrong trailing dry days', (rain: ModelRainHistory) => { rain.dryDays = 7; }],
    ['wrong three-day sum', (rain: ModelRainHistory) => { rain.lastThreeDays = 0; }],
    ['wrong period', (rain: ModelRainHistory) => { rain.from = '2026-03-22'; }],
    ['future fetch', (rain: ModelRainHistory) => { rain.fetched_at = '2026-03-30T22:10:00Z'; }],
    ['stale fetch', (rain: ModelRainHistory) => { rain.fetched_at = '2026-03-29T19:00:00Z'; }],
  ] as const)('rejects %s without inventing dry weather', (_label, damage) => {
    const rain = fixture();
    damage(rain);
    expect(parseRainHistory(rain, now)).toBeNull();
  });

  it('rejects null/string amounts and unknown source or location provenance', () => {
    for (const rain of [
      { ...fixture(), days: fixture().days.map((day, index) => index ? day : { ...day, rain_mm: null }) },
      { ...fixture(), days: fixture().days.map((day, index) => index ? day : { ...day, rain_mm: '0' }) },
      { ...fixture(), source: 'unknown' }, { ...fixture(), location_source: 'local' }, { ...fixture(), data_kind: 'observed' },
    ]) expect(parseRainHistory(rain, now)).toBeNull();
  });

  it('rejects a previously complete cached period after the local date changes', () => {
    expect(parseRainHistory(fixture(), new Date('2026-03-30T22:01:00Z'))).toBeNull();
  });
});
