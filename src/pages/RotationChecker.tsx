import { useState } from 'react';
import { Link } from 'react-router-dom';
import PublicLayout from '@/components/PublicLayout';
import { Button } from '@/components/ui/button';
import { Seo } from '@/hooks/useSeo';
import { trackEvent } from '@/lib/analytics';
import { useAuth } from '@/hooks/useAuth';
import { registerUrl } from '@/lib/authReturn';
import { RotationExplanation } from '@/components/RotationExplanation';
import { checkBed, countConflicts, ROTATION_DESCRIPTION, ROTATION_FAMILIES, ROTATION_PATH, ROTATION_TITLE, type BedInput } from '@/lib/rotationCheck';

const fieldClass = 'mt-1 block w-full rounded-lg border border-input bg-background px-3 py-2.5 text-base text-foreground';
const newBed = (n: number): BedInput => ({ name: `Bädd ${n}`, lastYear: '', thisYear: '' });

function FamilySelect({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <label className="block text-sm font-medium">{label}
    <select className={fieldClass} value={value} onChange={e => onChange(e.target.value)}>
      <option value="">Vet inte / tom</option>
      {ROTATION_FAMILIES.map(f => <option key={f.family} value={f.family}>{f.option}</option>)}
    </select>
  </label>;
}

function Verdict({ bed }: { bed: BedInput }) {
  const result = checkBed(bed);
  if (result.status === 'same') return <p className="rounded-lg bg-amber-100 p-3 text-sm text-amber-950">{result.family} två år i rad. Välj hellre {result.alternatives.join(', ').toLowerCase()}.</p>;
  if (result.status === 'ok') return <p className="rounded-lg bg-primary/10 p-3 text-sm">{result.family} fungerar här.</p>;
  if (result.status === 'choose') return <p className="rounded-lg bg-muted p-3 text-sm">Passar i år: {result.alternatives.join(', ').toLowerCase()}.</p>;
  return <p className="rounded-lg bg-muted p-3 text-sm">Välj vad som växte här i fjol.</p>;
}

export default function RotationChecker() {
  const [beds, setBeds] = useState<BedInput[]>(() => [newBed(1), newBed(2), newBed(3)]);
  const { isAuthenticated } = useAuth();
  const conflicts = countConflicts(beds);
  const update = (i: number, patch: Partial<BedInput>) => setBeds(cur => cur.map((b, j) => j === i ? { ...b, ...patch } : b));

  return <PublicLayout>
    <Seo path={ROTATION_PATH} title={ROTATION_TITLE} description={ROTATION_DESCRIPTION} />
    <article className="mx-auto max-w-4xl px-4 py-10 sm:py-16">
      <Link className="text-sm text-primary underline" to="/blogg/vaxtfoljd-i-kokstradgard">Växtföljd i köksträdgården</Link>
      <h1 className="mt-5 font-serif text-4xl sm:text-5xl">{ROTATION_TITLE}</h1>
      <p className="mt-3 max-w-2xl text-lg text-muted-foreground">Skriv vad som växte i varje bädd i fjol och vad du vill odla i år.</p>
      <a className="mt-2 inline-block text-sm text-primary underline" href="#vaxtfamiljerna">Vilken familj hör grödan till?</a>
      <div className="my-8 space-y-4">
        {beds.map((bed, i) => (
          <section key={i} className="grid gap-4 rounded-2xl border bg-card p-5 sm:p-6 md:grid-cols-3" aria-label={bed.name || `Bädd ${i + 1}`}>
            <label className="block text-sm font-medium">Bäddens namn
              <input className={fieldClass} value={bed.name} onChange={e => update(i, { name: e.target.value })} />
            </label>
            <FamilySelect label="I fjol" value={bed.lastYear} onChange={v => update(i, { lastYear: v })} />
            <FamilySelect label="I år" value={bed.thisYear} onChange={v => update(i, { thisYear: v })} />
            <div className="md:col-span-3" aria-live="polite"><Verdict bed={bed} /></div>
          </section>
        ))}
        <div className="flex flex-wrap gap-3">
          {beds.length < 12 && <Button type="button" variant="outline" onClick={() => setBeds(cur => [...cur, newBed(cur.length + 1)])}>Lägg till bädd</Button>}
          {beds.length > 1 && <Button type="button" variant="ghost" onClick={() => setBeds(cur => cur.slice(0, -1))}>Ta bort sista bädden</Button>}
        </div>
        <p role="status" className="font-medium">{conflicts === 0 ? 'Ingen bädd får samma växtfamilj två år i rad.' : `${conflicts} ${conflicts === 1 ? 'bädd får' : 'bäddar får'} samma växtfamilj två år i rad.`}</p>
        <Button asChild className="h-auto min-h-11 whitespace-normal py-2"><Link to={isAuthenticated ? '/app/rotation' : registerUrl({ source: 'vaxtfoljd', returnTo: '/app/rotation' })} onClick={() => void trackEvent('cta_click', { label: 'rotation_checker_signup', page: 'vaxtfoljd' })}>Spara bäddarna och få varning nästa år – gratis</Link></Button>
      </div>
      <RotationExplanation />
    </article>
  </PublicLayout>;
}
