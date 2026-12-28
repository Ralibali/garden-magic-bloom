import { useQuery } from '@tanstack/react-query';
import { ArrowRight, History, PackageOpen, Repeat2, Sprout } from 'lucide-react';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import type { DiaryEvent } from '@/lib/diary';
import type { CalendarHarvest, CalendarSowing } from '@/lib/gardenCalendar';
import { formatKg } from '@/lib/formatNumber';
import { comingUp, memoryLabel, memoryText, sameWeekMemories, seedTurns, sowAgain, weeksTo, whenLabel, zoneStarts, type SowWindow } from '@/lib/weekRound';

interface Props { accountId?: string; events: readonly DiaryEvent[]; sowings: CalendarSowing[]; harvests: CalendarHarvest[]; zone: number; today: string; plantOnly: boolean }

const month = (date: string) => new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'long' }).format(new Date(`${date}T12:00:00`));
const windowText = (window: SowWindow) => `${window.kind === 'indoor' ? 'Förodla inne' : 'Så ute'} ${window.weeksUntil ? whenLabel(window.weeksUntil) : `till och med vecka ${window.endWeek}`}`;

/** Förslag ur användarens egna sådder, skördar, frön och anteckningar. Tomma delar visas inte. */
export default function WeekIdeas({ accountId, events, sowings, harvests, zone, today, plantOnly }: Props) {
  const seeds = useQuery({
    queryKey: ['seed-inventory', accountId],
    queryFn: async () => {
      const { data, error } = await supabase.from('seed_inventory').select('id,variety,brand,quantity').eq('user_id', accountId!);
      if (error) throw error;
      return data;
    },
    enabled: !!accountId && !plantOnly,
  });
  const memories = sameWeekMemories(events, today);
  const again = plantOnly ? [] : sowAgain(sowings, harvests, zone, today);
  const turns = plantOnly ? [] : seedTurns(seeds.data ?? [], zone, today);
  const starts = !plantOnly && !seeds.isPending && !again.length && !turns.length ? zoneStarts(zone, today) : [];
  const next = plantOnly ? [] : comingUp(sowings, zone, today);

  return <div className="space-y-4">
    {again.length > 0 && <Section icon={Repeat2} title="Dags igen">
      {again.map(item => <Row key={item.cropName} title={item.variety} detail={`${windowText(item.window)}. Senast sådde du ${month(item.lastSown)}${item.harvestedGrams ? ` och skördade ${formatKg(item.harvestedGrams / 1000)} kg` : ''}.`}
        to="/app/sowings" state={{ prefill: { variety: item.variety, type: item.window.kind } }} action="Så igen" ready={item.window.weeksUntil === 0} />)}
    </Section>}
    {turns.length > 0 && <Section icon={PackageOpen} title="Ur din frölåda">
      {turns.map(seed => <Row key={seed.id} title={seed.variety} detail={`${windowText(seed.window)}.`} to="/app/sowings"
        state={{ prefill: { variety: seed.variety, brand: seed.brand || '', seed_inventory_id: seed.id, type: seed.window.kind } }} action="Logga sådd" ready={seed.window.weeksUntil === 0} />)}
    </Section>}
    {starts.length > 0 && <Section icon={Sprout} title={`Först på tur i zon ${zone}`}>
      {starts.map(({ cropName, window }) => <Row key={cropName} title={cropName} detail={`${windowText(window)}.`} to="/app/sowings"
        state={{ prefill: { variety: cropName, type: window.kind } }} action="Logga sådd" ready={window.weeksUntil === 0} />)}
    </Section>}
    {next.length > 0 && <Section icon={Sprout} title="På väg">
      {next.map(event => <li key={event.id} className="flex items-baseline justify-between gap-3 py-2.5">
        <span className="min-w-0 break-words text-sm font-medium">{event.title}</span>
        <span className="shrink-0 text-sm text-muted-foreground">{whenLabel(weeksTo(event.date, today))}</span>
      </li>)}
    </Section>}
    {memories.length > 0 && <Section icon={History} title="Samma tid tidigare">
      {memories.map(event => <li key={event.id} className="py-2.5">
        <p className="text-xs text-muted-foreground">{memoryLabel(event)}</p>
        <Link to="/app/timeline" state={{ eventId: event.id, sourceAccountId: accountId }} className="mt-0.5 block break-words text-sm font-medium underline-offset-4 hover:underline">{memoryText(event)}</Link>
        {event.kind !== 'note' && event.body && event.body !== event.title && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{event.body}</p>}
      </li>)}
    </Section>}
  </div>;
}

function Section({ icon: Icon, title, children }: { icon: typeof Sprout; title: string; children: React.ReactNode }) {
  return <section className="rounded-2xl border border-border/70 bg-card p-4">
    <h2 className="flex items-center gap-2 font-serif text-lg font-semibold"><Icon className="h-[18px] w-[18px] text-primary" aria-hidden="true" />{title}</h2>
    <ul className="mt-1 divide-y divide-border/60">{children}</ul>
  </section>;
}

function Row({ title, detail, to, state, action, ready }: { title: string; detail: string; to: string; state: unknown; action: string; ready: boolean }) {
  return <li className="py-3">
    <p className="break-words text-sm font-semibold">{title}</p>
    <p className="mt-0.5 text-sm text-muted-foreground">{detail}</p>
    {ready && <Link to={to} state={state} aria-label={`${action}: ${title}`} className="mt-1 inline-flex min-h-10 items-center gap-1 text-sm font-medium text-primary">{action}<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>}
  </li>;
}
