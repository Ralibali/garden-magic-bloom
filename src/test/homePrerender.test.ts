// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { renderPublicHome, renderPublicPricing } from '../../scripts/home-page.mjs';
import { renderPage } from '../../scripts/prerender-lib.mjs';
import { freeFeatures, plusFeatures, pricingFaq, PRICING_META } from '@/lib/publicPricing';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

describe('public home before JavaScript', () => {
  it('includes the same navigation, FAQ and real account entry points as the browser', async () => {
    const home = await renderPublicHome();
    expect(home.rootHtml.match(/<h1(?:\s|>)/g)).toHaveLength(1);
    expect(home.rootHtml.match(/<main(?:\s|>)/g)).toHaveLength(1);
    expect(home.rootHtml).toContain('/images/juice/garden-community.webp');
    for (const href of ['/sakalender','/blogg','/login?mode=register','/priser','/hur-det-fungerar','/blogg/pallkrage-storlek-guide']) {
      expect(home.rootHtml).toContain('href="' + href + '"');
    }
    const faq = home.schema.find((item: { '@type': string }) => item['@type'] === 'FAQPage');
    for (const {name} of faq.mainEntity) expect(home.rootHtml).toContain(name);
  });
});

describe('public pricing before JavaScript', () => {
  it('serves the real plans, trial and matching FAQ instead of a short placeholder', async () => {
    const pricing = await renderPublicPricing();
    const html = renderPage(readFileSync('index.html', 'utf8'), pricing);
    const document = new JSDOM(html).window.document;
    expect(document.querySelectorAll('h1')).toHaveLength(1);
    expect(document.querySelector('h1')?.textContent).toBe(PRICING_META.heading);
    expect(document.querySelectorAll('main')).toHaveLength(1);
    expect(document.querySelectorAll('link[rel="canonical"]')).toHaveLength(1);
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe('https://odlingsdagboken.com/priser');
    const content = document.querySelector('main')?.textContent ?? '';
    for (const term of ['0 kr', '99 kr', '/ år', '14 dagar', 'Inget betalkort', ...freeFeatures, ...plusFeatures]) {
      expect(content).toContain(term);
    }
    for (const { q, a } of pricingFaq) {
      expect(content).toContain(q);
      expect(content).toContain(a);
    }
    const schemas = [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap((script) => {
      const schema = JSON.parse(script.textContent!);
      return schema['@graph'] ?? [schema];
    });
    const faq = schemas.filter((item) => item['@type'] === 'FAQPage');
    expect(faq).toHaveLength(1);
    expect(faq[0].mainEntity.map((question: { name: string; acceptedAnswer: { text: string } }) => ({ q: question.name, a: question.acceptedAnswer.text }))).toEqual(pricingFaq);
    expect(document.querySelector('a[href="/login?mode=register"]')).not.toBeNull();
  });
});
