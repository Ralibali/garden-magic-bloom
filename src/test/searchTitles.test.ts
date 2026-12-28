// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { loadSeasonContent, seasonPages } from '../../scripts/season-pages.mjs';
import { frostPage, loadSowingGuideLib, satiderPages } from '../../scripts/sowing-guide-pages.mjs';
import { withPublicIndexes } from '../../scripts/public-index-pages.mjs';
import { publicArticle } from '@/lib/seasonArticles';

describe('titlar och svar för sökträffar', async () => {
  const lib = await loadSowingGuideLib();
  const season = await loadSeasonContent();
  const now = new Date('2026-12-28T10:00:00Z');

  it('håller titlar och beskrivningar inom det som syns i sökresultatet', async () => {
    const pages = [frostPage(lib, now), (await satiderPages({}, now, lib))[0],
      ...seasonPages(season).filter(page => /^\/vaxter\/(fikon|rodbeta|groddar)$/.test(page.route))];
    expect(pages).toHaveLength(5);
    for (const page of pages) {
      expect(page.title.length, page.route).toBeLessThanOrEqual(62);
      expect(page.description.length, page.route).toBeLessThanOrEqual(160);
    }
    expect(pages[1].title).toBe('Såkalender 2027 gratis – såtider för 45 grödor per zon');
  });

  it('visar måtten i en tabell först i pallkrageguiden', () => {
    const post = publicArticle({ slug: 'pallkrage-storlek-guide', title: '', content: '', updated_at: '2026-03-08T00:00:00Z' });
    expect(post.content.indexOf('115,3 × 75,3 cm')).toBeLessThan(post.content.indexOf('Svenskt Träs standard'));
    expect(post.content.indexOf('<table>')).toBeGreaterThan(-1);
  });

  it('svarar på jordförbättring och behåller anteckningsmallen', () => {
    const post = publicArticle({ slug: 'guide-dokumentation-jordforbattring', title: '', content: '', updated_at: '2026-09-06T22:22:28Z' });
    expect(post.title).toMatch(/^Jordförbättring/);
    for (const text of ['Lerjord', 'Sandjord', '43 liter', 'Plats och datum']) expect(post.content).toContain(text);
  });

  it('länkar från odlingskalendern till såkalendern i första svaret', () => {
    const [page] = withPublicIndexes([{ route: '/odlingskalender', title: 'Odlingskalender', description: 'Månad för månad' }]);
    expect(page.contentHtml).toContain('href="/sakalender"');
  });
});
