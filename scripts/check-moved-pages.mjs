// Checks how a host answers the old addresses that the build moves.
//
// The build writes a "Sidan har flyttat" page for every old address (see
// writeLegacyRoutes in scripts/public-redirects.mjs). This script reads those
// pages from dist and asks the host for each old address without following
// redirects.
//
//   node scripts/check-moved-pages.mjs [--base=https://odlingsdagboken.com] [--dist=dist] [--expect=any|server]
//
// --expect=any (default) accepts a permanent server redirect (301 or 308) or the
// moved page itself (status 200, canonical to the new address, refresh after 0 s).
// --expect=server accepts only 301 or 308 to the new address. Use it to verify a
// server redirect before anyone removes the moved pages.
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).map(arg => arg.replace(/^--/, '').split('=')));
const base = (args.base ?? 'https://odlingsdagboken.com').replace(/\/$/, '');
const dist = args.dist ?? 'dist';
const expect = args.expect ?? 'any';
if (!['any', 'server'].includes(expect)) throw new Error('--expect must be any or server');

const canonicalOf = html => html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
const isMovedPage = html => html.includes('<title>Sidan har flyttat</title>');

async function movedPages(dir) {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...await movedPages(path));
    else if (entry.name === 'index.html') {
      const html = await readFile(path, 'utf8');
      if (!isMovedPage(html)) continue;
      const from = '/' + relative(dist, dir).split(sep).join('/');
      found.push({ from, to: new URL(canonicalOf(html)).pathname });
    }
  }
  return found;
}

const pages = (await movedPages(dist)).sort((a, b) => a.from.localeCompare(b.from));
if (pages.length === 0) throw new Error(`No moved pages in ${dist}. Run npm run build first.`);

const results = [];
for (const { from, to } of pages) {
  const response = await fetch(base + from, { redirect: 'manual', headers: { 'user-agent': 'odlingsdagboken-moved-pages-check' } });
  const location = response.headers.get('location');
  let kind = 'wrong';
  if ([301, 308].includes(response.status) && location && new URL(location, base + from).pathname === to) kind = 'server';
  else if (response.status === 200) {
    const html = await response.text();
    const refresh = html.match(/<meta http-equiv="refresh" content="0;\s*url=([^"]+)"/i)?.[1];
    if (isMovedPage(html) && canonicalOf(html) && new URL(canonicalOf(html)).pathname === to && refresh && new URL(refresh, base).pathname === to) kind = 'page';
  }
  results.push({ from, to, status: response.status, location, kind });
}

const failed = results.filter(r => r.kind === 'wrong' || (expect === 'server' && r.kind !== 'server'));
const count = kind => results.filter(r => r.kind === kind).length;
console.log(`${results.length} old addresses on ${base}: ${count('server')} server redirect (301/308), ${count('page')} moved page, ${count('wrong')} wrong.`);
for (const r of failed) console.log(`FAIL ${r.from} → ${r.to}: status ${r.status}${r.location ? ' location ' + r.location : ''} (${r.kind})`);
process.exitCode = failed.length ? 1 : 0;
