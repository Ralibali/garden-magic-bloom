# Odlingsupplevelse – 10 december 2026

## Syfte och beteende

Besökare behöver kunna se hur dagboken hjälper dem genom en säsong. Inloggade odlare behöver se sin egen utveckling och komma direkt till nästa relevanta handling.

- Startsidan visar en interaktiv exempelodling med sådd, foton, påminnelse och skörd. Exempeldata är tydligt märkta. Alla demoändringar stannar i komponentens lokala tillstånd; inga odlingsposter sparas.
- Översiktens odlingskort visar första och senaste distinkta fotot från den aktuella användarens odling. Ett enda foto visas som ett enda foto. Saknade foton får en ärlig tomvy.
- Sparade påminnelser, planerad sådd och uppskattade skötselbehov leder vidare till befintliga funktioner. Uppskattningar är märkta och används inte som påståenden om växtens hälsa.
- Platsfiltret tillämpas innan antalet kort begränsas. Navigation till foto, sådd och odling behåller kontots och odlingens sammanhang.
- Kontobyten återställer kortens lokala tillstånd. Bildfrågor är kontobundna; trasiga eller utgångna bildlänkar kan hämtas igen.
- Bekräftat sparade dagboksanteckningar och foton får egna, samtyckesstyrda analys­händelser. Redigeringar, fel och återhämtade dubbletter ger inga nya skapandehändelser. Ingen anteckningstext, bild, filnamn eller användaridentifierare ingår i dessa händelser.

Designunderlag: Juice `gen_WrQbYRE6dQ8ZqUiqnPLHNXzl`, med projektets befintliga typografi och färger. De två publika exempelbilderna är lokalt optimerade WebP-filer från projektets tidigare Juice-underlag. Inloggade kort använder endast användarens egna foton.

## Verifiering före publicering

- 124 testfiler, 795 tester godkända, inklusive kontoisolering, fotourval, navigationsdata, samtycke, dubbletter och demosidans interaktioner.
- TypeScript-kontroll godkänd. Lint har inga fel; 11 befintliga Fast Refresh-varningar kvarstår.
- Produktionsbygget godkänt med 351 förgenererade HTML-sidor och sitemap-/värdkontroller.
- Startsidan kontrollerad i webbläsare vid 320, 390 och 1440 pixlar: ingen horisontell överströmning, laddade bilder, tangentbordsnavigering, fokus efter programmatisk flikväxling och fungerande lokal demo.
- Den byggda startsidans mörka tema och interaktioner kontrollerade i webbläsare.
- 17 separata webbläsarkontroller av den verkliga komponenten för inloggade odlingskort: mobil/dator, foto- och tomvyer, fel/omförsök, platsfilter och förifylld navigering. Testerna använde isolerade testdata och blockerade externa anrop.
- Förgenererad HTML och JavaScript-uppstart kontrollerade för `/funktioner`, `/hur-det-fungerar` och `/vaxter/arta` mot produktionsbygget med Playwright. Projektets Chromium CLI-baserade `test:hydrate` kunde inte slutföras i körmiljön; motsvarande sidkontroller genomfördes med den fungerande Playwright-webbläsaren.

Inga databasmigrationer behövs. Tester har inte skapat poster i riktiga användarkonton. Analys­händelsernas villkor och innehåll är testade; mottagning i den externa GA4-egendomen är inte verifierad här. Faktisk aktivering och återkomst kan utvärderas först efter användning.

## Publicering och kontroll

Ändringen ska gå via GitHub-kontroller och därefter publiceras i befintligt Lovable-projekt `57180308-833a-4411-a64b-9d965797edb1`. Kontrollera aktuell commit i projektet före publicering. `is_published` räcker inte för att bekräfta att den senaste versionen är live.

Efter publicering ska `/_prerender-manifest.json` ha nytt publicerings-ID och nya byggfiler. Startsidan ska innehålla `data-product-preview="season-journey-v1"`, och dess laddade JavaScript ska tillhöra samma publicering. Kontrollera även att exempelbilderna och den interaktiva visningen fungerar på den publika domänen.
