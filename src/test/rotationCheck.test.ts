import { describe, expect, it } from 'vitest';
import { checkBed, countConflicts, ROTATION_FAMILIES } from '@/lib/rotationCheck';

describe('rotation check', () => {
  it('has examples for every crop family', () => {
    expect(ROTATION_FAMILIES.length).toBeGreaterThan(4);
    for (const f of ROTATION_FAMILIES) expect(f.examples, f.family).not.toBe('');
  });

  it('keeps select options short enough for a phone', () => {
    for (const f of ROTATION_FAMILIES) expect(f.option.length, f.option).toBeLessThanOrEqual(30);
  });

  it('warns when a bed gets the same family two years in a row', () => {
    const r = checkBed({ name: 'A', lastYear: 'brassica', thisYear: 'brassica' });
    expect(r.status).toBe('same');
    if (r.status === 'same') {
      expect(r.family).toBe('Kålväxter');
      expect(r.alternatives).not.toContain('Kålväxter');
    }
  });

  it('accepts a different family and suggests options for an empty plan', () => {
    expect(checkBed({ name: 'A', lastYear: 'brassica', thisYear: 'legume' })).toEqual({ status: 'ok', family: 'Ärtväxter' });
    const r = checkBed({ name: 'A', lastYear: 'legume', thisYear: '' });
    expect(r.status).toBe('choose');
    expect(checkBed({ name: 'A', lastYear: '', thisYear: '' }).status).toBe('unknown');
  });

  it('counts conflicting beds', () => {
    expect(countConflicts([
      { name: 'A', lastYear: 'allium', thisYear: 'allium' },
      { name: 'B', lastYear: 'allium', thisYear: 'cucurbit' },
      { name: 'C', lastYear: 'nightshade', thisYear: 'nightshade' },
    ])).toBe(2);
  });
});
