import { describe, expect, it } from 'vitest';
import { claimPendingCalendar, parsePublicPlan, PENDING_CALENDAR_KEY } from '@/lib/publicPlan';
import { suggestedPlanCrops } from '@/lib/publicGrowingPlan';

describe('public plan import', () => {
  it('preserves a public sowing calendar through signup', () => {
    expect(parsePublicPlan({
      type: 'sakalender',
      zone: '4',
      method: 'Växthus',
      crops: ['Tomat', 'Gurka', 'Tomat'],
    })).toMatchObject({
      type: 'sakalender',
      zone: 4,
      method: 'Växthus',
      crops: ['Tomat', 'Gurka'],
    });
  });

  it('keeps a singular crop from Odlingsakuten', () => {
    expect(parsePublicPlan({
      type: 'odlingsakuten',
      crop: 'Tomat',
      symptom: 'Gula blad',
      place: 'Pallkrage',
    })).toMatchObject({
      type: 'odlingsakuten',
      crops: ['Tomat'],
      method: 'Pallkrage',
    });
  });

  it('rejects unknown payloads and normalizes unsafe values', () => {
    expect(parsePublicPlan({ type: 'unknown' })).toBeNull();
    expect(parsePublicPlan({
      type: 'odlingsplan',
      climateZone: 99,
      growingMethod: '',
      selectedCrops: [' Morot ', '', null],
    })).toMatchObject({
      type: 'odlingsplan',
      zone: null,
      method: '',
      crops: ['Morot'],
    });
  });
});

describe('pending calendar account handoff', () => {
  it('carries a public growing plan through login for an existing account too', () => {
    const now = Date.parse('2026-12-09T12:00:00Z');
    const draft = { type: 'odlingsplan', zone: 3, crops: ['Basilika'], createdAt: new Date(now).toISOString() };
    localStorage.setItem(PENDING_CALENDAR_KEY, JSON.stringify(draft));
    expect(claimPendingCalendar(localStorage, 'A', now)?.plan).toEqual(draft);
    expect(claimPendingCalendar(localStorage, 'B', now)).toBeNull();
    localStorage.clear();
  });
  it('binds the transfer before A starts saving so a switch to B cannot import A’s draft', () => {
    const now = Date.parse('2026-12-09T12:00:00Z');
    const draft = { type: 'sakalender', zone: 3, crops: ['Tomat'], createdAt: new Date(now).toISOString() };
    localStorage.setItem(PENDING_CALENDAR_KEY, JSON.stringify(draft));
    const a = claimPendingCalendar(localStorage, 'A', now)!;
    expect(a.plan).toEqual(draft);
    expect(JSON.parse(localStorage.getItem(PENDING_CALENDAR_KEY)!).saveForAccountId).toBe('A');
    expect(claimPendingCalendar(localStorage, 'B', now)).toBeNull();
    expect(claimPendingCalendar(localStorage, 'A', now)?.plan).toEqual(draft);
    // A new explicit action in the public tool replaces the local draft and can belong to B.
    localStorage.setItem(PENDING_CALENDAR_KEY, JSON.stringify({ ...draft, crops: ['Morot'] }));
    expect(claimPendingCalendar(localStorage, 'B', now)?.plan.crops).toEqual(['Morot']);
    localStorage.removeItem(PENDING_CALENDAR_KEY);
  });

  it('drops expired or malformed drafts without saving a plan', () => {
    const now = Date.parse('2026-12-09T12:00:00Z');
    for (const raw of ['null', '{broken', JSON.stringify({ type: 'sakalender', createdAt: 'not-a-date' }), JSON.stringify({ type: 'sakalender', createdAt: '2026-12-01T12:00:00Z' })]) {
      localStorage.setItem(PENDING_CALENDAR_KEY, raw);
      expect(claimPendingCalendar(localStorage, 'A', now)).toBeNull();
      expect(localStorage.getItem(PENDING_CALENDAR_KEY)).toBeNull();
    }
  });
});

describe('public plan choices', () => {
  it('offers only herbs when the gardener selects herbs', () => {
    expect(suggestedPlanCrops(['Örter'], ['Balkong'])).toEqual(['Basilika', 'Gräslök']);
  });
  it('keeps berry and flower choices instead of substituting vegetables', () => {
    expect(suggestedPlanCrops(['Bär'], ['Krukor'])).toEqual(['Jordgubbar']);
    expect(suggestedPlanCrops(['Blommor'], ['Friland'])).toEqual(['Ringblomma', 'Rosenskära', 'Solros']);
    expect(suggestedPlanCrops([], ['Växthus'])).toEqual([]);
  });
});
