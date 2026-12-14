import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/hooks/useAuth';
import { toast } from '@/hooks/use-toast';
import { localDateKey } from '@/lib/gardenToday';
import { careDraftError, careShareLink, CARE_OUTCOME, CARE_TIMING, type CareDraft, type CareTiming } from '@/lib/gardenCare';
import { createGardenCarePass, listGardenCarePasses, revokeGardenCarePass } from '@/lib/gardenCareApi';

export default function GardenCareManager({ beds }: { beds: { id: string; user_id: string; name: string }[] }) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const ownBeds = beds.filter(bed => bed.user_id === user?.id);
  const today = localDateKey();
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState('');
  const [createdId, setCreatedId] = useState('');
  const [error, setError] = useState('');
  const [confirmRevoke, setConfirmRevoke] = useState('');
  const [draft, setDraft] = useState<CareDraft>({ title: '', starts_on: today, ends_on: today, instructions: '', contact: '', tasks: [] });
  const key = ['garden-care-passes', user?.id];
  const passes = useQuery({ queryKey: key, queryFn: listGardenCarePasses, enabled: !!user?.id, refetchOnWindowFocus: true, refetchInterval: 60_000 });
  const create = useMutation({
    mutationFn: async () => {
      const invalid = careDraftError(draft, localDateKey(), new Set(ownBeds.map(bed => bed.id)));
      if (invalid) throw new Error(invalid);
      return createGardenCarePass(draft);
    },
    onSuccess: async (created) => {
      setLink(careShareLink(created.token)); setCreatedId(created.id); setOpen(false); setError('');
      await cache.invalidateQueries({ queryKey: key });
      toast({ title: 'Vattningspasset är skapat' });
    },
    onError: (cause: Error) => setError(cause.message),
  });
  const revoke = useMutation({
    mutationFn: revokeGardenCarePass,
    onSuccess: async (_, id) => {
      if (id === createdId) { setLink(''); setCreatedId(''); }
      setConfirmRevoke(''); setError('');
      await cache.invalidateQueries({ queryKey: key });
      toast({ title: 'Länken är återkallad' });
    },
    onError: (cause: Error) => setError(cause.message),
  });
  const changeTask = (index: number, patch: Partial<CareDraft['tasks'][number]>) =>
    setDraft(old => ({ ...old, tasks: old.tasks.map((task, i) => i === index ? { ...task, ...patch } : task) }));

  return <section className="rounded-2xl border bg-card p-5 space-y-4" aria-label="Vattningspass">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="text-xl font-serif">Hjälp med vattningen</h2><p className="mt-1 text-sm text-muted-foreground">Dela en daglig tillsyn under en bestämd period. Hjälparen behöver inget konto.</p></div>
      <Button variant="outline" disabled={!ownBeds.length} onClick={() => { setOpen(!open); setError(''); }}>Nytt vattningspass</Button>
    </div>
    {!ownBeds.length && <p className="text-sm">Skapa en egen odlingsplats först för att dela vattningsuppgifter.</p>}
    {open && <form className="space-y-4 border-t pt-4" onSubmit={event => { event.preventDefault(); setError(''); create.mutate(); }}>
      <label className="block text-sm">Namn på passet<Input required maxLength={80} value={draft.title} onChange={event => setDraft(old => ({ ...old, title: event.target.value }))} placeholder="Vattningen under semestern" /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm">Från och med<Input required type="date" min={today} value={draft.starts_on} onChange={event => setDraft(old => ({ ...old, starts_on: event.target.value }))} /></label>
        <label className="text-sm">Till och med<Input required type="date" min={draft.starts_on || today} value={draft.ends_on} onChange={event => setDraft(old => ({ ...old, ends_on: event.target.value }))} /></label>
      </div>
      <p className="text-xs text-muted-foreground">Högst 90 dagar. Dagar och återrapportering följer svensk tid.</p>
      <label className="block text-sm">Gemensamma instruktioner<Textarea maxLength={1800} value={draft.instructions} onChange={event => setDraft(old => ({ ...old, instructions: event.target.value }))} placeholder="Var finns vattenkannan? Hur kontrollerar hjälparen jorden?" /></label>
      <label className="block text-sm">Kontakt vid frågor (valfritt)<Input maxLength={250} value={draft.contact} onChange={event => setDraft(old => ({ ...old, contact: event.target.value }))} /></label>
      <fieldset className="space-y-3"><legend className="font-medium">Dagliga uppgifter</legend>
        {draft.tasks.map((task, index) => <div key={index} className="rounded-xl border p-3 space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Odlingsplats {index + 1}<select className="block w-full rounded-md border bg-background p-2" value={task.bed_id} onChange={event => changeTask(index, { bed_id: event.target.value })}>{ownBeds.map(bed => <option key={bed.id} value={bed.id}>{bed.name}</option>)}</select></label>
            <label className="text-sm">Tid för uppgift {index + 1}<select className="block w-full rounded-md border bg-background p-2" value={task.timing} onChange={event => changeTask(index, { timing: event.target.value as CareTiming })}>{Object.entries(CARE_TIMING).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          </div>
          <label className="block text-sm">Instruktion för uppgift {index + 1}<Textarea required maxLength={600} value={task.instruction} onChange={event => changeTask(index, { instruction: event.target.value })} placeholder="Beskriv när och hur platsen behöver vatten." /></label>
          <Button type="button" variant="ghost" onClick={() => setDraft(old => ({ ...old, tasks: old.tasks.filter((_, i) => i !== index) }))}>Ta bort uppgift {index + 1}</Button>
        </div>)}
        <Button type="button" variant="outline" disabled={draft.tasks.length >= 30 || !ownBeds.length} onClick={() => setDraft(old => ({ ...old, tasks: [...old.tasks, { bed_id: ownBeds[0].id, timing: 'morning', instruction: '' }] }))}>Lägg till uppgift</Button>
      </fieldset>
      <p className="text-sm text-muted-foreground">Alla som har länken kan läsa dessa instruktioner och kvittera dagens uppgifter tills passet går ut eller återkallas. Spara och dela länken när du skapar passet.</p>
      <Button disabled={create.isPending || !draft.tasks.length}>{create.isPending ? 'Skapar pass…' : 'Skapa pass och länk'}</Button>
    </form>}
    {link && <div className="rounded-xl border p-3 space-y-2">
      <label className="block text-sm">Länk till hjälparen<Input readOnly value={link} /></label>
      <Button variant="outline" onClick={() => void navigator.clipboard.writeText(link).then(() => toast({ title: 'Länken är kopierad' })).catch(() => setError('Kopiera länken från fältet ovan.'))}>Kopiera passlänk</Button>
      <p className="text-xs text-muted-foreground">Länken visas bara här efter att den skapats. Om den försvinner kan du återkalla passet och skapa ett nytt.</p>
    </div>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {passes.isError ? <div role="alert">Dina pass kunde inte hämtas. <Button variant="ghost" onClick={() => void passes.refetch()}>Försök igen</Button></div>
      : passes.isPending ? <p role="status">Hämtar vattningspass…</p>
      : !passes.data?.length ? <p className="text-sm text-muted-foreground">Du har inga vattningspass ännu.</p>
      : <div className="space-y-3"><Button variant="ghost" disabled={passes.isFetching} onClick={() => void passes.refetch()}>Hämta återrapportering</Button>{passes.data.map(pass => <article key={pass.id} className="rounded-xl border p-3 space-y-2">
        <h3 className="font-medium">{pass.title}</h3>
        <p className="text-sm">{pass.starts_on} – {pass.ends_on} · {pass.task_count} uppgifter · {pass.revoked_at ? 'Återkallat' : pass.ends_on < today ? 'Avslutat' : pass.starts_on > today ? 'Planerat' : 'Giltigt'}</p>
        {pass.recent_rounds.length > 0 && <details><summary className="cursor-pointer text-sm">Senaste återrapporteringen</summary><ul className="mt-2 space-y-2 text-sm">{pass.recent_rounds.map((round, index) => <li key={index} className="border-l-2 pl-3"><p>{round.care_day} · {round.bed_name} · {CARE_TIMING[round.timing]}: {CARE_OUTCOME[round.outcome]}</p>{round.note && <p className="whitespace-pre-wrap text-muted-foreground">{round.note}</p>}</li>)}</ul></details>}
        {!pass.revoked_at && pass.ends_on >= today && (confirmRevoke === pass.id
          ? <div className="flex flex-wrap items-center gap-2"><span className="text-sm">Stäng hjälparens åtkomst nu?</span><Button variant="destructive" disabled={revoke.isPending} onClick={() => revoke.mutate(pass.id)}>Ja, återkalla</Button><Button variant="ghost" disabled={revoke.isPending} onClick={() => setConfirmRevoke('')}>Behåll passet</Button></div>
          : <Button variant="outline" onClick={() => setConfirmRevoke(pass.id)}>Återkalla pass</Button>)}
      </article>)}</div>}
  </section>;
}
