import { lazy, Suspense, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Camera, Leaf, MapPin, Plus, Sprout } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { Cultivation, CultivationSources } from '@/lib/cultivations';
import { diaryDate } from '@/lib/diary';
import { getDiaryPhotoUrl } from '@/lib/diaryApi';
import { dashboardCultivationDate, dashboardCultivationPhotos, dashboardCultivationStep } from '@/lib/dashboardCultivations';
import '@/styles/dashboard-cultivations.css';

const PlantCareCheckIn = lazy(() => import('@/components/PlantCareCheckIn'));

interface Props {
  accountId?: string;
  items: Cultivation[];
  photos: CultivationSources['photos'];
  today: string;
  plantOnly: boolean;
  loading: boolean;
  error: boolean;
  retry: () => void;
}

function CultivationPhoto({ photo, accountId, name, label }: {
  photo: CultivationSources['photos'][number]; accountId?: string; name: string; label: string;
}) {
  const query = useQuery({
    queryKey: ['dashboard-photos', accountId, photo.id, photo.photo_url],
    queryFn: () => getDiaryPhotoUrl(photo.photo_url),
    enabled: !!accountId && photo.user_id === accountId,
    staleTime: 45 * 60_000,
    retry: 1,
  });
  const [failedUrl, setFailedUrl] = useState('');
  const date = diaryDate(photo.taken_at);
  const imageFailed = query.isError || (!!query.data && query.data === failedUrl);
  const { refetch } = query;
  useEffect(() => {
    if (!imageFailed) return;
    const retry = () => { setFailedUrl(''); void refetch(); };
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [imageFailed, refetch]);
  return <figure className="dashboard-cultivation-photo">
    <div className="dashboard-cultivation-image">
      {query.data && query.data !== failedUrl
        ? <img src={query.data} alt={photo.caption || `${name} · ${dashboardCultivationDate(date)}`} loading="lazy" onError={() => setFailedUrl(query.data!)} />
        : <div className="dashboard-cultivation-image-state"><Camera aria-hidden="true" /><span>{query.isPending || query.isFetching ? 'Hämtar foto…' : 'Fotot kunde inte visas'}</span></div>}
      <span className="dashboard-cultivation-photo-label">{label}</span>
    </div>
    <figcaption><time dateTime={date}>{dashboardCultivationDate(date)}</time></figcaption>
    {imageFailed && <button type="button" className="dashboard-cultivation-photo-retry" disabled={query.isFetching}
      aria-label={`Hämta fotot av ${name} från ${dashboardCultivationDate(date)} igen`}
      onClick={() => { setFailedUrl(''); void refetch(); }}>{query.isFetching ? 'Hämtar foto…' : 'Hämta fotot igen'}</button>}
  </figure>;
}

function CultivationCard({ item, photos, accountId, today }: {
  item: Cultivation; photos: CultivationSources['photos']; accountId?: string; today: string;
}) {
  const navigate = useNavigate();
  const step = dashboardCultivationStep(item, today);
  const comparison = dashboardCultivationPhotos(item, photos, accountId, today);
  const sourceState = { sourceAccountId: accountId };
  const openPhoto = () => navigate('/app/photos', { state: {
    ...sourceState, openUpload: true, filterSowing: item.sowing?.id, filterPlant: item.plant?.id,
    prefill: { sowing_id: item.sowing?.id, bed_id: item.sowing?.bed_id, my_plant_id: item.plant?.id },
  } });
  const openStep = () => {
    if (step.action === 'reminder') navigate('/app/reminders', { state: sourceState });
    else if (step.action === 'sowing' && item.sowing) navigate('/app/sowings', { state: { ...sourceState, sowingId: item.sowing.id } });
    else navigate('/app/odlingar', { state: { ...sourceState, cultivationId: item.id } });
  };

  return <article className="dashboard-cultivation-card" aria-label={item.name}>
    <div className="dashboard-cultivation-heading">
      <div>
        <p className="dashboard-cultivation-place"><MapPin aria-hidden="true" />{item.place}</p>
        <h3><Link to="/app/odlingar" state={{ ...sourceState, cultivationId: item.id }}>{item.name}<ArrowRight aria-hidden="true" /></Link></h3>
      </div>
      <span className={'dashboard-cultivation-tag' + (item.status === 'attention' ? ' is-attention' : '')}>{item.status === 'attention' ? 'Att följa upp' : item.source === 'plant' ? 'Min växt' : item.stage}</span>
    </div>

    {comparison.photos.length ? <>
      <div className={'dashboard-cultivation-photos' + (comparison.photos.length === 2 ? ' has-pair' : '')}>
        {comparison.photos.map((photo, index) => <CultivationPhoto key={photo.id} photo={photo} accountId={accountId} name={item.name}
          label={comparison.photos.length === 1 ? 'Ditt foto' : index === 0 ? 'Första fotot' : 'Senaste fotot'} />)}
      </div>
      {comparison.daysApart !== null && <p className="dashboard-cultivation-photo-distance">{comparison.daysApart === 0 ? 'Två ögonblick från samma dag' : `${comparison.daysApart} ${comparison.daysApart === 1 ? 'dag' : 'dagar'} mellan fotona`}</p>}
    </> : <div className="dashboard-cultivation-no-photo"><Sprout aria-hidden="true" /><p>Hur ser det ut hos dig?</p><span>Spara första fotot och följ förändringen.</span></div>}

    <div className="dashboard-cultivation-next-step">
      <p>{step.context}</p>
      <h4>{step.title}</h4>
    </div>
    <div className="dashboard-cultivation-actions">
      <Button className="dashboard-cultivation-action is-photo" disabled={!accountId} onClick={openPhoto} aria-label={`Lägg till foto på ${item.name}`}><Camera aria-hidden="true" />Lägg till foto</Button>
      {step.action === 'care' && item.plant && item.profile
        ? <Suspense fallback={<Button variant="outline" className="dashboard-cultivation-action" disabled>Hämtar kontroll…</Button>}><PlantCareCheckIn key={`${accountId}:${item.id}`} plant={item.plant} plantName={item.name} profile={item.profile}
          trigger={<Button variant="outline" className="dashboard-cultivation-action" aria-label={`Kolla ${item.name}`}><Leaf aria-hidden="true" />Kolla växten</Button>} /></Suspense>
        : <Button variant="outline" className="dashboard-cultivation-action" onClick={openStep} aria-label={`${step.action === 'reminder' ? 'Visa påminnelsen för' : step.action === 'sowing' ? 'Öppna sådden' : 'Se nästa steg för'} ${item.name}`}>
          {step.action === 'reminder' ? 'Se påminnelsen' : step.action === 'sowing' ? 'Följ sådden' : 'Se nästa steg'}<ArrowRight aria-hidden="true" />
        </Button>}
    </div>
  </article>;
}

export default function DashboardCultivations({ accountId, items, photos, today, plantOnly, loading, error, retry }: Props) {
  const [placeId, setPlaceId] = useState('');
  const active = items.filter(item => item.status !== 'done');
  const places = [...new Map(active.map(item => [item.placeId, { id: item.placeId, name: item.place }])).values()]
    .sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  const selected = places.find(place => place.id === placeId);
  const matching = selected ? active.filter(item => item.placeId === selected.id) : active;
  const visible = matching.slice(0, 3);

  return <section className="dashboard-cultivations" aria-labelledby="growing-heading" aria-busy={loading}>
    <div className="garden-section-heading"><h2 id="growing-heading">Egna odlingar</h2><Link to="/app/odlingar">Alla odlingar <ArrowRight aria-hidden="true" /></Link></div>
    {!loading && !error && active.length > 0 && <>
      <p className="dashboard-cultivations-intro">Dina egna bilder och nästa steg, samlat vid det som växer.</p>
      {places.length > 1 && (places.length > 4
        ? <label className="garden-place-picker">Visa odlingar från<select value={selected?.id ?? ''} onChange={event => setPlaceId(event.target.value)}><option value="">Hela odlingen</option>{places.map(place => <option key={place.id} value={place.id}>{place.name}</option>)}</select></label>
        : <div className="garden-place-chips" role="group" aria-label="Filtrera egna odlingar efter plats"><button type="button" aria-pressed={!selected} onClick={() => setPlaceId('')}>Hela odlingen</button>{places.map(place => <button key={place.id} type="button" aria-pressed={selected?.id === place.id} onClick={() => setPlaceId(place.id)}>{place.name}</button>)}</div>)}
    </>}

    {loading ? <div className="dashboard-cultivation-grid" aria-label="Hämtar odlingar">{[1, 2, 3].map(n => <Skeleton key={n} className="h-72 rounded-2xl" />)}</div>
      : error ? <div className="garden-paper p-6" role="alert"><h3 className="text-xl">Odlingarna kunde inte hämtas</h3><p className="mt-2 text-sm text-muted-foreground">Försök igen för att se dina sparade växter och sådder.</p><Button variant="outline" className="mt-4" onClick={retry}>Försök igen</Button></div>
      : visible.length ? <><div className="dashboard-cultivation-grid">{visible.map(item => <CultivationCard key={`${accountId}:${item.id}`} item={item} accountId={accountId} photos={photos} today={today} />)}</div>
        {matching.length > visible.length && <p className="dashboard-cultivations-count">Visar {visible.length} av {matching.length} aktiva odlingar{selected ? ` · ${selected.name}` : ''}. <Link to="/app/odlingar">Se hela odlingen <ArrowRight aria-hidden="true" /></Link></p>}
      </>
      : <div className="dashboard-cultivations-empty"><Sprout aria-hidden="true" /><h3>{items.length ? 'Vad vill du odla härnäst?' : 'Det börjar med något litet.'}</h3><p>{items.length ? 'Dina avslutade odlingar finns kvar i historiken. Börja en ny när du vill.' : 'En kruka i fönstret eller en hel köksträdgård. Lägg till det du odlar, så får det en egen historia.'}</p><Button asChild className="mt-5"><Link to={plantOnly ? '/app/my-plants' : '/app/sowings'} state={plantOnly ? { openCreate: true } : { prefill: {} }}><Plus className="mr-2 h-4 w-4" />{plantOnly ? 'Lägg till en växt' : 'Lägg till en sådd'}</Link></Button></div>}
  </section>;
}
