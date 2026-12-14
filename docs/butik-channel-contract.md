# Odlingsdagboken: villkor och ånger i den befintliga butiken

Denna gren bygger på butik-PR #86, commit d6a67a2. Den använder samma butik, design och API. Den ändrar inga produkter, säljartexter, betalningsnycklar eller öppningsflaggor.

## Kundflöde

Kassan kräver ett aktivt godkännande av köpvillkoren och skickar den hämtade `settings.version` som `termsVersion`, tillsammans med `accepted: true`. En ändrad varukorg nollställer godkännandet. Efter ett versions- eller regelavslag (409) hämtas katalogen igen och kunden behöver granska uppgifterna på nytt. En ny villkorsversion ger också ett nytt reservations-id. Ett nätfel behåller samma reservations-id och lagervy för ett idempotent omförsök; svaret kan ha försvunnit efter att betalsessionen skapats.

`/butik/angra` är en publik rutt. Den fungerar när katalogen är stängd. Kunden anger ordernummer, namn, beställningens e-postadress och vilka varor som avses, granskar uppgifterna och bekräftar sedan. API-anropet använder `withdraw` med `confirmed: true`. Ett misslyckat svar visas som fel och skapar inget falskt bevis. Ett godkänt svar ger ett daterat bevis som kan sparas som textfil. `sent: false` visas som obekräftat e-postutskick, medan beviset fortfarande kan sparas.

Orderlänken `/butik#order=UUID` leder till samma ångerformulär med ordernumret ifyllt. `/butik/villkor` och `/butik/integritet` visar hämtad köpinformation. Vid stängd katalog hänvisar de till orderbekräftelsen; inga nya säljarvillkor eller produktfakta uppfinns i klienten. Förhandsvisningen simulerar köp och ånger endast i utvecklingsläge eller en uttryckligen byggd offlineprovfil. `?forhandsvisa=1` kan inte aktivera exempelvaror eller simulerad ånger i ett produktionsbygge; där används alltid serverns katalog och bekräftelse.

## Beroende och aktivering

Aurora Medias kanalversion behöver vara driftsatt enligt `commerce/README.md` där. Mejlkömigrationen är installerad via Lovable och versionsförd som Drizzle 0002 i Aurora Media. Före öppning måste den driftsatta klienten klara villkorsgodkännande, privata orderlänkar och ånger vid stängd butik. Först därefter får operatören lägga till kanalnamnet i serverns `BUTIK_CLIENT_READY_CHANNELS`. Den flaggan öppnar ingen katalog på egen hand.

Integrationen med main `1428cc600e27e37bc2e0678dd3bf72efa3791eb7` bevarar vattningspassen, `/auth/garden-care`, privat GA4-hantering, kontoexport och migrationshistoriken 0000/0001. Butikens fyra publika rutter ligger kvar utanför inloggningsskyddet. Footerlänken kräver fortfarande `VITE_AURORA_BUTIK=true`; ingen öppningsflagga har ändrats.

Butikens befintliga synlighetsflagga lämnas oförändrad. Denna PR utför ingen publicering, migration, betalning eller e-postleverans.

## Kontroller

Butikens CI kör strikt typkontroll och den befintliga mobil-/datorvyn. `scripts/butik-contract-check.mjs` provar dessutom verklig DOM vid 375 och 1440 pixlar: godkännande, ändrad korg, gammal och ny villkorsversion, två steg före ånger, fel och omförsök, sparbart daterat bevis, stängd katalog, ordernummer från privat orderlänk och isolerad förhandsvisning. Alla externa anrop i kontraktsprovet är simulerade. Det använder inga riktiga kunduppgifter, kort eller e-postutskick.

Samma prov bygger även den riktiga butikskomponenten med Vite i produktionsläge och kontrollerar att preview-parametern fortfarande ger serverstyrd stängd katalog utan produktkort samt serverbekräftad ånger.
