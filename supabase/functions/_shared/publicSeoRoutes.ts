import journal from './journal-consolidation.json' with { type: 'json' };

export const BLOG_DESTINATIONS: Record<string, string> = Object.fromEntries([
  ['vilken-klimatzon-har-jag', '/odlingszon'],
  ...['basilika', 'gurka', 'groddar'].map(slug => [`odla-${slug}`, `/vaxter/${slug}`]),
  ['odla-chili', '/vaxter/chili'],
  ['odla-tomater', '/blogg/odla-tomater-guide'],
  ['odla-pallkrage', '/blogg/pallkrage-odling-nyborjarguide'],
  ['nar-ska-man-sa-tomater', '/sakalender/tomat'],
  ['satider-tomater-2026', '/sakalender/tomat'],
  ['nar-sa-squash-inomhus', '/sakalender/squash'],
  ['odla-potatis', '/blogg/odla-potatis-guide'],
  ...journal.flatMap(group => group.aliases.map(slug => [slug, `/blogg/${group.target}`])),
]);

export const FEATURED_PLANT_SLUGS = ['persilja', 'fikon', 'rodbeta', 'basilika', 'gurka', 'groddar'];

export function blogDestination(slug: string) {
  return Object.prototype.hasOwnProperty.call(BLOG_DESTINATIONS, slug) ? BLOG_DESTINATIONS[slug] : `/blogg/${encodeURIComponent(slug)}`;
}
