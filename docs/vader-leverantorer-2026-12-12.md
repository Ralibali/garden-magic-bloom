# Väderleverantörer: uppföljning av PR #84

**Datum:** 12 december 2026. **Status:** kod för granskning, inte publicerad.

Utgångspunkt är mergad [PR #84](https://github.com/Ralibali/garden-magic-bloom/pull/84), [dokumentationen om Gro](./lokalt-vader-gro-2026-12-10.md) och `main` vid commit `d4cbe32673fa1639f25015ed68a0aec06476939b`. Arbetet ligger på granskningsgrenen `fix/weather-provider-followup-20261212`.

## Beslut och avgränsning

Behåll Gros fungerande MET Norway-prognos och använd samma validerade MET-implementation för äldre frost-, briefing- och veckomejlsflöden. Behåll den befintliga datatypen för de senaste sju dygnens nederbörd, men hämta den och ortsökningen via en autentiserad serverfunktion och Open-Meteos kund-API.

Inget abonnemang har tecknats. Ingen nyckel, databas, cronkonfiguration eller produktionsfunktion har ändrats. Inga pushar eller mejl har skickats. Utskicksflödenas regressionstester använder isolerade databassvar och simulerade transporter. Detta dokument beskriver förberedda ändringar, inte ett produktionsutfall.

## Inventering

| Flöde i utgångsläget | Anrop eller problem | Förberedd rättning |
| --- | --- | --- |
| `src/lib/api.ts` → `getRainHistory` | Webbläsaren anropade fria Forecast API med `past_days=7`. Valde sju äldre rader utan att kräva exakt sammanhängande datum. | `weather-support` läser JWT-kontots profil, använder kund-API och verifierar sju avslutade Stockholm-dygn. |
| `src/lib/gardenLocationSearch.ts` | Direkt fri geocoding från onboarding. | Samma autentiserade serverfunktion, kundgeocoding och validerade svar. |
| `NotificationsSettings.tsx` | Egen direkt geocoding, svag felhantering och risk för sena svar/falsk sparbekräftelse. | Gemensam sökhjälpare, avbrott, kontoisolering och kontroll av sparad databasrad. |
| `frost-alert` | Fri prognos, grov gruppering på 0,1° och timmar från fel natt. | MET, gruppering på fyra decimaler och daterat framtida nattfönster. |
| `daily-briefing` och `run-my-briefing` | Fri prognos, passerade timmar och saknat regn som noll. | MET, komplett framtida underlag, okända värden förblir okända. |
| `weekly-digest` | Fri sjudagarsprognos. `Number(null)` kunde ge falsk nollgradig frost. | MET och verifierat kommande 24-timmarsunderlag med ärliga datum/tider. |
| Oanvända `getWeather` | Kvarlämnad direktkoppling till fria API:t. | Borttagen efter kontroll av konsumenter. |

Inga direkta anropsadresser till Open-Meteos fria prognos- eller geocodingtjänst ska finnas kvar i produktionskoden efter att paketet införts. Äldre källnamn i typer och testfixturer är kompatibilitet/data, inte nätanrop.

## Villkor och alternativ

### Open-Meteo: API-tjänsten och datalicensen är olika saker

Open-Meteos fria API är begränsat till icke-kommersiell användning. Deras villkor räknar abonnemangs- och annonsfinansierade appar som kommersiella. Datans CC BY-licens gör inte den fria driftstjänsten kommersiellt fri. Kundabonnemang ger kommersiell åtkomst och en API-nyckel. [Villkor](https://open-meteo.com/en/terms).

Den inventerade historiken använder **Forecast API med `past_days=7`**, alltså arkiverade prognosvärden, inte produkten Historical Weather API. Standard omfattar Forecast och Geocoding samt en miljon anrop per månad. Professional behövs inte för just dessa anrop. Planinnehållet är dokumentationsverifierat; inget riktigt kundanrop har verifierats. Ett aktuellt månadsbelopp kunde inte verifieras i prissidans läsbara planinformation och anges därför inte här. [Planer](https://open-meteo.com/en/pricing), [Forecast och Past Days](https://open-meteo.com/en/docs), [kundprefix för Geocoding](https://open-meteo.com/en/docs/geocoding-api).

| Alternativ | Kommersiell användning och åtkomst | Bedömning för detta arbete |
| --- | --- | --- |
| MET Norway | Kostnadsfri normal användning, CC BY 4.0, identifiering och källangivelse. | Behåll för Gro och återanvänd för notisprognoser. Locationforecast ersätter inte direkt senaste veckans historik eller ortsökning. |
| Open-Meteo Standard | Betalt kundabonnemang och servernyckel; Forecast och Geocoding ingår. | Minsta bytet som behåller nuvarande historiktyp, kalenderdygn och global ortsökning. |
| Open-Meteo Professional | Omfattar även separata historikprodukter. | Onödigt för befintligt `forecast/past_days=7`. |
| SMHI observationer | Öppna data tillåter kommersiellt bruk med attribution och uppgift om bearbetning. | Möjligt för svensk stationshistorik, men kräver stationsval, kvalitetskontroll och rätt periodmetadata. Inte ett osynligt byte från modellvärden. |
| GeoNames API | Kommersiell användning tillåten, eget användarnamn och attribution; fri nivå 10 000 krediter/dag och 1 000/timme. | Möjligt separat ortsalternativ. Kräver konto/config och adapter. |
| Eget GeoNames-ortsindex | Nedladdningsbara CC BY-data med egen drift och uppdatering. | Kan minska externa sökanrop men innebär ett nytt index och förvaltningsansvar. |
| Publika Nominatim | Högst ett anrop/sekund sammanlagt för appen, cache och attribution; autocomplete är förbjudet. | Manuell sökning kan vara tillåten inom policyn, men tjänsten väljs inte som automatisk generell reservleverantör. |

Primärkällor: [MET FAQ](https://api.met.no/doc/FAQ), [MET licens](https://api.met.no/doc/License), [MET villkor](https://api.met.no/doc/TermsOfService), [SMHI användningsvillkor](https://www.smhi.se/data/om-smhis-data/villkor-for-anvandning), [GeoNames villkor](https://www.geonames.org/export/), [GeoNames nedladdningslicens](https://download.geonames.org/export/dump/readme.txt), [Nominatim-policy](https://operations.osmfoundation.org/policies/nominatim/).

## Serverrättningar

### Autentiserad hjälpfunktion

Ny funktion: `supabase/functions/weather-support/index.ts`. Den har två läsoperationer:

```json
{ "intent": "search_locations", "query": "Linköping" }
```

```json
{ "intent": "rain_history" }
```

Funktionen verifierar användarens JWT med `auth.getUser`. Nederbörd läser bara den verifierade användarens profil via användarklient och RLS. Den tar inte emot val av konto, koordinater, API-nyckel eller leverantörsvärd från klienten. En giltig inloggning räcker för ortsökning under onboarding; en sparad profil behövs inte för att söka en ort.

Serverhemligheten `OPEN_METEO_API_KEY` används endast mot två fasta värdar:

- `https://customer-api.open-meteo.com/v1/forecast`
- `https://customer-geocoding-api.open-meteo.com/v1/search`

Saknad nyckel ger `503/provider_not_configured` utan leverantörsanrop. Nekad nyckel, driftfel, ogiltig JSON och ofullständiga data ger tydliga fel. Ingen av dessa situationer faller tillbaka på fria API:t eller fabricerade nollor. Råa leverantörsfel och URL:er loggas eller skickas inte vidare; redirects är förbjudna för att inte vidarebefordra nyckeln till en annan värd.

Leverantörsanrop har nio sekunders timeout. Samtidiga identiska läsningar sammanförs inom instansen; en avbruten läsare stoppar inte andra. Cachen har högst 128 poster, en timme för historik och ett dygn för ortsökning. Fel dämpas i 30 sekunder. Historiknyckeln innehåller koordinat och lokalt datum. Konton, JWT och profilens ortsetikett ligger inte i den delade historikcachen. Profilens lokala/regionala markering fogas till varje svar separat. Nyckelrotation tömmer cache. En instanslokal begränsning på 30 förfrågningar per minut och konto skyddar mot oavsiktliga anropsburstar.

Alla funktionssvar har `Cache-Control: no-store` och versionsmarkören `X-Weather-Support-Version: 2026-12-12-customer-v1`. Ett oautentiserat anrop kan efter framtida deploy användas för att kontrollera versionsmarkören och 401-beteendet utan att använda ett kund-API.

### Historikens innebörd

Servern kräver rätt tidszon och millimeterenhet samt exakt sju sammanhängande avslutade kalenderdagar. Dagens ofullständiga värde används inte. Dubbletter, luckor, fel ordning, fel datum, saknade värden och orimliga tal underkänns. Noll millimeter är giltigt. Svaret innehåller period, enskilda dygn, beräknade summor, hämtningstid, källa och `data_kind: "model"`.

Den befintliga gränsen för ett torrt dygn, mindre än en millimeter, behålls. `dryDays` beskriver högst de sju undersökta dygnen. Vattningsråd bygger fortfarande på att användaren kontrollerar jordens fuktighet; modellen bevisar inte hur mycket vatten en viss kruka fått.

### MET och utskick

`gardenForecast.ts` behåller Gros svarsformat och vädertext. En separat notisprojektion använder samma validering/hämtning. Framtida nattimmar väljs på kalender/tid i Stockholm och stegas i UTC, vilket bevarar både den saknade och upprepade timmen vid tidsomställning. Luckor gör ett nattunderlag okänt. Regnsumman avser endast kompletta framtida timperioder senare samma dag; sex- och entimmesperioder summeras inte dubbelt.

Orter grupperas med samma fyra decimaler som leverantörsanropet. Texten hämtar mottagarens egen ortsetikett och markerar regionalt underlag. Autentisering, befintliga opt-in-filter och leverans-/dedupliceringsmekanismer har behållits och regressionstestats. Manuell briefing avbryts om profilen inte går att läsa.

**Avsiktligt beteendebyte:** veckomejlets väderdel visar nu det verifierade kommande 24-timmarsunderlaget med datum och tid. Det ger inte längre en sjudagars frostbevakning. Övrigt innehåll i veckomejlet behåller veckoperspektivet.

MET kräver minst 30 minuter mellan identiska nordiska anrop, tre timmar globalt och respekt för `Expires`. Koden använder en konservativ svensk kärnruta, 55–69°N och 11–24°E, för 30-minuterspolicyn; övriga positioner får tre timmar. Detta är projektets försiktiga policy, **inte MET:s officiella områdesgräns**. [Produktens intervall](https://api.met.no/weatherapi/locationforecast/2.0/documentation).

**Driftbegränsning:** MET-cachen är fortfarande högst 64 koordinatposter per serverinstans. Gro och separata cronfunktioner delar kod, inte en global cache. Inte heller den nya gatewayens rate limit är global. För större volym krävs gemensam cache/trafikstyrning och fördelning av schemalagda anrop; testerna bevisar inte en global leverantörskvot.

## Klienträttningar

- Anrop använder kontots JWT och kontrollerar konto före och efter svar. API-nyckeln finns inte i klientpaketet.
- Dashboardens regncache är separerad per konto, plats och lokalt datum. För gammalt eller felaktigt underlag används inte för vattningsråd; fel i historik påverkar inte Gro/MET-kortet.
- Ortsökningen skiljer ett tomt sökresultat från ett driftfel och ignorerar sena svar vid ny sökning, kontobyte och avmontering.
- Ortsparande visar framgång först när databasuppdateringen har lyckats för rätt konto. Befintlig sparad ort bevaras vid fel.
- Open-Meteo-, GeoNames- och licenslänkar visas i ortsvyerna. Vattningskort och leverantörsvillkor förklarar modellvärden respektive prognoser.

## Regressioner och verifiering

| Kontroll | Resultat |
| --- | --- |
| `npm test -- --maxWorkers=2` | **144 testfiler / 1 059 tester godkända.** Kalenderleveransens eftertest godkänt. PR #84 dokumenterade 136 filer / 939 tester. |
| `npm run typecheck` / motsvarande TypeScript-kommando | Godkänt. |
| `npm run lint` | 0 fel, samma 11 befintliga Fast Refresh-varningar i oförändrade filer. |
| `npm run build` | Godkänt, inklusive redaktionskontroller, sitemap, prerender och publiceringsenhet. Bygget är inte en publicering. Befintliga stora paket och två beroendeannoteringar ger byggvarningar. |
| Deno 2.9.9: tre delade vädermoduler | Godkänt direkt utan externa importer. |
| Deno 2.9.9: de fem ändrade/nya funktionsingångarna samt väderhjälpare | Godkänt med lokalt upplösta verkliga beroendetyper. Se avgränsningen nedan. |
| `git diff --check` | Godkänt. |
| Fria Open-Meteo-adresser i produktionskod | Inga kvarvarande direkta anropsadresser funna. |
| Oberoende kodgranskning | Inget reproducerat blockerande fel; 167 fokuserade tester verifierades separat. |

De nya regressionerna omfattar autentisering och RLS-selektor, nyckel/fasta kundvärdar/inga fria fallbacks, anonymiserade fel, avbrott och samtidiga läsare, cachegränser/rotation, datumbyte och DST, sju dygn, noll kontra null, rätt natt, regional attribution, faktisk handlerkörning med isolerade transporter samt klientens kontoisolering och fungerande Gro vid historikfel.

**Deno-avgränsning:** den vanliga direktkörningen kunde inte ansluta till Deno/CDN-beroendena från Deno-processen i arbetsmiljön. De fem ingångarna `weather-support`, `frost-alert`, `daily-briefing`, `run-my-briefing` och `weekly-digest` kontrollerades därför i en isolerad kopia med exakt samma källfiler och en lokal importkarta till verkliga Supabase 2.120.0- och web-push-typer. Supabase-versionen motsvarade dåvarande CDN-upplösning av `@2`. Ingen importkarta eller tillfälligt beroende lades i projektet. Gros oförändrade gamla std-serverimport kontrollerades inte som lokal implementation: den gamla externa standardbiblioteksversionen använder API-typer som tagits bort i Deno 2. Dess väderhjälpare och alla Gro-regressioner är godkända. Vanlig CI med projektets externa upplösning återstår före merge; arbetsflödet har utökats med `weather-support` och `weekly-digest`.

## Inför eventuell publicering

1. Granska detta paket och godkänn införandet. Paketet aktiverar inget i produktion.
2. Bekräfta aktivt Open-Meteo-kundabonnemang som omfattar Forecast och Geocoding och installera dess servernyckel på säkert sätt. Nyckeln ska aldrig vara en `VITE_`-variabel eller lämnas i ett kodrepo.
3. Verifiera kundåtkomst och att ett verkligt svar uppfyller de testade kontrakten. Detta återstår; inga riktiga kunduppgifter har använts i arbetet.
4. Deploya `weather-support` innan klienten börjar anropa den, samt de ändrade prognos-/briefingfunktionerna. Gro-källfilens delade ändring behöver också följa med `gardening-coach`-deployen. Följ projektets vanliga gransknings- och publiceringsflöde.
5. Kontrollera versionsmarkör, auth, ortsökning, historik och Gro med ett uttryckligen valt testkonto. Verkliga push- eller mejltester kräver ett separat uttryckligt godkännande av mottagare/utskick.

Om betalt Open-Meteo inte väljs ska historik/ortsökning först få en separat färdig alternativimplementation, exempelvis SMHI och GeoNames. En sådan adapter har inte smyginförts i denna rättning eftersom datatyp, täckning och driftkrav skiljer sig. MET-migreringen är inte beroende av Open-Meteo-nyckeln.

Vid återgång ska den nya gatewayen och dess klient kunna lämnas avstängda utan att ta tillbaka direkta kommersiella anrop till den fria tjänsten. Bevara Gros MET-flöde. Återpublicera inte äldre Open-Meteo-pushkod som ett automatiskt reservläge.
