import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import PublicLayout from '@/components/PublicLayout';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { trackEvent } from '@/lib/analytics';
import { Seo } from '@/hooks/useSeo';
import { registerUrlForIntent, saveProductIntent, navigationForIntent, type ProductIntent } from '@/lib/productIntent';
import { isSoilBed, soilEstimate, soilNumber, SOIL_DESCRIPTION, SOIL_PATH, SOIL_TITLE } from '@/lib/soilCalculator';
import { SoilExplanation, SoilPlanAccess } from '@/components/SoilExplanation';

const sizes = ['120 × 80', '60 × 80', '80 × 40', 'Egna mått'];
const fieldClass = 'mt-1 block w-full rounded-lg border border-input bg-background px-3 py-2.5 text-base text-foreground';

function Measurement({ label, value, onChange, max, whole = false }: {
  label: string; value: string; onChange: (value: string) => void; max: number; whole?: boolean;
}) {
  return <label className="block text-sm font-medium">{label}
    <input type="number" className={fieldClass} min={whole ? 1 : 0.1} max={max} step={whole ? 1 : 'any'}
      value={value} onChange={event => onChange(event.target.value)} />
  </label>;
}

export default function SoilCalculator() {
  const [params] = useSearchParams();
  const choice = params.get('krage');
  const preset = choice === 'hel' || choice === 'halv' ? choice : null;
  return <Calculator key={preset ?? 'standard'} preset={preset} />;
}

// Invändiga exempel från pallkrageguiden, i centimeter.
const guideLengths = { hel: '115.3', halv: '57.3' };
function Calculator({ preset }: { preset: keyof typeof guideLengths | null }) {
  const [size, setSize] = useState(preset ? 'Egna mått' : sizes[0]);
  const [length, setLength] = useState(preset ? guideLengths[preset] : '120');
  const [width, setWidth] = useState(preset ? '75.3' : '80');
  const [depth, setDepth] = useState(preset ? '19.5' : '20');
  const [layers, setLayers] = useState('1');
  const [beds, setBeds] = useState('1');
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const bed = { length: Number(length), width: Number(width), depth: Number(depth), layers: Number(layers), beds: Number(beds) };
  const valid = isSoilBed(bed);
  const result = valid ? soilEstimate(bed) : null;
  const intent: ProductIntent = { kind: 'plan-beds', bed, returnTo: '/app/beds' };

  const insideLength = size === '120 × 80' ? guideLengths.hel : size === '60 × 80' ? guideLengths.halv : null;
  function applyInsideSize() {
    if (!insideLength) return;
    setSize('Egna mått');
    setLength(insideLength);
    setWidth('75.3');
    setDepth('19.5');
  }

  function changeSize(next: string) {
    setSize(next);
    if (next !== 'Egna mått') {
      const [l, w] = next.split(' × ');
      setLength(l);
      setWidth(w);
    }
  }

  return <PublicLayout>
    <Seo path={SOIL_PATH} title={SOIL_TITLE + ' – liter, säckar och vikt'} description={SOIL_DESCRIPTION} />
    <article className="mx-auto max-w-4xl px-4 py-10 sm:py-16">
      <Link className="text-sm text-primary underline" to="/blogg/pallkrage-storlek-guide">Pallkragens mått och djup</Link>
      <h1 className="mt-5 font-serif text-4xl sm:text-5xl">{SOIL_TITLE}</h1>
      <p className="mt-3 max-w-2xl text-lg text-muted-foreground">Hur mycket jord behöver du köpa? Välj mått och räkna hela odlingen på en gång.</p>
      {preset && <p className="mt-2 text-sm">Vi har fyllt i guidens innermått för en {preset} pallkrage fylld till kanten. Mät gärna din egen och justera djupet.</p>}
      <div className="my-8 grid items-start gap-5 md:grid-cols-2">
        <section className="space-y-4 rounded-2xl border bg-card p-5 sm:p-6" aria-label="Pallkragens mått">
          <label className="block text-sm font-medium">Storlek i centimeter
            <select className={fieldClass} value={size} onChange={event => changeSize(event.target.value)}>{sizes.map(label => <option key={label}>{label}</option>)}</select>
          </label>
          {size === 'Egna mått' ? <div className="grid grid-cols-2 gap-3">
            <Measurement label="Invändig längd (cm)" value={length} onChange={setLength} max={1000} />
            <Measurement label="Invändig bredd (cm)" value={width} onChange={setWidth} max={1000} />
          </div> : <p className="text-sm text-muted-foreground">Förvalen använder avrundade mått. Välj ”Egna mått” och mät insidan för en noggrannare mängd.</p>}
          {insideLength && <button type="button" onClick={applyInsideSize}
            className="min-h-11 text-left text-sm font-medium text-primary underline underline-offset-4">
            Använd guidens innermått och fyll till kanten ({insideLength.replace('.', ',')} × 75,3 × 19,5 cm)
          </button>}
          <Measurement label="Jorddjup per krage (cm)" value={depth} onChange={setDepth} max={100} />
          <div className="grid grid-cols-2 gap-3">
            <Measurement label="Kragar på höjden" value={layers} onChange={setLayers} max={10} whole />
            <Measurement label="Antal bäddar" value={beds} onChange={setBeds} max={100} whole />
          </div>
        </section>
        <section className="rounded-2xl border border-primary/20 bg-primary/5 p-5 sm:p-6" aria-label="Din jordmängd">
          <div aria-live="polite" aria-atomic="true">{result ? <>
            <h2 className="font-serif text-3xl">{soilNumber(result.litres)} liter jord</h2>
            <p className="mt-2 font-medium">{result.bags} {result.bags === 1 ? 'säck' : 'säckar'} à 50 liter</p>
            <p className="mt-2 text-sm text-muted-foreground">Jorden väger uppskattningsvis {soilNumber(result.lightKg)}–{soilNumber(result.heavyKg)} kg beroende på jordtyp och fukt.</p>
          </> : <p>Fyll i positiva mått, 1–10 hela kragar på höjden och 1–100 bäddar.</p>}</div>
          {result && <Button asChild className="mt-5 h-auto min-h-11 whitespace-normal py-2 text-center"><Link
            to={isAuthenticated ? '/app/beds' : registerUrlForIntent(intent)}
            onClick={event => {
              void trackEvent('cta_click', { label: 'soil_calculator_plan_beds', page: 'jordkalkylator' });
              if (isAuthenticated) {
                event.preventDefault();
                const destination = navigationForIntent(intent);
                navigate(destination.path, { state: destination.state });
              } else saveProductIntent(intent);
            }}>Planera dina pallkragar i Odlingsdagboken</Link></Button>}
          {result && <SoilPlanAccess />}
        </section>
      </div>
      <SoilExplanation litres={result?.litres ?? null} showPlanLink={false} />
    </article>
  </PublicLayout>;
}
