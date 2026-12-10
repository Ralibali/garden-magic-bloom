import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { resolveLovableHostFile } from './lovable-host.mjs';

const ORIGIN = 'https://odlingsdagboken.com';
const routing = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
const decodeXml = value => value.replace(/&(amp|quot|apos|lt|gt);/g, (_, entity) =>
  ({ amp: '&', quot: '"', apos: "'", lt: '<', gt: '>' })[entity]);

function attributes(tag) {
  return Object.fromEntries([...tag.matchAll(/([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)]
    .map(([, key, double, single]) => [key.toLowerCase(), decodeXml(double ?? single)]));
}

// Matches the literal paths and named parameters used in vercel.json.
function matchesRoute(path, source) {
  const pattern = source.split('/').map(segment => segment.startsWith(':')
    ? (segment.endsWith('*') ? '.*' : '[^/]+')
    : segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('/');
  return new RegExp(`^${pattern}/?$`).test(path);
}

/** Check the final files, after legacy routes have had the chance to overwrite HTML. */
export async function assertSitemapIndexable(dist, config = routing) {
  dist = resolve(dist);
  const sitemap = await readFile(join(dist, 'sitemap.xml'), 'utf8');
  const urls = [...sitemap.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map(([, loc]) => decodeXml(loc));
  if (!urls.length) throw new Error('[sitemap] No public URLs were generated');
  const seen = new Set();
  for (const loc of urls) {
    const fail = reason => { throw new Error(`[sitemap] ${loc}: ${reason}`); };
    const url = new URL(loc);
    if (url.origin !== ORIGIN || url.search || url.hash) fail('must be a canonical URL on ' + ORIGIN);
    if (seen.has(url.href)) fail('duplicate URL');
    seen.add(url.href);
    if ((config.redirects || []).some(rule => matchesRoute(url.pathname, rule.source))) fail('is a configured redirect source');
    const robotHeaders = (config.headers || []).filter(rule => matchesRoute(url.pathname, rule.source))
      .flatMap(rule => rule.headers).filter(header => header.key.toLowerCase() === 'x-robots-tag');
    if (robotHeaders.some(header => /\b(noindex|none)\b/i.test(header.value))) fail('has a noindex HTTP header');
    const resolved = resolveLovableHostFile(dist, url.pathname);
    if (!resolved.file || resolved.fallback) fail('has no own HTML file');
    const html = await readFile(resolved.file, 'utf8');
    const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map(([tag]) => attributes(tag));
    if (metas.some(meta => /^(robots|googlebot)$/i.test(meta.name || '') && /\b(noindex|none)\b/i.test(meta.content || ''))) fail('has a noindex meta tag');
    if (metas.some(meta => /^refresh$/i.test(meta['http-equiv'] || ''))) fail('has a meta refresh redirect');
    const canonicals = [...html.matchAll(/<link\b[^>]*>/gi)].map(([tag]) => attributes(tag))
      .filter(link => /^canonical$/i.test(link.rel || ''));
    if (canonicals.length !== 1 || !canonicals[0].href || new URL(canonicals[0].href, url.href).href !== url.href) fail('must have exactly one self-referencing canonical');
  }
  return urls.length;
}
