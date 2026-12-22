# Odlingsdagboken

Sajten odlingsdagboken.com i React, Vite och TypeScript, med appar för iOS och Android. `README.md` beskriver delarna. `docs/seo/LAGE.md` visar läget för sökarbetet.

## Arbeta så här

- Läs öppna PR:er som rör samma sida. Har någon redan börjat, fortsätt där.
- Skriv vad odlaren ska kunna göra när ändringen är klar. Kör det flödet före ändringen och samma kontroll efter.
- Syns ändringen för odlaren, kontrollera den i 390 pixlars bredd och bifoga bilden i PR:en.
- Kör testerna för det du ändrat en gång och hela sviten en gång i slutet: `npm run typecheck`, `npm run lint`, `npm test` och `npm run build`. Betalning, databas och utskick kontrollerar du så mycket som behövs.
- Skriv PR:er och svar på svenska.

## Publicering

- En sammanslagen PR syns inte på odlingsdagboken.com förrän Christoffer publicerar i Lovable.
- Räkna inte med att databasändringar och funktioner under `supabase/` följer med. Avsluta PR:en med det som ska köras för hand, eller skriv "inget".

## Fasta regler

- Så- och odlingsråd ska ta hänsyn till zon och odlingssätt när det spelar roll.
- Behåll sidorna "Sidan har flyttat" tills värden kan svara med 301. `npm run check:moved-pages` kontrollerar dem.
