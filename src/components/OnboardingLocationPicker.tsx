import { useEffect, useId, useRef, useState } from 'react';
import { Check, Loader2, MapPin, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { gardenLocationLabel, searchGardenLocations, type GardenLocation } from '@/lib/gardenLocationSearch';

interface Props {
  value: GardenLocation | null;
  onChange: (location: GardenLocation | null) => void;
  disabled?: boolean;
}

/** A place is only a local choice until the gardener saves onboarding. */
export default function OnboardingLocationPicker({ value, onChange, disabled = false }: Props) {
  const fieldId = useId();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GardenLocation[]>([]);
  const [status, setStatus] = useState<'idle' | 'searching' | 'empty' | 'error'>('idle');
  const request = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    sequence.current += 1;
    request.current?.abort();
    request.current = null;
  }, []);

  function cancelSearch() {
    sequence.current += 1;
    request.current?.abort();
    request.current = null;
    setResults([]);
    setStatus('idle');
  }

  async function search() {
    if (disabled || request.current || query.trim().length < 2) return;
    const controller = new AbortController();
    const searchSequence = ++sequence.current;
    request.current = controller;
    setResults([]);
    setStatus('searching');
    try {
      const matches = await searchGardenLocations(query, controller.signal);
      if (sequence.current !== searchSequence || controller.signal.aborted) return;
      setResults(matches);
      setStatus(matches.length ? 'idle' : 'empty');
    } catch {
      if (sequence.current !== searchSequence || controller.signal.aborted) return;
      setStatus('error');
    } finally {
      if (sequence.current === searchSequence) request.current = null;
    }
  }

  function choose(location: GardenLocation | null) {
    if (disabled) return;
    cancelSearch();
    setQuery('');
    onChange(location);
    inputRef.current?.focus();
  }

  return (
    <fieldset disabled={disabled} className="space-y-3 rounded-2xl border border-border bg-background/60 p-4">
      <legend className="sr-only">Ort för lokalt väder</legend>
      <div>
        <Label htmlFor={fieldId} className="flex items-center gap-2 text-sm font-medium"><MapPin className="h-4 w-4" aria-hidden="true" />Ort (valfritt)</Label>
        <p id={`${fieldId}-hint`} className="mt-1 text-xs leading-relaxed text-muted-foreground">Välj orten där du odlar för lokalt väder. Odlingszonen väljer du separat. Du kan också välja ort senare i Inställningar.</p>
      </div>
      {value && <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3">
        <p className="flex min-w-0 items-start gap-2 break-words text-sm" role="status"><Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" /><span className="min-w-0">Vald ort: <strong>{gardenLocationLabel(value)}</strong></span></p>
        <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={() => choose(null)}>Ångra ortval</Button>
      </div>}
      <div className="flex gap-2">
        <Input ref={inputRef} id={fieldId} type="search" value={query} maxLength={80} autoComplete="off" className="min-w-0 flex-1" placeholder="Till exempel Linköping" aria-describedby={`${fieldId}-hint${status === 'error' ? ` ${fieldId}-error` : ''}`} onChange={event => {
          cancelSearch();
          setQuery(event.target.value);
        }} onKeyDown={event => {
          if (event.key === 'Enter') { event.preventDefault(); void search(); }
        }} />
        <Button type="button" variant="outline" className="min-h-11 shrink-0 gap-2" disabled={disabled || status === 'searching' || query.trim().length < 2} onClick={() => void search()}>
          {status === 'searching' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />}Sök ort
        </Button>
      </div>
      {status === 'searching' && <p className="text-xs text-muted-foreground" role="status">Söker efter orter…</p>}
      {status === 'empty' && <p className="text-xs text-muted-foreground" role="status">Ingen ort hittades. Prova ett annat namn eller fortsätt utan att välja ort.</p>}
      {status === 'error' && <p id={`${fieldId}-error`} className="text-sm text-destructive" role="alert">Ortsökningen kunde inte hämtas. Försök igen eller fortsätt utan att välja ort.</p>}
      {results.length > 0 && <><p className="text-xs text-muted-foreground" role="status">{results.length} {results.length === 1 ? 'ort hittades' : 'orter hittades'}. Välj den som stämmer.</p><ul aria-label="Orter som matchar sökningen" className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
        {results.map(location => <li key={`${location.lat}:${location.lon}:${location.name}`}><button type="button" className="min-h-11 w-full break-words px-3 py-3 text-left text-sm hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring focus-visible:-outline-offset-2" onClick={() => choose(location)}>{gardenLocationLabel(location)}</button></li>)}
      </ul></>}
      <p className="text-xs text-muted-foreground">Ortsdata: <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="underline">Open-Meteo</a> och <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer" className="underline">GeoNames</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="underline">CC BY 4.0</a>.</p>
    </fieldset>
  );
}
