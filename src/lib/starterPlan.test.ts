import { describe, expect, it } from 'vitest';
import { buildPlanWithCurrentWindows, buildStarterPlan, nextStarterStep, readStarterPlan } from './starterPlan';

describe('saved intentions before a real sowing', () => {
  it('plans the coming spring in December and keeps the plan separate from completed work', () => {
    const plan = buildStarterPlan({ crops: ['Tomat', 'Morot', 'Tomat'], zone: 3, today: '2026-12-09' })!;
    expect(plan.crops).toEqual(['Tomat', 'Morot']);
    expect(plan.steps).toHaveLength(2);
    expect(plan.steps.every(step => step.date.startsWith('2027-') && !('done' in step) && !('sow_date' in step))).toBe(true);
    expect(nextStarterStep(plan, '2026-12-09')?.title).toBe('Förodla tomat');
    expect(readStarterPlan(JSON.parse(JSON.stringify(plan)))).toEqual(plan);
  });

  it('uses an ongoing sowing window and never suggests harvest as the first action', () => {
    const plan = buildStarterPlan({ crops: ['Morot'], zone: 3, today: '2026-06-03' })!;
    expect(plan.steps[0]).toMatchObject({ crop: 'Morot', kind: 'direct', date: '2026-06-03' });
    expect(plan.steps[0].windowEnd >= plan.steps[0].date).toBe(true);
    const late = buildStarterPlan({ crops: ['Tomat'], zone: 3, today: '2026-08-03' })!;
    expect(late.steps[0].kind).toBe('indoor');
    expect(late.steps[0].date).toMatch(/^2027-/);
  });

  it('respects a chosen next season without fabricating a schedule for unknown crops', () => {
    const plan = buildStarterPlan({ crops: ['Tomat', 'Egen okänd sort'], zone: 4, today: '2026-01-03', season: 2027 })!;
    expect(plan.crops).toContain('Egen okänd sort');
    expect(plan.steps).toHaveLength(1);
    expect(plan.steps[0].date).toMatch(/^2027-/);
    expect(nextStarterStep(plan, '2028-01-01')).toBeNull();
  });

  it('does not silently invent a climate zone or accept corrupt stored dates', () => {
    expect(buildStarterPlan({ crops: ['Tomat'], zone: 0, today: '2026-01-01' })).toBeNull();
    expect(buildStarterPlan({ crops: [], zone: 3, today: '2026-01-01' })).toBeNull();
    expect(buildStarterPlan({ crops: ['Tomat'], zone: 3, today: '2026-02-31' })).toBeNull();
    const plan = buildStarterPlan({ crops: ['Tomat'], zone: 3, today: '2026-01-01' })!;
    expect(readStarterPlan({ ...plan, steps: [{ ...plan.steps[0], windowEnd: '2026-02-31' }] })).toBeNull();
  });

  it('keeps the promised current sowing step when opening the calendar, with the existing dedupe key', () => {
    const plan = buildPlanWithCurrentWindows(['Morot'], 3, 2026, '2026-06-03');
    expect(plan).toContainEqual(expect.objectContaining({ key: 'season-plan:2026:Morot:direktsa', date: '2026-06-03', type: 'sowing' }));
    expect(new Set(plan.map(step => step.key)).size).toBe(plan.length);
  });
});
