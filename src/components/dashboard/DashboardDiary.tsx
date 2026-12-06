import { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, MapPin, NotebookPen } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { DIARY_LABELS, type DiaryEvent } from '@/lib/diary';
import DashboardDiaryImage from './DashboardDiaryImage';

interface Props {
  accountId?: string;
  events: DiaryEvent[];
  beds?: { id: string; name: string }[];
  loading: boolean;
  error: boolean;
  retry: () => void;
}

const dateFormat = new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short' });

export default function DashboardDiary({ accountId, events, beds, loading, error, retry }: Props) {
  const [placeId, setPlaceId] = useState('');
  const places = useMemo(() => {
    const names = new Map<string, string>();
    for (const event of events) if (event.placeId && event.place) names.set(event.placeId, event.place);
    for (const bed of beds ?? []) names.set('bed:' + bed.id, bed.name);
    return Array.from(names, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  }, [beds, events]);
  const selected = places.find(p => p.id === placeId);
  const recent = (selected ? events.filter(event => event.placeId === selected.id) : events).slice(0, 3);
  const options = [{ id: '', name: 'Alla' }, ...places];
  return (
    <section className="garden-dashboard-card garden-diary-card" aria-labelledby="diary-heading">
      <div className="garden-section-heading">
        <h2 id="diary-heading">Senast i din dagbok</h2>
        <Link to="/app/timeline" state={{ openEditor: true, sourceAccountId: accountId }} className="garden-note-action"><NotebookPen aria-hidden="true" />Skriv i dagboken</Link>
      </div>
      {!loading && !error && places.length > 0 && events.length > 0 && (
        places.length > 4 ? <label className="garden-place-picker">Visa inlägg från
          <select value={selected?.id ?? ''} onChange={e => setPlaceId(e.target.value)}>
            {options.map(place => <option key={place.id} value={place.id}>{place.name}</option>)}
          </select>
        </label> : <div className="garden-place-chips" role="group" aria-label="Filtrera dagboken efter odlingsplats">
          {options.map(place => <button key={place.id} type="button" aria-pressed={place.id === (selected?.id ?? '')}
            onClick={() => setPlaceId(place.id)}>{place.name}</button>)}
        </div>
      )}
      <div className="garden-paper" aria-busy={loading}>
        {loading ? <div className="space-y-4 py-5" aria-label="Hämtar dagboken"><Skeleton className="h-12" /><Skeleton className="h-12" /></div>
          : error ? <div role="alert" className="py-5"><p>Dagboken kunde inte hämtas.</p><Button variant="link" className="px-0" onClick={retry}>Försök igen</Button></div>
          : <div aria-live="polite" aria-atomic="false">
              {recent.length ? <ul className="divide-y divide-border/60">{recent.map(event => (
                <li key={event.id}>
                  <Link to="/app/timeline" state={{ ...(event.subjectId ? { subjectId: event.subjectId } : {}), eventId: event.id, sourceAccountId: accountId }} className="garden-diary-entry group">
                    <DashboardDiaryImage event={event} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-muted-foreground"><time dateTime={event.date}>{dateFormat.format(new Date(event.date + 'T12:00:00'))}</time> · {DIARY_LABELS[event.kind]}</p>
                      <h3 className="mt-1 break-words text-lg leading-snug group-hover:text-primary">{event.title}</h3>
                      {event.body && <p className="mt-1 line-clamp-2 break-words text-sm leading-relaxed text-muted-foreground">{event.body}</p>}
                      {event.place && <span className="garden-entry-place"><MapPin aria-hidden="true" />{event.place}</span>}
                    </div>
                    <ArrowRight className="mt-3 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  </Link>
                </li>
              ))}</ul> : selected ? <p className="garden-filter-empty">Inga dagboksinlägg från {selected.name} ännu.</p> :
                <div className="py-5"><BookOpen className="h-6 w-6 text-primary" aria-hidden="true" /><h3 className="mt-3 text-xl">Vad vill du minnas från idag?</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Ett nytt blad, något som grott eller en idé till nästa år.</p>
                  <Link to="/app/timeline" state={{ openEditor: true, sourceAccountId: accountId }} className="garden-card-link">Skriv dina första rader <ArrowRight aria-hidden="true" /></Link>
                </div>}
            </div>}
      </div>
      <Link to="/app/timeline" className="garden-card-link">Öppna hela dagboken <ArrowRight aria-hidden="true" /></Link>
    </section>
  );
}
