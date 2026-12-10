/** Staged only. Verify this channel's live Addrevenue relation before enabling. */
export const DIN_TRADGARD_PRODUCT_ACTIVATION = Object.freeze({ enabled: false });
export const DIN_TRADGARD_CHANNEL_ID = '3467735';
export const DIN_TRADGARD_ADVERTISER_ID = '985743';
export const DIN_TRADGARD_PRODUCTS_UNAVAILABLE =
  'Din Trädgårds nya produktlänkar är förberedda men inte aktiverade. Verifiera Addrevenue-relationen för Odlingsdagbokens kanal 3467735 före aktivering.';

/** Official Addrevenue /products documentation uses u for the encoded destination. */
export function dinTradgardProductUrl(destination) {
  const product = new URL(destination);
  if (product.origin !== 'https://dintradgard.se' || product.username || product.password
    || !/^\/produkt\/[a-z0-9-]+\/$/.test(product.pathname) || product.search || product.hash) {
    throw new Error('Expected an official Din Trädgård product page.');
  }
  const link = new URL('https://addrevenue.io/t');
  link.searchParams.set('a', DIN_TRADGARD_ADVERTISER_ID);
  link.searchParams.set('c', DIN_TRADGARD_CHANNEL_ID);
  link.searchParams.set('u', product.href);
  return link.href;
}

// Product names and destinations checked on the merchant's pages 2026-12-10.
// This does not verify today's program relation, price or continuing availability.
export const DIN_TRADGARD_PRODUCT_CANDIDATES = Object.freeze([
  {
    id: 'f7e1aabb-5a71-503a-ab3e-5b105fe4c893', slug: 'classic-planterspade-8cm',
    name: 'Gardena Classic Planterspade, 8 cm',
    description: 'Handspade för plantering och omplantering i krukor och bäddar.',
    keywords: ['planterspade', 'plantering', 'omplantering', 'plantera ut'],
  },
  {
    id: '99dab726-a26a-5b73-bb6d-09875928231e', slug: 'classic-rotjarn',
    name: 'Gardena Classic Rotjärn',
    description: 'Handredskap för att ta upp ogräs med roten.',
    keywords: ['rotjärn', 'rotogräs', 'rensa ogräs'],
  },
  {
    id: '495f74df-3ea4-5327-82d8-3727d69a13e0', slug: 'ograsupptagare',
    name: 'Gardena Ogräsupptagare',
    description: 'Redskap för att dra upp ogräs, till exempel maskrosor.',
    keywords: ['ogräsupptagare', 'maskros', 'ogräsrensning'],
  },
  {
    id: '122d36cd-5df7-5928-a7b0-a8447943833c', slug: 'comfort-multisprinkler',
    name: 'Gardena Comfort Multisprinkler',
    description: 'Sprutmunstycke med flera strålbilder för vattning i trädgården.',
    keywords: ['multisprinkler', 'sprutmunstycke', 'vattna krukor', 'vattning'],
  },
  {
    id: '44f01205-11ca-51db-acc6-2e654e92d984', slug: 'premium-superflex-20-m-1-2',
    name: 'Gardena Premium SuperFLEX, 20 m 1/2 tum',
    description: 'Bevattningsslang på 20 meter. Kontrollera längd och kopplingarnas mått.',
    keywords: ['bevattningsslang', 'vattenslang', 'trädgårdsslang', 'bevattning'],
  },
  {
    id: '90129f04-2a7f-58aa-99b8-8d7c600f63e9', slug: 'snabbkontakt-1-2',
    name: 'Gardena Snabbkontakt, 1/2 tum',
    description: 'Snabbkoppling för slangens början. Kontrollera att måttet passar din slang.',
    keywords: ['snabbkontakt', 'slangkoppling', 'slanganslutning'],
  },
  {
    id: '2db2f9d2-73ad-5d5b-bc59-e0f50a3e9b64', slug: 'stoppkontakt-1-2',
    name: 'Gardena Stoppkontakt, 1/2 tum',
    description: 'Slangkoppling som stoppar flödet när bevattningstillbehöret lossas.',
    keywords: ['stoppkontakt', 'vattenstopp', 'byta munstycke'],
  },
  {
    id: '62c24782-4aed-5bfc-b595-96ed275e29fb', slug: 'handspridare-m',
    name: 'Gardena Handspridare M',
    description: 'Handhållen spridare för utsäde och gödsel på mindre ytor.',
    keywords: ['handspridare', 'gräsfrö', 'sprida gödsel'],
  },
].map((product, index) => {
  const destination = `https://dintradgard.se/produkt/${product.slug}/`;
  return Object.freeze({
    ...product, destination, affiliate_url: dinTradgardProductUrl(destination),
    partner: 'Din Trädgård', category: 'verktyg', active: false,
    price_label: null, image_url: null, sort_order: 100 + index * 10,
    keywords: Object.freeze(product.keywords),
  });
}));

/** Applies to new product deeplinks, leaving the existing generic offer intact. */
export function dinTradgardProductIssue(url, activation = DIN_TRADGARD_PRODUCT_ACTIVATION) {
  if (url.hostname.replace(/\.$/, '').toLowerCase() !== 'addrevenue.io' || !url.searchParams.has('u')) return null;
  let dinTradgardDestination = false;
  try { dinTradgardDestination = new URL(url.searchParams.get('u')).hostname === 'dintradgard.se'; }
  catch { /* Invalid destinations for this advertiser are rejected below. */ }
  if (url.searchParams.get('a') !== DIN_TRADGARD_ADVERTISER_ID && !dinTradgardDestination) return null;
  if (url.protocol !== 'https:' || url.pathname !== '/t' || url.username || url.password || url.port
    || url.searchParams.get('a') !== DIN_TRADGARD_ADVERTISER_ID || url.searchParams.get('c') !== DIN_TRADGARD_CHANNEL_ID
    || ['a', 'c', 'u'].some(key => url.searchParams.getAll(key).length !== 1)) {
    return 'Produktlänken måste använda Odlingsdagbokens Addrevenue-kanal 3467735.';
  }
  try { dinTradgardProductUrl(url.searchParams.get('u')); }
  catch { return 'Produktlänken måste gå till en produktsida hos Din Trädgård.'; }
  return activation.enabled === true ? null : DIN_TRADGARD_PRODUCTS_UNAVAILABLE;
}

const productPlacements = new Map([
  ['/blogg/vattningsvakt-checklista-tradgard', ['premium-superflex-20-m-1-2', 'snabbkontakt-1-2', 'stoppkontakt-1-2']],
  ['/blogg/odla-gurka-vaxthus-guide', ['classic-planterspade-8cm', 'comfort-multisprinkler', 'premium-superflex-20-m-1-2']],
  ['/odlingskalender/maj', ['classic-planterspade-8cm', 'classic-rotjarn', 'ograsupptagare']],
]);

const escapeHtml = value => String(value).replace(/[&<>"']/g, character => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]
));

/** Trusted markup shared by browser and prerender, inside an existing disclosed offer. */
export function renderDinTradgardProductLinks(route, activation = DIN_TRADGARD_PRODUCT_ACTIVATION) {
  if (activation.enabled !== true) return '';
  const products = (productPlacements.get(route) || [])
    .map(slug => DIN_TRADGARD_PRODUCT_CANDIDATES.find(product => product.slug === slug))
    .filter(product => product && !dinTradgardProductIssue(new URL(product.affiliate_url), activation));
  if (!products.length) return '';
  return `<ul data-cta="din-tradgard-products" class="my-4 space-y-3 text-sm">${products.map(product =>
    `<li><a href="${escapeHtml(product.affiliate_url)}" target="_blank" rel="sponsored noopener noreferrer" class="text-primary underline">${escapeHtml(product.name)}</a><br><span class="text-muted-foreground">${escapeHtml(product.description)}</span></li>`
  ).join('')}</ul>`;
}
