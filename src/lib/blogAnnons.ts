import { DIN_TRADGARD_MAJ_ANNONS } from './annonsOffers';

/**
 * Din trädgård-annons i bloggartiklar om odling.
 *
 * Samma Addrevenue-länk (Odlingsdagbokens kanal) och samma ordagranna
 * märkning som annonsen på /odlingskalender/maj. Bara länktexten följer
 * artikelns ämne. Din trädgård säljer bevattning, trädgårdsredskap,
 * trädgårdstillbehör och gräsmatteprodukter – inte frön, jord eller växter –
 * så länktexten lovar aldrig sådant.
 */
export const DIN_TRADGARD_BLOGG_ANNONS = {
  href: DIN_TRADGARD_MAJ_ANNONS.href,
  disclosure: DIN_TRADGARD_MAJ_ANNONS.disclosure,
  disclosureLine: DIN_TRADGARD_MAJ_ANNONS.disclosureLine,
  floor: DIN_TRADGARD_MAJ_ANNONS.floor,
  rel: DIN_TRADGARD_MAJ_ANNONS.rel,
} as const;

export type BlogAnnons = {
  href: string;
  disclosure: string;
  disclosureLine: string;
  floor: string;
  rel: string;
  linkText: string;
};

export type BlogAnnonsPost = {
  slug: string;
  title: string;
  content?: string | null;
  tags?: string[] | null;
};

const MARKER = 'data-annons="din-tradgard"';

/** Artiklar om själva appen/journalen får ingen butiksannons. */
const APP_POST = /\b(app|appen|appar|odlingsdagbok|odlingsdagboken|odlingsjournal|journal|journalen|digital|digitalt|excel|konto)\b/i;
const LAWN = /gräsmatt|gräsklipp/i;
const WATERING = /bevattn|vattna|vattning|vattenslang|slang|droppbevattning|regnvatten|torka/i;
const TOOLS = /ogräs|redskap|verktyg|spade|kratta|sekatör|beskär|gräva|grävning/i;
const GARDEN = /odl|trädgård|pallkrag|bädd|frö|sådd|förodl|plant|jord|kompost|gödsl|tomat|chili|gurka|potatis|sallat|kål|lök|bär|växthus|rabatt|perenn|buske|grönsak|örter|skörd|vattna|bevattn|ogräs|gräsmatt/i;

function plainText(html = ''): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function escapeHtml(value = ''): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function linkTextFor(topic: string): string {
  if (LAWN.test(topic)) return 'Allt för gräsmattan hos Din trädgård';
  if (WATERING.test(topic)) return 'Bevattning och slangar hos Din trädgård';
  if (TOOLS.test(topic)) return 'Trädgårdsredskap hos Din trädgård';
  return 'Bevattning och redskap hos Din trädgård';
}

/** Annons för en odlingsartikel, eller null om artikeln inte ska ha någon. */
export function blogAnnonsForPost(post: BlogAnnonsPost | null | undefined): BlogAnnons | null {
  if (!post?.slug || !post.title) return null;
  const heading = `${post.title} ${post.slug.replace(/-/g, ' ')}`;
  if (APP_POST.test(heading)) return null;

  const tags = (post.tags ?? []).join(' ');
  const topic = `${heading} ${tags}`;
  const body = plainText(post.content ?? '').slice(0, 4000);
  if (!GARDEN.test(topic) && !GARDEN.test(body)) return null;

  return { ...DIN_TRADGARD_BLOGG_ANNONS, linkText: linkTextFor(topic) };
}

export function renderBlogAnnonsHtml(annons: BlogAnnons): string {
  return (
    `<aside class="blog-annons" ${MARKER} data-cta="annons" aria-label="${escapeHtml(annons.disclosure)}">`
    + `<p class="blog-annons-label">${escapeHtml(annons.disclosure)}</p>`
    + `<p class="blog-annons-line">${escapeHtml(annons.disclosureLine)}</p>`
    + `<a class="blog-annons-cta" href="${escapeHtml(annons.href)}" target="_blank" rel="${escapeHtml(annons.rel)}">${escapeHtml(annons.linkText)} →</a>`
    + `<p class="blog-annons-floor">${escapeHtml(annons.floor)}</p>`
    + `</aside>`
  );
}

/**
 * Lägger annonsen före artikelns andra H2, så att den syns efter första
 * avsnittet. Med en H2 hamnar den före den (efter ingressen), utan H2 sist.
 * Idempotent.
 */
export function injectBlogAnnons(html: string, annons: BlogAnnons | null): string {
  if (!html || !annons || html.includes(MARKER)) return html;
  const box = renderBlogAnnonsHtml(annons);
  const positions = [...html.matchAll(/<h2\b/gi)].map((match) => match.index ?? -1).filter((index) => index >= 0);
  const at = positions.length >= 2 ? positions[1] : positions.length === 1 && positions[0] > 0 ? positions[0] : -1;
  if (at < 0) return `${html}${box}`;
  return `${html.slice(0, at)}${box}${html.slice(at)}`;
}
