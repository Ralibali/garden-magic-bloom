import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { GRO_WEATHER_SOURCES, type GroWeather } from '@/lib/groWeather';

const dateLabel = (value: string) => new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Stockholm' }).format(new Date(`${value}T12:00:00Z`));
const timeLabel = (value: string) => new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Stockholm' }).format(new Date(value));
const valueLabel = (value: number | null, unit: string) => value === null ? 'Saknas' : `${new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 1 }).format(value)} ${unit}`;
const labelClass = 'mb-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground';
const valueClass = 'break-words text-[13px] font-medium leading-[18px] text-foreground';

/** The disclosure is factual server metadata for this answer, separate from the generated advice. */
export default function GroWeatherContext({ weather }: { weather: GroWeather }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const approximate = weather.locationSource !== 'saved';
  const placeHint = weather.locationSource === 'zone' ? 'Ungefärlig plats från odlingszonen.' : 'Ungefärlig regional plats.';

  return <section className="mt-3 border-t border-border pt-2" aria-label="Väderunderlag för svaret">
    <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 rounded-[10px] px-1 py-1.5 text-left text-[13px] font-medium text-muted-foreground hover:bg-muted/40 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}>
      <span>Väderunderlag</span><ChevronDown className={`size-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
    </button>
    {weather.status === 'unavailable' && <p className="mt-1 text-xs text-muted-foreground">Väder saknas för det här svaret.</p>}
    {approximate && <p className="mt-1 text-xs text-muted-foreground">{placeHint}</p>}
    <div id={panelId} hidden={!open} className="mt-1.5 rounded-xl border border-border bg-background px-3.5 py-3">
      <p className="mb-3 text-xs leading-relaxed text-muted-foreground">{weather.status === 'available' ? 'Väderprognos, inte en mätning vid din odling.' : 'Prognosen kunde inte hämtas. Gro saknar aktuellt väderunderlag för det här svaret.'}</p>
      <dl className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
        <div><dt className={labelClass}>Plats</dt><dd className={valueClass}>{weather.locationName || 'Plats saknas'}{!approximate && <span className="mt-1 block text-xs font-normal text-muted-foreground">Sparad plats</span>}</dd></div>
        <div><dt className={labelClass}>Källa</dt><dd className={valueClass}>Väderdata: <a href={GRO_WEATHER_SOURCES[weather.source]} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{weather.source}</a>{weather.source === 'MET Norway' && <> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">CC BY 4.0</a>)</>}</dd></div>
        <div><dt className={labelClass}>{weather.status === 'available' ? 'Hämtningstid' : 'Hämtningsförsök'}</dt><dd className={valueClass}><time dateTime={weather.fetchedAt}>{timeLabel(weather.fetchedAt)}</time></dd></div>
        <div><dt className={labelClass}>Prognosdatum</dt><dd className={valueClass}>{weather.days.length ? weather.days.map(day => dateLabel(day.date)).join(', ') : weather.next24Hours ? <><time dateTime={weather.next24Hours.from}>{timeLabel(weather.next24Hours.from)}</time> – <time dateTime={weather.next24Hours.to}>{timeLabel(weather.next24Hours.to)}</time></> : 'Saknas'}</dd></div>
      </dl>
      <p className="mt-2 text-[11px] text-muted-foreground">Tiderna visas i svensk tid (Europe/Stockholm).</p>
      {weather.next24Hours && <div className="mt-3 border-t border-border pt-3 text-[13px]">
        <p className="font-medium">Temperatur under prognosperioden</p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground"><time dateTime={weather.next24Hours.from}>{timeLabel(weather.next24Hours.from)}</time> – <time dateTime={weather.next24Hours.to}>{timeLabel(weather.next24Hours.to)}</time></p>
        <p className="mt-1">Lägst {valueLabel(weather.next24Hours.minC, '°C')} · högst {valueLabel(weather.next24Hours.maxC, '°C')}</p>
      </div>}
      {weather.days.length > 0 && <ul className="mt-3 space-y-3" aria-label="Daterade prognosvärden">{weather.days.map(day => <li key={day.date} className="border-t border-border pt-3">
        <p className="mb-2 text-[13px] font-semibold"><time dateTime={day.date}>{dateLabel(day.date)}</time></p>
        <dl className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
          <div><dt className={labelClass}>Lägst</dt><dd className={valueClass}>{valueLabel(day.minC, '°C')}</dd></div>
          <div><dt className={labelClass}>Högst</dt><dd className={valueClass}>{valueLabel(day.maxC, '°C')}</dd></div>
          <div><dt className={labelClass}>Nederbörd</dt><dd className={valueClass}>{valueLabel(day.rainMm, 'mm')}</dd></div>
          <div><dt className={labelClass}>Regnsannolikhet</dt><dd className={valueClass}>{valueLabel(day.rainProbabilityPct, '%')}</dd></div>
          <div><dt className={labelClass}>Högsta vind</dt><dd className={valueClass}>{valueLabel(day.maxWindMs, 'm/s')}</dd></div>
        </dl>
      </li>)}</ul>}
      {weather.status === 'available' && !weather.days.length && !weather.next24Hours && <p className="mt-3 text-xs text-muted-foreground">Inga daterade prognosvärden finns i underlaget.</p>}
    </div>
  </section>;
}
