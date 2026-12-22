import { Leaf } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { joinAnd, type PlanLessons } from '@/lib/seasonLessons';

export type LessonsStatus = 'loading' | 'failed' | 'ready';

type Props = {
  lessons: PlanLessons;
  status: LessonsStatus;
  selected: Set<string>;
  onRetry: () => void;
  onAnswer: (place: { bedId: string; year: number }) => void;
};

/** Visar hur svaren i Säsongens lärdomar har påverkat valet av grödor. */
export default function PlanLessonsCard({ lessons, status, selected, onRetry, onAnswer }: Props) {
  if (status === 'loading') return <p role="status" className="text-sm text-muted-foreground">Hämtar dina lärdomar…</p>;
  if (status === 'failed') {
    return (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-500/40 p-3 text-sm">
        <p>Dina lärdomar kunde inte hämtas. Därför är alla grödor du har sått valda.</p>
        <Button variant="outline" size="sm" onClick={onRetry}>Försök igen</Button>
      </div>
    );
  }

  const { notes, unanswered, withoutDates } = lessons;
  const skipped = lessons.skipped.filter((item) => !selected.has(item.crop)).map((item) => item.crop);
  const moved = lessons.moved.filter((item) => selected.has(item.crop));
  if (!skipped.length && !moved.length && !notes.length && !withoutDates.length && !unanswered) return null;

  return (
    <section aria-labelledby="plan-lessons" className="space-y-2 rounded-2xl border border-accent/25 bg-accent/5 p-3 text-sm">
      <h3 id="plan-lessons" className="flex items-center gap-2 font-semibold"><Leaf className="h-4 w-4 text-accent" aria-hidden />Dina lärdomar</h3>
      {skipped.length > 0 && <p><strong>Inte valt:</strong> {joinAnd(skipped)}. Du svarade nej.</p>}
      {moved.length > 0 && <p><strong>Inte på samma plats:</strong> {moved.map((item) => `${item.crop} (${joinAnd(item.places)})`).join(', ')}.</p>}
      {withoutDates.length > 0 && <p>Du vill odla {joinAnd(withoutDates)} igen, men planeraren saknar såtider. Lägg in egna påminnelser.</p>}
      {notes.length > 0 && (
        <div>
          <p className="font-semibold">Viktigast från {notes[0].year}</p>
          <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto">
            {notes.map((note, index) => <li key={index} className="whitespace-pre-wrap break-words">{note.place && <span className="font-medium">{note.place}: </span>}{note.text}</li>)}
          </ul>
        </div>
      )}
      {unanswered && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p>{unanswered.count} {unanswered.count === 1 ? 'gröda' : 'grödor'} från {unanswered.year} saknar svar.</p>
          <Button variant="outline" size="sm" onClick={() => onAnswer(unanswered)}>Svara i Säsongens lärdomar</Button>
        </div>
      )}
    </section>
  );
}
