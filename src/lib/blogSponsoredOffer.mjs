import { renderDinTradgardProductLinks } from './dinTradgardProducts.mjs';

/** Existing Addrevenue link configured for the Odlingsdagboken channel. */
export const DIN_TRADGARD_TRACKING_LINK = 'https://addrevenue.io/t?a=985743&c=3467735';

const placements = new Map([
  ['/blogg/vattningsvakt-checklista-tradgard', {
    after: 'Gör ett provbesök före resan',
    before: 'Spara en kort logg efter varje besök',
    text: 'Prova först med kannan eller slangen du redan har. Om provbesöket visar att en slang eller koppling behöver bytas kan du leta efter en reserv som passar din utrustning.',
  }],
  ['/blogg/odla-gurka-vaxthus-guide', {
    after: 'Gödsling och vattning',
    before: 'Vanliga problem',
    text: 'Har du få plantor räcker en vattenkanna ofta bra. Om du funderar på att dra fram en slang, kontrollera längden och vilka kopplingar som passar din kran innan du köper.',
  }],
  ['/blogg/pallkrage-odling-nyborjarguide', {
    after: 'Skötsel under säsongen',
    before: 'Säsongens slut',
    text: 'En pallkrage torkar snabbt i sol. Med en kanna klarar du en eller två. Har du fler kan en slang med stoppkoppling spara tid.',
  }],
  ['/blogg/odla-tomater-i-kruka', {
    after: 'Vattning – den kritiska faktorn',
    before: 'Gödsling',
    text: 'Prova först med en kanna. Om du ofta är borta på dagen kan bevattning med timer hjälpa krukorna att hålla jämn fukt.',
  }],
  ['/blogg/odla-tomater-guide', {
    after: 'Skötsel under säsongen',
    before: 'Vanliga problem',
    text: 'Tomater vill ha jämn fukt. En slang som når hela raden gör det lättare att vattna vid roten i stället för på bladen.',
  }],
  ['/blogg/odla-i-vaxthus-guide', {
    after: 'Skötsel',
    before: 'Säsongsplanering',
    text: 'Kontrollera avståndet till närmaste kran innan du väljer slang eller droppbevattning till växthuset.',
  }],
  ['/blogg/guide-dokumentation-jordforbattring', {
    after: 'Vilket material ska du välja?',
    before: 'Jordförbättring i pallkrage',
    text: 'Grep, kratta och skottkärra räcker för det mesta. Laga hellre ett helt skaft än att köpa nytt, och komplettera det du saknar.',
    label: 'Se trädgårdsredskap hos Din Trädgård',
  }],
  ['/blogg/odla-potatis-guide', {
    after: 'Kupning',
    before: 'Skötsel',
    text: 'Du kupar med en vanlig hacka eller kratta. Välj ett skaft som är så långt att du kan stå rak.',
    label: 'Se trädgårdsredskap hos Din Trädgård',
  }],
]);

const marker = 'data-cta="sponsored-watering"';

/** Insert trusted, fixed markup only after the relevant section of these articles.
 * Called after the article body is sanitized, identically in browser and prerender.
 */
export function insertBlogSponsoredOffer(route, html, activation) {
  const placement = placements.get(route);
  if (!placement || !html || html.includes(marker) || html.includes(DIN_TRADGARD_TRACKING_LINK.replaceAll('&', '&amp;')) || html.includes(DIN_TRADGARD_TRACKING_LINK)) return html;

  const headings = [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)]
    .map(match => ({ start: match.index, text: match[1].replace(/<[^>]+>/g, '').trim() }));
  const section = headings.findIndex(heading => heading.text === placement.after);
  const next = section >= 0 ? headings[section + 1] : undefined;
  if (next?.text !== placement.before) return html;

  const href = DIN_TRADGARD_TRACKING_LINK.replaceAll('&', '&amp;');
  const products = renderDinTradgardProductLinks(route, activation);
  const ad = `<aside class="blog-sponsored-offer" aria-label="Annons för Din Trädgård" ${marker}><p><strong>Annons för Din Trädgård</strong></p><p>${placement.text}</p><p>Odlingsdagboken kan få provision om du handlar via länken.</p><p><a href="${href}" target="_blank" rel="sponsored noopener noreferrer">${placement.label ?? 'Se bevattningsutrustning hos Din Trädgård'}</a></p>${products}</aside>`;
  return html.slice(0, next.start) + ad + html.slice(next.start);
}
