import { insertBlogSponsoredOffer } from './blogSponsoredOffer.mjs';
import legacySections from '../data/blog-guide-legacy-sections.json' with { type: 'json' };

/**
 * Reviewed editorial additions to existing published articles (2026-12-10).
 * These are ordinary guide/source links, independent of affiliate eligibility.
 * Keep each addition beside the decision it helps the reader make.
 */
export const BLOG_GUIDE_LINKS = [
  {
    slug: 'odla-tomater-guide',
    relatedSlugs: ['forodla-inomhus-guide', 'vattningsvakt-checklista-tradgard', 'odla-i-vaxthus-guide'],
    sections: [
      {
        heading: 'Välj rätt sort för ditt klimat',
        html: '<p><strong>Innan du beställer frön:</strong> skriv upp om plantorna ska stå på friland, balkong eller i växthus och hur mycket plats det finns när de är fullvuxna. Jämför sortens växtsätt och behov av stöd på fröpåsen. Gör en <a href="/blogg/froinventering-infor-nasta-sasong">fröinventering</a> så att inköpet kompletterar det du redan har, och använd <a href="/sakalender/tomat">såkalendern för tomat</a> som stöd när du planerar säsongen.</p>',
      },
      {
        heading: 'Utplantering',
        html: '<p>Planera bakåt från när plantorna kan flytta ut. Guiden om <a href="/blogg/forodla-inomhus-guide">förodling inomhus</a> hjälper dig att ordna plats, ljus och omskolning innan du sår. Kontrollera också <a href="/sista-frost">sista frost och utplantering</a> och följ den lokala väderprognosen; ett kalenderdatum är inte en garanti mot kalla nätter.</p>',
      },
      {
        heading: 'Skötsel under säsongen',
        html: '<p><strong>Planera för vardagen:</strong> prova hur du når alla krukor med den kanna eller slang du redan har. Anteckna vilka plantor som står i små krukor eller utsatta lägen. Om någon annan ska sköta odlingen kan du använda <a href="/blogg/vattningsvakt-checklista-tradgard">checklistan för en vattningsvakt</a> och göra ett gemensamt provbesök innan du reser.</p>',
      },
    ],
  },
  {
    slug: 'pallkrage-odling-nyborjarguide',
    relatedSlugs: ['pallkrage-storlek-guide', 'kompostering-hemma-guide', 'vaxtfoljd-gronsaker-guide'],
    sections: [
      {
        heading: 'Hur du fyller pallkragen',
        html: '<p>Skilj på material som bygger volym och jorden som plantornas rötter ska växa i. Om du vill använda egen kompost börjar du med <a href="/blogg/kompostering-hemma-guide">guiden till kompostering hemma</a>. Skriv upp vad du blandar i varje bädd så att nästa års påfyllning blir lättare att planera.</p>',
      },
      {
        heading: 'Växtföljd i pallkragar',
        html: '<p>Ge varje pallkrage ett enkelt namn och spara vilka grödor som stod där. I <a href="/blogg/vaxtfoljd-gronsaker-guide">guiden till växtföljd för grönsaker</a> kan du se hur familjerna grupperas och skissa nästa säsong innan du köper fler frön.</p>',
      },
      {
        heading: 'Budget – vad kostar det?',
        replaceLegacy: true,
        html: '<p><strong>Räkna på din egen pallkrage innan du handlar.</strong> Priset beror på mått, skick, jordvolym, leverans och vad du redan kan återanvända. Jämför samma innehåll hos olika leverantörer i stället för att utgå från ett fast paketpris.</p><ul><li>Mät platsen och välj ramhöjd med <a href="/blogg/pallkrage-storlek-guide">guiden till pallkragens storlek</a>. Lämna utrymme för att nå och sköta odlingen.</li><li>Räkna ut jordbehovet med <a href="/verktyg/jordkalkylator-pallkrage">jordkalkylatorn</a>. Jämför säckarnas literantal, hur materialet ska användas och eventuell frakt.</li><li>Gå igenom fröpåsarna med <a href="/blogg/froinventering-infor-nasta-sasong">fröinventeringen</a>. Skriv en inköpslista för de luckor som återstår.</li><li>Ta med sådant som faktiskt behövs på platsen, exempelvis stöd och bevattning, och kontrollera vad du kan använda från förra året.</li></ul><p>Spara kvitton och anteckna den egna skörden om du vill följa kostnaden över tid. Utfallet beror på odlingens förutsättningar och kan inte lovas i förväg.</p>',
      },
    ],
  },
  {
    slug: 'odla-i-vaxthus-guide',
    relatedSlugs: ['odla-tomater-guide', 'odla-gurka-vaxthus-guide', 'vattningsvakt-checklista-tradgard'],
    sections: [
      {
        heading: 'Välja rätt växthus',
        replaceLegacy: true,
        html: '<p><strong>Börja med en skiss över platsen och det du vill odla.</strong> Rita in bäddar eller krukor, en gång där du kan arbeta och utrymme för dörren. Kontrollera höjden där höga plantor och stöd ska stå. Ytterytan ensam säger inte hur användbart växthuset blir.</p><ul><li>Se hur solen och vinden påverkar den tänkta platsen och hur du tar dig dit med vatten och material.</li><li>Jämför vädringsmöjligheter, dörröppning och eventuell skuggning tillsammans med glas eller skivmaterial.</li><li>Be leverantören specificera grund, förankring, leverans och montering i offerten. Kontrollera vilka delar som ingår och vad som behöver köpas separat.</li><li>Fundera på hur du ska komma åt att rengöra huset och byta en skadad ruta eller annan reservdel.</li></ul><p><a href="https://www.rhs.org.uk/garden-features/choosing-greenhouses" target="_blank" rel="noopener noreferrer">RHS guide till att välja växthus</a> beskriver hur odlingsbehov, placering och ventilation påverkar valet. Anpassa valet efter din plats och skötselrutin.</p>',
      },
      {
        heading: 'Vad kan du odla i växthus?',
        html: '<p>Välj ett fåtal grödor först och rita in deras vuxna storlek. Läs <a href="/blogg/odla-tomater-guide">tomatguiden</a> och <a href="/blogg/odla-gurka-vaxthus-guide">guiden till gurka i växthus</a> innan du bestämmer antal plantor, stöd och krukor. Då kan du jämföra utrustningen mot en konkret odlingsplan.</p>',
      },
      {
        heading: 'Skötsel',
        html: '<p>Gör en enkel lista över vad som behöver kontrolleras när du är borta: fukt i olika bäddar och krukor, vädring och att utrustningen fungerar. Anpassa <a href="/blogg/vattningsvakt-checklista-tradgard">checklistan för vattningsvakt</a> till just ditt växthus och prova rutinen tillsammans med den som hjälper dig.</p>',
      },
    ],
  },
  {
    slug: 'odla-kryddor-hemma-guide',
    relatedSlugs: ['odla-pa-balkong', 'forodla-inomhus-guide', 'vattningsvakt-checklista-tradgard'],
    sections: [
      {
        heading: 'Varför odla egna kryddor?',
        replaceLegacy: true,
        html: '<p>Utgå från kryddorna du faktiskt använder i matlagningen och platsen du kan ge dem. En liten, lättskött samling är en bra början. Jämför frö och färdig planta utifrån tid, antal plantor och utrymme för förodling; räkna också med krukor, jord och eventuellt ljus.</p><p>Läs växtguiden för <a href="/vaxter/basilika">basilika</a> eller <a href="/vaxter/persilja">persilja</a> innan du väljer. Skriv upp växtens behov och välj en plats som passar. Återanvänd lämpliga krukor med avrinning och kontrollera att fat eller bricka skyddar underlaget.</p>',
      },
      {
        heading: 'Kryddor i pallkrage',
        html: '<p>Odlar du på liten yta kan <a href="/blogg/odla-pa-balkong">guiden till balkongodling</a> hjälpa dig att planera krukor, placering och åtkomst. Gruppera krukorna så att det är lätt att kontrollera dem, men utgå från varje växts behov när du vattnar.</p>',
      },
      {
        heading: 'Odla kryddor inomhus',
        html: '<p>Innan du köper en bevattningslösning, prova hur länge just dina krukor klarar sig mellan kontrollerna. <a href="https://www.rhs.org.uk/container-gardening/how-to-water-containers" target="_blank" rel="noopener noreferrer">RHS råd om att vattna krukor</a> förklarar varför bland annat krukstorlek, material och placering påverkar vattenbehovet. Ett fast schema behöver därför anpassas till förhållandena.</p>',
      },
    ],
  },
  {
    slug: 'kompostering-hemma-guide',
    relatedSlugs: ['guide-dokumentation-jordforbattring', 'pallkrage-odling-nyborjarguide', 'vaxtfoljd-gronsaker-guide'],
    sections: [
      {
        heading: 'Kompostmetoder',
        replaceLegacy: true,
        html: '<p><strong>Välj metod efter materialet och platsen.</strong> Skriv först upp vad du vill ta hand om, ungefär hur mycket som uppstår och var komposten kan stå. Det gör det lättare att jämföra behållare utan att köpa mer utrustning än du kan använda.</p><ul><li><strong>Trädgårdskompost:</strong> en hög eller behållare behöver plats för materialet och utrymme att arbeta. Tänk på åtkomst, luft och dränering.</li><li><strong>Isolerad behållare:</strong> jämför volym, öppning för påfyllning och hur den färdiga komposten tas ut. Läs tillverkarens instruktioner för det material du vill lägga i.</li><li><strong>Bokashi:</strong> planera även vad som ska hända med det fermenterade materialet efter hinken och räkna med eventuella förbrukningsvaror.</li><li><strong>Maskkompost:</strong> kontrollera kraven på placering, temperatur och skötsel innan du väljer ett system.</li></ul><p>Om du vill kompostera matavfall, kontrollera först kommunens aktuella information och instruktionerna för systemet. <a href="https://www.rhs.org.uk/soil-composts-mulches/composting" target="_blank" rel="noopener noreferrer">RHS guide till trädgårdskompost</a> går igenom placering, behållare och skötsel. Jämför kompletta inköp inklusive leverans och sådant som behöver fyllas på; använd aktuella offerter eller butiksvillkor för priset.</p>',
      },
      {
        heading: 'Använda komposten',
        html: '<p>Anteckna vilken bädd som får kompost, när du tillför den och ungefär hur mycket du använder. Mallen i <a href="/blogg/guide-dokumentation-jordforbattring">guiden till dokumentation av jordförbättring</a> gör det lättare att följa upp dina egna förändringar.</p>',
      },
      {
        heading: 'Kompost och grönsaksodling',
        html: '<p>Planerar du nya bäddar? Börja med <a href="/blogg/pallkrage-odling-nyborjarguide">nybörjarguiden till pallkrage</a> och beräkna den totala volymen i <a href="/verktyg/jordkalkylator-pallkrage">jordkalkylatorn</a>. Kalkylatorn visar volymen; läs materialets användningsråd när du väljer hur bädden ska fyllas.</p>',
      },
    ],
  },
  {
    slug: 'vaxtfoljd-gronsaker-guide',
    relatedSlugs: ['pallkrage-odling-nyborjarguide', 'froinventering-infor-nasta-sasong', 'plantmarkning-flyttlogg'],
    sections: [
      {
        heading: 'Växtfamiljerna – grunden i växtföljd',
        html: '<p>Samla först grödorna i grupper innan du räknar antalet fröpåsar. <a href="https://www.rhs.org.uk/vegetables/crop-rotation" target="_blank" rel="noopener noreferrer">RHS genomgång av växtföljd</a> visar hur en plan kan byggas upp och varför fleråriga grödor behöver hanteras separat. Anpassa skissen efter de grödor och bäddar du faktiskt har.</p>',
      },
      {
        heading: 'Praktisk tillämpning med pallkragar',
        html: '<p>Rita bäddarna i en <a href="/odlingsplan">odlingsplan</a> och använd samma namn på skissen, skyltarna och i anteckningarna. Guiden till <a href="/blogg/plantmarkning-flyttlogg">plantmärkning och flyttlogg</a> hjälper dig att följa en planta även när den byter plats. Behöver du ett färdigt upplägg finns ett <a href="/verktyg/vaxtfoljd">schema för växtföljd i fyra år</a>. Du kan börja med de etiketter och det skrivmaterial du redan har.</p>',
      },
      {
        heading: 'Digital hjälp med växtföljden',
        html: '<p>Stäm av planen mot en <a href="/blogg/froinventering-infor-nasta-sasong">inventering av dina frön</a> före nästa beställning. Markera vad som räcker till de planerade raderna och vad som saknas. Om en bädd blir ledig vid en annan tid än du tänkt, ändra planen och spara vad som faktiskt såddes.</p>',
      },
    ],
  },
  {
    slug: 'hostodling-gronsaker-guide',
    relatedSlugs: ['froinventering-infor-nasta-sasong', 'vaxtfoljd-gronsaker-guide', 'guide-dokumentation-jordforbattring'],
    sections: [
      {
        heading: 'Tidtabell för höstodling',
        html: '<p>Jämför din plan med odlingskalendern för <a href="/odlingskalender/augusti">augusti</a> och <a href="/odlingskalender/september">september</a>. Anteckna när ytan faktiskt blir ledig och kontrollera sortens egna såanvisningar. Gör en <a href="/blogg/froinventering-infor-nasta-sasong">fröinventering</a> innan du beställer fler påsar för en kortare del av säsongen.</p>',
      },
      {
        heading: 'Frostskydd',
        html: '<p><strong>Inför ett eventuellt inköp:</strong> mät bäddens längd, bredd och höjden på de vuxna plantorna. Kontrollera hur duk eller bågar ska fästas och hur du kommer åt att vattna och skörda. Läs produktens användningsråd; utgå inte från att ett skydd garanterar en viss temperatur. Följ lokal prognos och läs mer om <a href="/sista-frost">frost och lokala förutsättningar</a>.</p>',
      },
      {
        heading: 'Förbereda bäddar för vintern',
        html: '<p>Spara vilka grödor som stod i varje bädd, även de korta höstomgångarna. Ta med dem när du planerar nästa års <a href="/blogg/vaxtfoljd-gronsaker-guide">växtföljd för grönsaker</a>, så att en extra sådd inte försvinner ur historiken.</p>',
      },
    ],
  },
  {
    slug: 'odla-potatis-guide',
    relatedSlugs: ['pallkrage-storlek-guide', 'vaxtfoljd-gronsaker-guide', 'basta-sattet-att-dokumentera-skord'],
    sections: [
      {
        heading: 'Sättpotatis',
        html: '<p><strong>Planera inköpet efter odlingsytan:</strong> välj sort efter när du vill skörda och hur du vill använda potatisen. Läs leverantörens sortbeskrivning och planteringsanvisning, räkna antalet platser i bädden och jämför förpackningarnas innehåll. Kontrollera också föregående gröda med <a href="/blogg/vaxtfoljd-gronsaker-guide">växtföljdsguiden</a> innan du bestämmer plats.</p>',
      },
      {
        heading: 'Potatis i pallkrage – steg för steg',
        html: '<p>Jämför ramens mått och djup i <a href="/blogg/pallkrage-storlek-guide">storleksguiden för pallkragar</a> och beräkna fyllnadsvolymen med <a href="/verktyg/jordkalkylator-pallkrage">jordkalkylatorn</a>. Mät det du faktiskt ska fylla och kontrollera att det finns utrymme att arbeta runt odlingen innan du beställer material.</p>',
      },
      {
        heading: 'Skörd',
        html: '<p>Väg eller uppskatta varje omgång och skriv vilken sort och bädd den kom från. Använd samma mått nästa gång. Guiden om <a href="/blogg/basta-sattet-att-dokumentera-skord">att dokumentera skörd</a> hjälper dig att göra anteckningarna jämförbara när du ska välja sort och mängd sättpotatis till nästa år.</p>',
      },
    ],
  },
  {
    slug: 'vattningsvakt-checklista-tradgard',
    relatedSlugs: ['odla-tomater-guide', 'odla-i-vaxthus-guide', 'odla-pa-balkong'],
    sections: [
      {
        heading: 'Dela upp odlingen i tydliga platser',
        html: '<p>Gör olika anteckningar för odlingsplatser som fungerar olika. Använd <a href="/blogg/odla-i-vaxthus-guide">växthusguiden</a> för att gå igenom vädring och åtkomst, och <a href="/blogg/odla-pa-balkong">balkongguiden</a> för att tänka igenom krukornas placering. Märk de faktiska platserna med samma namn som på checklistan.</p>',
      },
      {
        heading: 'Beskriv vad personen ska kontrollera',
        html: '<p>Beskriv bara den skötsel som behövs under din frånvaro. Har du tomater kan ni gå igenom avsnittet om skötsel i <a href="/blogg/odla-tomater-guide">tomatguiden</a> tillsammans och skriva ned vad hjälparen ska kontrollera hos just dina plantor. Visa var vatten och utrustning finns och vem personen kontaktar vid problem.</p>',
      },
    ],
  },
  {
    slug: 'froinventering-infor-nasta-sasong',
    relatedSlugs: ['forodla-inomhus-guide', 'plantmarkning-flyttlogg', 'vaxtfoljd-gronsaker-guide'],
    sections: [
      {
        heading: 'Koppla listan till det du faktiskt vill odla',
        html: '<p>Rita först in rader och krukor i en <a href="/odlingsplan">odlingsplan</a> och jämför tiderna i <a href="/sakalender">såkalendern</a>. Notera hur många plantor du vill ha och vad varje påse innehåller enligt märkningen. Det ger en konkret lista över vad som saknas, utan att förväxla antalet frön med ett löfte om antalet färdiga plantor. Läs också vilka <a href="/blogg/froer-att-sa-i-januari">fröer du kan så redan i januari</a>.</p>',
      },
      {
        heading: 'Uppdatera när du sår',
        html: '<p>Ge sådden samma namn som påsen och behåll sortuppgiften när du skolar om. Guiden till <a href="/blogg/plantmarkning-flyttlogg">plantmärkning och flyttlogg</a> visar hur du kan följa en omgång från frö till slutlig plats. Kontrollera att etiketten fortfarande går att läsa när du flyttar plantorna.</p>',
      },
    ],
  },
  {
    slug: 'forodla-inomhus-guide',
    relatedSlugs: ['froinventering-infor-nasta-sasong', 'plantmarkning-flyttlogg', 'odla-tomater-guide'],
    sections: [
      {
        heading: 'Så fröna och ge dem rätt temperatur',
        html: '<p><strong>Gör en kort kontroll före sådden:</strong> gå igenom påsarna med <a href="/blogg/froinventering-infor-nasta-sasong">fröinventeringen</a> och räkna hur många plantor du har plats att skola om. Kontrollera tråg, krukor och avrinning innan du kompletterar utrustningen. Förbered sedan etiketter enligt <a href="/blogg/plantmarkning-flyttlogg">guiden till plantmärkning</a>, så att sort och sådatum följer med från början.</p>',
      },
    ],
  },
  {
    slug: 'pallkrage-storlek-guide',
    relatedSlugs: ['pallkrage-odling-nyborjarguide', 'kompostering-hemma-guide', 'vaxtfoljd-gronsaker-guide'],
    sections: [
      {
        heading: 'Material och påfyllning nästa år',
        html: '<p>När måtten är bestämda kan du fortsätta med <a href="/blogg/pallkrage-odling-nyborjarguide">nybörjarguiden till pallkrage</a> för att planera placering, fyllning och de första grödorna. Har du egen kompost? Läs <a href="/blogg/kompostering-hemma-guide">kompostguiden</a> och notera vad du faktiskt tillför, så att nästa års inköpslista bygger på din egen bädd.</p>',
      },
    ],
  },
];

const articles = new Map(BLOG_GUIDE_LINKS.map(article => [article.slug, article]));

export const hasCuratedGuideLinks = slug => articles.has(slug);
export const preferredRelatedGuideSlugs = slug => articles.get(slug)?.relatedSlugs ?? [];

function plainText(html) {
  return html.replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ').trim();
}

/**
 * Insert only at one unambiguous H2, after the existing body of that section.
 * Replace a legacy section only when its entire normalized text still matches
 * the reviewed published revision. Preserve any subsequent editorial text/link.
 * Both callers pass sanitized article HTML; all additions above are trusted source.
 */
export function insertBlogGuideLinks(route, html) {
  const slug = /^\/blogg\/([^/?#]+)\/?$/.exec(route)?.[1];
  const article = articles.get(slug);
  if (!article || !html) return html;

  let result = html;
  for (const [index, section] of article.sections.entries()) {
    const marker = `data-guide-links="${article.slug}-${index}"`;
    if (result.includes(marker)) continue;
    const headings = [...result.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)];
    const matching = headings.filter(heading => plainText(heading[1]) === section.heading);
    if (matching.length !== 1) continue;
    const heading = matching[0];
    const start = heading.index + heading[0].length;
    const end = headings[headings.indexOf(heading) + 1]?.index ?? result.length;
    const body = result.slice(start, end);
    if (section.replaceLegacy && (
      plainText(body) !== legacySections[article.slug]?.[section.heading]
      || /<(?:a|img|figure|picture|video|audio|source|iframe|table|details|pre|code|button|form|input|object|embed)\b/i.test(body)
    )) continue;
    const addition = `<div ${marker}>${section.html}</div>`;
    result = result.slice(0, section.replaceLegacy ? start : end) + addition + result.slice(end);
  }
  return result;
}

/** Shared final editorial/advertising pass for the browser and first response. */
export function prepareBlogArticleHtml(route, html) {
  return insertBlogSponsoredOffer(route, insertBlogGuideLinks(route, html));
}
