import { useState } from 'react';
import { Link } from 'react-router-dom';
import PublicLayout from '@/components/PublicLayout';
import { SpacingTable } from '@/components/SpacingTable';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { Seo } from '@/hooks/useSeo';
import { trackEvent } from '@/lib/analytics';
import { registerUrl } from '@/lib/authReturn';
import { isBedSide, plantsInBed, rangeLabel, SPACING_BEDS, SPACING_CROPS, SPACING_DESCRIPTION, SPACING_PATH, SPACING_TITLE } from '@/lib/plantSpacing';

const fieldClass = 'mt-1 block w-full rounded-lg border border-input bg-background px-3 py-2.5 text-base text-foreground';

export default function PlantSpacing() {
  const [cropName, setCropName] = useState('Morot');
  const [bedId, setBedId] = useState<string>('hel');
  const [length, setLength] = useState('300');
  const [width, setWidth] = useState('120');
  const { isAuthenticated } = useAuth();
  const crop = SPACING_CROPS.find(item => item.name === cropName)!;
  const preset = SPACING_BEDS.find(item => item.id === bedId)!;
  const bed = bedId === 'egen' ? { length: Number(length), width: Number(width) } : preset;
  const valid = isBedSide(bed.length) && isBedSide(bed.width);
  const result = valid ? plantsInBed(crop, bed.length, bed.width) : null;

  return <PublicLayout>
    <Seo path={SPACING_PATH} title={SPACING_TITLE} description={SPACING_DESCRIPTION} />
    <article className="mx-auto max-w-4xl px-4 py-10 sm:py-16">
      <h1 className="font-serif text-4xl sm:text-5xl">Växtavstånd för grönsaker</h1>
      <p className="mt-3 max-w-2xl text-lg text-muted-foreground">Välj grönsak och bädd. Du ser avståndet och hur många plantor som får plats.</p>
      <div className="my-8 grid items-start gap-5 md:grid-cols-2">
        <section className="space-y-4 rounded-2xl border bg-card p-5 sm:p-6" aria-label="Grönsak och bädd">
          <label className="block text-sm font-medium">Grönsak
            <select className={fieldClass} value={cropName} onChange={e => setCropName(e.target.value)}>{SPACING_CROPS.map(c => <option key={c.name}>{c.name}</option>)}</select>
          </label>
          <label className="block text-sm font-medium">Bädd
            <select className={fieldClass} value={bedId} onChange={e => setBedId(e.target.value)}>{SPACING_BEDS.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}</select>
          </label>
          {bedId === 'egen' && <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-medium">Längd (cm)<input type="number" min={20} max={2000} className={fieldClass} value={length} onChange={e => setLength(e.target.value)} /></label>
            <label className="block text-sm font-medium">Bredd (cm)<input type="number" min={20} max={2000} className={fieldClass} value={width} onChange={e => setWidth(e.target.value)} /></label>
          </div>}
        </section>
        <section className="rounded-2xl border border-primary/20 bg-primary/5 p-5 sm:p-6" aria-label="Resultat">
          <div aria-live="polite" aria-atomic="true">{result ? <>
            <h2 className="font-serif text-3xl">{result.label} {result.max === 1 ? 'planta' : 'plantor'}</h2>
            <p className="mt-2">{rangeLabel(crop.plant)} mellan plantorna och {rangeLabel(crop.row)} mellan raderna.</p>
            {crop.note && <p className="mt-2 text-sm text-muted-foreground">{crop.note}.</p>}
          </> : <p>Fyll i längd och bredd mellan 20 och 2 000 cm.</p>}</div>
          <Button asChild className="mt-5 h-auto min-h-11 whitespace-normal py-2 text-center"><Link to={isAuthenticated ? '/app/beds' : registerUrl({ source: 'vaxtavstand', returnTo: '/app/beds' })} onClick={() => void trackEvent('cta_click', { label: 'plant_spacing_signup', page: 'vaxtavstand' })}>Spara bädden i min odlingsdagbok – gratis</Link></Button>
        </section>
      </div>
      <SpacingTable />
    </article>
  </PublicLayout>;
}
