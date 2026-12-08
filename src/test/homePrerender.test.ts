// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { renderPublicHome } from '../../scripts/home-page.mjs';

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
