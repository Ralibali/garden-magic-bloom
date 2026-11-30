import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { MONTH_SLUGS, escapeHtml } from './prerender-lib.mjs';
import { sharedPostQuery } from '../src/lib/sharedPostQuery.mjs';

const config = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url)));
const ORIGIN = 'https://odlingsdagboken.com';

export function sharedPostHead(destinations) {
  const routes = JSON.stringify(destinations).replaceAll('<', '\\u003c');
  return `<script id="od-shared-post">
if (location.search && /^\\/blogg(?:\\/tagg\\/[^/]+)?\\/?$/.test(location.pathname)) {
  const routes = ${routes};
  const target = (${sharedPostQuery.toString()})(location.search, slug =>
    Object.prototype.hasOwnProperty.call(routes, slug) ? routes[slug] : '/blogg/' + encodeURIComponent(slug));
  if (target) {
    const next = new URL(target, location.origin);
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) canonical.href = ${JSON.stringify(ORIGIN)} + next.pathname;
    next.hash = location.hash;
    location.replace(next.href);
  }
}
</script>`;
}

export async function writeLegacyRoutes(dist, guide, season) {
  const paths = new Map(config.redirects.filter(rule => !rule.source.includes(':')).map(rule => [rule.source, rule.destination]));
  for (const slug of MONTH_SLUGS) paths.set(`/manad/${slug}`, `/odlingskalender/${slug}`);
  for (const crop of guide.GUIDE_CROPS) paths.set(`/satider/${crop.slug}`, `/sakalender/${crop.slug}`);

  // A plain static host can still deliver the canonical and an immediate move without JavaScript.
  for (const [slug, target] of Object.entries(season.BLOG_DESTINATIONS)) {
    if (paths.get('/blogg/' + slug) !== target) throw new Error('Missing permanent blog redirect: ' + slug);
  }
  const rules = config.redirects.map(({ source, destination }) => `${source} ${destination} 301`);
  await writeFile(join(dist, '_redirects'), rules.join('\n') + '\n');
  for (const [path, target] of paths) {
    const file = join(dist, path.slice(1), 'index.html');
    await mkdir(dirname(file), { recursive: true });
    const href = escapeHtml(target);
    const canonical = new URL(target, ORIGIN);
    canonical.hash = '';
    const html = `<!doctype html><html lang="sv"><head><meta charset="utf-8"><link rel="canonical" href="${escapeHtml(canonical.href)}"><title>Sidan har flyttat</title><script>const target=new URL(${JSON.stringify(target)},location.origin);target.search=location.search;if(location.hash)target.hash=location.hash;location.replace(target.href)</script><meta http-equiv="refresh" content="0;url=${href}"></head><body><a href="${href}">Öppna sidan på den nya adressen</a></body></html>`;
    await writeFile(file, html);
  }
}
