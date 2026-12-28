import { ArrowRight, Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import WeekDots from '@/components/week/WeekDots';
import type { DiaryEvent } from '@/lib/diary';
import { sameWeekMemories, memoryLabel, memoryText, weekHistory, weekRoundDone } from '@/lib/weekRound';

/** Startsidans väg in i veckorundan. */
export default function WeekRoundCard({ events, today }: { events: readonly DiaryEvent[]; today: string }) {
  const history = weekHistory(events, today);
  const done = weekRoundDone(events, today);
  const memory = sameWeekMemories(events, today, 1)[0];
  return <section aria-labelledby="week-round-heading" className="rounded-2xl border border-primary/20 bg-card p-5">
    <div className="flex items-baseline justify-between gap-3">
      <h2 id="week-round-heading" className="font-serif text-xl font-semibold">{done ? 'Veckans runda är klar' : 'Veckorundan'}</h2>
      {history.streak > 1 && <p className="shrink-0 text-sm font-medium text-primary">{history.streak} veckor i följd</p>}
    </div>
    <p className="mt-1 text-sm text-muted-foreground">{done ? 'Bra gjort. Nästa runda öppnar på måndag.' : 'En minut: hur mår odlingen, och vad står på tur?'}</p>
    <div className="mt-4"><WeekDots history={history} /></div>
    {memory && <p className="mt-4 border-l-2 border-primary/40 pl-3 text-sm"><span className="text-muted-foreground">{memoryLabel(memory)}:</span> {memoryText(memory)}</p>}
    <Link to="/app/veckan" className={done
      ? 'mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary'
      : 'mt-4 flex min-h-12 items-center justify-center gap-2 rounded-[13px] bg-primary px-4 text-sm font-semibold text-primary-foreground'}>
      {done ? <><Check className="h-4 w-4" aria-hidden="true" />Se vad som står på tur</> : <>Gå rundan<ArrowRight className="h-4 w-4" aria-hidden="true" /></>}
    </Link>
  </section>;
}
