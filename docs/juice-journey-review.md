# Genomgång av användarresan

Datum: 2026-12-09. Bas: `78ef6fc`.

Genomgången behåller appens färger, typsnitt, navigation och befintliga verktyg. Juice-underlaget `gen_Nrwtyx7OZ003TwHRBKuRU46n` styr fältetiketter, felpaneler och läsbara kort. Underlagets exempeldata och påståenden om automatisk synk används inte.

## Områden och verifiering

| Område | Granskning och ändring | Verifiering |
| --- | --- | --- |
| Startsida, innehåll och publika verktyg | Befintlig layout behålls. `/odlingsplan` följer valda växtslag, visar valens tillstånd och skiljer lyckad kopiering från nekad åtkomst till urklipp. `/sakalender` och odlingsplanen använder kontobunden sparning. | Mobilinventering av publika routes; interaktion med endast blommor och nekad kopiering. Tester för grödurval och sparning. |
| Registrering, inloggning och lösenord | Returadresser, verifierings- och återställningsflöden behålls. Oväntade tjänstefel visas med svensk återkoppling. Sena profilhämtningar kan inte skriva över en nyare verifierad abonnemangsstatus. | Befintliga auth- och recovery-tester; regressioner för inloggning, profiluppdatering och sena svar. |
| Onboarding och sparad plan | En offentlig plan behåller grödor, alla odlingssätt, odlingsområden och erfarenhetsnivå. Planen sparas även för befintligt konto. Enbart krukväxter hoppar över grönsaks- och zonfrågorna. Valen skapar ingen utförd sådd. | Tester för importerad plan, kontobyte och krukväxter. Browserflöde från offentlig plan till befintligt konto och dashboard. |
| Dashboard, odlingar, foton och tidslinje | Granskade med tomma och fyllda fixtures. Tidigare arbete med personlig progression och delning behålls. | Mobil- och desktopgranskning med isolerade API-svar. |
| Sådder, skördar, platser och växter | Hämtfel visas med återförsök och kan inte bli ett första-gången-läge. Fält för sort, plats, datum, vikt och anteckningar har etiketter. Växtbibliotekets kort är tangentbordslänkar. Omsorgshistorikens hämtfel används inte som underlag för växternas hälsostatus. | Browsergranskning av huvudsidor och korta skärmar; regression för status-/återförsökskomponenten via admin och Settings. |
| Kalender, påminnelser och inställningar | Kalendern väntar på de personliga datakällorna och erbjuder återförsök när de saknas. Settings visar inget sparbart formulär innan profilen hämtats. Sparningen läser senaste preferences, ändrar bara profilvalen, binder mottagarkontot och avvisar samtidig ändring av preferences. | Kalenderregressioner, konto-/CAS-tester samt Settings pending → error → retry → save-fel med bevarat utkast. |
| Dialoger och statusar | Gemensam dialog får opak kortbakgrund, begränsad höjd och rullning. Ny `QueryErrorState` följer Juice-underlagets felpanel med en tydlig nästa handling. Felpanelen påstår inte lokal lagring eller automatisk synk. | Sådd- och skördedialoger i Chromium vid 390 × 560: läsbar panel och åtkomlig spara-knapp. |
| Plus | Betalningsreturen visar kontroll, vänteläge eller fel med återförsök. En gratis provperiod/admin-tillgång bekräftar inte ett köp. Tillgången uppdateras efter verifiering; nätfel nedgraderar inte en känd Plus-profil. Beviljad/bundlad tillgång visar rätt väg vidare. Sena checkout-/portal-svar stoppas efter navigering eller kontobyte. Suddad preview är `inert`. | Regressioner för betalningsretur, checkout, åtkomst och sena svar. Chromium: väntande retur → nätfel; 55 Tab-steg utan fokus i låst preview, Plus-knappen nåbar. Inga skarpa betalningar. |
| Admin | Behörighetsfel skiljs från nekad åtkomst. Översikt, webbstatistik, aktivitet, användare och feedback visar hämtfel utan falska nollor. Flerradiga tabbar får rätt höjd. Den missvisande kontrollen som bara raderade en profil tas bort; full kontoradering sker genom befintlig självservice. Native visar ingen länk till en blockerad adminroute. | Riktade admin-/navigationstester inklusive nätfel, retry, tomma lägen och kontobyte; oberoende review och browserkontroll. |

## Tekniska gränser

- Inga databasändringar, priser, behörighetsregler eller telemetrisamtycken ändras. Den publika planöverföringen använder den befintliga profilens `preferences.sowing_calendar` och stödjer båda plantyperna.
- En påbörjad anonym planöverföring binds till första kontot. Ett explicit nytt utkast kan ersätta den. Kontobyte stoppar gamla UI-svar och återställer den nya användarens spara-knapp.
- Sparning av profilpreferenser jämför det lästa JSON-värdet innan uppdatering. Konflikt ger återkoppling, inte en tyst överskrivning.
- Abonnemangskontroll verifierar den åtkomst som servern rapporterar. Den är inte ett nytt betalningssystem. Priser, samtycke före beställning och serverns beslutsregler är oförändrade.
- Browserkontroller använder isolerade Supabase-fixtures; externa anrop fångas. Inga verkliga konton ändras, inga mejl skickas och inga betalningar görs under QA.
- Native-paketet byggs lokalt. Fysisk telefon, butikssignering, butikspublicering och verklig betalningsleverans ingår inte i verifieringen. En git-push uppdaterar inte redan installerade native-appar.

## Automatiska kontroller

| Kontroll | Resultat |
| --- | --- |
| `npm test` | 114 testfiler, 716 tester godkända. Efterföljande kalenderleveranstest godkänt. |
| `npm run typecheck` | Godkänd. |
| `npm run lint` | 0 fel; 11 befintliga Fast Refresh-varningar. |
| `npm run build` | Godkänd, inklusive 348 prerenderade HTML-sidor och kontroller av host/publish-unit. |
| `npm run build:native` | Godkänd. Bundlat paket utan webbspårare eller service worker-registrering. |
| `git diff --check` | Godkänd. |

Vite rapporterar fortfarande befintliga stora paketdelar för bland annat huvudpaketet och fontkit. Genomgången ändrar inte dessa beroenden.
