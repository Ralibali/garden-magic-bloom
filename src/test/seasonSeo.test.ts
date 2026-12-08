// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { JSDOM } from 'jsdom';
import { loadSeasonContent, seasonPages } from '../../scripts/season-pages.mjs';
import { renderPage } from '../../scripts/prerender-lib.mjs';
import { renderSitemap } from '../../scripts/sitemap.mjs';
import { sharedPostHead } from '../../scripts/public-redirects.mjs';
import { legacyBlogTarget } from '@/lib/legacyBlog';
import { publicArticle, publicArticleSummary } from '@/lib/seasonArticles';
import blogMiddleware from '../../middleware';
import { BLOG_DESTINATIONS } from '../../supabase/functions/_shared/publicSeoRoutes';

describe('public SEO destinations', async () => {
  const shell = readFileSync('index.html', 'utf8');
  const lib = await loadSeasonContent();
  const pages = seasonPages(lib);

  it('renders the guide and visible FAQ before the diary action without JavaScript', () => {
    for (const slug of lib.FEATURED_PLANT_SLUGS) {
      const page = pages.find(p => p.route === '/vaxter/' + slug)!;
      const { document } = new JSDOM(renderPage(shell, page)).window;
      expect(document.querySelectorAll('h1')).toHaveLength(1);
      expect(document.querySelectorAll('dl dt').length).toBeGreaterThanOrEqual(6);
      expect(document.querySelector('article')!.textContent!.split(/\s+/).length).toBeGreaterThan(800);
      const cta = document.querySelector('[data-cta="add-plant"]')!;
      expect(cta.previousElementSibling).not.toBeNull();
      const faq = page.schema.find(item => item['@type'] === 'FAQPage');
      expect([...document.querySelectorAll('summary')].map(el => el.textContent)).toEqual(faq.mainEntity.map(item => item.name));
    }
  });

  it('shows the same app comparison in the archive and article until a newer CMS edit', () => {
    const post = {
      slug: 'basta-appar-for-odlingsplanering', title: '7 bästa appar för odlingsplanering',
      excerpt: 'Tidigare ingress', content: '<p>Tidigare text</p>', cover_image_url: null,
      updated_at: '2026-12-01T00:00:00Z',
    };
    const summary = publicArticleSummary(post);
    const article = publicArticle(post);
    const doc = new JSDOM(article.content).window.document;
    expect(article.title).toContain('Sju typer');
    expect(summary.title).toBe(article.title);
    expect(doc.querySelectorAll('tbody tr')).toHaveLength(7);
    expect(doc.body.textContent).toContain('Artikeln är skriven av Odlingsdagboken');
    expect(article.appendixHtml).toContain('Prova appen med en av dina egna sådder');
    const edited = { ...post, updated_at: '2026-12-09T00:00:00Z' };
    expect(publicArticle(edited).content).toBe(edited.content);
    expect(publicArticleSummary(edited)).toEqual(edited);
  });

  it('lists all eight zones and uses fresh canonical links and field data', () => {
    for (let zone = 1; zone <= 8; zone++) {
      const page = pages.find(p => p.route === '/odlingszon/' + zone)!;
      expect(page.contentHtml).toContain('/sakalender?zon=' + zone);
      expect(page.contentHtml).toContain('<table>');
    }
    const xml = renderSitemap(pages);
    for (const p of pages) expect(xml).toContain(`https://odlingsdagboken.com${p.route}</loc>`);
  });

  it('permanently routes every retired article, including shared tag query links', () => {
    const config = JSON.parse(readFileSync('vercel.json', 'utf8'));
    for (const [slug, target] of Object.entries(BLOG_DESTINATIONS)) {
      expect(config.redirects).toContainEqual({ source: '/blogg/' + slug, destination: target, statusCode: 301 });
      expect(legacyBlogTarget('?post=' + slug)).toBe(target);
    }
    expect(legacyBlogTarget('?post=gratis-verktyg-for-odling')).toBe('/blogg/gratis-verktyg-for-odling');
    expect(legacyBlogTarget('?post=//example.org')).toBeNull();
  });

  it('redirects old shared URLs before the static tag page and keeps campaign parameters', () => {
    const url = 'https://odlingsdagboken.com/blogg/tagg/st%C3%B6rb%C3%B6nor';
    const redirect = blogMiddleware(new Request(url + '?post=vilken-klimatzon-har-jag&utm_source=brev'));
    expect(redirect.status).toBe(301);
    expect(redirect.headers.get('location')).toBe('https://odlingsdagboken.com/odlingszon?utm_source=brev');
    expect(blogMiddleware(new Request(url + '?post=//example.org')).headers.get('location')).toBe(url);
    expect(blogMiddleware(new Request(url)).headers.get('location')).toBeNull();
    const article = publicArticle({ slug: 'artikel', title: 'Artikel', content: '<a href="/blogg?post=odla-gurka&amp;utm_source=brev#skord">Gurka</a>' });
    expect(article.content).toBe('<a href="/vaxter/gurka?utm_source=brev#skord">Gurka</a>');
  });

  it('updates the canonical and opens the article on hosts serving static tag HTML', () => {
    const script = new JSDOM(sharedPostHead(BLOG_DESTINATIONS)).window.document.querySelector('script')!.textContent!;
    const origin = 'https://odlingsdagboken.com';
    for (const [slug, expected] of Object.entries(BLOG_DESTINATIONS)) {
      const canonical = { href: origin + '/blogg/tagg/störbönor' };
      let next: string | undefined;
      const location = { pathname: '/blogg/tagg/st%C3%B6rb%C3%B6nor', search: '?post=' + slug + '&utm_source=brev',
        origin, hash: '#guide', replace: (url: string) => { next = url; } };
      runInNewContext(script, { document: { querySelector: () => canonical }, location, URL, URLSearchParams });
      expect(canonical.href).toBe(origin + expected);
      expect(next).toBe(origin + expected + '?utm_source=brev#guide');
    }
  });
});
