import { describe, expect, it } from 'vitest';
import { getMonthActivities } from '@/lib/calendarMonth';
import { calendarLib } from '../../supabase/functions/_shared/calendarLib';
import { calendarYear } from '../../supabase/functions/_shared/calendarYear';
import { monthCrops } from '../../supabase/functions/_shared/monthCrops';
import { renderCalendarPdf } from '../../supabase/functions/_shared/calendarPdf';
import { calendarHref } from '@/hooks/useCalendarYear';

describe('kalenderår och PDF', () => {
  it('behåller valt år i månadslänkar och öppnar december nu även när nästa säsong är förvald', () => {
    const date = new Date(2026, 11, 5);
    expect(calendarYear(null, date)).toBe(2027);
    expect(calendarYear('2026', date)).toBe(2026);
    expect(calendarYear('2026-12', date)).toBe(2027);
    expect(calendarHref('/odlingskalender/december', 2026, 2027)).toBe('/odlingskalender/december?ar=2026');
    expect(calendarHref('/odlingskalender/januari', 2027, 2027)).toBe('/odlingskalender/januari');
  });

  it('ger samma utskrift från sidans tolvmånadersplan och det fristående PDF-anropet', () => {
    const year = 2027;
    const zone = 1;
    const months = calendarLib.MONTHS_SV.map((_, i) => getMonthActivities(i + 1, zone, year));
    const edgeMonths = calendarLib.MONTHS_SV.map((monthName, i) => {
      const weeks = calendarLib.buildMonthGrid(year, i + 1).map(({ week }) => calendarLib.getWeekGuide(zone, week));
      return { monthName, ...monthCrops(weeks) };
    });
    const pdf = renderCalendarPdf(zone, year, months);
    expect(pdf).toEqual(renderCalendarPdf(zone, year, edgeMonths));
    const text = new TextDecoder('latin1').decode(pdf);
    expect(text).toContain('Odlingskalender 2027');
    expect(text).toContain('Klimatzon 1');
    const february = text.slice(text.indexOf('(Februari)'), text.indexOf('(Mars)'));
    const march = text.slice(text.indexOf('(Mars)'), text.indexOf('(April)'));
    expect(february).not.toContain('Tomat');
    expect(march).toContain('Tomat');
    expect(march).toContain('v.9-11');
  });
});
