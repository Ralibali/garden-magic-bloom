import { describe, expect, it } from 'vitest';
import { BLOG_GUIDE_LINKS, insertBlogGuideLinks, prepareBlogArticleHtml } from '@/lib/blogGuideLinks.mjs';
import { DIN_TRADGARD_PRODUCT_ACTIVATION } from '@/lib/dinTradgardProducts.mjs';
import { sortRelatedPosts } from '@/lib/blogArticle';
import { BLOG_DESTINATIONS } from '../../supabase/functions/_shared/publicSeoRoutes';
import { renderBlogContent } from '../../scripts/blog-content.mjs';
import { fallbackMarkup } from '../../scripts/prerender-lib.mjs';

const tomato = '<h2>Välj rätt sort för ditt klimat</h2><p>Välj efter platsen.</p>'
  + '<h2>Utplantering</h2><p>Avhärda plantorna.</p>'
  + '<h2>Skötsel under säsongen</h2><p>Kontrollera odlingen.</p>'
  + '<h2>Vanliga problem</h2><p>Behåll denna avslutning.</p>';

const addedBlocks = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  return [...root.querySelectorAll('[data-guide-links]')].map(element => element.outerHTML);
};

describe('curated article links', () => {
  it('places five useful links in their tomato sections without rewriting other paragraphs', () => {
    const html = insertBlogGuideLinks('/blogg/odla-tomater-guide', tomato);
    expect(addedBlocks(html)).toHaveLength(3);
    expect((html.match(/<a href=/g) || [])).toHaveLength(5);
    expect(html.indexOf('href="/sakalender/tomat"')).toBeLessThan(html.indexOf('<h2>Utplantering</h2>'));
    expect(html.indexOf('href="/sista-frost"')).toBeGreaterThan(html.indexOf('Avhärda plantorna.'));
    expect(html.indexOf('href="/sista-frost"')).toBeLessThan(html.indexOf('<h2>Skötsel under säsongen</h2>'));
    expect(html).toContain('<h2>Vanliga problem</h2><p>Behåll denna avslutning.</p>');
    expect(insertBlogGuideLinks('/blogg/odla-tomater-guide', html)).toBe(html);
  });

  it('does not guess where a missing or ambiguous section belongs', () => {
    const missing = '<h2>En ny rubrik</h2><p>Ny redaktionell text.</p>';
    expect(insertBlogGuideLinks('/blogg/odla-tomater-guide', missing)).toBe(missing);
    const ambiguous = '<h2>Utplantering</h2><p>Första.</p><h2>Utplantering</h2><p>Andra.</p>';
    expect(insertBlogGuideLinks('/blogg/odla-tomater-guide', ambiguous)).toBe(ambiguous);
    expect(insertBlogGuideLinks('/blogg/annan-guide', tomato)).toBe(tomato);
  });

  it('replaces the old fixed budget promise but preserves a subsequently edited budget', () => {
    const old = renderBlogContent(`## Budget – vad kostar det?

Pallkrage odling behöver inte vara dyrt:

- **Pallkrage:** nittio till hundrafemtio kronor ny, ofta gratis begagnad
- **Jord och kompost:** tvåhundra till trehundra kronor per pallkrage
- **Frön:** femtio till hundra kronor per påse (räcker ofta i flera år)
- **Totalt:** under femhundra kronor för att komma igång

Med tre pallkragar kan en familj enkelt spara tusentals kronor i grönsaksköp under en säsong.

## Sammanfattning

Behåll resten.`);
    const html = insertBlogGuideLinks('/blogg/pallkrage-odling-nyborjarguide', old);
    expect(html).not.toContain('under femhundra kronor');
    expect(html).toContain('href="/verktyg/jordkalkylator-pallkrage"');
    expect(html).toContain('<h2>Sammanfattning</h2>');
    expect(html).toContain('Behåll resten.');
    const revised = old.replace('under femhundra kronor för att komma igång', 'kontrollera din egen offert');
    expect(insertBlogGuideLinks('/blogg/pallkrage-odling-nyborjarguide', revised)).toBe(revised);
    const expanded = old.replace('<h2>Sammanfattning</h2>', '<p>Ny redaktionell information: leverans ingår inte i offerten från december.</p><h2>Sammanfattning</h2>');
    expect(insertBlogGuideLinks('/blogg/pallkrage-odling-nyborjarguide', expanded)).toBe(expanded);
    const linked = old.replace('kompost', '<a href="/ny-kalla">kompost</a>');
    expect(insertBlogGuideLinks('/blogg/pallkrage-odling-nyborjarguide', linked)).toBe(linked);
    const illustrated = old.replace('<h2>Sammanfattning</h2>', '<img src="/blog-images/spring-garden.jpg" alt="Ny bild av bädden"><h2>Sammanfattning</h2>');
    expect(insertBlogGuideLinks('/blogg/pallkrage-odling-nyborjarguide', illustrated)).toBe(illustrated);
  });

  it('shares all editorial blocks and the existing disclosed offer with first-response rendering', () => {
    const route = '/blogg/vattningsvakt-checklista-tradgard';
    const body = renderBlogContent('## Dela upp odlingen i tydliga platser\n\nNamnge bäddarna.\n\n## Beskriv vad personen ska kontrollera\n\nVisa krukorna.\n\n## Gör ett provbesök före resan\n\nProva kannan.\n\n## Spara en kort logg efter varje besök\n\nSkriv en rad.');
    const browserBody = prepareBlogArticleHtml(route, body);
    const firstResponse = fallbackMarkup({ route, title: 'Vattningsvakt', heading: 'Vattningsvakt', contentHtml: body });
    expect(addedBlocks(firstResponse)).toEqual(addedBlocks(browserBody));
    expect(addedBlocks(firstResponse)).toHaveLength(2);
    expect(firstResponse).toContain(browserBody);
    expect((browserBody.match(/data-cta="sponsored-watering"/g) || [])).toHaveLength(1);
    expect(browserBody).toContain('https://addrevenue.io/t?a=985743&amp;c=3467735');
    expect(browserBody).not.toContain('&amp;u=');
    expect(DIN_TRADGARD_PRODUCT_ACTIVATION.enabled).toBe(false);
  });

  it('keeps new links canonical and bounded, with ordinary official sources and no new tracking URLs', () => {
    expect(BLOG_GUIDE_LINKS).toHaveLength(12);
    const sources = new Set([
      'https://www.rhs.org.uk/garden-features/choosing-greenhouses',
      'https://www.rhs.org.uk/container-gardening/how-to-water-containers',
      'https://www.rhs.org.uk/soil-composts-mulches/composting',
      'https://www.rhs.org.uk/vegetables/crop-rotation',
    ]);
    for (const article of BLOG_GUIDE_LINKS) {
      const root = document.createElement('div');
      root.innerHTML = article.sections.map(section => section.html).join('');
      const links = [...root.querySelectorAll('a')];
      expect(links.length).toBeGreaterThanOrEqual(2);
      expect(links.length).toBeLessThanOrEqual(6);
      expect(new Set(links.map(link => link.getAttribute('href'))).size).toBe(links.length);
      for (const link of links) {
        const href = link.getAttribute('href')!;
        expect(href).not.toBe(`/blogg/${article.slug}`);
        if (href.startsWith('/blogg/')) expect(BLOG_DESTINATIONS).not.toHaveProperty(href.slice('/blogg/'.length));
        if (!href.startsWith('/')) {
          expect(sources.has(href)).toBe(true);
          expect(link.rel).toBe('noopener noreferrer');
          expect(link.target).toBe('_blank');
        }
        expect(href).not.toMatch(/addrevenue|adtraction|atndt|[?&](?:epi|utm_|a=|c=)/);
      }
      expect(root.querySelector('script, iframe, img, form')).toBeNull();
      expect(root.querySelector('[rel~="sponsored"]')).toBeNull();
    }
  });

  it('uses only available related guides, then fills remaining cards from the existing ranking', () => {
    const posts = [
      { id: 'one', slug: 'generic-recent', title: 'Ny guide', category: 'guide', tags: ['tomat'], published_at: '2026-12-10' },
      { id: 'two', slug: 'forodla-inomhus-guide', title: 'Förodla', category: 'tips', tags: [], published_at: '2026-01-01' },
      { id: 'three', slug: 'odla-i-vaxthus-guide', title: 'Växthus', category: 'tips', tags: [], published_at: '2026-01-01' },
      { id: 'self', slug: 'odla-tomater-guide', title: 'Tomat', category: 'guide', tags: ['tomat'] },
    ];
    expect(sortRelatedPosts(posts, { slug: 'odla-tomater-guide', category: 'guide', tags: ['tomat'] }).map(post => post.slug))
      .toEqual(['forodla-inomhus-guide', 'odla-i-vaxthus-guide', 'generic-recent']);
  });
});
