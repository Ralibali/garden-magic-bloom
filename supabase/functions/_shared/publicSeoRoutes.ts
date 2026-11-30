import journal from './journal-consolidation.json' with { type: 'json' };

export const BLOG_DESTINATIONS: Record<string, string> = Object.fromEntries([
  ['vilken-klimatzon-har-jag', '/odlingszon'],
  ...['basilika', 'gurka', 'groddar'].map(slug => [`odla-${slug}`, `/vaxter/${slug}`]),
  ...journal.flatMap(group => group.aliases.map(slug => [slug, `/blogg/${group.target}`])),
]);

export const FEATURED_PLANT_SLUGS = ['persilja', 'fikon', 'rodbeta', 'basilika', 'gurka', 'groddar'];

export function blogDestination(slug: string) {
  return Object.prototype.hasOwnProperty.call(BLOG_DESTINATIONS, slug) ? BLOG_DESTINATIONS[slug] : `/blogg/${encodeURIComponent(slug)}`;
}
