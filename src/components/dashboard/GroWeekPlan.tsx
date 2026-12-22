import { Link } from 'react-router-dom';
import { formatLongDate } from '@/lib/gardenCalendar';
import { type buildGroWeekPlan, hasGroReminder, type GroDraft } from '@/lib/groWeekPlan';

type Props = {
  plan: NonNullable<ReturnType<typeof buildGroWeekPlan>>;
  accountId: string;
  reminders: (GroDraft & { done?: boolean })[];
};

export default function GroWeekPlan({ plan, accountId, reminders }: Props) {
  return (
    <section className="garden-gro-intro" aria-labelledby="gro-week-title">
      <h3 id="gro-week-title" className="font-sans text-sm font-semibold">Gros plan för sju dagar</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        {plan.zone ? 'Zon ' + plan.zone : 'Zon saknas'} · {plan.weatherNote}
      </p>
      <ol className="mt-2 divide-y divide-border">
        {plan.steps.map(({ date, title, reason }) => (
          <li key={title} className="py-2 [overflow-wrap:anywhere]">
            <time className="block text-xs first-letter:uppercase" dateTime={date}>{formatLongDate(date)}</time>
            <strong className="block font-medium">{title}</strong>
            <p className="text-xs text-muted-foreground">{reason}</p>
            {hasGroReminder({ date, title }, reminders)
              ? <Link to="/app/reminders" className="garden-card-link">Visa påminnelser</Link>
              : <Link to="/app/reminders" state={{ sourceAccountId: accountId, groDraft: { date, title } }}
                aria-label={'Påminn mig om ' + title} className="garden-card-link">Påminn mig</Link>}
          </li>
        ))}
      </ol>
    </section>
  );
}
