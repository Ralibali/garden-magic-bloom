import { useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { CARE_OUTCOME, CARE_TIMING, gardenCareEnabled, readCareToken, type CareOutcome, type CareTask } from '@/lib/gardenCare';
import { completeGardenCareTask, readGardenCarePass } from '@/lib/gardenCareApi';

function Task({ task, token, day, refresh }: { task: CareTask; token: string; day: string; refresh: () => Promise<unknown> }) {
  const [outcome, setOutcome] = useState<CareOutcome | ''>('');
  const [note, setNote] = useState('');
  const complete = useMutation({
    mutationFn: () => {
      if (!outcome) throw new Error('Välj vad du gjorde.');
      return completeGardenCareTask(token, task.id, day, outcome, note);
    },
    onSuccess: async () => { await refresh(); setNote(''); setOutcome(''); },
    onError: () => { void refresh(); },
  });
  return <article className="rounded-2xl border bg-card p-5 space-y-3">
    <div><p className="text-xs font-medium text-muted-foreground">{CARE_TIMING[task.timing]}</p><h2 className="font-serif text-xl">{task.bed_name}</h2></div>
    <p className="whitespace-pre-wrap">{task.instruction}</p>
    {task.completion ? <div role="status" className="rounded-xl bg-muted p-3"><p className="font-medium">Klart: {CARE_OUTCOME[task.completion.outcome]}</p>{task.completion.note && <p className="whitespace-pre-wrap text-sm">{task.completion.note}</p>}</div>
      : <form className="space-y-3" onSubmit={event => { event.preventDefault(); complete.mutate(); }}>
        <label className="block text-sm">Resultat för {task.bed_name}<select required value={outcome} onChange={event => setOutcome(event.target.value as CareOutcome | '')} className="mt-1 block w-full rounded-md border bg-background p-2"><option value="">Välj resultat</option>{Object.entries(CARE_OUTCOME).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="block text-sm">Anteckning för {task.bed_name}{outcome === 'problem' ? ' (obligatorisk)' : ' (valfri)'}<Textarea value={note} maxLength={600} required={outcome === 'problem'} onChange={event => setNote(event.target.value)} /></label>
        <Button disabled={complete.isPending || !outcome || (outcome === 'problem' && !note.trim())}>{complete.isPending ? 'Sparar…' : 'Kvittera uppgiften'}</Button>
        {complete.isError && <p role="alert" className="text-sm text-destructive">Uppgiften kunde inte sparas. Kontrollera anslutningen och hämta dagens pass igen innan du försöker på nytt.</p>}
      </form>}
  </article>;
}

export default function GardenCarePass() {
  const cache = useQueryClient();
  const [token] = useState(() => {
    let storage: Storage | undefined;
    try { storage = window.sessionStorage; } catch { /* The fragment still works without storage. */ }
    return readCareToken(window.location.hash, storage);
  });
  useEffect(() => { window.history.replaceState(window.history.state, '', window.location.pathname); }, []);
  const key = ['garden-care-public', token];
  const pass = useQuery({ queryKey: key, queryFn: () => readGardenCarePass(token), enabled: gardenCareEnabled && !!token, retry: 1, staleTime: 0, gcTime: 0, refetchOnWindowFocus: true, refetchInterval: 60_000 });
  useEffect(() => () => { cache.removeQueries({ queryKey: ['garden-care-public', token] }); }, [cache, token]);
  const refresh = () => cache.invalidateQueries({ queryKey: key });
  return <main className="mx-auto min-h-screen max-w-2xl space-y-5 px-4 py-8">
    <Helmet><title>Vattningspass – Odlingsdagboken</title><meta name="robots" content="noindex,nofollow" /><meta name="referrer" content="no-referrer" /></Helmet>
    <p className="text-sm text-muted-foreground">Odlingsdagboken · Vattningspass</p>
    {!gardenCareEnabled ? <><h1 className="font-serif text-3xl">Vattningspassen är inte tillgängliga ännu</h1><p>Be odlaren om instruktioner direkt tills tjänsten är öppnad.</p></>
      : !token || (!pass.isPending && !pass.isError && !pass.data) ? <><h1 className="font-serif text-3xl">Passet kan inte öppnas</h1><p>Länken kan ha gått ut eller återkallats. Be odlaren om ett nytt pass.</p></>
      : pass.isError ? <div role="alert"><h1 className="font-serif text-3xl">Passet kunde inte hämtas</h1><p className="my-3">Kontrollera anslutningen. Inga nya uppgifter har sparats här.</p><Button onClick={() => void pass.refetch()}>Försök igen</Button></div>
      : pass.isPending ? <p role="status">Hämtar dagens pass…</p>
      : pass.data?.status === 'scheduled' ? <><h1 className="font-serif text-3xl">Passet börjar {pass.data.starts_on}</h1><p>Instruktionerna blir tillgängliga på startdagen. Passet gäller till och med {pass.data.ends_on}, svensk tid.</p><Button variant="outline" onClick={() => void pass.refetch()}>Hämta igen</Button></>
      : pass.data?.status === 'active' ? <>
        <header><h1 className="font-serif text-3xl">{pass.data.title}</h1><p className="mt-2 text-sm text-muted-foreground">Dagens uppgifter: {pass.data.today} · Gäller till {pass.data.ends_on}, svensk tid</p></header>
        {pass.data.instructions && <p className="rounded-xl bg-muted p-4 whitespace-pre-wrap">{pass.data.instructions}</p>}
        {pass.data.contact && <p className="text-sm whitespace-pre-wrap"><strong>Kontakt vid frågor:</strong> {pass.data.contact}</p>}
        <p className="text-sm text-muted-foreground">Kontrollera först om vatten behövs och följ odlarens instruktioner. Kvittera varje uppgift när den är utförd. Vid problem: kontakta odlaren också. Ingen automatisk avisering skickas.</p>
        {!pass.data.tasks.length && <p>Det finns inga kvarvarande odlingsplatser i passet. Kontakta odlaren.</p>}
        {pass.data.tasks.map(task => <Task key={`${task.id}:${pass.data?.status === 'active' ? pass.data.today : ''}`} task={task} token={token} day={pass.data.status === 'active' ? pass.data.today : ''} refresh={refresh} />)}
        <Button variant="outline" disabled={pass.isFetching} onClick={() => void pass.refetch()}>{pass.isFetching ? 'Hämtar…' : 'Hämta dagens status'}</Button>
      </> : null}
  </main>;
}
