import { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { GardenProgress } from '@/lib/gardenProgress';

interface Props {
  userId?: string;
  plantOnly: boolean;
  defaultExpanded: boolean;
  hasCultivations?: boolean;
  hasNotes?: boolean;
  hasPlan?: boolean;
  progress?: GardenProgress | null;
}

export default function DashboardGuide({ userId, plantOnly, defaultExpanded, hasCultivations, hasNotes, hasPlan, progress }: Props) {
  const storageKey = userId && `garden-guide-hidden:${userId}`;
  const [preference, setPreference] = useState<boolean | null>(() => {
    try {
      const hidden = storageKey ? localStorage.getItem(storageKey) : null;
      return hidden === null ? null : hidden === 'false';
    } catch { return null; }
  });
  const expanded = preference ?? defaultExpanded;

  function toggleGuide() {
    if (storageKey) {
      try { localStorage.setItem(storageKey, String(expanded)); }
      catch { /* The guide also works when preferences cannot be stored. */ }
    }
    setPreference(!expanded);
  }

  const createPath = plantOnly ? '/app/my-plants' : '/app/sowings';
  const createState = plantOnly ? { openCreate: true } : { prefill: {} };
  return (
    <section className="garden-flow" aria-label="Din odlingsguide">
      <div className="garden-flow-heading">
        <p>{progress?.title ?? (hasPlan && !hasCultivations ? 'Din plan är sparad. Nästa steg får ta sin tid.' : 'Från odling till dagbok')}</p>
        <button type="button" aria-expanded={expanded} aria-controls="garden-flow-steps" onClick={toggleGuide}>
          {expanded ? 'Dölj guide' : 'Visa guide'} <ChevronDown aria-hidden="true" />
        </button>
      </div>
      {progress && <div className="flex flex-wrap items-center justify-between gap-3 px-4 pb-4 sm:px-5">
        <p className="max-w-xl text-sm text-muted-foreground">{progress.detail}</p>
        <Link className="text-sm font-medium text-primary underline underline-offset-4" to={progress.path} state={progress.state}>{progress.label}</Link>
      </div>}
      <ol id="garden-flow-steps" hidden={!expanded}>
        <li>
          <Link to={hasCultivations === false ? createPath : '/app/odlingar'} state={hasCultivations === false ? createState : undefined}>
            <span className={'garden-flow-step' + (hasCultivations ? ' is-done' : '')} aria-hidden="true">{hasCultivations ? <Check /> : 1}</span>
            <span><strong>{hasCultivations === false ? (plantOnly ? 'Lägg till din första växt' : 'Lägg till din första sådd') : 'Följ dina odlingar'}</strong>
              <small>{hasCultivations === false ? 'Ge det du odlar en plats i dagboken.' : 'Se vad som växer och hur det har förändrats.'}</small></span>
          </Link>
        </li>
        <li>
          <a href="#dashboard-tasks-heading">
            <span className="garden-flow-step" aria-hidden="true">2</span>
            <span><strong>Se dagens uppgifter</strong><small>Bocka av skötseln eller flytta den till en annan dag.</small></span>
          </a>
        </li>
        <li>
          <Link to="/app/timeline" state={{ openEditor: true, sourceAccountId: userId }}>
            <span className={'garden-flow-step' + (hasNotes ? ' is-done' : '')} aria-hidden="true">{hasNotes ? <Check /> : 3}</span>
            <span><strong>Anteckna vad som hänt</strong><small>Spara en iakttagelse att återvända till senare.</small></span>
          </Link>
        </li>
      </ol>
    </section>
  );
}
