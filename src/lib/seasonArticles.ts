import planningApps from '@/data/season-articles/basta-appar-for-odlingsplanering.json';
import frame from '@/data/season-articles/pallkrage-storlek-guide.json';
import seedlings from '@/data/season-articles/forodla-inomhus-guide.json';
import soil from '@/data/season-articles/guide-dokumentation-jordforbattring.json';
import potatoes from '@/data/season-articles/odla-potatis-guide.json';
import journal from '../../supabase/functions/_shared/journal-consolidation.json' with { type: 'json' };
import { blogDestination } from '../../supabase/functions/_shared/publicSeoRoutes';
import { legacyBlogTarget } from './legacyBlog';

const revision = '2026-11-30T00:00:00.000Z';
const seasonArticles = [
  { ...frame, revision: '2026-12-30T00:00:00.000Z' },
  { ...soil, revision: '2026-12-30T00:00:00.000Z' },
  { ...seedlings, revision: '2026-12-28T00:00:00.000Z' },
  { ...potatoes, revision: '2026-12-28T00:00:00.000Z' },
  { ...planningApps, revision: '2026-12-08T00:00:00.000Z' },
];
export const isSeasonArticle = (slug: string) => seasonArticles.some(article => article.slug === slug);

function canonicalArticleLink(href: string) {
  const origin = 'https://odlingsdagboken.com';
  if (!href.startsWith('/') && !href.startsWith(origin + '/')) return href;
  try {
    const url = new URL(href, origin);
    if (url.origin !== origin) return href;
    const route = url.pathname.replace(/\/$/, '');
    const slug = /^\/blogg\/([^/]+)$/.exec(route)?.[1];
    const zone = /^\/zoner\/zon-([1-8])$/.exec(route)?.[1];
    const post = /^(\/blogg|\/blogg\/tagg\/[^/]+)$/.test(route) ? legacyBlogTarget(url.search) : null;
    if (post) return post + url.hash;
    const path = slug ? blogDestination(decodeURIComponent(slug)) : zone ? `/odlingszon/${zone}` :
      route.replace(/^\/zoner$/, '/odlingszon').replace(/^\/satider(?=\/|$)/, '/sakalender')
        .replace(/^\/manad(?=\/|$)/, '/odlingskalender').replace(/^\/odlingsdagboken\/odlingskalender$/, '/odlingskalender');
    if (path === route) return href;
    return path + url.search + url.hash;
  } catch { return href; }
}

function updateContentLinks(content: string) {
  return content.replace(/(\bhref\s*=\s*["'])([^"']+)(["'])|(\]\()([^\s)]+)(\))/gi,
    (match, attr, href, quote, start, mdHref, end) => attr
      ? attr + canonicalArticleLink(href.replace(/&amp;/g, '&')).replace(/&(?!(amp|quot|apos|lt|gt);)/g, '&amp;') + quote
      : start + canonicalArticleLink(mdHref) + end);
}

export function publicArticleSummary<T extends { slug: string; title: string; excerpt: string | null; cover_image_url: string | null; updated_at?: string }>(post: T) {
  const article = seasonArticles.find(item => item.slug === post.slug);
  if (!article || (post.updated_at && Date.parse(post.updated_at) > Date.parse(article.revision))) return post;
  return { ...post, title: article.heading, excerpt: article.intro, cover_image_url: article.image, updated_at: article.revision };
}

export function publicArticle<T extends { slug: string; title: string; content: string; updated_at?: string }>(post: T) {
  const article = seasonArticles.find(item => item.slug === post.slug);
  const appendix = journal.find(item => item.target === post.slug);
  const publishedRevision = article?.revision ?? revision;
  const newerCmsRevision = post.updated_at && Date.parse(post.updated_at) > Date.parse(publishedRevision);
  const result = article && !newerCmsRevision ? { ...post, title: article.heading, meta_title: article.title, excerpt: article.intro,
    meta_description: article.description, cover_image_url: article.image, content: article.contentHtml } : post;
  // Original journal articles use Markdown as well as HTML. Append the HTML after rendering.
  return { ...result, updated_at: (article || appendix) && !newerCmsRevision ? publishedRevision : post.updated_at, content: updateContentLinks(result.content || ''), appendixHtml: appendix?.contentHtml ?? '' };
}
