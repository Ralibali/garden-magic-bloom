# Odlingsdagboken: produktfakta för webb och sök

Kontrollerat 10 december 2026 mot `main` på `2ab35ff327202387c01089fa855c3e717dee2a17` och den här ändringens publika texter. Kontrollera källorna igen före nästa ändring av erbjudandet.

| Uppgift | Verifierat underlag | Källa |
| --- | --- | --- |
| Namn och domän | Odlingsdagboken, `https://odlingsdagboken.com` | [Om-sidan](../../src/pages/OmOss.tsx), [publik startsida](https://odlingsdagboken.com/) |
| Ansvarig verksamhet | Aurora Media AB, org.nr 559272-0220 | [Om-sidan](../../src/pages/OmOss.tsx) |
| Målgrupp | Svenska hobbyodlare som vill planera odlingen och spara sådder, skördar och anteckningar | [Om-sidan](../../src/pages/OmOss.tsx), [priser](../../src/pages/Priser.tsx) |
| Gratisversion | Upp till tre bäddar, tio sådder och obegränsad skördelogg | [Planjämförelse](../../src/lib/publicPricing.ts), [bäddar](../../src/pages/Beds.tsx), [sådder](../../src/pages/Sowings.tsx) |
| Plus på webben | 99 kr per år enligt den publika prissidan | [Priser](../../src/pages/Priser.tsx) |
| Provperiod | Nya konton erbjuds 14 dagars Plus utan betalkort vid registreringen | [Priser](../../src/pages/Priser.tsx), [provperiodens migration](../../supabase/migrations/20260610221614_d84c4f45-3834-4a80-92ee-da316af11d73.sql) |
| Jordkalkylator | Publik beräkning utan konto av liter, säckar och uppskattad vikt | [Kalkylator](../../src/pages/SoilCalculator.tsx), [beräkning](../../src/lib/soilCalculator.ts) |
| Från jord till bädd | Beräkningen kan följa med genom registrering till ett utkast. Användaren väljer själv att skapa odlingsplatsen. | [Överföring av val](../../src/lib/productIntent.ts), [bäddformulär](../../src/pages/Beds.tsx) |
| Kalender och råd | Såperioder och jordvikt är uppskattningar. Lokalt väder, gröda, jordtyp och fukt påverkar utfallet. | [Planens förklaring](../../src/components/PublicPlanHandoff.tsx), [jordförklaring](../../src/components/SoilExplanation.tsx) |

Priset ovan är verifierat i den publika källkoden. Den här kontrollen har inte läst Stripe live eller gjort ett köp. Kontrollera checkout, eventuella butiksköp och aktuell prissida före nya prisuppgifter eller ändrade villkor.

## Ändringen den 10 december

Jordkalkylatorn låter besökaren räkna på fler bäddar än gratisplanen tillåter. Därför anger den nu tre-bäddsgränsen bredvid vägen till appen och länkar till [Gratis och Plus](https://odlingsdagboken.com/priser). Beräkningen förblir tillgänglig utan konto.

Den HTML som skapas vid bygget hade en förklaring av kalkylen men ingen länk vidare till en odlingsplan. Den innehåller nu en vanlig länk till `/odlingsplan` och samma besked om gratisplanens gräns. I den interaktiva kalkylatorn används den befintliga länken som tar med måtten till ett bäddutkast.

Pallkrageguiden och säsongsplanerarens såflöde har egna öppna PR:er. Kontrollera deras status före nya ändringar så att samma arbete inte görs två gånger.

## Uppföljning

1. Spara Search Console-baslinjen i projektets privata arbetsunderlag, med URL, sökfrågor, period, klick, visningar och position. Lägg inte kontodata i detta publika repo.
2. Notera publicerad commit och datum när `/verktyg/jordkalkylator-pallkrage` visar rätt innehåll och länkar. Kontrollera både första HTML-svaret och den interaktiva kalkylatorn.
3. Använd kalkylatorns befintliga `cta_click` med etiketten `soil_calculator_plan_beds`. Ett klick bevisar inte en skapad bädd.
4. Följ den befintliga produktaktiviteten `first_bed_created`/`bed_created` först efter lyckat sparande. Använd behörigt lästa produktdata för aktivering och återbesök; publicera inte privata poster i rapporter eller kod.
5. Jämför samma sökfrågor och flöde efter tillräcklig datamängd. Ändra inte måttguiden igen enbart för att dess CTR är låg.

Följ befintliga [GA4- och samtyckesregler](../analytics-ga4.md). Händelser som inte skickats före samtycke får inte återskapas. Den här omgången lägger inte till någon mätleverantör eller nya händelser.

## Underlag för innehåll

Använd egna dokumenterade odlingsförlopp när de finns. Ange säsong, zon och andra förhållanden som läsaren behöver för att bedöma exemplet. Märk räkneexempel och uppskattningar tydligt. Påstå inte att en kalendertid garanterar groning eller skörd, och skapa inte nya sidor för en fråga som en befintlig sida redan besvarar.
