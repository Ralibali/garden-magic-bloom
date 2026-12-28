import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { wrapTablesForMobile } from '../src/lib/articleTables.mjs';
import { DIN_TRADGARD_TRACKING_LINK } from '../src/lib/blogSponsoredOffer.mjs';
import { prepareBlogArticleHtml } from '../src/lib/blogGuideLinks.mjs';
import { renderDinTradgardProductLinks } from '../src/lib/dinTradgardProducts.mjs';
import { renderBlogContent } from './blog-content.mjs';

/**
 * Shared prerender helpers. Used by scripts/prerender.mjs and unit tests.
 */

const manadFallbackMonths = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'manad-fallback-months.json'), 'utf8'),
);

export const ORIGIN = 'https://odlingsdagboken.com';
export const DEFAULT_OG_IMAGE = `${ORIGIN}/og-image.png`;

/** Same public project as vite.config.ts `define` — Node prerender cannot see Vite replacements. */
export const DEFAULT_SUPABASE_URL = 'https://ysonnvbkrwajacvdkqut.supabase.co';
export const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inlzb25udmJrcndhamFjdmRrcXV0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI4Mzg5MjEsImV4cCI6MjA4ODQxNDkyMX0.noi4GzE33SVpbFvdwOmGiNpaq6KfY3IcRSJYwJwQ0Ww';

export const HOMEPAGE_TITLE = 'Odlingsdagboken – digital odlingsdagbok & såkalender';
export const HOMEPAGE_H1 = 'Din odling, från första fröet till nästa säsong.';
export const HOMEPAGE_CANONICAL = `${ORIGIN}/`;

export const REQUIRED_FIRST_BYTE_PAGES = [
  {
    route: '/funktioner',
    title: 'Funktioner i Odlingsdagboken – dagbok, såkalender och skördelogg',
    heading: 'Funktioner som gör odlingen lättare att minnas',
    description: 'Se hur odlingsdagbok, såkalender, skördelogg och Gro hänger ihop. Byggd för pallkrage, växthus, balkong och friland i Sverige.',
    body: 'Planera sådden, följ plantorna i bilder och spara det du vill göra igen nästa säsong. I fotodagboken kan du jämföra två egna foton sida vid sida. I översikten kan du välja år och bädd för att läsa och skriva säsongens lärdomar.',
  },
  {
    route: '/hur-det-fungerar',
    title: 'Hur Odlingsdagboken fungerar – från zon till säsongslärdom',
    heading: 'Så fungerar Odlingsdagboken i praktiken',
    description: 'Välj zon, få en plan för sådd och utplantering, logga vad som händer och lär av din egen trädgård till nästa år.',
    body: 'Det är inte en kurs och inte en nyhetsfeed. Du sätter en zon, får en rimlig tidsplan och antecknar det som händer i bädden. Tre steg: berätta var du odlar, få en plan du kan ändra, logga det som faktiskt hände.',
  },
];

/** Always publish one canonical page for each month, even if the CMS row is missing. */
export const MONTH_SLUGS = manadFallbackMonths.map((month) => month.slug);

export function supabaseConfig() {
  return {
    url: process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL,
    key: process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY,
  };
}

export const escapeHtml = (value = '') => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('<', '&lt;')
  .replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;')
  .replaceAll("'", '&#39;');

export const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const stripHtml = (value = '') => String(value)
  .replace(/<script[\s\S]*?<\/script>/gi, ' ')
  .replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

export const truncate = (value, max = 160) => {
  const clean = stripHtml(value);
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
};

export function calendarMonthFirstByte(month, pathPrefix = '/odlingskalender') {
  const slug = String(month.slug || '').toLowerCase();
  const name = String(month.month_name || slug).toLowerCase();
  return {
    route: `${pathPrefix}/${slug}`,
    title: `Vad ska man så i ${name}? Odlingskalender för zon 1–8`,
    heading: `Odlingskalender för ${name}`,
    description: truncate(month.intro || `Vad du kan så, plantera och skörda i ${name}.`),
    body: month.intro,
    type: 'article',
    publishedTime: month.created_at,
    modifiedTime: month.updated_at || month.created_at,
  };
}

export const REQUIRED_MANAD_FIRST_BYTE_PAGES = manadFallbackMonths.map((month) =>
  calendarMonthFirstByte(month),
);

export function allGuardedFirstBytePages() {
  return [...REQUIRED_FIRST_BYTE_PAGES, ...REQUIRED_MANAD_FIRST_BYTE_PAGES];
}

export const decodeEntities = (value = '') => String(value)
  .replaceAll('&amp;', '&')
  .replaceAll('&lt;', '<')
  .replaceAll('&gt;', '>')
  .replaceAll('&quot;', '"')
  .replaceAll('&#39;', "'");

export function canonicalFor(route) {
  return `${ORIGIN}${route === '/' ? '/' : route}`;
}

export function firstByteSignals(html) {
  const title = decodeEntities((html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
  const canonical = decodeEntities((html.match(/<link\s+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i) || [])[1] || '').trim();
  const h1 = decodeEntities(stripHtml((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || '')).trim();
  return { title, canonical, h1 };
}

export function assertUniqueFirstByte(html, page) {
  const signals = firstByteSignals(html);
  const expectedCanonical = canonicalFor(page.route);
  const failures = [];
  if (signals.title === HOMEPAGE_TITLE) failures.push(`title collapsed to homepage (${signals.title})`);
  if (signals.h1 === HOMEPAGE_H1) failures.push(`H1 collapsed to homepage (${signals.h1})`);
  if (signals.canonical === HOMEPAGE_CANONICAL) failures.push(`canonical collapsed to homepage (${signals.canonical})`);
  if (page.title && signals.title !== page.title) failures.push(`title mismatch: got "${signals.title}" expected "${page.title}"`);
  if (page.heading && signals.h1 !== page.heading) failures.push(`H1 mismatch: got "${signals.h1}" expected "${page.heading}"`);
  if (signals.canonical !== expectedCanonical) failures.push(`canonical mismatch: got "${signals.canonical}" expected "${expectedCanonical}"`);
  if (failures.length) {
    throw new Error(`[prerender] ${page.route} first-byte invalid: ${failures.join('; ')}`);
  }
  return signals;
}

export function mergeRequiredPages(pages = []) {
  const byRoute = new Map(pages.map((page) => [page.route, page]));
  for (const required of allGuardedFirstBytePages()) {
    if (!byRoute.has(required.route)) byRoute.set(required.route, required);
  }
  return [...byRoute.values()];
}

function replaceTitle(html, title) {
  return html.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${escapeHtml(title)}</title>`);
}

function replaceMetaName(html, name, content) {
  const tag = `<meta name="${name}" content="${escapeHtml(content)}" data-rh="true" />`;
  const regex = new RegExp(`<meta\\s+name=["']${escapeRegExp(name)}["'][^>]*>`, 'i');
  return regex.test(html) ? html.replace(regex, () => tag) : html.replace('</head>', () => `  ${tag}\n  </head>`);
}

function replaceMetaProperty(html, property, content) {
  const tag = `<meta property="${property}" content="${escapeHtml(content)}" data-rh="true" />`;
  const regex = new RegExp(`<meta\\s+property=["']${escapeRegExp(property)}["'][^>]*>`, 'i');
  return regex.test(html) ? html.replace(regex, () => tag) : html.replace('</head>', () => `  ${tag}\n  </head>`);
}

function replaceCanonical(html, canonical) {
  const tag = `<link rel="canonical" data-rh="true" href="${escapeHtml(canonical)}" />`;
  return html.replace(/<link\s+rel=["']canonical["'][^>]*>/i, () => tag);
}

function replaceAlternate(html, hreflang, href) {
  const tag = `<link rel="alternate" hreflang="${hreflang}" href="${escapeHtml(href)}" data-rh="true" />`;
  const regex = new RegExp(`<link\\s+rel=["']alternate["'][^>]*hreflang=["']${escapeRegExp(hreflang)}["'][^>]*>`, 'i');
  return regex.test(html) ? html.replace(regex, () => tag) : html.replace('</head>', () => `  ${tag}\n  </head>`);
}

function injectJsonLd(html, schema) {
  if (!schema) return html;
  const payload = JSON.stringify({ '@context': 'https://schema.org', ...(Array.isArray(schema) ? { '@graph': schema } : schema) }).replace(/</g, '\\u003c');
  const script = `<script id="prerender-page-schema" data-rh="true" type="application/ld+json">${payload}</script>`;
  const cleaned = html.replace(/\s*<script id="prerender-page-schema"[\s\S]*?<\/script>/i, '');
  return cleaned.replace('</head>', () => `  ${script}\n  </head>`);
}

export function plantAddCtaMarkup(crop) {
  const name = String(crop || '').trim();
  if (!name) return '';
  const href = `/login?mode=register&source=vaxt&return=${encodeURIComponent('/app/sowings')}&crop=${encodeURIComponent(name)}`;
  return `<aside aria-label="Lägg till ${escapeHtml(name)} i din odling" data-cta="add-plant"><h2>Lägg till ${escapeHtml(name)} i min odling</h2><p>Prefyll såloggen med ${escapeHtml(name.toLowerCase())} så du kan välja bädd, sådatum och sort.</p><p><a href="${escapeHtml(href)}">Lägg till ${escapeHtml(name)} i min odling</a></p></aside>`;
}

/** Addrevenue Din trädgård — /odlingskalender/maj only. Copy is verbatim READY 2026-09-02. */
export const DIN_TRADGARD_MAJ_ANNONS = {
  route: '/odlingskalender/maj',
  href: DIN_TRADGARD_TRACKING_LINK,
  disclosure: 'Annons',
  disclosureLine: 'Affiliatelänkar till Din trädgård.',
  linkText: 'Nät, stöd och redskap i maj',
  floor: 'Annons. Länkarna går till Din trädgård och är affiliatelänkar. Odlingsdagboken kan få ersättning om du gör ett köp — utan extra kostnad för dig.',
  rel: 'sponsored noopener noreferrer',
};

export function annonsCtaMarkup(route, activation) {
  if (route !== DIN_TRADGARD_MAJ_ANNONS.route) return '';
  const { href, disclosure, disclosureLine, linkText, floor, rel } = DIN_TRADGARD_MAJ_ANNONS;
  return `<aside aria-label="${escapeHtml(disclosure)}" data-cta="annons"><p>${escapeHtml(disclosure)}</p><p>${escapeHtml(disclosureLine)}</p><p><a href="${escapeHtml(href)}" target="_blank" rel="${escapeHtml(rel)}">${escapeHtml(linkText)}</a></p>${renderDinTradgardProductLinks(route, activation)}<p>${escapeHtml(floor)}</p></aside>`;
}

export function fallbackMarkup(page) {
  if (page.rootHtml) return `<div id="root">${page.rootHtml}</div>`;
  const body = truncate(page.body || page.description, 900);
  // contentHtml är färdig, escapad markup från en generator (t.ex. såtidssidorna).
  const articleBody = typeof page.contentHtml === 'string' && page.contentHtml
    ? page.contentHtml
    : typeof page.articleContent === 'string' && page.articleContent.trim()
      ? renderBlogContent(page.articleContent)
      : `<p>${escapeHtml(body)}</p>`;
  const image = page.figureHtml ?? (page.image ? `<img src="${escapeHtml(page.image)}" alt="${escapeHtml(page.imageAlt || page.heading || page.title)}" style="display:block;width:100%;max-width:760px;aspect-ratio:16/9;object-fit:cover;border-radius:18px;margin:24px 0" />` : '');
  const published = page.publishedTime ? `<p><small>Publicerad ${escapeHtml(page.publishedTime.slice(0, 10))}</small></p>` : '';
  const plantCta = page.plantName ? plantAddCtaMarkup(page.plantName) : '';
  const afterContent = typeof page.afterContentHtml === 'string' ? page.afterContentHtml : '';
  const annonsCta = annonsCtaMarkup(page.route);
  return `<div id="root"><main id="main-content" class="first-paint" style="max-width:900px;margin:24px auto;padding:24px;font-family:system-ui,-apple-system,sans-serif;line-height:1.65;color:#173226"><nav aria-label="Huvudnavigation" style="display:flex;gap:16px;flex-wrap:wrap;margin-bottom:36px"><a href="/">Odlingsdagboken</a><a href="/funktioner">Funktioner</a><a href="/hur-det-fungerar">Hur det fungerar</a><a href="/sakalender">Såkalender</a><a href="/odlingszon">Odlingszoner</a><a href="/vaxter">Växter</a><a href="/blogg">Blogg</a></nav><article><h1>${escapeHtml(page.heading || page.title)}</h1>${published}${image}${wrapTablesForMobile(prepareBlogArticleHtml(page.route, articleBody))}${afterContent}${annonsCta}${page.route === '/blogg/vattningsvakt-checklista-tradgard' ? '<p>AI-assisterad originalguide, skriven med ChatGPT. Arbetsmallen är ett redaktionellt förslag.</p>' : ''}${plantCta}</article><p style="margin-top:32px"><a href="/login?mode=register">Skapa gratis konto</a></p></main></div>`;
}

export function pageSchema(page) {
  if (page.schema) return page.schema;
  const canonical = canonicalFor(page.route);
  const schemaType = page.schemaType || (page.type === 'article' ? 'Article' : 'WebPage');
  const result = {
    '@type': schemaType,
    '@id': `${canonical}#page`,
    url: canonical,
    name: page.heading || page.title,
    description: page.description,
    inLanguage: 'sv-SE',
    isPartOf: { '@id': `${ORIGIN}/#website` },
  };
  if (page.type === 'article') {
    result.headline = page.heading || page.title;
    result.mainEntityOfPage = { '@type': 'WebPage', '@id': canonical };
    result.author = { '@id': `${ORIGIN}/#organization` };
    result.publisher = { '@id': `${ORIGIN}/#organization` };
    if (page.publishedTime) result.datePublished = page.publishedTime;
    if (page.modifiedTime) result.dateModified = page.modifiedTime;
    if (page.image) result.image = page.image;
  }
  return result;
}

export function renderPage(template, page) {
  const canonical = canonicalFor(page.route);
  const image = new URL(page.image || DEFAULT_OG_IMAGE, ORIGIN).href;
  let html = template;
  html = replaceTitle(html, page.title);
  html = replaceMetaName(html, 'description', page.description);
  html = replaceMetaName(html, 'robots', page.noindex === 'follow' ? 'noindex, follow' : page.noindex ? 'noindex, nofollow, noarchive' : 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1');
  html = replaceCanonical(html, canonical);
  html = replaceAlternate(html, 'sv-SE', canonical);
  html = replaceAlternate(html, 'x-default', canonical);
  html = replaceMetaProperty(html, 'og:title', page.title);
  html = replaceMetaProperty(html, 'og:description', page.description);
  html = replaceMetaProperty(html, 'og:url', canonical);
  html = replaceMetaProperty(html, 'og:type', page.type || 'website');
  html = replaceMetaProperty(html, 'og:image', image);
  html = replaceMetaProperty(html, 'og:image:alt', page.imageAlt || page.heading || page.title);
  html = replaceMetaProperty(html, 'og:image:width', '1200');
  html = replaceMetaProperty(html, 'og:image:height', '630');
  html = replaceMetaName(html, 'twitter:card', 'summary_large_image');
  html = replaceMetaName(html, 'twitter:title', page.title);
  html = replaceMetaName(html, 'twitter:description', page.description);
  html = replaceMetaName(html, 'twitter:image', image);
  html = replaceMetaName(html, 'twitter:image:alt', page.imageAlt || page.heading || page.title);
  if (page.publishedTime) html = replaceMetaProperty(html, 'article:published_time', page.publishedTime);
  if (page.modifiedTime) html = replaceMetaProperty(html, 'article:modified_time', page.modifiedTime);
  html = injectJsonLd(html, pageSchema(page));
  html = html.replace('<div id="root"></div>', () => fallbackMarkup(page));
  html = injectPrerenderBoot(html, page);
  return html;
}

export function prerenderBootPayload(page) {
  const route = page.route || '/';
  const slug = route.startsWith('/vaxter/') && route !== '/vaxter' ? route.slice('/vaxter/'.length) : null;
  return {
    route,
    heading: page.heading || page.title || '',
    plantName: page.plantName || null,
    ...(page.articleSeed ? { article: page.articleSeed } : {}),
    ...(page.postsSeed ? { posts: page.postsSeed } : {}),
    slug,
  };
}

export function injectPrerenderBoot(html, page) {
  const payload = JSON.stringify(prerenderBootPayload(page)).replace(/</g, '\\u003c');
  const script = `<script id="od-prerender-boot">window.__OD_PRERENDER__=${payload}</script>`;
  const cleaned = html.replace(/\s*<script id="od-prerender-boot">[\s\S]*?<\/script>/i, '');
  if (/<\/body>/i.test(cleaned)) return cleaned.replace(/<\/body>/i, () => `  ${script}\n  </body>`);
  return `${cleaned}\n${script}\n`;
}

export function extractIndexAsset(html) {
  const match = String(html).match(/\/assets\/index-[^"' ]+\.js/);
  return match ? match[0] : null;
}
