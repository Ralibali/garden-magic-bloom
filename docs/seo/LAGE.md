# SEO-läge Odlingsdagboken

Uppföljd 2026-12-05. Märkning: **V** = kontrollerad 2026-12-02 eller senare (datum anges där det är senare), **T** = tidigare uppgift som inte är kontrollerad i dag, **?** = okänd.

## Projektregister

| Uppgift | Värde | Status |
|---|---|---|
| Publik domän | https://odlingsdagboken.com. Startsidan har canonical och `index, follow`. | V |
| Repo | Ralibali/garden-magic-bloom | V |
| Publicering | Lovable Cloud bakom Cloudflare enligt `scripts/lovable-host.mjs` (bevis från 2026-09-02). Repot har inga GitHub-deployments. | T |
| Omdirigeringar | Hostingen svarar inte med 301 för gamla adresser. `/satider/tomat` ger den statiska sidan "Sidan har flyttat" från `scripts/public-redirects.mjs`, med canonical, omedelbar meta refresh och JavaScript-omdirigering till `/sakalender/tomat` (WebFetch 2026-12-03 och 2026-12-05). Bygget har haft regler i `_redirects` sedan 2026-11-30, men Lovable använder dem inte. Lovables dokumentation beskriver inga omdirigeringar per sökväg. Se PR #51. | V |
| Analys | GA4 (`G-C0XMZG0KDQ`) med samtycke i `index.html`. Ingen åtkomst till GA4 eller Search Console i denna omgång. | V |
| Viktigaste konvertering | Registrering → första plan eller anteckning → återkommande användning → Plus | T |

## Kontrollerat live 2026-12-02 (WebFetch)

| URL | Titel | Läge |
|---|---|---|
| / | Odlingsdagboken – såkalender, odlingsplan och skördelogg | H1, menylänkar och länkar till tio såtidssidor finns i HTML. |
| /sakalender | Såkalender 2027 – personlig såkalender för din zon | 44 grödor med datum för zon 3 i HTML. Kalenderprenumeration (.ics) och "Skapa gratis konto". |
| /sakalender/tomat | När ska man så tomater? Såtider 2027 för zon 1–8 | Tabell för zon 1–8 med 2027-datum, länkar till zonsidor och månadskalendrar. Knappen "Planera tomater i min kalender" går till registrering med gröda och zon ifyllda. |

Såtiderna för 2027 är alltså live, i HTML och med en väg till kontot.

## Uppföljning 2026-12-05

- [#44](https://github.com/Ralibali/garden-magic-bloom/pull/44) och [#51](https://github.com/Ralibali/garden-magic-bloom/pull/51) är mergade i `main`. #44 innehåller delbara planer, planmejl och pilotanmälan; #51 lägger till en kontroll av de 92 flyttade adresserna. Merge i GitHub och publicering på domänen är separata steg.
- Lovable publicerade `main` vid `1df0374`. I mobilwebbläsare öppnade pallkrageguiden planen 120 × 80 cm. Efter byte till zon 5 återställde länken samma zon, fyra grödor och anpassat sortnamn för rädisa i en ny webbläsarsession. QR-koden gav samma länk. Planmejlets leverans och sparande i konto testades inte.
- Fem gamla adresser svarade HTTP 200 med omedelbar meta refresh och canonical till mål, inte HTTP 301. Ingen aktuell Search Console-export har granskats. Kör `npm run check:moved-pages` för att kontrollera alla gamla adresser.

## Uppföljning 2026-12-28

- ChatSEO är nu kopplat till Search Console för odlingsdagboken.com. Siffrorna finns där och ska inte läggas i detta publika repo.
- Nya titlar och svar högst upp på sidorna om pallkragens mått, sista frost, fikon, rödbeta och groddar. Såkalendern och odlingskalendern visar 2027.
- `/blogg/guide-dokumentation-jordforbattring` svarar nu på hur du förbättrar jorden. Anteckningsmallen ligger kvar längre ned.
- `/blogg/odla-pallkrage`, `/blogg/odla-chili` och `/blogg/odla-tomater` pekar på den fylligare guiden i samma ämne.
- Bedöm inte de ändrade sidorna förrän de har legat ute i cirka 90 dagar. Rätta sakfel direkt.
- Nya verktyg: `/verktyg/vaxtavstand` och `/verktyg/vaxtfoljd`. Odlingskalendern och månadssidorna har nu hela innehållet i första HTML-svaret.
- Växtavstånden har en källa per gröda i `src/lib/plantSpacing.ts`. Lägg inte till värden utan källa.
- Uppsala saknas i `ZONE_PLACES`. Lägg till orten när zonen är kontrollerad mot Svensk Trädgårds karta.
- Artiklar i kö i `content/editorial/queue/`: jord till pallkrage (30 december), sedan dahlia i plastpåse, luktärt och gula blad på tomatplantor och samplantering. Högst en ny artikel varannan dag.
- `/blogg/odla-potatis-guide` har fått en del om potatis i hink. Fyra äldre inlägg om samma ämnen pekar nu på en sida var: potatis, tomat (två) och squash.
- Paprika har egna tider i såkalendern, som nu har 45 grödor. Tidigare räknades paprika som chili i dagboken.
- Titlarna på såtidssidorna nämner utplantering och månadssidorna frågar "Vad ska man så i …?".
- Texten i HTML-svaret ligger kvar på skärmen tills sidans kod är klar (`src/lib/firstPaint.ts`). Tidigare täckte en laddskärm den.

## Prioriterade åtgärder

1. **Skaffa länkar från svenska odlingssajter**, till exempel koloniföreningar och trädgårdsföreningar. Få andra sajter länkar hit i dag.
2. **Följ upp planmejl och kontosparande.** Delningslänken är verifierad i produktion. Kontrollera faktisk leverans och att en plan går att spara i ett konto och öppna igen.
3. **Behåll flyttsidorna tills en riktig 301 finns.** Google tolkar en omedelbar meta refresh som en permanent omdirigering och anger den som ett alternativ när servern inte kan omdirigera ([Redirects and Google Search](https://developers.google.com/search/docs/crawling-indexing/301-redirects)). För de kontrollerade adresserna finns ingen verifierad serveromdirigering från Lovable. Utred värdens stöd eller en separat proxy innan flyttsidorna ersätts. Kör `npm run check:moved-pages -- --expect=server` från PR #51 innan flyttsidorna tas bort.
4. Hypotes att pröva när data finns: tydligare skillnad mellan växthus och friland på såtidssidorna för tomat, gurka och chili. Koden nämner i dag växthus för zon 7–8.

## Portföljregister 2026-12-02 (historisk ögonblicksbild)

Tabellen återger läget den 2 december. Se den daterade uppföljningen ovan för senare förändringar.

| Projekt | Domän | Repo | Publicering | Data | Läge |
|---|---|---|---|---|---|
| Hönsgården | honsgarden.se (V) | honsgarden-85030ffc (V) | main → Vercel (V) | GSC via ChatSEO (V) | Arbetsomgång 1 (vinterartikeln) klar för granskning |
| Odlingsdagboken | odlingsdagboken.com (V) | garden-magic-bloom (V) | Lovable-hosting (T) | Ingen GSC-åtkomst | Se ovan |
| Updro | updro.se (V) | updro (V) | main → Vercel (V) | Ingen GSC-åtkomst | Stor SEO-omläggning 2026-11-30 |
| Aurora Transport | auroratransport.se (V) | aurora-k (V) | main och Lovable-publicering är separata steg (V) | Ingen GSC-åtkomst | PR #67 (SEO vecka 1) väntar på godkännande |
| Aurora Media | auroramedia.se (repo) | aurora-media-lead-generation (V) | vercel.json finns (T) | ? | Inte kontrollerad live |
| Bergs Slussar Glamping | goglampingsweden.se (repo) | g-ta-kanal-glamping (V) | ? | ? | Bokningsflödet ändras just nu; inga SEO-ändringar |
| StayBoost | stayboost.se (repo) | stayboost-guest-flow (V) | Dockerfile, DEPLOY.md (T) | ? | Aktiv utveckling; inga SEO-ändringar |
| Cykelhjälpen | cykelhjalpen.se (repo) | cykelhjalpen (V) | vercel.json (T) | ? | Affärsmodellen ska kontrolleras först |

"repo" betyder att domänen kommer från canonical i repot men inte är kontrollerad live i dag.
