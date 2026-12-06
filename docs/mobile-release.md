# Odlingsdagboken för iOS och Android

Mobilappen använder Capacitor 8 med den befintliga React-appen som paketerade filer. `server.url` används inte. Webbbygget behåller sin egen ingång, annonsering, samtyckeshantering och betalning.

## Identitet och releasestatus

- Visningsnamn: **Odlingsdagboken**.
- Android använder **com.odlingsdagboken.app**, samma paket som aurora media AB:s [befintliga Google Play-app](https://play.google.com/store/apps/details?id=com.odlingsdagboken.app).
- Androids uppdateringskandidat har versionsnamnet **1.1.0** och versionskoden **20261206**. Föregående kod i repot var 1. Kontrollera även högsta uppladdade kod i Play Consoles App Bundle Explorer före uppladdning. iOS har version **1.0**, build **2**.
- Minsta OS: iOS 15 / Android 7 (API 24). Android compile/target SDK 36.
- Distributionsmodell: gratis följeapp. Native har inga köp, Stripe-kassor, portal- eller uppgraderingslänkar. Befintliga kontorättigheter respekteras.
- Ingen automatisk publicering ingår i dessa byggkommandon. Ett lyckat osignerat bygge är inte en uppladdad, granskad eller publicerad app.

## Vad som fungerar lokalt

`/faltdagbok` kräver varken inloggning eller internet. Den innehåller daterade anteckningar, typ av händelse, växt/plats, sökning, fem bilder per anteckning, egna påminnelser, papperskorg, återställning och export/import.

Anteckningarna ligger i två validerade revisionsfiler i appens privata Data-katalog. Varje skrivning använder den äldre filen och verifieras genom återläsning. En avbruten skrivning kan återhämtas från den senaste kompletta generationen. Ett faktiskt fil-läsfel stoppar nya skrivningar. Fotografier sparas separat, skalas till högst 1800 pixlar och kodas om utan EXIF-position.

Utkast bevaras före kamera och bakåtnavigation. Androids återställda kameraresultat binds till samma utkast. Telefonpåminnelser räknas om från aktuell lagring i en seriell kö; högst 60 kommande notiser schemaläggs. Android använder ungefärlig tid utan tillstånd för exakta alarm. Behörighet efterfrågas först när användaren själv sparar en påminnelse.

Fältdagboken är separat från molnkontot och synkroniseras inte automatiskt. Den finns kvar efter utloggning/kontoradering. Exportera innan avinstallation eller telefonbyte. Säkerhetskopior innehåller anteckningar och foton; gränsen är 100 MiB per fil. Import bevarar befintliga poster och remappar kolliderande notis-ID:n. Appens egen lokala radering tar bort journal, bilder, notiser och exporterade journalfiler i appcachen. Kopior som användaren redan delat till en annan app måste hanteras där.

Serverstyrda frost- och morgonnotiser har nu APNs-/FCM-kod för mobil och separat webbtransport. Pushdatabasen är förberedd; edge-funktioner, rätt nycklar och faktisk enhetsleverans återstår; se [notisernas implementationsstatus](mobile-notifications.md).

CI i `.github/workflows/native.yml` bygger båda plattformarna utan distributionssignering. Android-jobbet återanvänder samma SDK-licensmarkör som redan finns i projektägarens installerade SDK och accepterar inga nya licenser automatiskt.

## Konto, AI och integritet

Mobilappen använder e-post/lösenord. Bekräftelse och lösenordsåterställning öppnas på `https://odlingsdagboken.com`; därefter återgår användaren till appen. Webbens Google/Apple-inloggning bevaras. Native OAuth/deep links har inte lagts till.

AI-samtycke är versionsmärkt, bundet till användaren och sparat på enheten. Gro monteras inte och skickar inte en autohälsning före samtycke. Bild- och fröpåseanalys kontrollerar samma beslut före API-anropet. Återkallelse finns i inställningarna. AI-svar kan rapporteras till den befintliga feedbackadministrationen utan att hela samtalet eller fotografier skickas med.

Native-ingången innehåller inga Google Ads/Plausible-taggar. Webbanalys, service worker och installationsuppmaning används inte i native. Manuell ortsökning sparar ortens koordinater för väder; appen begär inte enhetens GPS-position.

`delete-account` har ändrats så att produktens aktiva Stripe-prenumerationer avslutas, foton i användarens Storage-katalog tas bort, databasfel inte ignoreras och auth-kontot raderas sist. Processen är återförsökbar men externa Stripe-/Storage-steg kan inte vara en gemensam databastransaktion. Återförsök vid delvis misslyckad radering. Raderingen begränsas till inloggad användare och Odlingsdagbokens pris-ID; fakturaunderlag bevaras hos Stripe.

**Backend måste driftsättas och verifieras före butikssubmission.** Rätt Supabase-projekt är `ysonnvbkrwajacvdkqut`. Den separata Supabase-anslutningen saknar åtkomst, men databasåtkomst finns via Lovable-projekt `57180308-833a-4411-a64b-9d965797edb1`. Native-push-migrationen är applicerad och rättigheterna verifierade där. Använd inte något annat anslutet projekt. Ändrade funktioner: `delete-account`, `create-checkout`, delad `accountDeletion.ts`. Kontoraderingssidan `/radera-konto` och uppdaterade `/terms` måste också finnas på den publika webbplatsen före submission.

Push kräver dessutom fem edge-funktioner, cron och APNs-/FCM-konfiguration enligt [notisguiden](mobile-notifications.md). iOS privacy manifest redovisar enhets-ID kopplat till konto för appfunktioner. Bekräfta även butikernas integritetsformulär.

## Bygga

```sh
npm ci
npm run typecheck
npm test -- --maxWorkers=1
npm run build:native
npx cap sync
```

Bygget använder `native.html` och skriver `dist-native/index.html`. Byggkontrollen avvisar webbmätning/service worker i den ingången. Kör nativebygge och `cap sync` efter varje ändring av webbkoden före plattformsbygge. Vite-webbbygget använder fortsatt `npm run build` och prerender.

Nativebygget bevarar tredjepartsnotiser i `THIRD_PARTY_NOTICES.txt`, inventerar de faktiskt paketerade JavaScript-paketen i `THIRD_PARTY_PACKAGES.json` och sparar källor/hashar i `THIRD_PARTY_SOURCES.json`. Swift-notiserna är bundna till projektets upplösta revisioner. Saknade npm-licensfiler kompletteras med verifierade upstreamtexter. För `@lovable.dev/cloud-auth-js@1.1.2` och `@pdf-lib/fontkit@1.1.1` publicerar paketen enbart MIT-deklaration; deras exakta deklaration och standardvillkor bevaras med uttrycklig proveniens, utan påhittad upphovsrättsinnehavare eller årtal. Inventeringen omfattar inte alla transienta Android/Gradle-bibliotek och är ingen fullständig rättighetsrevision av appens bilder eller användarinnehåll.

iOS, simulator utan distributionssignering:

```sh
npm run build:native:dev
npx cap sync ios
xcodebuild -project ios/App/App.xcodeproj -scheme App \
  -configuration Debug -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath .mobile-build/ios -jobs 1 \
  CODE_SIGNING_ALLOWED=NO build
```

Android, efter installation av JDK 21, API 36 och build-tools 36.0.0:

```sh
cd android
./gradlew --no-daemon --max-workers=1 :app:assembleDebug :app:bundleRelease
```

`app-debug.apk` är en testapp. En `.aab` utan konfigurerad upload key är **osignerad** och kan inte publiceras. Lägg aldrig keystore, lösenord, Apple-certifikat eller profiler i Git. Använd Android Studios signeringsdialog eller skyddade bygghemligheter. iOS signeras genom rätt Apple-team i Xcode/Organizer.

### Google Play 1.1.0

Android-jobbet i **Native app verification** sparar `bundle/release/app-release.aab` i artefakten `android-test-builds`. Välj körningen för ändringen som ska släppas. Den färdigbyggda filen kan signeras lokalt med appens befintliga uppladdningsnyckel utan ombyggnad. `jarsigner` frågar efter lösenordet i terminalen.

```sh
jarsigner -keystore "$UPLOAD_KEYSTORE" -signedjar odlingsdagboken-1.1.0.aab \
  bundle/release/app-release.aab "$UPLOAD_KEY_ALIAS"
jarsigner -verify -verbose -certs odlingsdagboken-1.1.0.aab
keytool -printcert -jarfile odlingsdagboken-1.1.0.aab
```

Jämför certifikatets SHA-256 med **Upload key certificate** i Play Console, öppna Odlingsdagbokens befintliga produktionsspår och ladda upp den signerade filen där. Den svenska versionsnyheten för den här uppdateringen är:

> Se vad som behöver göras i din odling och skriv en anteckning direkt från uppgiften. Välj när du vill följa upp en dagbokshändelse och öppna den igen från påminnelsen. Du kan också välja att starta appen i din inloggade översikt. Fältdagboken finns kvar för dagar utan internet.

Inför iOS Release/TestFlight/App Store: kör `npm run build:native` och `npx cap sync ios` på nytt. Det sätter APNs till production; Xcode stoppar ett Releasebygge med sandbox-paket. För Androids riktiga push krävs korrekt `android/app/google-services.json` och FCM-serverkonfiguration. CI använder inga riktiga pushnycklar och kan inte verifiera leverans.

## Verifiering före submission

1. Installera senaste byggda version på riktig iPhone och Androidtelefon. Skapa anteckning/foto/påminnelse offline, stäng appen, starta om och verifiera innehållet.
2. Neka och tillåt kamera/foton/notiser. Kontrollera att text sparas även när en behörighet nekas, att en avklarad/raderad notis försvinner och att en notifiering öppnar rätt anteckning.
3. Exportera, radera den lokala testdagboken med bekräftelse och läs in kopian. Kontrollera text, bilder och remappade notis-ID:n. Testa både bara utkast och bara papperskorg.
4. Testa konto utan/med befintlig Plus, e-postbekräftelse, återställning, utloggning, AI-nej/ja/återkallelse och rapport. Kontrollera alla synliga menyer och externa länkar mot gratis följeappens omfattning.
5. Testa full kontoradering med ett särskilt testkonto, inklusive nästlade Storage-foton och en Stripe-testprenumeration. Använd aldrig kundens riktiga odlingar som testdata.
6. Inspektera Androids sammanslagna manifest och APK: ingen `SCHEDULE_EXACT_ALARM`, inga breda bild-/lagringsbehörigheter; kontrollera alla `.so`-filers ELF-alignment och APK med `zipalign -c -P 16 -v 4`.
7. Bekräfta slutliga integritetsuppgifter, offentliga policy-/raderingslänkar, support, granskningskonto, app-ID, säljare/EU-handlarstatus och verkliga skärmbilder. Markera inte dessa som klara på grund av ett lyckat kodbygge.

## iOS-förberedelse och kontoradering, kontrollerat 1 oktober 2026

- Native visar villkor för den kostnadsfria följeappen utan webbens pris-/abonnemangsinstruktioner eller klickbar startsidelänk. Köp- och uppgraderingsrutternas befintliga spärrar behålls.
- Pushinställningar visas först när servern bekräftar tillgänglighet. Befintliga installationers avstängning och väntande återkallelse finns kvar även under ett serveravbrott. `native-push` svarade 404 vid kontrollen; någon APNs-leverans är inte verifierad.
- Den driftsatta `delete-account` svarade på både `capacitor://localhost` och `https://localhost` med webbplatsens CORS-origin. Den förberedda funktionen tillåter båda native-origins och de befintliga webb-origins. Driftsättning och återkontroll krävs.
- Skrivskyddad katalogkontroll i rätt projekts verkliga databas visade att `analytics_events`, `transactions` och `public_leads` saknas (`to_regclass` gav NULL). Endast dessa tre raderingsreferenser har tagits bort. Ingen generell ignorering av databasfel har införts. Alla befintliga, uttryckliga raderingar och det verifierade konto-ID:t behålls.
- Samtliga kontokopplade tabeller med `user_id` omfattas av de uttryckliga raderingarna eller verifierad `ON DELETE CASCADE` från `auth.users`. De senare omfattar även `daily_briefing_log`, `frost_alert_log`, `gro_usage`, `push_subscriptions`, `seed_photo_imports`, `seed_sowing_plans` och `native_push_installations`; installationernas leveranser raderas i sin tur med cascade. Båda sidor av `referrals` raderas uttryckligen.
- Den privata `plant-photos`-bucketen använder användarens ID som första sökvägssegment. Befintlig kod räknar upp även nästlade bilder innan borttagning, stoppar vid Storage-fel och tar Auth-kontot sist. Stripe-steget begränsas fortsatt till den verifierade e-postadressen, Odlingsdagbokens befintliga pris-ID och matchande metadata där sådan finns. Fakturor raderas inte. Stripe-/Storage-/databasstegen är fortfarande inte en gemensam transaktion; fel rapporteras och Auth-kontot lämnas kvar för återförsök.
- `src/test/deleteAccountHandler.test.ts` kör den faktiska handlern med isolerade API-dubblar och det verifierade tabellunderlaget: native/webb-CORS, avvisad autentisering, ägaravgränsning, produktavgränsning, ordning samt stopp vid Stripe-, Storage-, databas-, referral- och Auth-fel. Inga produktionskonton raderas av dessa tester.

Driftsättningsenheten är `supabase/functions/delete-account/index.ts` tillsammans med oförändrad `supabase/functions/_shared/accountDeletion.ts`. Efter driftsättning: kontrollera OPTIONS för iOS, Android och webb samt att obehöriga POST-anrop nekas. Verklig kontoradering har inte körts i denna kontroll och ska verifieras separat med ett isolerat testkonto före submission. Om någon av de tre saknade tabellerna införs senare måste raderingsomfattningen uppdateras samtidigt.

## Driftsättning och schemaavstämning, 2 oktober 2026

PR 38 är mergad på `19446ed76fcfc6710160e88570c1a89f0c8e9832` efter sex godkända CI-kontroller. `delete-account` och `create-checkout` med delad `accountDeletion.ts` är driftsatta. Oberoende livekontroll av `delete-account` gav OPTIONS 200 med rätt origin för iOS, Android och båda webbdomänerna; POST utan inloggning gav 401 med samma CORS-rubriker. En obetrodd origin återges inte. Full radering av ett disponibelt testkonto är fortfarande inte verifierad.

Lovables automatiska typgenerering visade en faktisk schemaavvikelse: `pest_logs.sowing_id` saknades i produktion trots befintliga migreringen `20260902160000_garden_os_spine.sql`. Appens formulär skickar alltid fältet vid ny skadedjurslogg, så även en logg utan såddkoppling skulle avvisas. Efter katalogkontroll tillämpades **endast** den befintliga migreringens `ALTER TABLE public.pest_logs ADD COLUMN IF NOT EXISTS sowing_id uuid REFERENCES public.sowings(id) ON DELETE SET NULL` och `CREATE INDEX IF NOT EXISTS pest_logs_sowing_id_idx ON public.pest_logs (sowing_id)` i en transaktion med lås- och tidsgräns. Kolumnens nullbarhet/UUID-typ, FK och index återlästes; befintlig RLS och ägarpolicy är oförändrade. Inga kundposter skrevs om, och migreringshistoriken ändrades inte eller markerades som fullständigt avstämd. De övriga delarna av migreringen återkördes inte. Typerna speglar nu den verifierade kolumnen igen. Detta kräver ingen ny nativebinär.

## Aktuella externa butikskrav, kontrollerade 8 september 2026

- Apple kräver iOS 26 SDK eller senare för nya uppladdningar sedan 28 april 2026. Det är bygg-SDK, inte lägsta stödda iOS. [Apple](https://developer.apple.com/news/?id=ueeok6yw)
- Google kräver target API 36 för nya appar/uppdateringar sedan 31 augusti 2026. [Google Play](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en)
- Native verktyg, offlineinnehåll och kamera ger konkret mobilnytta; butiksgodkännande garanteras inte av att använda Capacitor. [Apple 4.2](https://developer.apple.com/app-store/review/guidelines/#minimum-functionality)
- Gratis följeapp får inte leda användaren till externa digitala köp i denna version. [Apple](https://developer.apple.com/app-store/review/guidelines/#other-purchase-methods), [Google](https://support.google.com/googleplay/android-developer/answer/10281818?hl=en-GB)
- Kontoradering ska kunna initieras i appen; Google kräver också en offentlig webbresurs. [Apple](https://developer.apple.com/support/offering-account-deletion-in-your-app/), [Google](https://support.google.com/googleplay/android-developer/answer/13327111?hl=en)
- Vissa nya personliga Play-konton behöver 12 testare i 14 sammanhängande dagar före produktionsåtkomst. Det kan inte ersättas av lokala automatiska tester. [Google](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en-GB)
