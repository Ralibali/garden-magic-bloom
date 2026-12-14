# Odlingsdagboken: villkor och ånger i den befintliga butiken

Denna gren bygger på butik-PR #86, commit d6a67a2. Den använder samma butik, design och API. Den ändrar inga produkter, säljartexter, betalningsnycklar eller öppningsflaggor.

## Kundflöde

Kassan kräver ett aktivt godkännande av köpvillkoren och skickar den hämtade `settings.version` som `termsVersion`, tillsammans med `accepted: true`. En ändrad varukorg nollställer godkännandet. Efter ett versions- eller regelavslag (409) hämtas katalogen igen och kunden behöver granska uppgifterna på nytt. En ny villkorsversion ger också ett nytt reservations-id. Ett nätfel behåller samma reservations-id och lagervy för ett idempotent omförsök; svaret kan ha försvunnit efter att betalsessionen skapats.

`/butik/angra` är en publik rutt. Den fungerar när katalogen är stängd. Kunden anger ordernummer, namn, beställningens e-postadress och vilka varor som avses, granskar uppgifterna och bekräftar sedan. API-anropet använder `withdraw` med `confirmed: true`. Ett misslyckat svar visas som fel och skapar inget falskt bevis. Ett godkänt svar ger ett daterat bevis som kan sparas som textfil. `sent: false` visas som obekräftat e-postutskick, medan beviset fortfarande kan sparas.

Orderlänken `/butik#order=UUID` leder till samma ångerformulär med ordernumret ifyllt. `/butik/villkor` och `/butik/integritet` visar hämtad köpinformation. Vid stängd katalog hänvisar de till orderbekräftelsen; inga nya säljarvillkor eller produktfakta uppfinns i klienten. Förhandsvisningen simulerar både köp och ånger utan API-anrop.

## Beroende och aktivering

Aurora Medias separata kanal-PR behöver installeras enligt `commerce/README.md` där. Den innehåller en ny, ännu ej installerad Lovable-migration för mejlkön. Före öppning måste den driftsatta klienten klara villkorsgodkännande, privata orderlänkar och ånger vid stängd butik. Först därefter får operatören lägga till kanalnamnet i serverns `BUTIK_CLIENT_READY_CHANNELS`. Den flaggan öppnar ingen katalog på egen hand.

Butikens befintliga synlighetsflagga lämnas oförändrad. Denna PR utför ingen publicering, migration, betalning eller e-postleverans.

## Kontroller

Butikens CI kör strikt typkontroll och den befintliga mobil-/datorvyn. `scripts/butik-contract-check.mjs` provar dessutom verklig DOM vid 375 och 1440 pixlar: godkännande, ändrad korg, gammal och ny villkorsversion, två steg före ånger, fel och omförsök, sparbart daterat bevis, stängd katalog, ordernummer från privat orderlänk och isolerad förhandsvisning. Alla externa anrop i kontraktsprovet är simulerade. Det använder inga riktiga kunduppgifter, kort eller e-postutskick.
