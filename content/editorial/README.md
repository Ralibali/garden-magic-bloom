# Egen redaktion och publicering

ChatGPT skriver och källkontrollerar nya svenska artiklar. Grundtakt: högst en ny artikel per sajt varannan dag. En enda återkommande redaktionell uppgift samordnar de tre befintliga sajterna. Ingen extra Grok-bot och ingen extern betald modellnyckel krävs för denna arbetsväg.

## Före varje artikel

Läs aktuellt main, denna instruktion, konfigurationen och hela artikelinventeringen i sajten. Jämför sökintentioner, inte bara rubriker. Prioritera frågor som hjälper rätt besökare att använda den befintliga produkten eller välja relevant utrustning. Skriv originaltext med en användbar mall, checklista eller tydligt arbetsflöde. Hitta inte på erfarenhet, tester, försäljning, ranking eller expertgranskning. Läs aktuella primärkällor och skriv ut källänkar i artikeln. Sätt verkliga datum för kontroller. Bevara gamla publiceringsdatum vid flytt.

## Affiliate

Använd enbart program godkända för den exakta webbplatskanalen. Hönsgårdens kanal får inte användas på Odlingsdagboken eller AgilityManager. Hämta länken i Adtraction och spara verifierat program, kanal, destination och kontrolldatum. Lägg artikelns slug i EPI 1. Välj så många relevanta köpvägar som hjälper läsaren; en provisionsnivå gör inte en irrelevant produkt lämplig. Skriv annonsinformation före den första annonslänken och använd rel=sponsored. Ange inga osäkrade aktuella priser eller lagersaldon. Kontrollera destinationssidan och ersätt utgångna erbjudanden. Kontrollera programstatus igen minst månadsvis före nya affiliatelänkar. Ändra aldrig kanal-ID på en befintlig länk genom gissning.

## Publiceringsväg

1. Hämta senaste main och aktuell publicerad artikelinventering. Skapa en avgränsad arbetsgren.
2. Spara originalartikeln i content/editorial/articles/<slug>.json. Använd befintlig egen bild. Inga externa Soro-bilder i nytt innehåll.
3. Kör npm run editorial:check och nödvändiga bygg-/CI-kontroller. Lämna in exakt commit för separat granskning i den gemensamma kön (Hönsgårdens `content/editorial/COORDINATOR.md`). Granskaren prövar den faktiska artikeln och produktlänkarna. Bara den godkända versionen får publiceras.
4. Hönsgården och Odlingsdagboken: kör node scripts/editorial-publisher.mjs sql <artikel.json>. Exekvera den exakta SQL:en genom den autentiserade Lovable-databasanslutningen till projektet i config.json. Verktyget skapar enbart nya artiklar; samma innehåll kan köras igen utan en dubblett. Konflikter ska utredas och får inte kringgås med upsert eller radering. Bekräfta efteråt slug, titel, content-hash och is_published med en separat SELECT. Endast titel/slug räcker inte som verifiering.
5. AgilityManager: uppdatera src/content/editorial.generated.json från de granskade JSON-filerna, sorterade efter filnamn. Befintliga artiklar i articles.ts bevaras.
6. Publicera källorna genom GitHub-gren och PR. Respektera aktuell main, CI och merge-regler. Merge till main ingår i ägarens instruktion att publicera. Vänta tills Lovable-projektets latest_commit_sha motsvarar publicerad main innan lovable_deploy_project.
7. Kontrollera den riktiga domänen: HTTP 200, rätt H1 och artikeltext redan i HTML-svaret, unik canonical, rätt robots, sitemap, bilder och fungerande produkt-CTA. Kontrollera också browser-renderingen. En skapad fil eller PR är inte en publicerad artikel.
8. Rapportera verklig URL och resultat. Vid fel: sluta publicera fler artiklar på den berörda sajten och rapportera den konkreta spärren. Skapa aldrig en alternativ skrivväg som skriver över data.

## Verifierbar status efter publicering

`status: ready` i en artikelfil betyder att skribenten anser texten klar för granskning. Godkännandet finns bara i kön, kopplat till exakt commit och text-hash. Ingen av dem betyder att texten finns på den riktiga domänen. Uppdatera inte ett arbetsuppdrag till klart förrän den publicerade versionen har en verifieringsrapport med `status: live_verified`, rätt `source_commit` och rätt `release_id`.

Arbetsflödet **Editorial live verification** körs automatiskt när en artikelfil ändras på main. Det väljer just de ändrade artikelfilerna och bygger ett release-manifest från deras granskade text, metadata och länkar. Ändringar som bara berör skript eller konfiguration ger en uttrycklig överhoppning, inte ett kvitto på publicering. Pull requests validerar källor och tester; opublicerade utkast behöver inte finnas i produktion för att en PR ska kunna granskas.

Efter databaspubliceringen och sajtens vanliga publicering kan en kontroll också köras manuellt med `slugs` i arbetsflödet, eller lokalt:

```bash
mkdir -p artifacts/editorial-live
node scripts/editorial-release.mjs --slugs=artikelns-slug > artifacts/editorial-live/release.json
node scripts/verify-editorial-live.mjs --release=artifacts/editorial-live/release.json --wait=900 --browser
```

Detta är en läsande kontroll. Den använder samma publika databasanslutning som sajtens förrendering och behöver ingen ny modellnyckel eller skrivnyckel. Den ändrar inte innehåll eller startar en separat publicering. Browser-kontrollen använder Playwright; GitHub-arbetsflödet installerar en isolerad version automatiskt.

Kontrollen följer ordningen databas → HTML på den riktiga domänen → webbläsare i desktop och mobil. Databasens innehåll måste stämma med hela den granskade textens SHA-256. HTML-svaret måste innehålla samtliga granskade textavsnitt i själva artikeln, rätt metadata, canonical, sitemap, robots, bild och interna länkar. Text som bara ligger i JavaScript-data räknas inte. Om databasen är rätt men sidan inte uppdaterats väntar kontrollen på sajtens vanliga publicering i högst 15 minuter.

`artifacts/editorial-live/report.json` innehåller separata resultat för databas, HTML och webbläsare samt kontrolltid och versions-ID. En databasinsättning ger högst `database_verified`; HTML-kontroll utan webbläsare ger högst `html_verified`; en förhandsvisning kan aldrig ge `live_verified`. Ett tomt manifest godkänns aldrig. Rapport, exakt manifest och skärmbilder sparas som GitHub-artefakten `editorial-live-verification` i 30 dagar. Samordnaren sparar den relevanta verifieringen i uppdragets beständiga historik innan artefakten löper ut.

Ny granskning eller nytt innehåll ger ett nytt release-ID. Vid konflikt eller verifieringsfel ska uppdraget behålla det misslyckade steget och orsaken. Samma färdiga artikel ska inte skapas under en ny slug som återförsök.

## Fortlöpande SEO-arbete

Varje körning: kontrollera föregående publicering, indexerbar HTML, sitemap, canonical, bildägande och relevanta interna länkar. Före ny artikel: jämför avsikten med befintligt innehåll och välj en obesvarad fråga. Länka till minst en relevant befintlig guide samt en verklig produktfunktion.

Varje vecka: använd Search Console om en autentiserad anslutning faktiskt finns; jämför senaste 28 dagar med föregående 28 för sidors visningar, klick och sökfrågor. Saknas åtkomst ska det uttryckligen stå att organisk effekt inte kan mätas. Prioritera uppdatering av en befintlig relevant sida framför ännu en liknande artikel. Gör innehållsuppdateringar i separat PR med den gamla texten tillgänglig för jämförelse. Publikationsverktyget får inte användas för att kringgå create-only-skyddet.

Följ affiliate-klick per artikel från befintlig spårning och faktisk godkänd provision från Adtraction per EPI när kontot är tillgängligt. Håll klick, väntande provision och godkänd provision åtskilda. Beräkna intäkt per klick bara med korrekt period och faktisk data. Föreslå nästa insats utifrån relevans, faktisk efterfrågan och intäkt per arbetstimme; ge inga löften om ranking eller intäkt.

## Soro-flytt

De gamla texterna finns i tidigare sparat flyttarkiv. content/editorial/migration innehåller endast de saknade native-posterna som ska bevaras, inte nya ChatGPT-artiklar. soro-media-map.json kopplar varje källa till dess egna bildfil. Gamla ?post-länkar går via klientomdirigering till den native-artikeln; detta är inte en verifierad HTTP 301. Soro-jobben pausas vid bytet, inte andra jobb. Abonnemang kan avslutas först efter kontroll av alla gamla texter/bilder, riktiga URL:er och aktiv ersättande publicering. Återaktivera inte gamla Soro-upsert-jobb som en automatisk retry.

## Publiceringskö

Nästa originalartikel finns i `queue/`. Filer där är utkast och räknas inte som publicerade. Följ `queue/README.md`, kontrollera senaste publicering före varje körning och publicera högst en ny artikel per sajt varannan kalenderdag i Europe/Stockholm.
