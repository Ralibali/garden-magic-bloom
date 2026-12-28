// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { loadSeasonContent, monthCalendarHtml, seasonPages, yearCalendarHtml } from '../../scripts/season-pages.mjs';
import { insertBlogSponsoredOffer } from '@/lib/blogSponsoredOffer.mjs';
import { plantsInBed, SPACING_CROPS, SPACING_SOURCES } from '@/lib/plantSpacing';
import { ROTATION_SCHEDULE } from '@/lib/rotationCheck';
import { sowingMatrix } from '@/data/sowingMatrix';
import { cropSlug } from '@/lib/guideRoutes';

const crop = (name: string) => SPACING_CROPS.find(item => item.name === name)!;

describe('växtavstånd', () => {
  it('räknar plantor i en hel pallkrage', () => {
    // 75 cm / 25 cm = 3 rader, 115 cm / 5 cm = 23 rödbetor per rad.
    expect(plantsInBed(crop('Rödbeta'), 115, 75)).toMatchObject({ max: 69, min: 42 });
    expect(plantsInBed(crop('Squash'), 115, 75).label).toBe('1');
  });

  it('har rimliga spann, en källa och en befintlig såtidssida för varje gröda', () => {
    const guides = new Set(sowingMatrix.map(item => cropSlug(item.name)));
    for (const item of SPACING_CROPS) {
      expect(item.plant[0], item.name).toBeLessThanOrEqual(item.plant[1]);
      expect(item.row[0], item.name).toBeLessThanOrEqual(item.row[1]);
      expect(SPACING_SOURCES[item.source].url).toMatch(/^https:/);
      if (item.guide) expect(guides.has(item.guide), item.name).toBe(true);
    }
    expect(SPACING_CROPS).toHaveLength(21);
  });
});

describe('växtföljdsschemat', () => {
  it('ger varje bädd alla fyra grupper och aldrig morot efter kål', () => {
    for (let bed = 0; bed < 4; bed++) {
      const years = ROTATION_SCHEDULE.map(row => row[bed]);
      expect(new Set(years).size).toBe(4);
      years.forEach((group, i) => { if (group === 'Kål') expect(years[(i + 1) % 4]).toMatch(/^Potatis/); });
    }
  });
});

describe('kalendern i första svaret', async () => {
  const lib = await loadSeasonContent();

  it('visar hela årets sådder med länkar', () => {
    const html = yearCalendarHtml(lib);
    expect(html).toContain('Hela året i zon 3');
    expect(html).toContain('href="/sakalender/tomat"');
    expect((html.match(/<h3/g) || [])).toHaveLength(12);
    expect(monthCalendarHtml(lib, 'mars')).toContain('/sakalender/tomat');
    expect(monthCalendarHtml(lib, 'okänd')).toBe('');
  });

  it('förrenderar båda verktygen', () => {
    const routes = new Map<string, { contentHtml: string }>(seasonPages(lib).map(page => [page.route, page]));
    expect(routes.get('/verktyg/vaxtavstand')!.contentHtml).toContain('Purjolök');
    expect(routes.get('/verktyg/vaxtfoljd')!.contentHtml).toContain('Bädd D');
  });
});

describe('annonser i artiklar', () => {
  it('märker annonsen och sätter den bara mellan de granskade rubrikerna', () => {
    const route = '/blogg/odla-potatis-guide';
    const html = insertBlogSponsoredOffer(route, '<h2>Kupning</h2><p>a</p><h2>Skötsel</h2><p>b</p>');
    expect(html).toContain('Annons för Din Trädgård');
    expect(html).toContain('rel="sponsored noopener noreferrer"');
    expect(html).toContain('Se trädgårdsredskap hos Din Trädgård');
    const moved = '<h2>Kupning</h2><p>a</p><h2>Skörd</h2><p>b</p>';
    expect(insertBlogSponsoredOffer(route, moved)).toBe(moved);
  });
});
