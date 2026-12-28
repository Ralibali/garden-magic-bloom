import { describe, expect, it } from 'vitest';
import type { DiaryEvent } from '@/lib/diary';
import { nextSowWindow, roundNote, sameWeekMemories, seedTurns, sowAgain, weekHistory, weekRoundDone, zoneStarts } from '@/lib/weekRound';

const event = (date: string, extra: Partial<DiaryEvent> = {}): DiaryEvent => ({
  id: `note-${date}`, sourceId: date, date, kind: 'note', title: 'Anteckning', body: '', place: '', placeId: '', subject: '', href: '', ...extra,
});

describe('veckorundan', () => {
  it('räknar veckor i följd, även när den här veckan ännu är tom', () => {
    const events = [event('2027-05-25'), event('2027-05-18'), event('2027-05-12'), event('2027-04-27')];
    expect(weekHistory(events, '2027-06-02').streak).toBe(3);
    expect(weekHistory([...events, event('2027-06-01')], '2027-06-02').streak).toBe(4);
  });

  it('bryter följden vid en tom vecka i säsong men inte på vintern', () => {
    expect(weekHistory([event('2027-06-01'), event('2027-05-18')], '2027-06-02').streak).toBe(1);
    expect(weekHistory([event('2027-03-09'), event('2026-10-20')], '2027-03-10').streak).toBe(2);
  });

  it('vet att rundan är gjord bara för den här veckan', () => {
    const note = roundNote('2027-05-24', [{ name: 'Tomat', answer: 'good' }, { name: 'Chili', answer: 'check' }], ' Löss ');
    expect(note).toBe('Veckorunda v. 21\nMår bra: Tomat\nBehöver en koll: Chili\nLöss');
    const events = [event('2027-05-24', { body: note })];
    expect(weekRoundDone(events, '2027-05-30')).toBe(true);
    expect(weekRoundDone(events, '2027-05-31')).toBe(false);
  });

  it('visar samma vecka tidigare år men aldrig den här säsongen', () => {
    const memories = sameWeekMemories([event('2027-05-25'), event('2026-05-26'), event('2025-05-24'), event('2026-06-20')], '2027-05-26');
    expect(memories.map(item => [item.date, item.yearsAgo])).toEqual([['2026-05-26', 1], ['2025-05-24', 2]]);
  });

  it('hittar minnet även när veckan heter 53 i år', () => {
    expect(sameWeekMemories([event('2025-12-30')], '2026-12-28').map(item => item.yearsAgo)).toEqual([1]);
  });

  it('ger en ny odlare det som kan sås först i zonen', () => {
    const starts = zoneStarts(3, '2026-12-28');
    expect(starts).toHaveLength(3);
    expect(starts[0].window.weeksUntil).toBeLessThanOrEqual(starts[2].window.weeksUntil);
  });

  it('räknar nästa såtid över årsskiftet och följer zonen', () => {
    const south = nextSowWindow('Tomat', 1, '2026-12-28')!;
    const north = nextSowWindow('Tomat', 8, '2026-12-28')!;
    expect(south.kind).toBe('indoor');
    expect(south.weeksUntil).toBeGreaterThan(0);
    expect(north.weeksUntil).toBeGreaterThan(south.weeksUntil);
    expect(nextSowWindow('Okänd', 3, '2026-12-28')).toBeNull();
  });

  it('föreslår förra årets gröda med skörden, men inte den som redan är sådd', () => {
    const sowings = [
      { id: 'a', variety: 'Paprika', sow_date: '2026-03-05', status: 'done' },
      { id: 'b', variety: 'Tomat', sow_date: '2026-03-20', status: 'done' },
      { id: 'c', variety: 'Tomat', sow_date: '2027-03-01', status: 'sown' },
    ];
    const harvests = [{ id: 'h', variety: 'Paprika', harvest_date: '2026-08-20', weight_grams: 1500 }];
    const result = sowAgain(sowings as never, harvests, 3, '2027-03-03');
    expect(result.map(item => [item.cropName, item.harvestedGrams, item.window.weeksUntil])).toEqual([['Paprika', 1500, 0]]);
  });

  it('hoppar över tomma fröpåsar och okända sorter', () => {
    const turns = seedTurns([
      { id: '1', variety: 'Paprika', quantity: '1 påse' }, { id: '2', variety: 'Paprika', quantity: '0' }, { id: '3', variety: 'Mystisk ört' },
    ], 3, '2027-03-03');
    expect(turns.map(seed => seed.id)).toEqual(['1']);
  });
});
