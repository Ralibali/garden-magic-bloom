import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DIN_TRADGARD_MAJ_ANNONS } from '@/lib/annonsOffers';
import { blogAnnonsForPost, injectBlogAnnons, renderBlogAnnonsHtml } from '@/lib/blogAnnons';

const tomat = { slug: 'odla-tomater', title: 'Odla tomater – från frö till skörd', content: '<p>Så tomaterna i mars.</p>' };

describe('blogAnnonsForPost', () => {
  it('ger odlingsartiklar Din trädgård-annonsen med samma länk och märkning som maj-annonsen', () => {
    const annons = blogAnnonsForPost(tomat);
    expect(annons).not.toBeNull();
    expect(annons?.href).toBe(DIN_TRADGARD_MAJ_ANNONS.href);
    expect(annons?.href).toBe('https://addrevenue.io/t?a=985743&c=3467735');
    expect(annons?.disclosure).toBe('Annons');
    expect(annons?.disclosureLine).toBe(DIN_TRADGARD_MAJ_ANNONS.disclosureLine);
    expect(annons?.floor).toBe(DIN_TRADGARD_MAJ_ANNONS.floor);
    expect(annons?.rel).toBe('sponsored noopener noreferrer');
    expect(annons?.linkText).toBe('Bevattning och redskap hos Din trädgård');
  });

  it('väljer länktext efter ämnet utan att lova frön, jord eller växter', () => {
    expect(blogAnnonsForPost({ slug: 'vattna-tradgarden', title: 'Vattna rätt i torka' })?.linkText)
      .toBe('Bevattning och slangar hos Din trädgård');
    expect(blogAnnonsForPost({ slug: 'rensa-ogras', title: 'Rensa ogräs utan gift' })?.linkText)
      .toBe('Trädgårdsredskap hos Din trädgård');
    expect(blogAnnonsForPost({ slug: 'skota-grasmattan', title: 'Sköt gräsmattan på våren' })?.linkText)
      .toBe('Allt för gräsmattan hos Din trädgård');
    for (const post of [tomat, { slug: 'pallkrage-odling-nyborjarguide', title: 'Pallkrage för nybörjare' }]) {
      expect(blogAnnonsForPost(post)?.linkText).not.toMatch(/frö|jord|växter|pallkrag/i);
    }
  });

  it('hoppar över artiklar om appen och artiklar utan odling', () => {
    expect(blogAnnonsForPost({ slug: 'odlingsdagbok-app', title: 'Därför behöver du en odlingsapp – appen förklarad' })).toBeNull();
    expect(blogAnnonsForPost({ slug: 'digital-odlingsjournal', title: 'Digital odlingsjournal' })).toBeNull();
    expect(blogAnnonsForPost({ slug: 'priser', title: 'Priser och villkor', content: '<p>Månadspris.</p>' })).toBeNull();
    expect(blogAnnonsForPost(null)).toBeNull();
  });
});

describe('injectBlogAnnons', () => {
  const annons = blogAnnonsForPost(tomat)!;

  it('lägger annonsen före andra H2 och bara en gång', () => {
    const html = '<p>Ingress</p><h2>Sådd</h2><p>a</p><h2>Plantering</h2><p>b</p>';
    const out = injectBlogAnnons(html, annons);
    expect(out.indexOf('data-annons="din-tradgard"')).toBeGreaterThan(out.indexOf('<h2>Sådd</h2>'));
    expect(out.indexOf('data-annons="din-tradgard"')).toBeLessThan(out.indexOf('<h2>Plantering</h2>'));
    expect(injectBlogAnnons(out, annons)).toBe(out);
  });

  it('lägger annonsen efter ingressen vid en H2 och sist utan H2', () => {
    const one = injectBlogAnnons('<p>Ingress</p><h2>Sådd</h2><p>a</p>', annons);
    expect(one.indexOf('data-annons')).toBeLessThan(one.indexOf('<h2>Sådd</h2>'));
    const none = injectBlogAnnons('<p>Bara text</p>', annons);
    expect(none.startsWith('<p>Bara text</p><aside')).toBe(true);
    expect(injectBlogAnnons('<p>x</p>', null)).toBe('<p>x</p>');
  });

  it('märker annonsen och använder sponsored-länk utan rubriker som stör innehållsförteckningen', () => {
    const html = renderBlogAnnonsHtml(annons);
    expect(html).toContain('aria-label="Annons"');
    expect(html).toContain('>Annons</p>');
    expect(html).toContain('href="https://addrevenue.io/t?a=985743&amp;c=3467735"');
    expect(html).toContain('rel="sponsored noopener noreferrer"');
    expect(html).toContain('target="_blank"');
    expect(html).not.toMatch(/<h[1-6]/i);
  });

  it('kopplas in i bloggartikeln', () => {
    const article = readFileSync(join(process.cwd(), 'src/pages/GuideArticle.tsx'), 'utf8');
    expect(article).toContain('blogAnnonsForPost(post)');
    expect(article).toContain('injectBlogAnnons(');
  });
});
