import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Camera, Check, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import QueryErrorState from '@/components/QueryErrorState';
import NotifyPrompt from '@/components/week/NotifyPrompt';
import WeekDots from '@/components/week/WeekDots';
import WeekIdeas from '@/components/week/WeekIdeas';
import { useAuth } from '@/hooks/useAuth';
import { toast } from '@/hooks/use-toast';
import { recordProductActivity } from '@/lib/analytics';
import { api } from '@/lib/api';
import { getCultivationData } from '@/lib/cultivationApi';
import { buildCultivations } from '@/lib/cultivations';
import { getDiary, saveDiaryNote } from '@/lib/diaryApi';
import { addDays, isoWeekOfKey, type CalendarHarvest, type CalendarSowing } from '@/lib/gardenCalendar';
import { localDateKey } from '@/lib/gardenToday';
import { addReminder } from '@/lib/reminders';
import { cn } from '@/lib/utils';
import { roundItems, roundNote, weekHistory, weekRoundDone, type RoundAnswer } from '@/lib/weekRound';

export default function WeekRound() {
  const { user } = useAuth();
  return user?.id ? <Round key={user.id} accountId={user.id} /> : null;
}

function Round({ accountId }: { accountId: string }) {
  const client = useQueryClient();
  const today = localDateKey();
  const noteId = useRef(crypto.randomUUID());
  const [answers, setAnswers] = useState<Record<string, RoundAnswer>>({});
  const [text, setText] = useState('');
  const [saved, setSaved] = useState(false);
  const profile = useQuery({ queryKey: ['profile', accountId], queryFn: api.getProfile });
  const garden = useQuery({ queryKey: ['cultivations', accountId], queryFn: getCultivationData });
  const diary = useQuery({ queryKey: ['garden-diary', accountId], queryFn: getDiary });

  const items = garden.data ? roundItems(buildCultivations(garden.data)) : [];
  const answered = items.filter(item => answers[item.id]);
  const save = useMutation({
    mutationFn: async () => {
      await saveDiaryNote({ clientId: noteId.current, accountId, date: today, note: roundNote(today, answered.map(item => ({ name: item.name, answer: answers[item.id] })), text) });
      const check = answered.filter(item => answers[item.id] === 'check');
      const reminded = await Promise.all(check.map(item => addReminder({
        title: `Titta till ${item.name} igen`, type: 'other', date: addDays(today, 2), source_action_id: `week-round:${today}:${item.id}`,
        sowing_id: item.sowing?.id, plant_id: item.plant?.id, source: 'week-round',
      })));
      return { check: check.length, missed: reminded.filter(ok => !ok).length };
    },
    onSuccess: async ({ check, missed }) => {
      setSaved(true);
      window.scrollTo({ top: 0 });
      void recordProductActivity('week_round_completed', { answered: answered.length, check });
      if (missed) toast({ title: 'Rundan är sparad', description: 'En påminnelse kunde inte skapas. Lägg till den under Påminnelser.', variant: 'destructive' });
      await Promise.all([['garden-diary'], ['cultivations'], ['reminder-settings']].map(queryKey => client.invalidateQueries({ queryKey })));
    },
    onError: () => toast({ title: 'Rundan kunde inte sparas', description: 'Dina svar finns kvar. Kontrollera anslutningen och försök igen.', variant: 'destructive' }),
  });

  if (profile.isPending || garden.isPending || diary.isPending) return <div className="mx-auto max-w-xl space-y-4" aria-busy="true"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-48 rounded-2xl" /></div>;
  if (!profile.data || !garden.data || !diary.data) return <QueryErrorState title="Veckorundan kunde inte hämtas" onRetry={() => { void profile.refetch(); void garden.refetch(); void diary.refetch(); }} />;

  const zone = profile.data.climate_zone ?? 3;
  const categories = (profile.data.preferences as { garden_categories?: string[] } | null)?.garden_categories ?? [];
  const plantOnly = categories.length > 0 && categories.every(category => category === 'krukvaxter');
  const history = weekHistory(diary.data, today);
  const done = saved || weekRoundDone(diary.data, today);
  const needsCheck = answered.filter(item => answers[item.id] === 'check');

  return <div className="mx-auto max-w-xl space-y-6">
    <header>
      <p className="garden-eyebrow">Vecka {isoWeekOfKey(today)}</p>
      <h1 className="garden-welcome-heading">{done ? 'Klart för den här veckan.' : 'Veckorundan'}</h1>
      <p className="mt-2 text-base text-muted-foreground">{done
        ? history.streak > 1 ? `Du har följt din odling ${history.streak} veckor i följd. Vintern får vara tom, den bryter inget.` : 'Rundan ligger i din dagbok. Nästa öppnar på måndag.'
        : 'Gå ut en stund, titta efter och tryck. Svaren hamnar i dagboken.'}</p>
      <div className="mt-4"><WeekDots history={history} /></div>
    </header>

    {!done && <form className="space-y-5" onSubmit={event => { event.preventDefault(); if (!save.isPending) save.mutate(); }}>
      {items.length > 0 ? <fieldset className="space-y-2">
        <legend className="mb-2 font-serif text-lg font-semibold">Hur mår det?</legend>
        {items.map(item => <div key={item.id} role="group" aria-label={item.name} className="rounded-2xl border border-border/70 bg-card p-3">
          <p className="break-words text-sm font-semibold">{item.name}{item.place && <span className="font-normal text-muted-foreground"> · {item.place}</span>}</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {([['good', 'Mår bra', Check], ['check', 'Behöver en koll', Search]] as const).map(([value, label, Icon]) => <button key={value} type="button" aria-pressed={answers[item.id] === value}
              onClick={() => setAnswers(current => { const next = { ...current }; if (next[item.id] === value) delete next[item.id]; else next[item.id] = value; return next; })}
              className={cn('flex min-h-11 items-center justify-center gap-1.5 rounded-[13px] border px-2 text-sm font-medium', answers[item.id] === value ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background')}>
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />{label}</button>)}
          </div>
        </div>)}
      </fieldset> : <p className="rounded-2xl border border-border/70 bg-card p-4 text-sm text-muted-foreground">Inget växer just nu. Skriv en rad om planerna, eller <Link to="/app/sowings" state={{ prefill: {} }} className="font-medium text-primary underline underline-offset-2">logga en sådd</Link>.</p>}
      <div>
        <label htmlFor="round-text" className="font-serif text-lg font-semibold">Vad la du märke till?</label>
        <Textarea id="round-text" value={text} maxLength={2000} onChange={event => setText(event.target.value)} placeholder="Första blomman, löss på chilin, för torrt i lådan…" className="mt-2 min-h-24" />
      </div>
      <Button type="submit" className="min-h-12 w-full" disabled={save.isPending || (!answered.length && !text.trim())}>{save.isPending ? 'Sparar…' : 'Spara rundan'}</Button>
    </form>}

    {done && needsCheck.length > 0 && <section className="rounded-2xl border border-border/70 bg-card p-4">
      <h2 className="font-serif text-lg font-semibold">Vi påminner dig om två dagar</h2>
      <ul className="mt-1 divide-y divide-border/60">{needsCheck.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
        <span className="min-w-0 break-words font-medium">{item.name}</span>
        <Link to="/app/gro" state={{ prompt: `${item.name} behöver en koll. Vilka frågor behöver du svar på för att hjälpa mig hitta orsaken?`, source: 'week-round', sourceAccountId: accountId }} className="inline-flex min-h-10 items-center font-medium text-primary">Fråga Gro</Link>
      </li>)}</ul>
    </section>}
    {done && <Link to="/app/photos" state={{ openUpload: true }} className="flex min-h-12 items-center justify-center gap-2 rounded-[13px] border border-border bg-card px-4 text-sm font-medium"><Camera className="h-4 w-4" aria-hidden="true" />Lägg till veckans foto</Link>}
    {saved && <NotifyPrompt />}
    <WeekIdeas accountId={accountId} events={diary.data} sowings={garden.data.sowings as unknown as CalendarSowing[]} harvests={garden.data.harvests as unknown as CalendarHarvest[]} zone={zone} today={today} plantOnly={plantOnly} />
  </div>;
}
