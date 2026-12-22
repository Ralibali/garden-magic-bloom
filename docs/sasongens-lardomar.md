# Säsongens lärdomar styr planen

Formuläret **Säsongens lärdomar** på startsidan frågar om varje gröda som användaren sådde eller skördade på en plats under året, och visar sådder och skörd bredvid. **Planera säsongen** i kalendern väljer grödor efter svaren.

## Vad svaren gör

| Svar | I nästa plan |
| --- | --- |
| Ja | Grödan är vald. En flerårig gröda får bara en påminnelse om skörd, för den står redan i jorden. |
| Ja, på annan plats | Grödan är vald. Påminnelsen om sådd eller utplantering säger vilken plats användaren ska undvika. |
| Nej | Grödan är inte vald. |
| Inget svar | Grödan är vald om användaren har sått den förut. |

- Planen följer den senaste säsongen före planåret där grödan odlades eller fick ett svar.
- Ett nej gäller en plats. Stod grödan på flera platser väljer planeraren bort den bara om alla fick nej. Annars är den vald, och påminnelsen säger vilken plats användaren ska undvika.
- En gröda som redan är sådd för planåret väljs aldrig bort.
- Användaren kan ändra alla val i planeraren. Grödor från en annan sida, till exempel en såtidssida, går före svaren.
- Som fleråriga räknas bär, rabarber, sparris, jordärtskocka, gräslök och oregano. Timjan räknas inte dit, för den klarar bara vintern i milda lägen.
- En sådd utan plats kan inte få ett svar. Formuläret säger till. Den som inte har lagt till någon plats ser inte formuläret.
- En sådd med ett datum som inte har kommit är bara planerad och finns inte med i formuläret.
- Från januari till april öppnas förra årets säsong.
- Det äldre svaret för hela platsen (`grow_again`) styr inte planen, eftersom det inte säger vilken gröda det gäller. Formuläret visar det där det finns.

## Data

Svaren ligger i `season_summaries.crop_choices`, en rad per plats och år: `{"Tomat": "yes", "Potatis": "move", "Gurka": "no"}`. Grödor utan svar saknas. Radbehörigheterna är de samma som förut, och kontots export får med svaren.

`src/lib/cropChoices.ts` läser och ändrar svaren. `src/lib/seasonLessons.ts` räknar fram vad användaren odlade och vad planen ska följa.

## Installation

1. Kör `supabase/migrations/20261222090000_season_crop_choices.sql`. Den lägger till en kolumn och ändrar inga rader. Den är inte installerad i produktion (2026-12-22).
2. Publicera webbappen.

Håll den ordningen. Utan kolumnen går svaren inte att spara, och inte heller text som användaren skriver för samma plats i samma omgång. Texten står kvar i formuläret.

För att backa: publicera den förra versionen av webbappen. Den använder inte kolumnen, så kolumnen kan ligga kvar.
