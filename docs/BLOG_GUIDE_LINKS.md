# Kontextuella länkar i odlingsguider

Redaktionell utbyggnad kontrollerad 2026-12-10. Tolv befintliga publicerade artiklar får 45 handvalda länkplaceringar: 41 interna guider/verktyg och fyra officiella RHS-källor. Det är antalet placeringar i de nya avsnitten, inte en uppmätt nettoökning av alla länkar på sidorna. Den tidigare automatiska nyckelordslänkningen används inte på dessa tolv sidor. Relaterade artikelkort prioriterar också ämnesspecifika guider som finns i den publicerade artikellistan.

| Artikel | Handvalda länkar |
| --- | ---: |
| odla-tomater-guide | 5 |
| pallkrage-odling-nyborjarguide | 5 |
| odla-i-vaxthus-guide | 4 |
| odla-kryddor-hemma-guide | 4 |
| kompostering-hemma-guide | 4 |
| vaxtfoljd-gronsaker-guide | 4 |
| hostodling-gronsaker-guide | 5 |
| odla-potatis-guide | 4 |
| vattningsvakt-checklista-tradgard | 3 |
| froinventering-infor-nasta-sasong | 3 |
| forodla-inomhus-guide | 2 |
| pallkrage-storlek-guide | 2 |

## Innehåll och uppdateringar

`src/lib/blogGuideLinks.mjs` innehåller de granskade styckena och den gemensamma renderaren. Browser och prerender använder `prepareBlogArticleHtml`. Varje tillägg kräver en entydig H2-rubrik och sätts bara in en gång. Om rubriken flyttas eller byts till en annan text hoppas tillägget över tills placeringen granskats igen.

Fyra äldre avsnitt om pallkragens budget, växthusval, kryddodling och kompostmetoder ersätts med praktiska jämförelser och inköpschecklistor. `src/data/blog-guide-legacy-sections.json` innehåller den exakta normaliserade texten från de granskade publicerade avsnitten som ett ändringsskydd. Hela texten måste fortfarande matcha. Ny text, nya länkar och tillagt medieinnehåll gör att avsnittet bevaras. Den gamla texten i denna datafil är en jämförelsegrund, inte aktuella råd eller prisuppgifter.

Kontrollen av publicerat innehåll utgick från 141 publicerade CMS-rader, varav 19 är ompekade alias och 122 är kanoniska artiklar. Av de lagrade artiklarna saknade 19 länkar. Befintliga lokala säsongsartiklar kan redan ha fler länkar än motsvarande lagrade CMS-text; båda versionerna beaktades vid kontrollen. Inga CMS-rader ändras av denna utbyggnad.

## Källor

De nya externa länkarna går direkt till officiella odlingsråd, kontrollerade 2026-12-10:

- [RHS: välja växthus](https://www.rhs.org.uk/garden-features/choosing-greenhouses)
- [RHS: vattna krukor](https://www.rhs.org.uk/container-gardening/how-to-water-containers)
- [RHS: trädgårdskompost](https://www.rhs.org.uk/soil-composts-mulches/composting)
- [RHS: växtföljd](https://www.rhs.org.uk/vegetables/crop-rotation)

Detta är vanliga redaktionella länkar. De befintliga generiska, annonsmärkta Din Trädgård-placeringarna behålls. De åtta förberedda produktlänkarna förblir inaktiva; bloggändringen verifierar eller aktiverar inget nytt affiliateprogram och innehåller inga pris- eller lagersaldolöften.
