import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import {
  addDays, buildCalendarEvents, formatLongDate, isoWeekOfKey, mondayOf, WEEKDAYS_SV,
  type CalendarHarvest, type CalendarReminder, type CalendarSowing,
} from '@/lib/gardenCalendar';

interface Props {
  today: string;
  zone: number;
  sowings: CalendarSowing[];
  harvests: CalendarHarvest[];
  reminders: CalendarReminder[];
  loading?: boolean;
  error?: boolean;
}

export default function DashboardWeek({ today, zone, sowings, harvests, reminders, loading, error }: Props) {
  const [selected, setSelected] = useState(today);
  useEffect(() => setSelected(today), [today]);
  const monday = mondayOf(today);
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const events = useMemo(() => buildCalendarEvents({
    zone, from: monday, to: addDays(monday, 6), today, sowings, harvests, reminders,
  }), [zone, monday, today, sowings, harvests, reminders]);
  const selectedEvents = events.filter(event => event.date === selected);

  return (
    <section className="garden-dashboard-card garden-week-card" aria-labelledby="dashboard-week-heading" aria-busy={loading}>
      <div className="garden-section-heading">
        <h2 id="dashboard-week-heading">Din vecka</h2>
        <span className="garden-card-tag">V. {isoWeekOfKey(today)}</span>
      </div>
      <div className="garden-week-strip" role="group" aria-label="Välj dag i veckan">
        {days.map((day, index) => (
          <button key={day} type="button" className={'garden-week-day' + (selected === day ? ' is-selected' : '')}
            aria-pressed={selected === day} aria-label={formatLongDate(day)} aria-current={day === today ? 'date' : undefined}
            onClick={() => setSelected(day)}>
            <span className="garden-week-name">{WEEKDAYS_SV[index]}</span>
            <span className="garden-week-number">{Number(day.slice(8, 10))}</span>
            <span aria-hidden="true" className={'garden-week-dot' + (!error && !loading && events.some(event => event.date === day && !event.done) ? ' has-event' : '')} />
          </button>
        ))}
      </div>
      <div className="garden-week-agenda" aria-live="polite" aria-atomic="true">
        <h3 className="font-sans text-sm font-semibold first-letter:uppercase">{formatLongDate(selected)}</h3>
        {loading ? <p>Hämtar veckans händelser…</p> : error ? <p>Veckans händelser kunde inte hämtas.</p>
          : selectedEvents.length === 0 ? <p>Inget inlagt den här dagen.</p>
          : <ul className="mt-3 space-y-3">{selectedEvents.map(event =>
            <li key={event.id} className="text-sm">
              <span className={event.done ? 'line-through text-muted-foreground' : ''}>{event.title}</span>
              {event.estimated && <span className="mt-0.5 block text-xs text-muted-foreground">Beräknat datum</span>}
              {event.warning && <span className="mt-0.5 block text-xs text-destructive">{event.warning}</span>}
            </li>)}</ul>}
      </div>
      <Link to="/app/calendar" className="garden-card-link">Öppna hela kalendern <ArrowRight aria-hidden="true" /></Link>
    </section>
  );
}
