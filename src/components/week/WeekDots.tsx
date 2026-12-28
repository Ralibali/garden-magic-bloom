import type { WeekHistory } from '@/lib/weekRound';
import { cn } from '@/lib/utils';

export default function WeekDots({ history }: { history: WeekHistory }) {
  const active = history.weeks.filter(week => week.active).length;
  return <div role="img" aria-label={`Du har skrivit i dagboken ${active} av de senaste ${history.weeks.length} veckorna`} className="flex items-end gap-1.5">
    {history.weeks.map(week => <span key={week.monday} aria-hidden="true" className="flex flex-1 flex-col items-center gap-1">
      <span className={cn('h-2.5 w-full rounded-full', week.active ? 'bg-primary' : week.rest ? 'bg-muted' : 'border border-border bg-transparent', week.current && !week.active && 'border-2 border-primary/60 bg-transparent')} />
      <span className={cn('text-[11px] tabular-nums text-muted-foreground', week.current && 'font-semibold text-foreground')}>{week.week}</span>
    </span>)}
  </div>;
}
