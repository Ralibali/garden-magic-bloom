import { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Leaf, Loader2, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import type { PhotoAlbumEntry } from '@/lib/photoAlbum';
import { sharedPhotoSubject } from '@/lib/photoAlbum';
import { createPhotoComparisonPng, exportPhotoComparison, photoComparisonModel, shareWasCancelled, type PhotoComparisonModel } from '@/lib/photoComparisonShare';
import { isNativeApp } from '@/lib/native';

interface Props {
  accountId: string;
  photos: readonly [PhotoAlbumEntry, PhotoAlbumEntry];
  onClose: () => void;
  onRetry: () => void;
}

export default function PhotoComparisonShareDialog({ accountId, photos, onClose, onRetry }: Props) {
  const [includeName, setIncludeName] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState<{ model: PhotoComparisonModel; blob: Blob; url: string } | null>(null);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const prepared = useMemo(() => {
    try { return { model: photoComparisonModel(photos[0], photos[1], accountId, includeName), error: '' }; }
    catch (cause) { return { model: null, error: cause instanceof Error ? cause.message : 'Fotona kunde inte förberedas.' }; }
  }, [photos, accountId, includeName]);

  useEffect(() => {
    setReady(null); setError(''); setMessage('');
    const model = prepared.model;
    if (!model) return;
    const controller = new AbortController();
    let url = '';
    void createPhotoComparisonPng(model, controller.signal).then(blob => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setReady({ model, blob, url });
    }).catch(cause => {
      if (!controller.signal.aborted && !shareWasCancelled(cause)) setError(cause instanceof Error ? cause.message : 'Bilden kunde inte skapas.');
    });
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url); };
  }, [prepared.model, attempt]);

  const exportImage = async (action: 'share' | 'save') => {
    if (!ready || ready.model !== prepared.model || busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await exportPhotoComparison(ready.blob, ready.model, action, () => active.current);
      if (!active.current) return;
      if (result === 'saved') setMessage('Bilden sparas som PNG. Du kan dela den från dina filer.');
      if (result === 'shared') setMessage('Bilden har öppnats i delningsmenyn.');
    } catch (cause) {
      if (active.current) setError(cause instanceof Error ? cause.message : 'Bilden kunde inte delas. Försök spara den som PNG.');
    } finally { if (active.current) setBusy(false); }
  };

  const canExport = !!ready && ready.model === prepared.model && !busy;
  const failure = prepared.error || error;
  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="photo-album max-h-[92dvh] overflow-y-auto bg-card sm:max-w-4xl">
      <DialogHeader>
        <DialogTitle>{prepared.model?.title ?? 'Dela två odlingsfoton'}</DialogTitle>
        <DialogDescription>Förhandsgranska de två foton du valt innan du sparar eller delar bilden.</DialogDescription>
      </DialogHeader>
      <section className="share-section" aria-label="Förhandsgranskning för delning">
        <div className="share-layout">
          <div className="share-card-frame" aria-busy={!ready && !failure}>
            {ready && ready.model === prepared.model ? <img src={ready.url} width="1080" height="1200" alt={`Delningsbild: ${prepared.model?.title}, ${prepared.model?.photos.map(photo => photo.date).join(' och ')}`} className="w-full rounded-xl" />
              : <div className="flex aspect-[9/10] flex-col items-center justify-center gap-3 text-center text-sm text-muted-foreground" role="status">{failure ? <Leaf aria-hidden="true" /> : <Loader2 className="animate-spin" aria-hidden="true" />}<p>{failure ? 'Förhandsgranskningen kunde inte visas.' : 'Skapar bilden av dina två foton…'}</p></div>}
          </div>
          <div className="share-controls-panel">
            <p className="share-panel-eyebrow">Dela din planta eller sådd</p>
            <h3 className="share-panel-title">Ett ögonblick att visa</h3>
            <p className="share-panel-desc">Bilden innehåller dina två foton och deras datum. Bildtexter, kontouppgifter och sparad plats läggs inte till. Det som syns i själva fotona följer med.</p>
            <div className="share-plant-notice">{prepared.model?.related ? 'Två foton av samma odling, i datumordning.' : 'Du har valt två olika odlingar. De delas som två ögonblick, utan att beskrivas som samma växt.'}</div>
            {sharedPhotoSubject(photos[0], photos[1]) && <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={includeName} disabled={busy} onChange={event => setIncludeName(event.target.checked)} className="mt-1" /><span>Visa växtens namn: {sharedPhotoSubject(photos[0], photos[1])}</span></label>}
            <div className="share-actions">
              <Button disabled={!canExport} onClick={() => void exportImage('share')}><Share2 className="mr-2 h-4 w-4" aria-hidden="true" />Dela bild</Button>
              <Button variant="outline" disabled={!canExport} onClick={() => void exportImage('save')}><Download className="mr-2 h-4 w-4" aria-hidden="true" />Spara PNG</Button>
            </div>
            <p className="text-xs text-muted-foreground">{isNativeApp() ? 'Välj Spara i filer eller en app i mobilens delningsmeny.' : 'Om webbläsaren saknar bilddelning sparas bilden som PNG.'}</p>
            {failure && <div role="alert" className="text-sm text-destructive"><p>{failure}</p>{!prepared.error && <Button variant="outline" className="mt-2" onClick={() => { onRetry(); setAttempt(value => value + 1); }}>Hämta fotona igen</Button>}</div>}
            <p role="status" className="text-sm text-muted-foreground">{message}</p>
          </div>
        </div>
      </section>
    </DialogContent>
  </Dialog>;
}
