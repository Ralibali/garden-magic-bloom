import { describe, expect, it } from 'vitest';
import { buildGroWeekPlan, hasGroReminder, readGroDraft } from './groWeekPlan';
import { adaptGardenForecast } from './gardenWeather';

const now = new Date('2026-05-11T12:00:00Z');
const tomato = { id: 'a', variety: 'Sungold', sow_date: '2026-03-16', type: 'indoor', status: 'indoor', bed_id: 'p' };
const outside = { ...tomato, status: 'transplanted', transplant_date: '2026-05-04' };
const base = { now, zone: 3, sowings: [tomato], beds: [{ id: 'p', name: 'Pallkragen' }] };
const forecast = adaptGardenForecast({
  source: 'MET Norway', locationSource: 'saved', locationName: 'Linköping', fetchedAt: now.toISOString(),
  status: 'available', next24Hours: null, days: [
    { date: '2026-05-12', minC: -2, maxC: 10, rainMm: 5, maxWindMs: null, rainProbabilityPct: null },
  ],
}, 3, '2026-05-11');

describe('Gros veckoplan', () => {
  it('uses the sow date and actual zone rather than a default season', () => {
    const plan = buildGroWeekPlan(base)!;
    expect(plan.steps.find(s => s.title.includes('flytta ut'))?.date).toBe('2026-05-11');
    for (const zone of [8, 0, 9, 3.5, null, undefined]) {
      const later = buildGroWeekPlan({ ...base, zone })!;
      expect(later.steps.some(s => s.title.includes('flytta ut'))).toBe(false);
      expect(later.zone).toBe(zone === 8 ? 8 : null);
    }
  });

  it('checks exposure and local frost before suggesting routine tasks', () => {
    const plan = buildGroWeekPlan({ ...base, forecast, sowings: [outside] })!;
    expect(plan.steps[0].title).toMatch(/frostskyddet.*Sungold/);
    expect(plan.steps[0].date).toBe('2026-05-11');
    expect(plan.steps.find(s => s.reason.includes('Regn'))?.date).toBe('2026-05-12');
    expect(plan.steps.length).toBeLessThanOrEqual(3);
  });

  it('distinguishes an indoor plant from one outside and delays planting out', () => {
    const indoor = buildGroWeekPlan({ ...base, forecast })!;
    expect(indoor.steps.some(s => s.reason.includes('Vänta med utplanteringen'))).toBe(true);
    expect(indoor.steps.some(s => s.title.includes('frostskyddet'))).toBe(false);
    const protectedPlan = buildGroWeekPlan({ ...base, forecast, beds: [{ id: 'p', name: 'Växthus' }], sowings: [outside] })!;
    expect(protectedPlan.steps.some(s => s.title.includes('frostskyddet') || s.reason.includes('Regn'))).toBe(false);
  });

  it('does not use regional, stale, unavailable or undated data as local facts', () => {
    for (const candidate of [
      { ...forecast, location_source: 'zone' as const }, { ...forecast, location_source: 'regional' as const },
      { ...forecast, fetched_at: '2026-05-11T02:00:00Z' }, { ...forecast, fetched_at: 'bad' },
      { ...forecast, status: 'unavailable' as const }, undefined,
    ]) {
      const plan = buildGroWeekPlan({ ...base, forecast: candidate, sowings: [outside] })!;
      expect(plan.weatherNote).toContain('på plats');
      expect(plan.steps.some(s => s.title.includes('frostskyddet') || s.reason.includes('Regn'))).toBe(false);
    }
  });

  it('does not consider unknown values zero, nor a past minimum a coming frost', () => {
    const partial = { ...forecast, daily: { ...forecast.daily, temperature_2m_min: [-5, null, null], precipitation_sum: [8, null, null] } };
    const plan = buildGroWeekPlan({ ...base, forecast: partial, sowings: [outside] })!;
    expect(plan.weatherNote).toContain('saknas');
    expect(plan.steps.some(s => s.title.includes('frostskyddet') || s.reason.includes('Regn'))).toBe(false);
  });

  it('excludes finished, overwintering, future and invalid rows', () => {
    expect(buildGroWeekPlan({ ...base, sowings: [
      { ...tomato, status: 'done' }, { ...tomato, status: 'overwintering' },
      { ...tomato, sow_date: '2026-05-12' }, { ...tomato, sow_date: '2026-02-31' },
    ] })).toBeNull();
    expect(buildGroWeekPlan({ ...base, sowings: [] })).toBeNull();
  });

  it('uses seven Stockholm calendar dates including today across New Year', () => {
    const steps = buildGroWeekPlan({ ...base, now: new Date('2026-12-30T23:10:00Z') })!.steps;
    expect(steps[0].date).toBe('2026-12-31');
    expect(steps.at(-1)?.date).toBe('2027-01-06');
  });

  it('rejects invalid reminder links and detects matching reminders', () => {
    const task = { date: '2026-05-11', title: 'Titta till chilin' };
    for (const date of ['2026-05-10', '2026-05-18', '2026-04-31', '']) {
      expect(readGroDraft({ ...task, date }, task.date)).toBeNull();
    }
    expect(readGroDraft({ ...task, title: ' ' }, task.date)).toBeNull();
    expect(readGroDraft(task, task.date)).toEqual(task);
    expect(hasGroReminder(task, [{ ...task, done: true }])).toBe(true);
    expect(hasGroReminder(task, [{ ...task, date: '2026-05-10', done: true }])).toBe(false);
    expect(hasGroReminder(task, [{ ...task, date: '2026-05-13' }])).toBe(true);
  });
});
