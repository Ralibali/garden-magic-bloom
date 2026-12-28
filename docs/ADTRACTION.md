# Adtraction för Odlingsdagboken

## Verifierat läge 2026-12-10

Adtractions anslutna partnerverktyg visar kanalen **2068978800** för
`https://odlingsdagboken.com` som `rejected`, med `isFinal: true`,
`canResubmit: false` och `canRequestReview: false`.

Angivet skäl: kanalens innehåll bedömdes inte relevant för Adtractions varumärken
eller vertikaler. Detta är kanalens status, inte ett avslagsbeslut för en enskild
butik. Ett godkännande för Hönsgården eller AgilityManager gäller inte här.

Appens produktrekommendationer undertrycker därför identifierade Adtraction-länkar
även om en produkt är markerad aktiv i databasen. Administratören kan spara ett
utkast men inte aktivera en sådan produkt. Inga databasrader ändras automatiskt.
Det befintliga Addrevenue-erbjudandet för Din Trädgård hanteras separat och bevaras.

## Butiker att söka när kanalen är godkänd

Wexthuset har sitt program hos Adtraction: https://adtraction.com/se/annonsor/1577762832 (kontrollerat 2026-12-28). Butiken säljer fröer, odlingstillbehör och växthus. Den passar guiderna om förodling, växtbelysning och växthus. Kanalens status har inte kontrollerats igen efter 2026-12-10.

## Nästa steg för anslutningen

Kontakta Adtraction via supportchatten i det befintliga partnerkontot och be om en
manuell bedömning av den aktuella webbplatsen. Enligt Adtractions
[vägledning för nekade kanaler](https://help.adtraction.com/en/articles/11970250-what-can-i-do-if-my-channel-is-rejected)
kan supporten kontaktas för ny bedömning efter väsentliga förbättringar. Det gäller
även om kontots kanalverktyg inte erbjuder en knapp för ny ansökan. En kontakt
innebär inte ett godkännande. Utkastet nedan är inte skickat.

> Hej! Kan ni bedöma Odlingsdagboken på nytt? Vår kanal 2068978800,
> https://odlingsdagboken.com, har status nekad med motiveringen att innehållet inte
> är relevant för era varumärken eller vertikaler. Webbplatsen hjälper svenska
> hobbyodlare med planering, fröinventering, sådd, växtvård och dokumentation.
> Vi vill använda tydligt annonsmärkta, relevanta butikslänkar i våra guider om
> odling och utrustning. Kan ni titta på dagens innehåll och ange vad som behöver
> uppfyllas för att kanalen ska kunna godkännas?

Den publika startsidan kontrollerades 2026-12-10 och presenterar såkalender,
såguider (bland annat tomat och chili), månadskalender, zon- och frostguider samt
jordkalkylator utan krav på konto. Detta ger konkreta exempel på relevans för
odling. Vi har inte verifierat vilka delar som tillkom efter det ursprungliga
avslaget och ska inte påstå ett visst förbättringsdatum.

Relevanta landningssidor, med motsvarande rutter i repot:

- `https://odlingsdagboken.com/sakalender` – planering av sådd.
- `https://odlingsdagboken.com/odlingskalender` – odlingsuppgifter månad för månad.
- `https://odlingsdagboken.com/verktyg/jordkalkylator-pallkrage` – jordmängd för pallkrage.

Kontrollera även att följande artiklar är publicerade och öppna utan konto innan
de bifogas. Filer eller rutter i repot är inte i sig ett bevis på att en enskild
artikel ligger live:

- `/odlingskalender/maj` – konkreta odlingsuppgifter under maj.
- `/blogg/odla-gurka-vaxthus-guide` – guide om gurka i växthus.
- `/blogg/vattningsvakt-checklista-tradgard` – plan för bevattning under bortavaro.
- `/blogg/froinventering-infor-nasta-sasong` – inventering före nästa fröinköp.

## När kanalen godkänts

1. Verifiera godkännandet för rätt domän och kanal i Adtraction.
2. Verifiera därefter godkännande och aktuella villkor per butik/program.
3. Skapa produkt- eller kategorilänkar genom Adtraction för **denna kanal**.
   Använd inte Hönsgårdens eller AgilityManagers länkar.
4. Ersätt avslagsgrinden i `src/lib/affiliateEligibility.ts` med en explicit lista
   över verifierade program, kanaler och spårningsdomäner. Ta inte bara bort
   kontrollen. Lägg till regressionstester för rätt kanal och godkännande.
5. Börja med få relevanta erbjudanden: fröförvaring efter fröinventering,
   såutrustning vid förodling och bevattning efter att användaren identifierat ett
   faktiskt behov. Granska destinationssida, produktens användning och eventuellt
   pris innan produkten aktiveras.
6. Sätt ett icke-personligt EPI per placering när Adtraction skapar länken. Skicka
   inte namn, kontouppgifter, chattinnehåll eller odlingsanteckningar i EPI.

Alla publika produktlänkar använder `rel="sponsored noopener noreferrer"` och
synlig annonsmärkning. Den interna klickmätningen följer webbplatsens befintliga
samtycke och spärr för privata rutter och nativeappen. Ett vanligt länkklick
fungerar oberoende av om den interna mätningen är tillåten.

## Tekniska rättningar

- Alla tre produktplaceringar använder samma frågenyckel och samma kompletta
  datamodell. Gros nyckelord försvinner inte när en annan placering har fyllt
  cachen först.
- Felaktiga URL:er och identifierade Adtraction-erbjudanden filtreras före
  rendering. HTTPS och avsaknad av inloggningsuppgifter krävs för en produktlänk.
- Aktivering, redigering och borttagning invaliderar den publika produktcachen.
- Befintligt redaktionellt publiceringsflöde saknar fortfarande tillåtna
  Adtraction-program för denna sajt och ska fortsätta neka sådana artikelänkar.

Spärren omfattar de databasdrivna produktplaceringarna och deras admin. Den är inte
en generell omskrivare för alla länkar i fritt artikelinnehåll. Framtida importer
och manuella artikeländringar behöver fortfarande granskas innan publicering.
