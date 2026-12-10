// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertSitemapIndexable } from '../../scripts/assert-sitemap.mjs';
import { renderSitemap } from '../../scripts/sitemap.mjs';

const origin = 'https://odlingsdagboken.com';
const dirs: string[] = [];
afterEach(async () => { await Promise.all(dirs.splice(0).map(dir => rm(dir, { recursive: true, force: true }))); });

function page(path: string, extra = '') {
  return `<html><head><link href="${origin}${path}" rel="canonical"><meta content="index, follow" name="robots">${extra}</head><body><h1>Guide</h1></body></html>`;
}

async function fixture(routes = ['/blogg/odla-tomat']) {
  const dist = await mkdtemp(join(tmpdir(), 'sitemap-publish-'));
  dirs.push(dist);
  await writeFile(join(dist, 'sitemap.xml'), renderSitemap(routes.map(route => ({ route }))));
  await writeFile(join(dist, 'index.html'), page('/'));
  for (const route of routes) {
    const dir = join(dist, route.slice(1));
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'index.html'), page(route));
  }
  return dist;
}

describe('the final sitemap and published HTML', () => {
  it('accepts indexable canonical destinations and ignores noindex pages outside the sitemap', async () => {
    const dist = await fixture(['/odlingskalender/mars', '/sakalender/tomat', '/vaxter/gurka']);
    await mkdir(join(dist, 'login'));
    await writeFile(join(dist, 'login/index.html'), page('/login', '<meta name="robots" content="noindex">'));
    await expect(assertSitemapIndexable(dist)).resolves.toBe(3);
  });

  it('rejects both fixed and parameterized redirect sources in the sitemap', async () => {
    for (const route of ['/blogg/odla-gurka', '/manad/mars', '/guider/ny-guide']) {
      const dist = await fixture([route]);
      await expect(assertSitemapIndexable(dist)).rejects.toThrow('configured redirect source');
    }
  });

  it('rejects a page replaced by a static-host redirect after sitemap generation', async () => {
    const dist = await fixture();
    await writeFile(join(dist, 'blogg/odla-tomat/index.html'), page('/blogg/odla-tomat', '<meta content="0;url=/vaxter/tomat" http-equiv="Refresh">'));
    await expect(assertSitemapIndexable(dist)).rejects.toThrow('meta refresh redirect');
  });

  it.each(['robots', 'googlebot'])('rejects noindex in a final %s meta tag', async name => {
    const dist = await fixture();
    await writeFile(join(dist, 'blogg/odla-tomat/index.html'), page('/blogg/odla-tomat', `<meta content='noindex, follow' name='${name}'>`));
    await expect(assertSitemapIndexable(dist)).rejects.toThrow('noindex meta tag');
  });

  it('rejects an HTTP noindex header even when the HTML is indexable', async () => {
    const dist = await fixture();
    await expect(assertSitemapIndexable(dist, { headers: [{ source: '/blogg/:slug', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] }] })).rejects.toThrow('noindex HTTP header');
  });

  it('rejects a missing page that the static host would replace with the homepage', async () => {
    const dist = await fixture();
    await rm(join(dist, 'blogg/odla-tomat/index.html'));
    await expect(assertSitemapIndexable(dist)).rejects.toThrow('no own HTML');
  });

  it('rejects a different canonical target and conflicting canonical tags', async () => {
    const dist = await fixture();
    await writeFile(join(dist, 'blogg/odla-tomat/index.html'), page('/'));
    await expect(assertSitemapIndexable(dist)).rejects.toThrow('self-referencing canonical');
    await writeFile(join(dist, 'blogg/odla-tomat/index.html'), page('/blogg/odla-tomat', '<link rel="canonical" href="https://odlingsdagboken.com/">'));
    await expect(assertSitemapIndexable(dist)).rejects.toThrow('self-referencing canonical');
  });

  it('resolves a valid relative canonical against the current page URL', async () => {
    const dist = await fixture();
    await writeFile(join(dist, 'blogg/odla-tomat/index.html'), page('/blogg/odla-tomat').replace(`${origin}/blogg/odla-tomat`, 'odla-tomat'));
    await expect(assertSitemapIndexable(dist)).resolves.toBe(1);
  });

  it('rejects a relative canonical that only looks correct when resolved against the origin', async () => {
    const dist = await fixture();
    await writeFile(join(dist, 'blogg/odla-tomat/index.html'), page('/blogg/odla-tomat').replace(`${origin}/blogg/odla-tomat`, 'blogg/odla-tomat'));
    await expect(assertSitemapIndexable(dist)).rejects.toThrow('self-referencing canonical');
  });

  it('rejects foreign, duplicate and query URLs even if introduced after rendering', async () => {
    const dist = await fixture();
    for (const locs of [[origin + '/blogg/odla-tomat', origin + '/blogg/odla-tomat'], ['https://example.com/'], [origin + '/blogg?post=odla-tomat']]) {
      await writeFile(join(dist, 'sitemap.xml'), `<urlset>${locs.map(loc => `<url><loc>${loc}</loc></url>`).join('')}</urlset>`);
      await expect(assertSitemapIndexable(dist)).rejects.toThrow(/duplicate URL|canonical URL/);
    }
  });
});
