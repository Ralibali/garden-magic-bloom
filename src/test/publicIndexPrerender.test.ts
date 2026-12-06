// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { withPublicIndexes } from '../../scripts/public-index-pages.mjs';
import { renderPage } from '../../scripts/prerender-lib.mjs';

const pages = ['/blogg', '/odlingskalender'].map(route => ({ route, title: 'Titel', heading: 'Rubrik', description: 'Beskrivning' }));
describe('public indexes before JavaScript', () => {
  it('links every published blog article and emits the same list in structured data', () => {
    const posts = [{ slug: 'tomat', title: 'Odla <tomat>', excerpt: 'Råd & tips' }];
    const [blog] = withPublicIndexes(pages, { posts });
    expect(blog.contentHtml).toContain('href="/blogg/tomat">Odla &lt;tomat&gt;');
    expect(blog.postsSeed).toEqual(posts);
    expect(blog.schema.mainEntity.itemListElement[0].url).toBe('https://odlingsdagboken.com/blogg/tomat');
  });

  it('links all twelve months, including those with no published CMS row', () => {
    const [, calendar] = withPublicIndexes(pages, { months: [{ slug: 'maj', month_name: 'maj' }] });
    expect(calendar.schema.mainEntity.itemListElement).toHaveLength(12);
    expect(calendar.contentHtml).toContain('/odlingskalender/december');
  });

  it('treats CMS replacement characters as literal content and escapes JSON in script contexts', () => {
    const title = "Kostar $& eller $' </script>";
    const page = { ...pages[0], title, articleSeed: { title } };
    const html = renderPage('<html><head><title>old</title></head><body><div id="root"></div></body></html>', page);
    expect(html).toContain('<title>Kostar $&amp; eller $&#39; &lt;/script&gt;</title>');
    expect(html).toContain(JSON.stringify(title).replace(/</g, '\\u003c'));
    expect(html.match(/id="root"/g)).toHaveLength(1);
  });
});
