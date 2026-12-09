import { describe, expect, it } from 'vitest';
import type { DiaryEvent } from './diary';
import { gardenProgress } from './gardenProgress';

const event = (id: string, subjectId: string, date: string, kind: DiaryEvent['kind'] = 'photo'): DiaryEvent => ({ id, sourceId: id, date, kind, title: 'Eget foto', body: '', place: '', placeId: '', subject: 'Tomat', subjectId, href: '/app/photos' });

describe('progress from the grower’s own history', () => {
  it('offers the comparison for the same sowing, not two crops with the same name', () => {
    const result = gardenProgress([event('later', 'sowing:new', '2026-06-01'), event('last', 'sowing:old', '2026-05-01'), event('first', 'sowing:old', '2026-03-01')], 'grower', '2026-12-09');
    expect(result).toMatchObject({ label: 'Jämför dina foton', state: { sourceAccountId: 'grower', filterSowing: 'old' } });
    expect(result?.detail).toContain('2 egna foton');
  });

  it('keeps indoor plants meaningful and makes the next photograph optional', () => {
    const result = gardenProgress([event('one', 'plant:monstera', '2026-01-01')], 'grower', '2026-12-09');
    expect(result).toMatchObject({ path: '/app/photos', state: { filterPlant: 'monstera', openUpload: true } });
    expect(result?.detail).toContain('När något har förändrats');
    expect(result?.detail).not.toMatch(/sent|streak|måste/);
  });

  it('ignores future events, duplicates and history without a signed-in account', () => {
    const first = event('one', 'sowing:a', '2026-03-01');
    expect(gardenProgress([first, first, event('future', 'sowing:a', '2027-01-01')], 'grower', '2026-12-09')?.label).toBe('Fortsätt fotodagboken');
    expect(gardenProgress([first], '', '2026-12-09')).toBeNull();
    expect(gardenProgress([], 'grower', '2026-12-09')).toBeNull();
  });
});
