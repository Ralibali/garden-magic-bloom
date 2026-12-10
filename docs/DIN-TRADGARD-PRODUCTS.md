# Förberedda produkter från Din Trädgård

## Status 2026-12-10

Åtta verkliga produktnamn och destinationssidor har kontrollerats hos Din Trädgård.
Den aktuella Addrevenue-relationen är ännu inte verifierad i partnerkontot.
`DIN_TRADGARD_PRODUCT_ACTIVATION.enabled` är därför `false` i
`src/lib/dinTradgardProducts.mjs`. De nya länkarna visas varken i publika
placeringar eller i databasdrivna produkttips innan flaggan ändras.
Admin kan spara inaktiva produktutkast men inte aktivera dessa länkar.

Det befintliga generiska erbjudandet behålls. Dess konfigurerade länk är
`https://addrevenue.io/t?a=985743&c=3467735`; repots tidigare godkännandekommentar
är inte en ny kontroll av dagens programstatus. Kanal **3467735** hör till denna
konfiguration för Odlingsdagboken. Använd inte Hönsgårdens kanal eller feednyckel.

Read-only-kontrollen av produktkatalogen fann noll aktiva produkter och åtta
inaktiva exempelrader. Inga databasrader har ändrats av detta arbete.

## Produkter och placeringar

Manifestet är gemensam källa för inaktiva databasförslag och publika länkar.
Produkter får inga statiska pris- eller lagersaldon, eftersom katalogen saknar
automatisk uppdatering och fält för prisets aktualitet. Bilder har lämnats tomma.

| Produkt | Kontrollerad destinationssida | Förberedd placering |
| --- | --- | --- |
| Gardena Classic Planterspade, 8 cm | https://dintradgard.se/produkt/classic-planterspade-8cm/ | Gurkguide, majkalender, Gro |
| Gardena Classic Rotjärn | https://dintradgard.se/produkt/classic-rotjarn/ | Majkalender, Gro |
| Gardena Ogräsupptagare | https://dintradgard.se/produkt/ograsupptagare/ | Majkalender, Gro |
| Gardena Comfort Multisprinkler | https://dintradgard.se/produkt/comfort-multisprinkler/ | Gurkguide, Gro |
| Gardena Premium SuperFLEX, 20 m 1/2 tum | https://dintradgard.se/produkt/premium-superflex-20-m-1-2/ | Vattningschecklista, gurkguide, Gro |
| Gardena Snabbkontakt, 1/2 tum | https://dintradgard.se/produkt/snabbkontakt-1-2/ | Vattningschecklista, Gro |
| Gardena Stoppkontakt, 1/2 tum | https://dintradgard.se/produkt/stoppkontakt-1-2/ | Vattningschecklista, Gro |
| Gardena Handspridare M | https://dintradgard.se/produkt/handspridare-m/ | Gro vid relevanta nyckelord, som gräsfrö |

Tre länkar läggs till inuti vardera befintligt annonsmärkt erbjudande på
`/blogg/vattningsvakt-checklista-tradgard`, `/blogg/odla-gurka-vaxthus-guide` och
`/odlingskalender/maj` när flaggan aktiveras. Samma renderer används i webbläsaren
och prerender. Annonsmärkningen och den generiska butikslänken finns kvar.

## Skapa granskningsbar SQL

```sh
node scripts/stage-din-tradgard-products.mjs
```

Kommandot skriver endast SQL till stdout. Det ansluter inte till databasen och
används inte av migrations- eller byggflödet. Alla nya rader får `active = false`,
`price_label = NULL` och `image_url = NULL`. Fasta UUID:er och kontroller av
befintliga länkar gör återkörning oförstörande. Exempelrader lämnas orörda.

## Aktivering efter verifiering

1. Bekräfta i Addrevenue att relationen för annonsör **985743** och kanal
   **3467735** är aktiv och tillåter produktlänkar. Dokumentera datum och
   kontrollresultat utan API-token eller hemlig feednyckel i repot.
2. Kontrollera destinationssidorna igen. Använd kanalens faktiska `trackingLink`
   om feed/API ger ett annat format. De förberedda länkarna följer den officiella
   dokumentationens `u`-parameter för URL-kodad destination.
3. Granska SQL-utdata innan eventuell databasimport. Aktivering av databasrader
   och ändring av flaggan är separata, avsiktliga steg. Databasraderna styr Gro;
   manifestets flagga styr också de publika, prerenderade placeringarna.
4. Ändra flaggan först efter verifieringen, bygg om och publicera för att både
   webbläsare och prerender ska få samma status. Avaktivera flaggan och publicera
   om ifall relationen senare upphör.

Primärkälla för länkformat och kanalavgränsning:
[Addrevenue API-dokumentation](https://addrevenue.io/en/developers), avsnitten
`/products`, `/productfeeds` och `/relations`. Produktlänksexemplet använder `u`.
En feed kan innehålla en särskild `k`-nyckel; ändra inte en annan kanals feed-URL.
