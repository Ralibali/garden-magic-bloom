# Lokalt väder som underlag för Gro

## Syfte

Låt användaren fråga vad den aktuella prognosen betyder för de egna odlingarna. Tidigare använde Gro en fast punkt för odlingszonen även när användaren hade sparat en ort. Översikten och Gro kunde därför utgå från olika platser.

## Genomförande

- `gardening-coach` läser platsfälten från den JWT-verifierade användarens profil. Giltiga sparade koordinater går före zonens representativa punkt. Saknad eller felaktig ort blir tydligt märkt regionalt underlag.
- Prognosen hämtas från **MET Norway Locationforecast 2.0**. Tjänsten tillåter kommersiella appar enligt CC BY 4.0 och kräver ingen API-nyckel. Anrop identifierar Odlingsdagboken och avrundar koordinater till högst fyra decimaler.
- Den nya hjälparen kontrollerar enheter, datum, modellens uppdateringstid, rimliga tal och faktisk timtäckning. Saknade värden förblir okända. Dagens ofullständiga timmar blir inte en påhittad dygnssumma.
- Min/max för de kommande prognostimmarna beräknas bara när 24 sammanhängande framtida timpunkter finns. Hela framtida lokala dygn kan vara 23, 24 eller 25 timmar vid tidsomställning. Nederbördsperioderna är framåtblickande och summeras inte dubbelt.
- Begränsad cache per serverinstans, sammanslagna samtidiga anrop, minst 30 minuter mellan identiska hämtningar, respekt för `Expires`, `If-Modified-Since` och 304. Endast meteorologin cachelagras; profil, konto och platsnamn fogas aldrig in i den gemensamma cachen.
- `POST {intent: "weather_context"}` till samma autentiserade funktion ger JSON med väderunderlaget. Den vägen använder varken AI-nyckel, modell, premiumkontroll eller AI-kvot.
- Översikt och kalender använder detta läsläge. Cache-nyckeln innehåller konto och plats, och kontobyte under väntan kastar svaret. Prognosen uppdateras vid fönsterfokus och var tionde minut när vyn är aktiv.
- Knappen **Analysera vädret med Gro** fyller i en fråga. Användaren skickar själv efter befintligt AI-samtycke. Ingen extra AI-välkomstfråga startas för den förifyllda frågan.
- Varje AI-svar kan visa ett separat väderunderlag med källa, ort, tidsstämpel, datum, enheter och saknade värden. Detta kommer från servern och är inte modellgenererad text.

## AI och odlingsråd

Den befintliga modellen **Google Gemini 2.5 Pro via Lovable AI Gateway** och den befintliga serverkvoten behålls. Ingen ny OpenAI-nyckel, prenumeration eller automatisk AI-körning införs.

Gro får verifierat väder tillsammans med autentiserat lästa odlingsuppgifter, inklusive såddstatus, växttyp och utplanteringsdatum. Misslyckad databasläsning skiljs från en tom odling. Instruktionen skiljer på utomhus, växthus och inomhus samt på prognos och observation. Jordens fuktighet måste kontrolleras; prognostiserat regn bevisar inte att en växt får vatten.

De tidigare hårdkodade datumen för sista frost per odlingszon är borttagna ur Gro. Ett dygnsminimum får inte beskrivas som kommande natt. Den fristående frostindikeringen och väderuppgifterna får inte göra regionala schabloner till lokala observationer eller saknad nederbörd till noll.

Modellens råd är fortfarande genererad fritext. Faktaunderlaget valideras separat; detta är ingen garanti för att varje formulering i AI-svaret är korrekt.

## Drift och avgränsning

Backend måste deployas separat från webbsidan. Alla funktionssvar har `Cache-Control: no-store` och versionsmarkören `X-Gro-Weather-Version: 2026-12-10-met-v1`, så en publicerad backend kan verifieras utan användarinloggning eller debiterbart modelltest. JWT-kravet finns kvar även för väderläget.

MET-cachen är begränsad till respektive serverinstans. Vid större trafik behöver gemensam cache och trafikbegränsning utvärderas mot leverantörens villkor.

Nederbördshistorik, ortsökning och äldre fristående push-/briefingflöden har fortfarande sin tidigare Open-Meteo-koppling. De är inte migrerade i denna ändring. Open-Meteos fria drift-API är avsett för icke-kommersiell användning; dessa äldre flöden behöver separat leverantörs- eller licenshantering.

**Uppföljning 12 december 2026:** ett separat, ännu inte publicerat granskningspaket flyttar de äldre prognosflödena till MET och förbereder kommersiell serveråtkomst för historik och ortsökning. Se [leverantörsjämförelse, rättningar och publiceringsvillkor](./vader-leverantorer-2026-12-12.md). Stycket ovan beskriver avgränsningen i PR #84.

## Primärkällor

- [MET Norway: kommersiell användning, identifiering och API-frågor](https://api.met.no/doc/FAQ)
- [Licens och källangivelse](https://api.met.no/doc/License)
- [Prognosformat och tidsperioder](https://api.met.no/doc/ForecastJSON)
- [Cache och villkorade anrop](https://api.met.no/doc/locationforecast/HowTO)
- [Svensk Trädgård: zonkartan gäller vedartade växters härdighet](https://svensktradgard.se/traedgaardsraad/zonkartan/om-haerdighet/)
- [SMHI: frost och markfrost](https://www.smhi.se/kunskapsbanken/meteorologi/sno--och-isfenomen/frost-och-markfrost)

## Verifiering

Fokuserade tester täcker kontoisolering, JWT, profilfel, ingen AI-kostnad i väderläget, prognosens datum/enheter/timtäckning, sommar-/vintertid, null jämfört med noll, cache/304, timeout, strömavbrott samt förifylld fråga utan automatiskt AI-anrop.

- Full Vitest-körning: **136 testfiler, 939 tester godkända**, två workers. Även kalenderleveransens eftertest godkänt.
- **56 browserkontroller godkända** vid 320, 390 och 1440 px, i ljust och mörkt läge. Riktiga appkomponenter med isolerade testdata och mockat AI-anrop.
- TypeScript godkänt. ESLint: inga fel; 11 befintliga Fast Refresh-varningar.
- Verkligt, offentligt MET-prov för Linköping normaliserat och oberoende granskat. Ingen användares privata odlingsdata eller debiterbart modelltest ingår i denna kontroll.
- Separat granskare reproducerade och verifierade rättningen av cachetid vid ogiltig JSON.

CI:s Deno-kontroll, byggkontroll och faktisk publiceringsstatus dokumenteras i PR:en och releasebekräftelsen.
