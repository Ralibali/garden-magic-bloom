# Vattningspass

Vattningspasset återanvänder Hönsgårdens idé med tidsbegränsad hjälp och daglig återrapportering. Odlingsdagboken har egen datamodell för odlingsplatser. Ett pass skapar inget medlemskap och ändrar inga sådder, skördar eller privata anteckningar.

## Användning

Under **Mina odlingsplatser → Hjälp med vattningen** skapar ägaren en period på högst 90 dagar, väljer egna odlingsplatser och beskriver uppgifter för morgon eller kväll. Det finns ingen förvald mängd vatten. Hjälparen följer odlarens instruktioner och väljer **Vattnat**, **Behövde inte vatten** eller **Problem upptäckt**. Problem kräver en anteckning. Ingen automatisk avisering skickas; sidan ber hjälparen att kontakta odlaren också.

Länken fungerar utan konto. Den visas en gång när passet skapas och ska sparas eller delas då. En borttappad länk ersätts genom att återkalla passet och skapa ett nytt. Alla som får länken kan läsa de delade instruktionerna och kvittera uppgifterna. Privata kontouppgifter och andra odlingsplatser lämnas aldrig ut. Ägaren ser de 20 senaste kvitteringarna per pass, bland de 50 senast skapade passen. Vyn hämtar ny status varje minut och har även en manuell uppdatering.

## Databas och behörighet

Grundmigration: `supabase/migrations/20261214220000_garden_care_passes.sql`. Den installerades den 14 december 2026 som `drizzle/migrations/0000_garden_care_passes.sql`. Root verifierade RLS, tabellrättigheter och funktionsrättigheter i den riktiga databasen. Inga provposter skapades. Migrationen behöver bara befintliga `auth.users` och `public.beds`. Den är oberoende av den äldre delningsmigrationen och dess byggflagga.

Tillägget `20261214225000_garden_care_export.sql` installerades samma dag som `drizzle/migrations/0001_garden_care_export.sql`, med identisk SHA256 `efdb85061235e88379fe3bd816c4168dac9d3930b67164b019d19b994cd2dc36`. Root verifierade exportfunktionens ägarbehörighet, nekad anonym åtkomst och indexet i produktionen. Det ger ägarens befintliga kontoexport hela passhistoriken, en komplett passpost per sida. Ingen länkkod eller hash exporteras. Alla kvitteringar tas med även om de är äldre än de 20 som visas i appen. Exporten avbryter vid kontobyte och flaggar en ofullständig del om ett anrop misslyckas. Tillägget indexerar också kopplingen till odlingsplatsen.

Tre nya tabeller ligger i ett privat schema med RLS och utan direkta rättigheter för `anon` eller `authenticated`. Smala RPC-funktioner kontrollerar ägare, token, datum och uppgift. Endast en hash av länkkoden sparas. Ägaren kan ha högst 20 ännu giltiga pass; varje pass har högst 30 uppgifter. Validering och en låsning per ägare förhindrar att samtidiga anrop går runt gränsen.

Databasen bestämmer dagens datum i `Europe/Stockholm`. Kvittering och återkallande låser samma passrad. En uppgift kan kvitteras en gång per dag; ett återförsök returnerar det första kvittot och skriver aldrig över det. Uppgift och pass binds med en sammansatt främmande nyckel. En borttagen odlingsplats försvinner från hjälparens uppgifter; redan sparade kvitteringar ligger kvar i ägarens rapport. Kontoradering tar bort pass och kvitteringar med kaskad.

Länkkoden ligger i URL-fragmentet och tas bort ur adressfältet när sidan öppnas. Den sparas endast i flikens sessionStorage för omladdning. Ett uttryckligt nytt men ogiltigt fragment kan inte öppna ett gammalt pass. Om lagring blockeras kan en direktlänk fortfarande öppnas. Gästsidan har `noindex`, `no-referrer` och ingen GA4- eller Google Ads-initiering. API-svaren cachas inte av service workern.

## Installera och aktivera

1. Båda migrationerna är redan installerade i **Odlingsdagbokens** databas, Lovable-projekt `57180308-833a-4411-a64b-9d965797edb1`, och ska inte köras om där. För en ny miljö installeras grundmigrationen före exporttillägget med vanlig migrationshistorik. Den separata Supabase-anslutningens StayBoost-databas är fel projekt.
2. Ägar-/gästbehörighet, återkallande och kvitteringar har kontrollerats med separata roller lokalt. Produktionens schema och rättigheter är verifierade utan provposter. Lägg inte till öppna tabellpolicyer för att göra RPC-anropen åtkomliga.
3. Webbappen har nu funktionen på som standard efter den verifierade installationen. `VITE_GARDEN_CARE_ENABLED=false` stänger den vid ett nytt bygge. Med avstängd flagga visas ingen ny kontroll i appen och gästsidan förklarar att funktionen inte är öppnad. Ägarens dataexport finns kvar även när vyn är avstängd.
4. Kontrollera skapande, öppning i en annan webbläsare, kvittering, omladdning och återkallande på den publicerade domänen.

Återställning: stäng byggflaggan och bygg om. Då döljs ägarfunktionen och hjälparen får ett tydligt besked. Radera inte befintliga pass eller historik. För att omedelbart stänga ett specifikt pass använder ägaren återkallande. Det kräver inget nytt webbbygge.

## Kontroller

PGlite-proverna kör den faktiska migrationsfilen med separata databasroller. De omfattar annan ägares plats, blandade uppgifter och transaktionsrollback, anonym åtkomst, korsade pass/uppgifter, dubbeltryck, fel datum, start/slut, indraget pass och borttagen bädd. UI-proverna kontrollerar kvitto efter verkligt API-resultat, bevarad text vid sparfel, obligatorisk problemtext och bekräftat återkallande.

Ett separat test använder två verkliga PostgreSQL-anslutningar. Det kräver en tom lokal databas vars namn börjar med `garden_care_test_`, och paketet `pg` i testmiljön. Sätt `GARDEN_TEST_POSTGRES_URL` och kör `node scripts/verify-garden-care-concurrency.mjs`. `GARDEN_TEST_PG_DRIVER` kan ange en absolut sökväg till en separat installerad `pg`-modul. Testet avvisar alla adresser utom localhost. Det ser i `pg_stat_activity` att den andra anslutningen väntar på låset innan den första transaktionen släpps.

Ordinarie kontroller: `npm run typecheck`, `npm run lint`, `npx vitest run --maxWorkers=2` och `npm run build`. Bygg även med den nya flaggan aktiv före aktivering. Testresultat är inte bevis på att en produktionsmigration eller publicering har genomförts.
