// @vitest-environment node
import { beforeAll, describe, expect, it } from 'vitest';
import { monthCalendarPage } from '../../scripts/month-pages.mjs';
import { loadSowingGuideLib } from '../../scripts/sowing-guide-pages.mjs';

const date = new Date(2026, 11, 5, 12);
let lib: Awaited<ReturnType<typeof loadSowingGuideLib>>;
beforeAll(async () => { lib = await loadSowingGuideLib(); });

describe('Månadskalendern före JavaScript', () => {
  it('visar kommande säsong och länkar till alla tolv månader', () => {
    const page = monthCalendarPage(lib, { route: '/odlingskalender', description: 'Kalender' }, date);
    expect(page.heading).toBe('Odlingskalender 2027');
    expect(page.contentHtml).toContain('href="/odlingskalender/december?ar=2026#sasong-2026"');
    const december = monthCalendarPage(lib, { route: '/odlingskalender/december' }, date);
    expect(december.afterContentHtml).toContain('id="sasong-2026"');
    for (const slug of lib.MONTH_NAMES_SV) expect(page.contentHtml).toContain(`href="/odlingskalender/${slug}"`);
  });

  it('använder såmatrisen för vald månad och behåller redaktionell introduktion', () => {
    const page = monthCalendarPage(lib, { route: '/odlingskalender/februari', body: 'Introduktion' }, date);
    expect(page.body).toBe('Introduktion');
    expect(page.afterContentHtml).toContain('februari 2027 i zon 3');
    expect(page.afterContentHtml).toContain('Förodla inomhus i februari');
    expect(page.afterContentHtml).toContain('href="/sakalender/chili"');
    expect(page.afterContentHtml).not.toContain('href="/sakalender/lok"');
  });
});
