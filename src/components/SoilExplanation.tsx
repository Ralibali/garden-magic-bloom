import { soilBags, soilNumber } from '@/lib/soilCalculator';

export function SoilPlanAccess() {
  return <p className="mt-3 text-sm text-muted-foreground">
    Kalkylatorn är gratis utan konto. I appens gratisversion kan du spara upp till tre bäddar.{' '}
    <a className="underline" href="/priser">Se vad som ingår i Gratis och Plus</a>.
  </p>;
}

export function SoilExplanation({ litres = 192, showPlanLink = true }: { litres?: number | null; showPlanLink?: boolean } = {}) {
  return <section className="prose max-w-2xl">
    {litres !== null && (
      <table className="w-full text-sm">
        <caption className="mb-2 text-left font-medium">Jordsäckar för {soilNumber(litres)} liter jord</caption>
        <thead>
          <tr>
            <th scope="col" className="text-left">Säckstorlek</th>
            <th scope="col" className="text-right">Antal säckar</th>
            <th scope="col" className="text-right">Jord över</th>
          </tr>
        </thead>
        <tbody>
          {[40, 50, 60].map(size => {
            const count = soilBags(litres, size);
            return (
              <tr key={size}>
                <th scope="row" className="py-1 text-left font-normal">{size} liter</th>
                <td className="text-right">{count}</td>
                <td className="text-right">{soilNumber(count * size - litres)} liter</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    )}
    <h2>Så räknas mängden jord ut</h2>
    <p>Multiplicera invändig längd, bredd och jorddjup i centimeter och dela med 1 000 för att få liter. Multiplicera sedan med antalet lager och bäddar. Säckarna avrundas uppåt först när hela odlingen är sammanräknad.</p>
    <p>Med räknemåtten 120 × 80 × 20 cm blir det 192 liter, alltså fyra 50-literssäckar. Med 60 × 80 × 20 cm blir det 96 liter och två säckar. En träkrage som säljs med de yttermåtten rymmer mindre. Mät från insidan och upp till den nivå där du vill att jorden ska sluta.</p>
    <p>Vikten är ett räkneexempel med 0,45–1 kg per liter jord. Vatten och mängden mineraljord påverkar vikten. Träramen tillkommer. Läs mer i <a href="/blogg/pallkrage-storlek-guide">guiden till pallkragens mått och vikt</a>.</p>
    {showPlanLink && <>
      <h2>Planera vad du vill odla</h2>
      <p><a href="/odlingsplan">Skapa en odlingsplan för dina pallkragar</a> och välj grödor för nästa säsong.</p>
      <SoilPlanAccess />
    </>}
  </section>;
}
