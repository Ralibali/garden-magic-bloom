import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import AnnonsCta from '@/components/AnnonsCta';
import { affiliateProductIssue } from './affiliateEligibility';
import { DIN_TRADGARD_MAJ_ANNONS } from './annonsOffers';
import { DIN_TRADGARD_TRACKING_LINK, insertBlogSponsoredOffer } from './blogSponsoredOffer.mjs';
import {
  DIN_TRADGARD_PRODUCT_ACTIVATION,
  DIN_TRADGARD_PRODUCT_CANDIDATES,
  DIN_TRADGARD_PRODUCTS_UNAVAILABLE,
  dinTradgardProductIssue,
  dinTradgardProductUrl,
  renderDinTradgardProductLinks,
} from './dinTradgardProducts.mjs';
import { annonsCtaMarkup, fallbackMarkup } from '../../scripts/prerender-lib.mjs';

const approvedFixture = { enabled: true };
const placements = [
  ['/blogg/vattningsvakt-checklista-tradgard', 'Gör ett provbesök före resan', 'Spara en kort logg efter varje besök'],
  ['/blogg/odla-gurka-vaxthus-guide', 'Gödsling och vattning', 'Vanliga problem'],
] as const;
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');

describe('staged Din Trädgård product eligibility', () => {
  it('keeps eight unique inactive candidates with exact channel-scoped destinations and no price claims', () => {
    expect(DIN_TRADGARD_PRODUCT_ACTIVATION.enabled).toBe(false);
    expect(DIN_TRADGARD_PRODUCT_CANDIDATES).toHaveLength(8);
    expect(new Set(DIN_TRADGARD_PRODUCT_CANDIDATES.map(product => product.id)).size).toBe(8);
    for (const product of DIN_TRADGARD_PRODUCT_CANDIDATES) {
      expect(product).toMatchObject({ active: false, price_label: null, image_url: null, category: 'verktyg' });
      const link = new URL(product.affiliate_url);
      expect(link.origin + link.pathname).toBe('https://addrevenue.io/t');
      expect(Object.fromEntries(link.searchParams)).toEqual({ a: '985743', c: '3467735', u: product.destination });
      expect(product.destination).toBe(`https://dintradgard.se/produkt/${product.slug}/`);
      expect(affiliateProductIssue(product)).toBe(DIN_TRADGARD_PRODUCTS_UNAVAILABLE);
      expect(dinTradgardProductIssue(link, approvedFixture)).toBeNull();
    }
    expect(affiliateProductIssue({ affiliate_url: DIN_TRADGARD_TRACKING_LINK })).toBeNull();
  });

  it.each([
    'https://other.example/produkt/spade/',
    'http://dintradgard.se/produkt/spade/',
    'https://user:password@dintradgard.se/produkt/spade/',
    'https://dintradgard.se/produkt/spade/?redirect=elsewhere',
    'https://dintradgard.se/produkt/spade/#details',
    'https://dintradgard.se/kategori/tradgardsredskap/',
  ])('does not generate a deeplink for an unapproved destination: %s', destination => {
    expect(() => dinTradgardProductUrl(destination)).toThrow();
  });

  it('rejects another site, advertiser, duplicate parameters or foreign destination even after approval', () => {
    const original = DIN_TRADGARD_PRODUCT_CANDIDATES[0].affiliate_url;
    for (const [key, value] of [['c', '3467121'], ['a', 'other'], ['u', 'https://other.example/produkt/spade/']]) {
      const link = new URL(original);
      link.searchParams.set(key, value);
      expect(dinTradgardProductIssue(link, approvedFixture)).not.toBeNull();
    }
    const duplicate = new URL(original);
    duplicate.searchParams.append('c', '3467121');
    expect(dinTradgardProductIssue(duplicate, approvedFixture)).not.toBeNull();
  });
});

describe('contextual placement activation and parity', () => {
  it.each(placements)('preserves the generic offer and hides candidates in browser and prerender for %s', (route, after, before) => {
    const article = `<h2>${after}</h2><p>Befintlig utrustning.</p><h2>${before}</h2>`;
    const browser = insertBlogSponsoredOffer(route, article);
    const prerender = fallbackMarkup({ route, title: 'Guide', contentHtml: article });
    for (const html of [browser, prerender]) {
      expect(parse(html).querySelector('[data-cta="sponsored-watering"] a')?.getAttribute('href')).toBe(DIN_TRADGARD_TRACKING_LINK);
      expect(html).not.toContain('data-cta="din-tradgard-products"');
    }
    expect(parse(browser).querySelector('[data-cta="sponsored-watering"]')?.outerHTML)
      .toBe(parse(prerender).querySelector('[data-cta="sponsored-watering"]')?.outerHTML);
  });

  it.each(placements)('adds three disclosed links only in the intended article section after approval: %s', (route, after, before) => {
    const article = `<h2>${after}</h2><p>Befintlig utrustning.</p><h2>${before}</h2>`;
    const html = insertBlogSponsoredOffer(route, article, approvedFixture);
    const doc = parse(html);
    const offer = doc.querySelector('[data-cta="sponsored-watering"]');
    const links = offer?.querySelectorAll('[data-cta="din-tradgard-products"] a');
    expect(links).toHaveLength(3);
    for (const link of links || []) {
      expect(link.getAttribute('rel')).toBe('sponsored noopener noreferrer');
      expect(link.getAttribute('target')).toBe('_blank');
      expect(new URL(link.getAttribute('href')!).searchParams.get('c')).toBe('3467735');
    }
    expect(offer?.textContent).toContain('Annons för Din Trädgård');
    expect(html.indexOf('data-cta="din-tradgard-products"')).toBeLessThan(html.indexOf(`<h2>${before}</h2>`));
    expect(insertBlogSponsoredOffer(route, html, approvedFixture)).toBe(html);
    expect(insertBlogSponsoredOffer(route, '<h2>Ändrad rubrik</h2>', approvedFixture)).not.toContain('data-cta=');
  });

  it('renders the same May product markup in the browser card and prerender, and keeps other months empty', () => {
    const route = DIN_TRADGARD_MAJ_ANNONS.route;
    const products = renderDinTradgardProductLinks(route, approvedFixture);
    const browser = renderToStaticMarkup(
      <AnnonsCta {...DIN_TRADGARD_MAJ_ANNONS}>
        <div dangerouslySetInnerHTML={{ __html: products }} />
      </AnnonsCta>,
    );
    const prerender = annonsCtaMarkup(route, approvedFixture);
    const selector = '[data-cta="din-tradgard-products"]';
    expect(parse(browser).querySelector(selector)?.outerHTML).toBe(parse(prerender).querySelector(selector)?.outerHTML);
    expect(parse(prerender).querySelectorAll(`${selector} a`)).toHaveLength(3);
    expect(renderDinTradgardProductLinks(route)).toBe('');
    expect(annonsCtaMarkup(route)).not.toContain('data-cta="din-tradgard-products"');
    expect(renderDinTradgardProductLinks('/odlingskalender/april', approvedFixture)).toBe('');
    expect(annonsCtaMarkup('/odlingskalender/april', approvedFixture)).toBe('');
  });
});
