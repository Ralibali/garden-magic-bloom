import { Check } from 'lucide-react';
import type { DiaryEvent, DiaryKind } from '@/lib/diary';

const outdoor: [DiaryKind, string][] = [['sowing', 'Sådd'], ['transplant', 'Utplantering'], ['harvest', 'Skörd'], ['season', 'Säsongslärdom']];
const indoor: [DiaryKind, string][] = [['care', 'Växtvård'], ['photo', 'Foto'], ['note', 'Anteckning']];

export default function SeasonMilestones({ events, plantOnly }: { events: DiaryEvent[]; plantOnly: boolean }) {
  const recorded = new Set(events.map(event => event.kind));
  return (
    <div className="garden-season-phases">
      <p>Loggat den här säsongen</p>
      <ul>{(plantOnly ? indoor : outdoor).map(([kind, label]) => (
        <li key={kind} className={recorded.has(kind) ? 'is-recorded' : undefined}>
          {recorded.has(kind) && <Check aria-hidden="true" />}
          {label}<span className="sr-only">{recorded.has(kind) ? ' finns i dagboken' : ' har inte loggats'}</span>
        </li>
      ))}</ul>
    </div>
  );
}
