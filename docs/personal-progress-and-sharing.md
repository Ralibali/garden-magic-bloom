# Personliga framsteg och delning

## Beteende

- Introduktionen sparar en daterad plan för valda grödor i `profiles.preferences.starter_plan`. Den använder befintlig såmatris och markerar tiderna som förslag. Valda grödor skapar aldrig utförda sådder, skördar eller påminnelser.
- En pågående såperiod får ett steg från dagens datum. Har såperioden passerat används nästa säsong. Okända grödor behålls i önskemålen utan påhittade datum. Krukväxtläget får ingen köksträdgårdsplan.
- Den sparade planen öppnar kalenderns befintliga val av påminnelser. Påminnelser skapas först efter användarens val och använder de befintliga stabila `season-plan`-nycklarna. Att logga en utförd sådd är en separat handling.
- Dashboardguiden visar framsteg från verkliga dagbokshändelser. Två foton måste höra till samma sådd eller växt för att föreslås som utveckling för just den odlingen. Den ger inga dagskrav eller förlorade poäng.
- Fotodagboken kan förhandsgranska, dela och spara två valda egna foton som PNG. Bilden visar datum och avsändaren Odlingsdagboken. Växtnamn är ett uttryckligt tillval. Bildtexter, kontouppgifter, exakta platsuppgifter och bildfilernas EXIF läggs inte till. Det som syns i själva fotografierna följer med.
- Foton från olika odlingar presenteras som två ögonblick. De beskrivs inte som före/efter för samma växt. Bilder tagna samma dag får också neutrala etiketter.
- Exakt en sparad, ägd skörd med giltigt datum och positiv vikt ger ett kort för den första **loggade** skörden. Det återanvänder säsongens delningskomponent och visar gröda, datum och vikt.

## Konton och sparande

Introduktionens läsning och skrivning är bundna till kontot som startade handlingen. SQL-frågorna använder det ursprungliga `user_id` och befintlig RLS. En avmonterad introduktion rensar inte en senare användares lokala plan.

En väntande publik såkalender binds lokalt till det första mottagarkontot innan någon asynkron lagring börjar. Kontobyte återanvänder inte den väntande överföringen. Ett nytt uttryckligt utkast i det publika verktyget kan ersätta den. Kontomarkören följer inte med till den sparade kalendern.

Kalenderöverföringen bevarar andra profilinställningar genom att kontrollera att profilpreferenserna fortfarande motsvarar det lästa värdet. En konkurrerande ändring ger ett nytt försök i gränssnittet, inte en överskriven profil. Inga databasmigrationer krävs.

## Bilddelning

PNG skapas i klienten av de valda fotonas pixlar. Originalets bildadress och metadata följer inte med. Filen innehåller en publik länk till såkalendern, en känd grödguide när namnet valts, eller funktionssidan för annan odling. Ingen publik kopia av användarens album skapas på servern.

Webben använder filstöd i Web Share när det finns, annars en PNG-nedladdning. Mobilappen använder befintliga Capacitor Filesystem och Share. Tillfälliga exportfiler får unika namn. Om kontot eller vyn försvinner under förberedelsen öppnas ingen delningsmeny och den aktuella filen städas bort.

Avbruten delning ger ingen framgångsnotis och startar ingen extra kopiering eller nedladdning. Förhandsgranskningen visar hela fotona med luft runt vid behov, så motivet beskärs inte i exporten.

## Mätning

Ingen telemetri eller samtyckesregel har ändrats. Administrationsvyerna beskriver nu den mätning som finns: samtyckesberoende webbtrafik, inte native-appen och inte fullständig retention. Visningar och CTA-klick benämns inte som genomförda registreringar eller betalningar. Adminmodellen använder insamlade fält, inte klicktext som spårningen medvetet lämnar tom.

## Verifiering

- `npm test`: 107 testfiler och 676 tester passerar, plus kalenderleveransens kontroll av länkar, dubletter och återställning.
- `npm run typecheck`: passerar.
- `npm run lint`: 0 fel; 11 Fast Refresh-varningar i oförändrade komponenter.
- `npm run build`: passerar, inklusive prerendering, kontroll av serverns HTML-sidor och den sammanhållna publiceringsenheten.
- `npm run build:native`: passerar. Det bundlade innehållet saknar webbspårning och service worker-registrering.
- Chromium: den faktiska bilddialogen har kontrollerats på mobil och desktop med testfoton. Förhandsgranskning, PNG-export, Escape, bakgrund och sidbredd har kontrollerats utan JavaScript-fel.

Regressionerna täcker bland annat planering över årsskiftet, pågående såperiod, okända grödor, falska/förväxlade konton, konto A→B under överföring, avmontering under sparande, foton från olika odlingar, ogiltiga datum, inställd webb-/native-delning och riktad städning av native-export efter kontobyte.

Detta är en kod- och byggverifiering. Ingen skarp kontodata, betalning, utskick eller databas har ändrats under arbetet. Native-funktionerna behöver följa med i ett nytt signerat apppaket; en webbpublicering uppdaterar inte den installerade appens bundle. Delningsmenyn på fysisk iOS-/Androidenhet har inte provats i detta arbete. Vite rapporterar fortfarande stora kodpaket i bygget.
