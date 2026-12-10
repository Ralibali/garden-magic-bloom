# Första fotot, enklare fotouppladdning och ortsval

## Beteende

- Efter den första bekräftat sparade sådden visas ett frivilligt nästa steg: **Lägg till foto** eller **Senare**. Uppmaningen kräver en bekräftat tom tidigare sålogg. Den använder serverns sparade sådd och navigerar med rätt konto, sådd och bädd.
- Fotodialogen visar vald odling och datum direkt. När en odling redan är vald ligger extra inställningar under **Ändra datum eller odling**. Bildtexten är frivillig.
- Statiska JPEG-, PNG- och WebP-filer från 256 KiB kan optimeras lokalt till högst 2048 pixlar på längsta sidan, utan uppskalning. En mindre fil används bara när resultatet faktiskt tar mindre plats. PNG/WebP behåller alpha. Animerade bilder, övriga format, små filer och misslyckad bearbetning behåller originalfilen. HEIC konverteras inte och generell HEIC-visning utlovas inte.
- Endast en fullstor bild bearbetas åt gången. Byte av bild, stängd dialog och kontobyte gör gamla resultat ogiltiga. Omförsök återanvänder samma bearbetade fil, objektväg och post-ID.
- En tom databasrespons behandlas som obekräftad. Samma post läses tillbaka; om den inte kan bekräftas får användaren försöka igen. Dialogen visar inte framgång för ett obekräftat foto eller en obekräftad ändring.
- Frivillig ortsökning finns i introduktionens platssteg och på sammanfattningen för importerade planer. Ett uttryckligt val sparar ortnamn och koordinater med profilen. Odlingszon väljs separat. Uteblivet eller ångrat ortval ändrar inte befintlig sparad ort. Sökningen använder samma Open-Meteo-tjänst som befintliga inställningar.

Designunderlag: Juice `gen_WPJbJGsQ17ZYd-UrbQkBJUjS`, begränsat till de tre nya flödena och anpassat till befintliga temafärger. Underlagets exempeldata och simulerade automatiska zonförslag används inte i appen. Inga databasmigrationer behövs.

## Verifiering

- **130 testfiler / 834 tester** passerade med `npm test -- --maxWorkers=2`, inklusive kalenderleveransens efterkontroll. Den första obegränsat parallella lokala körningen gav resursrelaterade timeouter och en avslutad worker; samma tester passerade med två workers, utan ändrade testgränser.
- TypeScript-kontroll godkänd. Lint: inga fel, 11 befintliga Fast Refresh-varningar.
- Produktionsbygge godkänt: 351 förgenererade HTML-sidor, 245 kanoniska sitemap-sidor, värd- och publiceringskontroller godkända.
- **29 browserkontroller** av de verkliga komponenterna vid 320, 390 och 1440 px, i ljust/mörkt tema. Kontrollerar bland annat tangentbord, fokus, förvald odling, extrafält, ortval och exakt sparunderlag. API-sparningar och ortresultat var isolerade testdata; ingen produktionsdata skrevs.
- **14 browserkontroller** av den verkliga bildberedningen: stor JPEG med EXIF6 och speglad EXIF2, HTMLImageElement-reservväg, genomskinlig PNG/WebP, små och animerade bilder, övriga format, trasig bild och encoderfel. Inga browserfel eller externa anrop i bildtesterna.
- I de syntetiska stora testbilderna minskade JPEG från 4 828 108 till cirka 1 104 000 byte, PNG från 9 839 444 till 1 178 466 byte och WebP från 8 313 248 till 1 178 466 byte. Riktning och alpha verifierades med pixelkontroller. Resultaten är testexempel, inte en garanti för alla bilder.
- Den verkliga orttjänsten svarade med Ljungsbro, Östergötlands län, Sverige vid en läsande kontroll. Inga ortuppgifter sparades på något användarkonto.

Browserkontrollerna använder Chromium. De ersätter inte test på en fysisk iPhone eller Android-telefon. Befintliga reservvägar behåller originalbilden om optimeringen inte stöds.

## Publicering

Efter GitHub-kontroller ska aktuell main synkroniseras till befintligt Lovable-projekt och publiceras. Kontrollera nytt publicerings-ID, samma ID i HTML och index-JavaScript samt att de levererade komponentpaketen innehåller första fotosteget, den förenklade fotodialogen och ortsökningen. Butikspublicering för Android/iOS ingår inte i denna webbrelease.
