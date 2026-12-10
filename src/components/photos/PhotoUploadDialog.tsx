import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Camera, ChevronDown, Image as ImageIcon, Sprout } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { toast } from '@/hooks/use-toast';
import { recordProductActivity } from '@/lib/analytics';
import { isDiaryDate } from '@/lib/diary';
import { localDateKey } from '@/lib/gardenToday';
import { invalidatePhotoAlbum } from '@/lib/photoAlbum';
import { preparePhotoUpload, savePhotoUpload } from '@/lib/photoUpload';
import { normalizeSowingStatus } from '@/lib/sowingLifecycle';
import { prepareGardenPhoto } from '@/lib/prepareGardenPhoto';

export interface PhotoContext { sowing_id?: string | null; my_plant_id?: string | null; bed_id?: string | null }
export interface AlbumSowing { id: string; variety: string; sow_date: string; status: string | null; plant_kind: string | null; bed_id: string | null }
export interface AlbumPlant { id: string; custom_name: string | null; plants: { name_sv: string } | null }

interface Props {
  accountId: string;
  initial: PhotoContext;
  beds: { id: string; name: string }[];
  sowings: AlbumSowing[];
  plants: AlbumPlant[];
  onClose: () => void;
}

export function PhotoUploadDialog(props: Props) {
  return <AccountPhotoUploadDialog key={props.accountId} {...props} />;
}

function AccountPhotoUploadDialog({ accountId, initial, beds, sowings, plants, onClose }: Props) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [caption, setCaption] = useState('');
  const [date, setDate] = useState(localDateKey);
  const [sowing, setSowing] = useState(initial.sowing_id || '');
  const [plant, setPlant] = useState(initial.my_plant_id || '');
  const [bed, setBed] = useState(initial.bed_id || '');
  const [fileError, setFileError] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [previewError, setPreviewError] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(!initial.sowing_id && !initial.my_plant_id && !initial.bed_id);
  const fileRef = useRef<HTMLInputElement>(null);
  const attempt = useRef<ReturnType<typeof preparePhotoUpload> | null>(null);
  const selection = useRef(0);
  const alive = useRef(true);
  const saveLock = useRef(false);
  // Only one full-size photo is decoded at a time, even when the choice changes.
  const preparation = useRef(Promise.resolve());
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; selection.current += 1; };
  }, []);
  useEffect(() => {
    setPreviewError(false);
    if (!file) { setPreview(''); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const upload = useMutation({
    scope: { id: 'photo-upload-' + accountId },
    mutationFn: async () => {
      if (!file) throw new Error('Välj en bild först.');
      if (!isDiaryDate(date) || date < '1900-01-01' || date > localDateKey()) throw new Error('Välj idag eller ett tidigare datum.');
      if (attempt.current?.file !== file || attempt.current.accountId !== accountId) {
        attempt.current = preparePhotoUpload(accountId, file);
      }
      return savePhotoUpload(attempt.current, {
        caption: caption.trim() || null, taken_at: date,
        sowing_id: sowing || null, my_plant_id: plant || null, bed_id: bed || null,
      });
    },
    onSuccess: photo => {
      void invalidatePhotoAlbum(queryClient);
      if (!alive.current) return;
      void recordProductActivity('garden_photo_uploaded', { photo_id: photo.id, has_caption: !!caption.trim(), has_bed: !!bed, has_sowing: !!sowing });
      toast({ title: 'Fotot är sparat' });
      onClose();
    },
    onSettled: () => { saveLock.current = false; },
  });
  const validDate = isDiaryDate(date) && date >= '1900-01-01' && date <= localDateKey();

  function chooseFile(selected: File) {
    if (saveLock.current) return;
    const version = ++selection.current;
    attempt.current = null;
    upload.reset();
    setFile(null);
    const error = !selected.type.startsWith('image/') ? 'Välj en bildfil.' : selected.size > 15 * 1024 * 1024 ? 'Bilden får vara högst 15 MB.' : '';
    setFileError(error);
    setPreparing(!error);
    if (error) return;
    preparation.current = preparation.current.catch(() => {}).then(async () => {
      if (!alive.current || version !== selection.current) return;
      const prepared = await prepareGardenPhoto(selected);
      if (!alive.current || version !== selection.current) return;
      setFile(prepared);
      setPreparing(false);
    }).catch(() => {
      if (!alive.current || version !== selection.current) return;
      setFile(selected);
      setPreparing(false);
    });
  }

  const chosenSowing = sowings.find(row => row.id === sowing);
  const chosenPlant = plants.find(row => row.id === plant);
  const chosenBed = beds.find(row => row.id === bed);
  const subject = sowing ? chosenSowing?.variety || 'Vald sådd' : plant ? chosenPlant?.custom_name || chosenPlant?.plants?.name_sv || 'Vald växt' : '';
  const context = [subject, bed ? chosenBed?.name || 'Vald odlingsplats' : ''].filter(Boolean).join(' · ') || 'Din fotodagbok';
  const dateLabel = validDate ? new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(date + 'T12:00:00')) : 'Välj datum';

  return <Dialog open onOpenChange={open => { if (!open && !saveLock.current) onClose(); }}>
    <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto rounded-[18px] p-5 sm:p-6" data-photo-upload="quick-photo-v1">
      <DialogHeader><DialogTitle className="font-serif text-2xl">Lägg till foto</DialogTitle><DialogDescription>En bild och det du vill minnas.</DialogDescription></DialogHeader>
      <div className="flex items-start gap-3 rounded-[13px] border bg-muted/40 p-3">
        <Sprout className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0"><p className="break-words text-sm font-medium">{context}</p><p className="mt-1 text-xs text-muted-foreground">{dateLabel}</p></div>
      </div>
      <form onSubmit={event => {
        event.preventDefault();
        if (!file || !validDate || preparing || saveLock.current) return;
        saveLock.current = true;
        upload.mutate();
      }}>
        <fieldset disabled={upload.isPending} className="grid gap-4">
          <input ref={fileRef} type="file" accept="image/*" aria-label="Välj bildfil" className="sr-only" tabIndex={-1} onChange={event => {
            const selected = event.target.files?.[0];
            event.target.value = '';
            if (selected) chooseFile(selected);
          }} />
          {preview ? <div className="relative overflow-hidden rounded-[14px] border bg-muted/40">
            {previewError ? <div className="flex min-h-40 flex-col items-center justify-center gap-2 px-4 pb-14 text-center"><ImageIcon aria-hidden="true" /><p className="text-sm">Bilden är vald, men kan inte förhandsvisas här.</p></div>
              : <img src={preview} alt="Förhandsvisning av ditt foto" onError={() => setPreviewError(true)} className="max-h-64 min-h-40 w-full object-contain" />}
            <Button type="button" variant="secondary" className="absolute bottom-2 right-2 min-h-11 rounded-full border shadow-sm" onClick={() => fileRef.current?.click()}>Byt bild</Button>
          </div>
            : <button type="button" onClick={() => fileRef.current?.click()} className="flex min-h-36 flex-col items-center justify-center gap-2 rounded-[14px] border border-dashed bg-muted/20 p-4 text-sm hover:bg-muted/40"><Camera className="size-6 text-primary" aria-hidden="true" /><span>{preparing ? 'Välj en annan bild' : 'Välj bild eller öppna kameran'}</span></button>}
          {preparing && <p role="status" className="text-sm text-muted-foreground">Förbereder bilden…</p>}
          {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}
          <div className="grid gap-2"><Label htmlFor="photo-caption">Bildtext <span className="font-normal text-muted-foreground">(valfritt)</span></Label><Textarea id="photo-caption" rows={2} className="min-h-20 rounded-[13px] text-base" maxLength={1000} value={caption} placeholder="Vad vill du minnas?" onChange={event => setCaption(event.target.value)} /></div>
          <div className="border-t pt-2">
            <button type="button" className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-1 text-left text-sm font-medium text-muted-foreground hover:bg-muted/40" aria-expanded={detailsOpen} aria-controls="photo-details" onClick={() => setDetailsOpen(open => !open)}>
              Ändra datum eller odling <ChevronDown className={`size-4 shrink-0 ${detailsOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
            </button>
            <div id="photo-details" hidden={!detailsOpen} className="mt-2 space-y-3 rounded-[13px] border bg-muted/30 p-3">
              <div className="grid gap-2"><Label htmlFor="photo-date">När togs bilden?</Label><Input id="photo-date" className="min-w-0 rounded-[13px] text-base" type="date" min="1900-01-01" max={localDateKey()} required value={date} onChange={event => setDate(event.target.value)} /></div>
              {plants.length > 0 && <label className="grid gap-2 text-sm font-medium">Koppla foto till krukväxt<select className="album-field min-h-11 min-w-0" value={plant} onChange={event => { setPlant(event.target.value); if (event.target.value) { setSowing(''); setBed(''); } }}><option value="">Ingen krukväxt</option>{plants.map(row => <option key={row.id} value={row.id}>{row.custom_name || row.plants?.name_sv || 'Min växt'}</option>)}</select></label>}
              {sowings.length > 0 && <label className="grid gap-2 text-sm font-medium">Koppla foto till sådd<select className="album-field min-h-11 min-w-0" value={sowing} onChange={event => { setSowing(event.target.value); if (event.target.value) { setPlant(''); setBed(sowings.find(row => row.id === event.target.value)?.bed_id || ''); } }}><option value="">Ingen sådd</option>{sowings.filter(row => row.id === sowing || normalizeSowingStatus(row.status, row.plant_kind) !== 'done').map(row => <option key={row.id} value={row.id}>{row.variety} · {row.sow_date}</option>)}</select></label>}
              <label className="grid gap-2 text-sm font-medium">Koppla foto till bädd<select className="album-field min-h-11 min-w-0" value={bed} onChange={event => setBed(event.target.value)}><option value="">Ingen bädd</option>{beds.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
            </div>
          </div>
          {!validDate && <p role="alert" className="text-sm text-destructive">Välj idag eller ett tidigare datum under ”Ändra datum eller odling”.</p>}
          {upload.isError && <p role="alert" className="text-sm text-destructive">Uppladdningen misslyckades. {upload.error.message || 'Försök igen.'}</p>}
          <Button type="submit" className="min-h-11 rounded-[13px]" disabled={!file || !validDate || preparing || upload.isPending}>{upload.isPending ? 'Sparar…' : preparing ? 'Förbereder bilden…' : 'Spara foto'}</Button>
        </fieldset>
      </form>
    </DialogContent>
  </Dialog>;
}
