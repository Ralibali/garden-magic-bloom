#!/usr/bin/env node
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderPublicHome, renderPublicPricing } from './home-page.mjs';
import { withPublicIndexes } from './public-index-pages.mjs';
import { fetchPublicRows } from './public-content-fetch.mjs';
import { renderBlogContent } from './blog-content.mjs';
import { CHILI_GUIDE_SLUG, CHILI_GUIDE_H1, CHILI_GUIDE_SEO_TITLE } from '../src/lib/chiliGuideTitle.mjs';
import { loadSeasonContent, monthCalendarHtml, seasonPages, yearCalendarHtml } from './season-pages.mjs';
import { sharedPostHead, writeLegacyRoutes } from './public-redirects.mjs';
import { renderSitemap } from './sitemap.mjs';
import { assertSitemapIndexable } from './assert-sitemap.mjs';
import { frostPage, loadSowingGuideLib, relatedSatiderMarkup, satiderPages, writeZoneCalendars } from './sowing-guide-pages.mjs';
import {
  REQUIRED_FIRST_BYTE_PAGES,
  allGuardedFirstBytePages,
  assertUniqueFirstByte,
  calendarMonthFirstByte,
  extractIndexAsset,
  escapeHtml,
  mergeRequiredPages,
  renderPage,
  supabaseConfig,
  truncate,
  DEFAULT_OG_IMAGE,
} from './prerender-lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function staticPagesForYear(now = new Date()) {
  const currentYear = now.getFullYear();
  // Samma regel som guideSeasonYear: från november gäller nästa säsong.
  const seasonYear = now.getMonth() >= 10 ? currentYear + 1 : currentYear;
  return [
    { route: '/om-oss', title: 'Om Odlingsdagboken', description: 'Läs varför Odlingsdagboken är byggd för svenska hobbyodlare och hur tjänsten hjälper dig lära av varje säsong.', heading: 'Om Odlingsdagboken' },
    { route: '/odlingsplan', title: 'Skapa en odlingsplan för pallkrage, växthus och friland', description: 'Planera pallkrage, växthus, friland, balkong eller kolonilott och spara planen i din digitala odlingsdagbok.', heading: 'Skapa din odlingsplan' },
    { route: '/odlingsakuten', title: 'Odlingsakuten – hjälp med gula blad och växtproblem', description: 'Felsök gula blad, slokande plantor, skadedjur och svag tillväxt med råd anpassade för svenska förhållanden.', heading: 'Odlingsakuten' },
    { route: '/gro', title: 'Gro – personlig AI-coach för din odling', description: 'Fråga Gro om såtider, växtproblem, väder, växtföljd och planering utifrån din egen odlingshistorik.', heading: 'Möt odlingscoachen Gro' },
    { route: '/blogg', title: `Odlingstips & guider ${currentYear} | Odlingsdagboken`, description: 'Guider, såtider och tips för svenska hobbyodlare. Lär dig mer om växtföljd, pallkrage, växthus och klassisk grönsaksodling — anpassat för svenska förhållanden.', heading: 'Odlingskunskap för svenska trädgårdar', image: '/blog-images/spring-garden.jpg', imageAlt: 'Svensk köksträdgård – Odlingsdagbokens blogg', schemaType: 'CollectionPage' },
    { route: '/vaxter', title: 'Växtbibliotek – såtid, skötsel och skörd', description: 'Se såtid, placering, plantavstånd, skötsel och skörd för populära grönsaker, örter och blommor i Sverige.', heading: 'Växtbibliotek för svenska odlare', schemaType: 'CollectionPage' },
    { route: '/odlingskalender', title: `Odlingskalender ${seasonYear} – månad för månad i din zon`, description: 'Se vad du ska så, förodla, plantera och skörda varje månad. Anpassad efter svenska klimatzoner 1–8.', heading: `Odlingskalender ${seasonYear}`, schemaType: 'CollectionPage' },
    { route: '/install', title: 'Installera Odlingsdagboken som app', description: 'Installera Odlingsdagboken på mobil, surfplatta eller dator och öppna din odling direkt från hemskärmen.', heading: 'Installera Odlingsdagboken' },
    { route: '/terms', title: 'Villkor och integritet | Odlingsdagboken', description: 'Läs användarvillkor och information om hur Odlingsdagboken behandlar personuppgifter.', heading: 'Villkor och integritet' },
    { route: '/auth/connect', title: 'Koppla konton – Odlingsdagboken', description: 'Koppla dina konton.', heading: 'Odling + Höns', noindex: true },
    { route: '/auth/garden-invite', title: 'Inbjudan till odling – Odlingsdagboken', description: 'Granska en inbjudan.', heading: 'Dela en odling', noindex: true },
    { route: '/auth/confirm', title: 'Bekräfta din e-post – Odlingsdagboken', description: 'Bekräfta din e-postadress.', heading: 'Bekräftar din e-post', noindex: true },
    { route: '/login', title: 'Skapa gratis konto | Odlingsdagboken', description: 'Skapa ett gratis konto och börja spara såkalender, odlingsplan, skördar och anteckningar.', heading: 'Skapa konto eller logga in', noindex: true },
    { route: '/reset-password', title: 'Återställ lösenord | Odlingsdagboken', description: 'Återställ lösenordet till ditt konto i Odlingsdagboken.', heading: 'Återställ lösenord', noindex: true },
    { route: '/app', title: 'Min odlingsdagbok', description: 'Din privata odlingsdagbok.', heading: 'Min odlingsdagbok', noindex: true },
    ...REQUIRED_FIRST_BYTE_PAGES,
  ];
}

function routeOutput(dist, route) {
  const segments = route.split('/').filter(Boolean).map(decodeURIComponent);
  if (segments.some(value => /[/\\]/.test(value) || value === '..' || value === '.')) throw new Error('Invalid public path: ' + route);
  return join(dist, ...segments, 'index.html');
}

async function fetchTable(table, query) {
  return fetchPublicRows(supabaseConfig(), table, query);
}

async function loadDynamicPages(guideLib, season) {
  const { url, key } = supabaseConfig();
  if (!url || !key) {
    if (process.env.VERCEL === '1' || process.env.NETLIFY === 'true' || process.env.LOVABLE === 'true') {
      throw new Error('[prerender] Supabase-miljö saknas i produktionsbygget. Utan den levereras slug-sidor som homepage SPA-fallback.');
    }
    console.warn('[prerender] Supabase-miljö saknas; hoppar över dynamiska slug-sidor i denna build.');
    return { pages: [], published: { plants: [], zones: [] } };
  }

  try {
    const [posts, plants, months] = await Promise.all([
      fetchTable('blog_posts', {
        select: 'id,slug,title,excerpt,meta_title,meta_description,cover_image_url,published_at,updated_at,content,tags,glossary_ids,category',
        is_published: 'eq.true',
        order: 'published_at.desc,id.desc',
      }),
      fetchTable('seo_plants', {
        select: 'slug,name,latin_name,description_short,description_long,image_url,image_alt,content_html,faq,created_at,updated_at',
        published: 'eq.true',
        order: 'name.asc,slug.asc',
      }),
      fetchTable('seo_months', {
        select: 'slug,title,intro,month_name,content_html,created_at,updated_at',
        published: 'eq.true',
        order: 'month_number.asc,slug.asc',
      }),
    ]);

    const pages = [];
    const tagMap = new Map();
    const postSummaries = [];

    for (const original of posts || []) {
      if (Object.hasOwn(season.BLOG_DESTINATIONS, original.slug)) continue;
      const post = season.publicArticle(original);
      const { id, slug, title, excerpt, cover_image_url, category, tags, published_at, updated_at } = post;
      postSummaries.push({ id, slug, title, excerpt, cover_image_url, category, tags, published_at, updated_at });
      const description = truncate(post.meta_description || post.excerpt || post.content || `Läs ${post.title} hos Odlingsdagboken.`);
      pages.push({
        route: `/blogg/${post.slug}`,
        title: post.meta_title || `${post.title} | Odlingsdagboken`,
        heading: post.title,
        description,
        body: post.excerpt || post.content,
        contentHtml: (post.excerpt ? `<p>${escapeHtml(post.excerpt)}</p>` : '') + renderBlogContent(post.content) + post.appendixHtml,
        afterContentHtml: guideLib ? [
          post.slug === 'pallkrage-storlek-guide' ? `<p><a href="${guideLib.raisedBedPath.replaceAll('&', '&amp;')}">${guideLib.raisedBedLabel}</a></p>` : '',
          relatedSatiderMarkup(guideLib, `${post.title} ${(post.tags || []).join(' ')} ${post.excerpt || ''}`),
        ].join('') : '',
        type: 'article',
        image: post.cover_image_url || DEFAULT_OG_IMAGE,
        imageAlt: post.title,
        articleSeed: { ...post, author_name: 'Odlingsdagboken' },
        publishedTime: post.published_at,
        modifiedTime: post.updated_at || post.published_at,
      });
      for (const tag of Array.isArray(post.tags) ? post.tags : []) {
        if (!tag || /[/\\]/.test(tag) || tag === '.' || tag === '..') continue;
        const current = tagMap.get(tag) || [];
        current.push(post);
        tagMap.set(tag, current);
      }
    }

    for (const [tag, taggedPosts] of tagMap) {
      pages.push({
        route: `/blogg/tagg/${encodeURIComponent(tag)}`,
        title: `${tag} – guider och odlingstips | Odlingsdagboken`,
        heading: `Guider om ${tag}`,
        description: `Artiklar, guider och praktiska odlingstips om ${tag} för svenska hobbyodlare.`,
        contentHtml: '<ul>' + taggedPosts.map(post => `<li><a href="/blogg/${escapeHtml(encodeURIComponent(post.slug))}">${escapeHtml(post.title)}</a></li>`).join('') + '</ul>',
        noindex: 'follow',
        schemaType: 'CollectionPage',
      });
    }

    for (const plant of plants || []) {
      if (season.FEATURED_PLANT_SLUGS.includes(plant.slug)) continue;
      const isChiliGuide = plant.slug === CHILI_GUIDE_SLUG;
      const heading = isChiliGuide ? CHILI_GUIDE_H1 : `Odla ${plant.name} i Sverige – komplett guide`;
      pages.push({
        route: `/vaxter/${plant.slug}`,
        title: isChiliGuide ? CHILI_GUIDE_SEO_TITLE : `${heading} | Odlingsdagboken`,
        heading,
        description: truncate(plant.description_short || plant.description_long || `Så odlar du ${plant.name} i svenska förhållanden.`),
        contentHtml: renderBlogContent(plant.description_long || plant.description_short) + renderBlogContent(plant.content_html?.trim().replace(/^`{3}(?:html)?\s*|\s*`{3}$/gi, ''))
          + (Array.isArray(plant.faq) && plant.faq.length ? '<h2>Vanliga frågor</h2>' + plant.faq.map(f => `<h3>${escapeHtml(f.question)}</h3><p>${escapeHtml(f.answer)}</p>`).join('') : '')
          + (guideLib ? `<p>Planera fler grödor i <a href="/sakalender">såkalendern ${guideLib.guideSeasonYear()} för din odlingszon</a>.</p>` : ''),
        type: 'article',
        image: plant.image_url || DEFAULT_OG_IMAGE,
        imageAlt: plant.image_alt || plant.name,
        publishedTime: plant.created_at,
        modifiedTime: plant.updated_at || plant.created_at,
        plantName: plant.name,
      });
    }

    for (const month of months || []) {
      pages.push({
        ...calendarMonthFirstByte(month, '/odlingskalender'),
        contentHtml: `<p>${escapeHtml(month.intro || '')}</p>${monthCalendarHtml(season, month.slug)}${renderBlogContent(month.content_html)}<p><a href="/odlingskalender">Hela odlingskalendern</a> · <a href="/sakalender">Såkalender efter odlingszon</a></p>`,
      });
    }

    return { pages, published: { plants: plants || [], posts: postSummaries, months: months || [] } };
  } catch (error) {
    throw new Error('[prerender] Dynamisk SEO-data kunde inte hämtas; avbryter för att inte publicera ofullständiga artikelsidor och webbplatskarta.', { cause: error });
  }
}

async function loadViteShell(dist) {
  const indexPath = join(dist, 'index.html');
  const shellPath = join(dist, '_vite-shell.html');
  const current = await readFile(indexPath, 'utf8');
  if (current.includes('<div id="root"></div>')) {
    await writeFile(shellPath, current, 'utf8');
    return current;
  }
  try {
    const saved = await readFile(shellPath, 'utf8');
    if (saved.includes('<div id="root"></div>')) return saved;
  } catch {
    /* first write may have replaced #root without saving the shell */
  }
  throw new Error('[prerender] Vite-skalet saknas (tom #root). Kör vite build innan prerender, inte en andra gång mot redan skriven homepage-HTML.');
}

export async function prerenderDist(dist = join(root, 'dist')) {
  const template = await loadViteShell(dist);
  const [guideLib, season, home, pricing] = await Promise.all([loadSowingGuideLib(), loadSeasonContent(), renderPublicHome(), renderPublicPricing()]);
  const oldShareLinks = sharedPostHead(season.BLOG_DESTINATIONS);

  async function writePage(page) {
    const output = routeOutput(dist, page.route);
    const pageHtml = renderPage(template, page);
    // Unknown archived tags can also arrive via the production host's homepage fallback.
    const handlesSharedPost = page.route === '/' || page.route === '/blogg' || page.route.startsWith('/blogg/tagg/');
    const html = handlesSharedPost ? pageHtml.replace('</head>', () => oldShareLinks + '</head>') : pageHtml;
    if (page.route !== '/') assertUniqueFirstByte(html, page);
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, html, 'utf8');
    return output;
  }

  const { pages: cmsPages, published } = await loadDynamicPages(guideLib, season);
  const staticPages = withPublicIndexes([{ route: '/', ...home }, pricing, ...staticPagesForYear()], published);
  const plantIndex = staticPages.find(page => page.route === '/vaxter');
  const calendarIndex = staticPages.find(page => page.route === '/odlingskalender');
  calendarIndex.contentHtml += yearCalendarHtml(season);
  const plantNames = new Map([...published.plants, ...season.growingGuides].map(p => [p.slug, p.name]));
  plantIndex.contentHtml = `<p>${escapeHtml(plantIndex.description)}</p><ul>${Array.from(plantNames, ([slug, name]) => `<li><a href="/vaxter/${escapeHtml(encodeURIComponent(slug))}">${escapeHtml(name)}</a></li>`).join('')}</ul>`;
  // Såtids- och frostsidorna kräver ingen databas – bara såmatrisen – men länkar till publicerade CMS-sidor.
  const dynamicPages = [...cmsPages, ...seasonPages(season), ...(await satiderPages(published, new Date(), guideLib)), frostPage(guideLib)];
  const allPages = mergeRequiredPages([...staticPages, ...dynamicPages]);
  for (const page of allPages) await writePage(page);
  await writeLegacyRoutes(dist, guideLib, season);
  await writeFile(join(dist, 'sitemap.xml'), renderSitemap(allPages), 'utf8');
  const indexablePages = await assertSitemapIndexable(dist);
  console.log(`[sitemap] OK — ${indexablePages} canonical pages verified after redirects`);
  await writeZoneCalendars(dist, new Date(), guideLib);

  for (const required of allGuardedFirstBytePages()) {
    const file = routeOutput(dist, required.route);
    await access(file);
  }

  const shellAsset = extractIndexAsset(template);
  if (shellAsset) {
    for (const page of allPages) {
      const file = routeOutput(dist, page.route);
      const html = await readFile(file, 'utf8');
      const pageAsset = extractIndexAsset(html);
      if (pageAsset && pageAsset !== shellAsset) {
        await writeFile(file, html.replaceAll(pageAsset, shellAsset), 'utf8');
      }
    }
  }

  const publishId = process.env.OD_PUBLISH_ID || null;
  await writeFile(
    join(dist, '_prerender-manifest.json'),
    `${JSON.stringify({
      host: 'lovable-static+spa-fallback',
      generatedAt: new Date().toISOString(),
      publishId,
      indexAsset: shellAsset,
      routes: allPages.map((page) => page.route),
      required: allGuardedFirstBytePages().map((page) => page.route),
    }, null, 2)}\n`,
    'utf8',
  );

  const rebuilt = allGuardedFirstBytePages().map((page) => page.route).join(', ');
  console.log(`[prerender] skapade ${allPages.length} HTML-sidor (${staticPages.length} fasta, ${dynamicPages.length} dynamiska). Unika first-byte-sidor: ${rebuilt}`);
  return { pages: allPages.length, staticPages: staticPages.length, dynamicPages: dynamicPages.length };
}

const isDirect = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isDirect) {
  await prerenderDist();
}
