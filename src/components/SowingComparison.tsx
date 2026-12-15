import { useId, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowLeftRight, Info } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { localDateKey } from '@/lib/gardenToday';
import { formatKg } from '@/lib/formatNumber';
import { buildSowingComparison, type SowingComparisonEntry } from '@/lib/sowingComparison';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import QueryErrorState from '@/components/QueryErrorState';

const dateLabel = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('sv-SE', {
  day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});
const weightLabel = (grams: number) => grams >= 1000 ? `${formatKg(grams / 1000)} kg` : `${grams.toLocaleString('sv-SE')} g`;
const detailClass = 'mt-1 block text-[11px] leading-[15px] font-normal text-muted-foreground';

function Missing({ reason }: { reason: string }) {
  return <><span className="font-semibold text-muted-foreground">—</span><span className={detailClass}>{reason}</span></>;
}
function BatchBadge({ column }: { column: 0 | 1 }) {
  return <span aria-hidden="true" className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${column === 0 ? 'bg-primary/10 text-primary' : 'bg-accent/10 text-accent'}`}>{column === 0 ? 'A' : 'B'}</span>;
}

export default function SowingComparison() {
  const { user, loading } = useAuth();
  // PremiumGate's blurred preview mounts children, so do not read comparison
  // records until the same existing premium access check has passed here too.
  if (loading || !user?.id || user.subscription_status !== 'premium') return null;
  return <AccountSowingComparison key={user.id} accountId={user.id} />;
}

function AccountSowingComparison({ accountId }: { accountId: string }) {
  const id = useId();
  const [selected, setSelected] = useState<[string, string]>(['', '']);
  const sowings = useQuery({ queryKey: ['sowings', 'comparison', accountId], queryFn: () => api.getSowingsForAccount(accountId) });
  const harvests = useQuery({ queryKey: ['harvests', 'comparison', accountId], queryFn: () => api.getHarvestsForAccount(accountId) });
  const today = localDateKey();
  const entries = useMemo(() => buildSowingComparison(accountId, sowings.data ?? [], harvests.data ?? [], today), [accountId, sowings.data, harvests.data, today]);
  const chosen = selected.map(value => entries.find(entry => entry.sowing.id === value));
  const duplicate = Boolean(selected[0] && selected[0] === selected[1]);
  const missingSelection = selected.some((value, index) => value && !chosen[index]);
  const loading = sowings.isPending || harvests.isPending;
  const failed = sowings.isError || harvests.isError;
  const dateIssues = chosen.some(entry => entry && (!entry.validSowDate || entry.invalidDateCount || entry.futureDateCount || entry.beforeSowingCount));

  const metrics: { title: string; detail?: string; render: (entry: SowingComparisonEntry) => React.ReactNode }[] = [
    { title: 'Sådatum', render: entry => entry.validSowDate
      ? <>{dateLabel(entry.sowing.sow_date)}{entry.planned && <span className={detailClass}>Planerad sådd</span>}</>
      : <Missing reason="Sådatum saknas eller är ogiltigt" /> },
    { title: 'Första registrerade skörd', render: entry => entry.firstHarvestDate
      ? <>{dateLabel(entry.firstHarvestDate)}{entry.beforeSowingCount > 0 && <span className={`${detailClass} text-destructive`}>Före sådatumet – kontrollera loggen</span>}</>
      : <Missing reason={entry.harvestCount ? 'Kontrollera skördedatum' : 'Ingen skörd loggad'} /> },
    { title: 'Dagar till första skörd', detail: 'Från sådatum', render: entry => entry.daysToFirstHarvest === null
      ? <Missing reason="Kräver giltiga datum i rätt ordning" /> : <>{entry.daysToFirstHarvest} dagar</> },
    { title: 'Registrerade skördetillfällen', render: entry => entry.harvestCount
      ? <>{entry.harvestCount}<span className={detailClass}>En loggpost räknas som ett tillfälle</span></> : <Missing reason="Inga registreringar" /> },
    { title: 'Total känd registrerad vikt', detail: 'Endast poster med användbar vikt', render: entry => entry.knownWeightGrams === null
      ? <Missing reason={!entry.harvestCount ? 'Ingen skörd loggad' : entry.knownWeightCount ? 'Vikten kan inte summeras' : 'Ingen användbar vikt angiven'} />
      : <>{weightLabel(entry.knownWeightGrams)}<span className={detailClass}>Vikt för {entry.knownWeightCount} av {entry.harvestCount} registreringar{entry.unknownWeightCount > 0 ? ' · ofullständig vikt' : ''}</span></> },
  ];

  return <section aria-labelledby={`${id}-heading`}>
    <Card className="space-y-4 rounded-[18px] p-4 sm:p-5">
      <div>
        <h2 id={`${id}-heading`} className="font-serif text-[21px] font-bold leading-[27px]">Jämför två såomgångar</h2>
        <p className="mt-1 text-sm leading-[21px] text-muted-foreground">Välj två sådder för att se registrerade datum, skördetillfällen och känd vikt bredvid varandra. Du kan välja sådder från olika år.</p>
      </div>
      {failed ? <QueryErrorState title="Jämförelsen kunde inte hämtas" description="Alla registreringar behöver kunna läsas för att jämförelsen ska bli rätt. Försök igen; dina loggar är kvar."
        retrying={sowings.isFetching || harvests.isFetching} onRetry={() => { void sowings.refetch(); void harvests.refetch(); }} />
        : loading ? <div role="status" className="space-y-3"><p className="text-sm text-muted-foreground">Hämtar sådder och skördar…</p><Skeleton className="h-28 w-full" /></div>
        : entries.length < 2 ? <div className="rounded-[13px] border bg-secondary/20 p-4 text-sm leading-relaxed">
          <p>Du behöver minst två sådder av ätbara grödor för att jämföra såomgångar.</p>
          <Button asChild variant="outline" className="mt-3 min-h-11"><Link to="/app/sowings">Till mina sådder</Link></Button>
        </div> : <>
          <div className="space-y-2.5 rounded-[14px] border bg-secondary/20 p-3.5" role="group" aria-label="Välj två såomgångar att jämföra">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold">Valda såomgångar</span><span className="rounded-full border bg-card px-2.5 py-1 text-muted-foreground">Gröda · Plats · Omgång</span>
            </div>
            {([0, 1] as const).map(column => <div key={column} className="min-w-0 space-y-1.5">
              <label htmlFor={`${id}-${column}`} className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><BatchBadge column={column} />{column === 0 ? 'Första såomgången' : 'Andra såomgången'}</label>
              <select id={`${id}-${column}`} className="min-h-11 w-full min-w-0 rounded-[13px] border bg-card px-3 py-2.5 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                value={chosen[column]?.sowing.id ?? ''} onChange={event => setSelected(current => column === 0 ? [event.target.value, current[1]] : [current[0], event.target.value])}>
                <option value="">Välj såomgång {column === 0 ? 'A' : 'B'}…</option>
                {entries.map(entry => <option key={entry.sowing.id} value={entry.sowing.id}>{entry.label}</option>)}
              </select>
            </div>)}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <Button type="button" variant="outline" className="min-h-11 gap-2 rounded-[13px] text-xs" disabled={!selected.some(Boolean)} onClick={() => setSelected(([a, b]) => [b, a])}><ArrowLeftRight className="h-4 w-4" aria-hidden="true" />Byt plats</Button>
              <Button type="button" variant="ghost" className="min-h-11 rounded-[13px] text-xs text-muted-foreground" disabled={!selected.some(Boolean)} onClick={() => setSelected(['', ''])}>Rensa val</Button>
            </div>
          </div>
          {missingSelection && <p role="status" className="text-sm text-muted-foreground">En vald sådd finns inte längre i listan. Välj en annan.</p>}
          {duplicate ? <p role="alert" className="rounded-[13px] border border-destructive/20 bg-destructive/5 p-3.5 text-sm text-destructive">Du har valt samma såomgång i båda fälten. Välj två olika sådder för att kunna jämföra.</p>
            : <div className="overflow-hidden rounded-[14px] border" aria-live="polite">
              <table className="w-full table-fixed border-collapse text-[13px] leading-[18px] [overflow-wrap:anywhere]">
                <caption className="sr-only">Registrerade uppgifter för två valda såomgångar</caption>
                <thead className="bg-secondary/20"><tr>
                  <th scope="col" className="w-[34%] border-b p-2.5 text-left align-top text-xs font-medium text-muted-foreground">Uppgift</th>
                  {([0, 1] as const).map(column => <th key={column} scope="col" className="border-b p-2.5 text-left align-top">
                    <BatchBadge column={column} /><span className="sr-only">Såomgång {column === 0 ? 'A' : 'B'}: </span>
                    <span className="mt-1 block font-serif font-bold">{chosen[column]?.name || 'Ingen sådd vald'}</span>
                    <span className={detailClass}>{chosen[column] ? `${chosen[column].place} · #${chosen[column].identifier}` : 'Välj i listan ovan'}</span>
                  </th>)}
                </tr></thead>
                <tbody>{metrics.map(metric => <tr key={metric.title} className="border-b last:border-b-0">
                  <th scope="row" className="bg-secondary/10 px-2.5 py-3 text-left align-top font-medium">{metric.title}{metric.detail && <span className={detailClass}>{metric.detail}</span>}</th>
                  {([0, 1] as const).map(column => <td key={column} className="px-2.5 py-3 align-top tabular-nums">{chosen[column] ? metric.render(chosen[column]) : <Missing reason="Ingen sådd vald" />}</td>)}
                </tr>)}</tbody>
              </table>
            </div>}
          {!duplicate && dateIssues && <div role="note" aria-label="Datum att kontrollera" className="rounded-[13px] border border-accent/20 bg-accent/5 p-3.5 text-[13px] leading-[19px]">
            {chosen.map((entry, column) => entry && (!entry.validSowDate || entry.invalidDateCount || entry.futureDateCount || entry.beforeSowingCount) ? <p key={column} className="mb-1"><strong>Såomgång {column === 0 ? 'A' : 'B'}:</strong> {[
              !entry.validSowDate ? 'Sådatum saknas eller är ogiltigt.' : '',
              entry.invalidDateCount ? `${entry.invalidDateCount} skördeposter har ogiltigt datum.` : '',
              entry.futureDateCount ? `${entry.futureDateCount} skördeposter ligger i framtiden.` : '',
              entry.beforeSowingCount ? `${entry.beforeSowingCount} skördeposter ligger före sådatumet.` : '',
            ].filter(Boolean).join(' ')}</p> : null)}
            <p>Antal och känd vikt omfattar även dessa kopplade poster. Dagar beräknas bara när datumen går att jämföra.</p>
          </div>}
        </>}
      <div className="flex items-start gap-2.5 rounded-[13px] border border-accent/20 bg-accent/5 p-3.5 text-[13px] leading-[19px]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
        <div><strong>Visar endast registrerade uppgifter.</strong> Bara skördar som är kopplade till respektive sådd ingår. Det är inte nödvändigtvis hela din verkliga skörd. Skillnaderna visar inte vad som orsakade dem.
          <p className="mt-1 text-xs text-muted-foreground">Tom vikt, 0 g och ogiltig vikt räknas som okänd vikt. Varje loggpost räknas en gång, även om flera har samma datum.</p>
        </div>
      </div>
    </Card>
  </section>;
}
