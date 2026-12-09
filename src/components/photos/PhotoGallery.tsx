import { lazy, Suspense, useId, useMemo, useState } from 'react';
import { ArrowLeftRight, Camera, ImageOff, Plus, Search, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { defaultPhotoPair, orderPhotoPair, photoDate, photoDayDistance, photoSubject, sharedPhotoSubject, type PhotoAlbumEntry } from '@/lib/photoAlbum';
import type { AlbumPlant, AlbumSowing } from './PhotoUploadDialog';
const PhotoComparisonShareDialog = lazy(() => import('./PhotoComparisonShareDialog'));

export function AlbumImage({ photo, className, retry, onOpen }: { photo: PhotoAlbumEntry; className: string; retry: () => void; onOpen?: () => void }) {
  const [failed, setFailed] = useState('');
  const label = photo.caption || photoSubject(photo) || 'Odlingsfoto';
  if (!photo.display_url || failed === photo.display_url) return <div className="album-missing"><ImageOff aria-hidden="true" /><span>Bilden kunde inte visas</span><button type="button" onClick={() => { setFailed(''); retry(); }}>Försök igen</button></div>;
  const img = <img src={photo.display_url} alt={label} className={className} loading="lazy" onError={() => setFailed(photo.display_url)} />;
  return onOpen ? <button className="album-image-button" type="button" aria-label={`Visa foto: ${label}`} onClick={onOpen}>{img}</button> : img;
}

interface FilterOption { id: string; name: string }
function AlbumFilter({ label, all, value, options, onChange }: { label: string; all: string; value: string; options: FilterOption[]; onChange: (id: string) => void }) {
  if (!options.length && !value) return null;
  if (options.length > 7) return <label className="filter-row"><span className="filter-label">{label}</span><select className="album-field" value={value} onChange={event => onChange(event.target.value)}><option value="">{all}</option>{options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select></label>;
  return <div className="filter-row" role="group" aria-label={label}><span className="filter-label" aria-hidden="true">{label}</span>
    {[{ id: '', name: all }, ...options].map(option => <button key={option.id} type="button" aria-pressed={value === option.id} className={`filter-chip ${value === option.id ? 'is-active' : ''}`} onClick={() => onChange(option.id)}>{option.name}</button>)}
  </div>;
}

interface Props {
  accountId: string;
  photos: PhotoAlbumEntry[];
  sowings: AlbumSowing[];
  plants: AlbumPlant[];
  subject: string;
  onSubject: (id: string) => void;
  bed: string;
  onBed: (id: string) => void;
  onUpload: (photo?: PhotoAlbumEntry) => void;
  onOpen: (photo: PhotoAlbumEntry) => void;
  onRetry: () => void;
}

export function PhotoGallery({ accountId, photos, sowings, plants, subject, onSubject, bed, onBed, onUpload, onOpen, onRetry }: Props) {
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(24);
  const [chosen, setChosen] = useState<[string, string] | null>(null);
  const [message, setMessage] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const compareId = useId();
  const subjects = useMemo(() => {
    const entries = new Map<string, string>();
    for (const photo of photos) {
      if (photo.sowing_id) entries.set(`sowing:${photo.sowing_id}`, photo.sowings?.variety || 'Sådd');
      if (photo.my_plant_id) entries.set(`plant:${photo.my_plant_id}`, photo.my_plants?.custom_name || photo.my_plants?.plants?.name_sv || 'Min växt');
    }
    if (subject && !entries.has(subject)) {
      const sowing = sowings.find(row => `sowing:${row.id}` === subject);
      const plant = plants.find(row => `plant:${row.id}` === subject);
      entries.set(subject, sowing?.variety || plant?.custom_name || plant?.plants?.name_sv || 'Vald odling');
    }
    const nameCounts = new Map<string, number>();
    entries.forEach(name => nameCounts.set(name, (nameCounts.get(name) || 0) + 1));
    return [...entries].map(([id, name]) => {
      const row = nameCounts.get(name)! > 1 && sowings.find(sowing => `sowing:${sowing.id}` === id);
      return { id, name: row ? `${name} · ${photoDate(row.sow_date)}` : name };
    }).sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  }, [photos, sowings, plants, subject]);
  const places = useMemo(() => {
    const entries = new Map<string, string>();
    photos.forEach(photo => { if (photo.bed_id && photo.beds?.name) entries.set(photo.bed_id, photo.beds.name); });
    return [...entries].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  }, [photos]);
  const visible = useMemo(() => {
    const words = query.toLocaleLowerCase('sv').trim().split(/\s+/).filter(Boolean);
    return photos.filter(photo => {
      if (subject && subject !== `sowing:${photo.sowing_id}` && subject !== `plant:${photo.my_plant_id}`) return false;
      if (bed && photo.bed_id !== bed) return false;
      const text = [photo.caption, photo.sowings?.variety, photo.my_plants?.custom_name, photo.my_plants?.plants?.name_sv, photo.beds?.name, photo.taken_at].join(' ').toLocaleLowerCase('sv');
      return words.every(word => text.includes(word));
    });
  }, [photos, subject, bed, query]);
  const pair = useMemo(() => {
    if (chosen) {
      const left = visible.find(photo => photo.id === chosen[0] && photo.display_url);
      const right = visible.find(photo => photo.id === chosen[1] && photo.display_url);
      if (left && right && left.id !== right.id) return [left, right] as const;
    }
    return defaultPhotoPair(visible);
  }, [visible, chosen]);
  const shared = pair && sharedPhotoSubject(pair[0], pair[1]);
  const dayGap = pair && photoDayDistance(pair[0].taken_at, pair[1].taken_at);
  const earlier = pair && orderPhotoPair(pair[0], pair[1])[0];
  const badge = (photo: PhotoAlbumEntry, slot: number) => dayGap ? (photo.id === earlier?.id ? 'Före' : 'Efter') : `Foto ${slot + 1}`;
  const resetSelection = () => { setChosen(null); setMessage(''); setLimit(24); };
  const clear = () => { setQuery(''); onBed(''); onSubject(''); resetSelection(); };
  const choose = (photo: PhotoAlbumEntry, slot: 0 | 1) => {
    if (!pair || !photo.display_url) return;
    const other = pair[1 - slot];
    const keep = other.id === photo.id ? pair[slot] : other;
    setChosen(slot === 0 ? [photo.id, keep.id] : [keep.id, photo.id]);
    setMessage(`${photo.caption || photoSubject(photo) || 'Fotot'} visas till ${slot === 0 ? 'vänster' : 'höger'}.`);
  };

  return <>
    {pair && <section className="compare-section card" aria-labelledby={compareId}>
      <div className="card-header"><div className="card-title-group"><h2 className="card-title" id={compareId} tabIndex={-1}>Jämför utveckling</h2>
        <span className="sage-tag">{dayGap === 0 ? 'Tagna samma dag' : `${dayGap} ${dayGap === 1 ? 'dag' : 'dagar'} mellan fotona`}</span></div>
        <button type="button" className="btn-subtle" onClick={() => { setChosen([pair[1].id, pair[0].id]); setMessage('Fotona har bytt plats.'); }}><ArrowLeftRight aria-hidden="true" />Byt plats</button></div>
      <div className="compare-grid">{pair.map((photo, i) => <article key={photo.id} className="compare-slot" aria-label={`Jämförelse, ${i === 0 ? 'vänster' : 'höger'}`}>
        <div className="compare-img-wrap"><AlbumImage photo={photo} className="compare-img" retry={onRetry} onOpen={() => onOpen(photo)} /><span className={`compare-badge ${badge(photo, i) === 'Efter' ? 'compare-badge--after' : ''}`}>{badge(photo, i)}</span></div>
        <div className="compare-body"><div className="compare-meta"><time dateTime={photo.taken_at}>{photoDate(photo.taken_at)}</time><span>{photo.beds?.name}</span></div><h3 className="compare-plant">{photoSubject(photo) || 'Odlingsfoto'}</h3>{photo.caption && <p className="compare-caption">{photo.caption}</p>}</div>
      </article>)}</div>
      <div className="compare-footer"><p className="compare-summary">{shared && <>Utveckling för <strong>{shared}</strong>. </>}Välj två foton i albumet för att byta jämförelse.</p>
        <button type="button" className="btn-subtle" onClick={() => setShareOpen(true)}><Share2 aria-hidden="true" />Dela jämförelsen</button>
        <button type="button" className="btn-subtle" onClick={() => onUpload(shared ? orderPhotoPair(pair[0], pair[1])[1] : undefined)}><Plus aria-hidden="true" />Lägg till nästa foto</button></div>
    </section>}
    {shareOpen && pair && <Suspense fallback={<p role="status">Öppnar förhandsgranskningen…</p>}><PhotoComparisonShareDialog key={`${accountId}:${pair[0].id}:${pair[1].id}`} accountId={accountId} photos={pair} onClose={() => setShareOpen(false)} onRetry={onRetry} /></Suspense>}
    {(photos.length > 0 || subject) && <section className="filter-section" aria-label="Sök och filtrera foton">
      <div className="filter-top"><label className="search-wrap"><span className="sr-only">Sök i fotodagboken</span><Search className="search-icon" size={17} aria-hidden="true" /><input type="search" className="search-input" value={query} placeholder="Sök växt, plats eller bildtext" onChange={event => { setQuery(event.target.value); resetSelection(); }} /></label>
        <span className="card-tag" aria-live="polite">{visible.length} av {photos.length} foton</span></div>
      <div className="filter-rows"><AlbumFilter label="Växt" all="Alla växter" value={subject} options={subjects} onChange={id => { onSubject(id); resetSelection(); }} />
        <AlbumFilter label="Bädd" all="Alla bäddar" value={bed} options={places} onChange={id => { onBed(id); resetSelection(); }} /></div>
    </section>}
    <p className="sr-only" aria-live="polite">{message}</p>
    {!visible.length ? <div className="empty-box"><Camera aria-hidden="true" className="mx-auto mb-3 text-primary" /><h2 className="empty-title">{photos.length ? 'Inga foton matchar ditt urval' : 'Ditt första foto'}</h2>
      <p className="empty-desc">{photos.length ? 'Prova en annan växt, bädd eller sökning.' : 'Spara en bild av det som växer. När du har två foton kan du jämföra dem här.'}</p>
      {photos.length > 0 && <Button variant="outline" onClick={clear}>Rensa filter</Button>} <Button variant={photos.length ? 'outline' : 'default'} onClick={() => onUpload()}>{photos.length ? 'Lägg till foto' : 'Lägg till första fotot'}</Button></div>
      : <section aria-label="Dina foton">
        {visible.length === 1 && <div className="album-single"><span>Vill du följa utvecklingen? Ta en ny bild av samma odling.</span><button type="button" className="btn-subtle" onClick={() => onUpload(visible[0])}><Plus aria-hidden="true" />Lägg till nästa foto</button></div>}
        <div className="photo-grid">{visible.slice(0, limit).map(photo => {
          const slot = pair?.findIndex(item => item.id === photo.id) ?? -1;
          const selected = slot >= 0 ? badge(photo, slot) : '';
          return <article key={photo.id} className={`photo-card ${slot >= 0 ? (selected === 'Efter' ? 'is-selected-after' : 'is-selected-before') : ''}`}>
            <div className="photo-img-wrap"><AlbumImage photo={photo} className="photo-img" retry={onRetry} onOpen={() => onOpen(photo)} /><time className="photo-date-badge" dateTime={photo.taken_at}>{photoDate(photo.taken_at)}</time>{selected && <span className="photo-state-badge">{selected}</span>}</div>
            <div className="photo-body"><div className="photo-meta"><h3 className="photo-plant"><button type="button" onClick={() => onOpen(photo)}>{photoSubject(photo) || 'Odlingsfoto'}</button></h3>{photo.beds?.name && <span className="task-pill">{photo.beds.name}</span>}</div>
              <p className="photo-caption">{photo.caption}</p>
              {pair && photo.display_url && <div className="photo-actions">{([0, 1] as const).map(side => <button key={side} type="button" className={`compare-pick-btn ${slot === side ? `is-active-${selected === 'Efter' ? 'after' : 'before'}` : ''}`} aria-pressed={slot === side} onClick={() => choose(photo, side)}>{side === 0 ? 'Välj till vänster' : 'Välj till höger'}</button>)}</div>}
            </div></article>;
        })}</div>
        <div className="album-navigation">{visible.length > limit && <Button variant="outline" onClick={() => setLimit(value => value + 24)}>Visa fler foton</Button>}{pair && <button type="button" className="btn-subtle" onClick={() => { const heading = document.getElementById(compareId); heading?.focus(); heading?.scrollIntoView({ block: 'start' }); }}>Till jämförelsen</button>}</div>
      </section>}
  </>;
}
