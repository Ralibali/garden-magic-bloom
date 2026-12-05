# SEO-läge Odlingsdagboken

Uppdaterad 2026-12-05 av Claude. Märkning: **V** = kontrollerad 2026-12-02 eller senare (datum anges där det är senare), **T** = tidigare uppgift som inte är kontrollerad i dag, **?** = okänd.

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

## Inte kontrollerat

- HTTP-statuskoden för de flyttade sidorna. Arbetsmiljön når inte domänen direkt, och WebFetch visar inte statuskoder. Kontrollera med `npm run check:moved-pages` från PR #51, som går igenom alla 92 gamla adresser.
- Sökdata. Utan Search Console går det inte att säga vilka såtidssidor som får visningar inför våren.

## Öppna PR:er som påverkar vårens trafik

| PR | Innehåll | Läge |
|---|---|---|
| #44 | Såkalender 2027 med delbara planer, planmejl och pilotanmälan | 2026-12-05: main är inmergad och konflikterna i `Sakalender.tsx` och `scripts/prerender.mjs` är lösta. Båda ändringarna finns kvar: delbara planer och sparande från PR:en, zonen som följer besökaren och datum per säsong från main. 527 tester, databasprovet och produktionsbygget går igenom lokalt. Enligt PR-texten finns databasdelen redan. |
| #51 | Kontroll av flyttade adresser och läget för 301 hos Lovable | 2026-12-05. Ändrar inget på sajten. |
| #43 | Förrendera publika sidor, zon 3–8 och samla månadsadresser | 3 commits, 11 efter main. Troligen delvis ersatt av senare arbete. |

## Prioriterade åtgärder

1. **Ge åtkomst till Search Console** för odlingsdagboken.com (lägg till egendomen i ChatSEO eller dela en export med sidor och frågor för 28 + 28 dagar). Utan den går det inte att prioritera vårens sidor på belägg.
2. **Beslut om PR #44 före januari.** Planlänkar och planmejl är vårens väg från såkalendern till ett konto. Om den ska med behöver den läggas om på dagens main och testas.
3. **Behåll flyttsidorna tills en riktig 301 finns.** Google tolkar en omedelbar meta refresh som en permanent omdirigering och anger den som ett alternativ när servern inte kan omdirigera ([Redirects and Google Search](https://developers.google.com/search/docs/crawling-indexing/301-redirects)). Lovable kan inte svara med 301 för en enskild adress. En riktig 301 eller 308 kräver antingen egen Cloudflare framför Lovable (proxyläge och Redirect Rules) eller en flytt till Vercel. Kör `npm run check:moved-pages -- --expect=server` från PR #51 innan flyttsidorna tas bort.
4. Hypotes att pröva när data finns: tydligare skillnad mellan växthus och friland på såtidssidorna för tomat, gurka och chili. Koden nämner i dag växthus för zon 7–8.

## Portföljregister 2026-12-02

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
