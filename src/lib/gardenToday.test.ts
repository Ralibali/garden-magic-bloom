import { describe, expect, it } from 'vitest';
import {
  addDaysToDateKey,
  buildGardenActions,
  localDateKey,
  visibleGardenActions,
} from './gardenToday';

describe('gardenToday', () => {
  it('uses the Stockholm calendar date around UTC midnight', () => {
    expect(localDateKey(new Date('2026-06-25T22:30:00.000Z'))).toBe('2026-06-26');
  });

  it('adds days without timezone or DST drift', () => {
    expect(addDaysToDateKey('2026-03-28', 3)).toBe('2026-03-31');
    expect(addDaysToDateKey('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('does not warn for ordinary wind but warns for strong wind', () => {
    const calm = buildGardenActions({
      climateZone: 3,
      beds: [{ id: 'bed-1' }],
      sowings: [{ id: 's-1', variety: 'Sallat', sow_date: localDateKey(), type: 'direct', status: 'sown' }],
      weather: { location_source: 'saved', daily: { wind_speed_10m_max: [25], precipitation_sum: [0, 0], temperature_2m_min: [10] } },
    });
    expect(calm.some((action) => action.id.startsWith('wind-'))).toBe(false);

    const windy = buildGardenActions({
      climateZone: 3,
      beds: [{ id: 'bed-1' }],
      sowings: [{ id: 's-1', variety: 'Sallat', sow_date: localDateKey(), type: 'direct', status: 'sown' }],
      weather: { location_source: 'saved', daily: { wind_speed_10m_max: [42], precipitation_sum: [0, 0], temperature_2m_min: [10] } },
    });
    expect(windy.find((action) => action.id.startsWith('wind-'))?.priority).toBe('today');
  });

  it('makes waiting for forecast rain conditional on the actual soil moisture', () => {
    const actions = buildGardenActions({
      climateZone: 3,
      beds: [{ id: 'bed-1' }],
      sowings: [{ id: 's-1', variety: 'Sallat', sow_date: localDateKey(), type: 'direct', status: 'sown' }],
      rainData: { dryDays: 5, totalPrecipitation: 0, location_source: 'saved' },
      weather: { location_source: 'saved', daily: { precipitation_sum: [3, 4], temperature_2m_min: [10], wind_speed_10m_max: [10] } },
    });
    expect(actions.some((action) => action.id.startsWith('rain-wait-'))).toBe(true);
    expect(actions.some((action) => action.id.startsWith('dry-'))).toBe(false);
    expect(actions.find(action => action.id.startsWith('rain-wait-'))?.description).toContain('Vänta bara om jorden fortfarande är fuktig');
  });

  it.each([undefined, null, [null, 0], [0], [Number.NaN, 0], [Infinity, 0]])('does not turn an incomplete rain forecast into no rain: %s', (rain) => {
    const actions = buildGardenActions({
      climateZone: 3,
      rainData: { dryDays: 5, totalPrecipitation: 0, location_source: 'saved' },
      weather: rain == null ? undefined : { location_source: 'saved', daily: { precipitation_sum: rain } },
    });
    const advice = actions.find(action => action.id.startsWith('dry-'));
    expect(advice?.description).toContain('Regnprognosen är ofullständig');
    expect(advice?.description).not.toContain('inget större regn');
  });

  it('keeps an actual zero rain forecast different from missing rain', () => {
    const actions = buildGardenActions({ climateZone: 3,
      rainData: { dryDays: 5, totalPrecipitation: 0, location_source: 'saved' },
      weather: { location_source: 'saved', daily: { precipitation_sum: [0, 0] } },
    });
    expect(actions.find(action => action.id.startsWith('dry-'))?.description).toContain('visar lite nederbörd');
  });

  it.each(['zone', 'regional', undefined])('does not present %s weather as conditions at the garden', (source) => {
    const actions = buildGardenActions({ climateZone: 3,
      rainData: { dryDays: 8, totalPrecipitation: 0, location_source: source },
      weather: { location_source: source, daily: { precipitation_sum: [0, 0], temperature_2m_min: [-3], wind_speed_10m_max: [60] } },
    });
    expect(actions.some(action => action.why === 'weather')).toBe(false);
  });

  it('does not describe a daily minimum as the coming night or pass it as fact to Gro', () => {
    const actions = buildGardenActions({ climateZone: 3,
      weather: { location_source: 'saved', daily: { temperature_2m_min: [-3] } },
    });
    const frost = actions.find(action => action.kind === 'frost');
    expect(frost?.description).toContain('anger inte temperaturen kommande natt');
    expect(frost?.groPrompt).toContain('aktuella prognosen');
    expect(frost?.groPrompt).not.toContain('-3');
  });

  it('prioritizes overdue reminders and hides completed actions', () => {
    const today = localDateKey();
    const yesterday = addDaysToDateKey(today, -1);
    const actions = buildGardenActions({
      climateZone: 3,
      beds: [{ id: 'bed-1' }],
      sowings: [{ id: 's-1', variety: 'Sallat', sow_date: today, type: 'direct', status: 'sown' }],
      reminders: [{ id: 'r-1', title: 'Vattna växthuset', type: 'watering', date: yesterday, done: false }],
    });
    const reminder = actions.find((action) => action.id === 'reminder-r-1');
    expect(reminder?.priority).toBe('urgent');
    expect(visibleGardenActions(actions, { 'reminder-r-1': { completedAt: new Date().toISOString() } })).not.toContainEqual(reminder);
    expect(visibleGardenActions(actions, { 'reminder-r-1': { completedAt: addDaysToDateKey(today, -1) + 'T12:00:00.000Z' } })).not.toContainEqual(reminder);
    expect(visibleGardenActions(actions, { 'reminder-r-1': { dismissedAt: new Date().toISOString() } })).not.toContainEqual(reminder);
  });

  it('ignores sowings dated in the future', () => {
    const actions = buildGardenActions({
      climateZone: 3,
      beds: [{ id: 'bed-1' }],
      sowings: [{ id: 'future', variety: 'Tomat', sow_date: addDaysToDateKey(localDateKey(), 10), type: 'indoor', status: 'indoor' }],
    });
    expect(actions.some((action) => action.id.includes('future'))).toBe(false);
  });
});
