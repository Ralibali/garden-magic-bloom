import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Leaf } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/hooks/use-toast';
import { api } from '@/lib/api';

interface SeasonFields {
  went_well: string;
  didnt_work: string;
  grow_again: string;
  learnings: string;
}
interface Draft {
  year: number;
  bed_id: string;
  changes: Partial<SeasonFields>;
}
interface Props {
  accountId: string;
  onClose: () => void;
  beds: { id: string; name: string }[];
  year: number;
  historyYears: number[];
  initialBedId?: string;
  initialYear?: number;
}

const selectClass = 'mt-1.5 block h-11 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const textFields = [
  { key: 'went_well', label: 'Vad gick bra?' },
  { key: 'didnt_work', label: 'Vad fungerade inte?' },
  { key: 'learnings', label: 'Viktigaste lärdomen' },
] as const;

export default function SeasonWrapDialog({ accountId, onClose, beds, year, historyYears, initialBedId, initialYear }: Props) {
  const client = useQueryClient();
  const [selectedYear, setSelectedYear] = useState(initialYear ?? year);
  const [selectedBed, setSelectedBed] = useState(initialBedId ?? beds[0]?.id);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const queryKey = ['season-summaries', accountId];
  const summaries = useQuery({ queryKey, queryFn: () => api.getSeasonSummaries(undefined, accountId), staleTime: 0 });
  const years = [...new Set([year, ...historyYears, ...(summaries.data ?? []).map(item => item.year), selectedYear])]
    .filter(value => Number.isInteger(value) && value > 0 && value <= year).sort((a, b) => b - a);
  const bed = beds.find(item => item.id === selectedBed);
  const saved = summaries.data?.find(record => record.bed_id === selectedBed && record.year === selectedYear);
  const key = selectedYear + ':' + selectedBed;
  const draft = drafts[key];
  const fieldValue = (field: keyof SeasonFields) => draft?.changes[field] ?? saved?.[field] ?? '';

  function update(field: keyof SeasonFields, value: string) {
    if (!bed) return;
    setDrafts(previous => {
      const next = { ...previous };
      const changes = { ...previous[key]?.changes, [field]: value };
      if (value === (saved?.[field] ?? '')) delete changes[field];
      if (Object.keys(changes).length) next[key] = { year: selectedYear, bed_id: bed.id, changes };
      else delete next[key];
      return next;
    });
  }

  const pending = Object.entries(drafts);
  const save = useMutation({
    mutationFn: async () => {
      for (const [id, entry] of pending) {
        const { grow_again, ...text } = entry.changes;
        const row = await api.upsertSeasonSummary({
          bed_id: entry.bed_id, year: entry.year, ...text,
          ...(grow_again === undefined ? {} : { grow_again: grow_again || null }),
        }, accountId);
        client.setQueryData<Awaited<ReturnType<typeof api.getSeasonSummaries>>>(queryKey, records => {
          if (!records) return records;
          const place = beds.find(item => item.id === entry.bed_id);
          return [{ ...row, beds: place ? { name: place.name } : null },
            ...records.filter(record => record.bed_id !== entry.bed_id || record.year !== entry.year)];
        });
        setDrafts(previous => {
          const next = { ...previous };
          delete next[id];
          return next;
        });
      }
    },
    onSuccess: () => { toast({ title: 'Säsongens lärdomar är sparade' }); onClose(); },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ['season-summaries'] });
      void client.invalidateQueries({ queryKey: ['garden-diary', accountId] });
    },
  });
  const busy = save.isPending || summaries.isFetching;

  function close() {
    if (save.isPending) return;
    if (pending.length) setConfirmDiscard(true);
    else onClose();
  }

  return <Dialog open onOpenChange={open => { if (!open) close(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2"><Leaf className="h-5 w-5 text-accent" aria-hidden />Säsongens lärdomar</DialogTitle>
        <DialogDescription>Välj säsong och odlingsplats för att läsa eller skriva dina lärdomar.</DialogDescription>
      </DialogHeader>
      {summaries.isPending ? <p role="status">Hämtar dina tidigare lärdomar…</p> : summaries.isError ? <div role="alert">
        <p>Vi kunde inte hämta dina tidigare anteckningar.</p>
        <Button variant="outline" className="mt-3" disabled={summaries.isFetching} onClick={() => void summaries.refetch()}>Försök igen</Button>
      </div> : <form onSubmit={event => { event.preventDefault(); if (!busy && pending.length) save.mutate(); }}>
        <fieldset disabled={busy} className="space-y-4">
          <div className="grid grid-cols-[minmax(5rem,1fr)_minmax(0,2fr)] gap-3">
            <div><Label htmlFor="season-year">Säsong</Label>
              <select id="season-year" className={selectClass} value={selectedYear} onChange={event => setSelectedYear(Number(event.target.value))}>
                {years.map(value => <option key={value} value={value}>{value}</option>)}
              </select>
            </div>
            <div><Label htmlFor="season-bed">Odlingsplats</Label>
              <select id="season-bed" className={selectClass} value={bed?.id ?? ''} onChange={event => setSelectedBed(event.target.value)}>
                {!bed && <option value="">Välj plats</option>}
                {beds.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
          </div>
          {bed && <>
            {textFields.map(({ key: field, label }) => <div key={field}>
              <Label htmlFor={'season-' + field}>{label}</Label>
              <Textarea id={'season-' + field} className="mt-1.5" value={fieldValue(field)} onChange={event => update(field, event.target.value)} />
            </div>)}
            <div><Label htmlFor="season-again">Odla samma saker här nästa år?</Label>
              <select id="season-again" className={selectClass} value={fieldValue('grow_again')} onChange={event => update('grow_again', event.target.value)}>
                <option value="">Ej bestämt</option><option value="yes">Ja</option><option value="no">Nej</option><option value="partly">Delvis</option>
              </select>
            </div>
          </>}
        </fieldset>
        {save.isError && <p role="alert" className="mt-4 text-sm text-destructive">Alla ändringar kunde inte sparas. Försök igen för att spara det som återstår.</p>}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
          {pending.length > 1 && <span className="text-sm text-muted-foreground">{pending.length} ändrade sammanfattningar</span>}
          <Button type="submit" disabled={busy || !pending.length}>{save.isPending ? 'Sparar…' : 'Spara lärdomarna'}</Button>
        </div>
      </form>}
      {confirmDiscard && <div role="alert" className="space-y-2 rounded-xl border border-amber-500/40 p-3">
        <p className="text-sm">Du har osparade ändringar.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={save.isPending} onClick={() => setConfirmDiscard(false)}>Fortsätt skriva</Button>
          <Button variant="destructive" size="sm" disabled={save.isPending} onClick={onClose}>Kasta ändringar</Button>
        </div>
      </div>}
    </DialogContent>
  </Dialog>;
}
