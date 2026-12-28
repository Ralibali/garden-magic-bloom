import { canonicalFor, escapeHtml, MONTH_SLUGS, pageSchema } from './prerender-lib.mjs';

function renderIndex(page, entries) {
  const links = entries.map(({ name, path, summary }) => {
    const description = summary ? '<p>' + escapeHtml(summary) + '</p>' : '';
    return '<li><a href="' + escapeHtml(path) + '">' + escapeHtml(name) + '</a>' + description + '</li>';
  }).join('');
  return {
    ...page,
    contentHtml: '<p>' + escapeHtml(page.description) + '</p><ul>' + links + '</ul>',
    schema: {
      ...pageSchema(page),
      mainEntity: {
        '@type': 'ItemList',
        itemListElement: entries.map(({ name, path }, i) => ({
          '@type': 'ListItem', position: i + 1, name, url: canonicalFor(path),
        })),
      },
    },
  };
}

export function withPublicIndexes(pages, { posts = [], months = [] } = {}) {
  const byMonth = new Map(months.map(month => [month.slug, month]));
  return pages.map(page => {
    if (page.route === '/blogg') {
      const entries = posts.map(post => ({ name: post.title, path: '/blogg/' + encodeURIComponent(post.slug), summary: post.excerpt }));
      return { ...renderIndex(page, entries), postsSeed: posts };
    }
    if (page.route === '/odlingskalender') {
      const entries = MONTH_SLUGS.map(slug => {
        const monthName = byMonth.get(slug)?.month_name || slug;
        return { name: monthName.charAt(0).toUpperCase() + monthName.slice(1), path: '/odlingskalender/' + slug };
      });
      const index = renderIndex(page, entries);
      return { ...index, contentHtml: index.contentHtml + '<p>Vill du se veckorna för en viss gröda? Öppna <a href="/sakalender">såkalendern efter odlingszon</a> eller se <a href="/sista-frost">sista frost per zon och ort</a>.</p>' };
    }
    return page;
  });
}
