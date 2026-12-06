import { useEffect, useRef, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Image as ImageIcon } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from '@/hooks/use-toast';
import { recordProductActivity } from '@/lib/analytics';
import { isDiaryDate } from '@/lib/diary';
import { localDateKey } from '@/lib/gardenToday';
import { invalidatePhotoAlbum } from '@/lib/photoAlbum';
import { preparePhotoUpload, savePhotoUpload } from '@/lib/photoUpload';
import { normalizeSowingStatus } from '@/lib/sowingLifecycle';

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

export function PhotoUploadDialog({ accountId, initial, beds, sowings, plants, onClose }: Props) {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [caption, setCaption] = useState('');
  const [date, setDate] = useState(localDateKey);
  const [sowing, setSowing] = useState(initial.sowing_id || '');
  const [plant, setPlant] = useState(initial.my_plant_id || '');
  const [bed, setBed] = useState(initial.bed_id || '');
  const [fileError, setFileError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const attempt = useRef<ReturnType<typeof preparePhotoUpload> | null>(null);
  useEffect(() => {
    if (!file) return;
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
      void recordProductActivity('garden_photo_uploaded', { photo_id: photo.id, has_caption: !!caption.trim(), has_bed: !!bed, has_sowing: !!sowing });
      toast({ title: 'Fotot är sparat' });
      onClose();
    },
  });
  const validDate = isDiaryDate(date) && date >= '1900-01-01' && date <= localDateKey();
  return <Dialog open onOpenChange={open => { if (!open && !upload.isPending) onClose(); }}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto">
      <DialogHeader><DialogTitle>Ett nytt ögonblick</DialogTitle><DialogDescription>Välj när du tog bilden och vad den visar.</DialogDescription></DialogHeader>
      <form onSubmit={event => { event.preventDefault(); if (file && validDate && !upload.isPending) upload.mutate(); }}>
        <fieldset disabled={upload.isPending} className="grid gap-4">
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={event => {
            const selected = event.target.files?.[0];
            if (!selected) return;
            const error = !selected.type.startsWith('image/') ? 'Välj en bildfil.' : selected.size > 15 * 1024 * 1024 ? 'Bilden får vara högst 15 MB.' : '';
            setFileError(error);
            if (!error) setFile(selected);
            event.target.value = '';
          }} />
          {preview ? <div className="relative"><img src={preview} alt="Förhandsvisning av ditt foto" className="h-48 w-full rounded-xl object-contain bg-muted" /><Button type="button" variant="secondary" size="sm" className="absolute bottom-2 right-2" onClick={() => fileRef.current?.click()}>Byt bild</Button></div>
            : <button type="button" onClick={() => fileRef.current?.click()} className="flex min-h-28 flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed"><ImageIcon aria-hidden="true" /><span>Välj bild eller öppna kameran</span></button>}
          {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}
          <div className="grid gap-2"><Label htmlFor="photo-caption">Bildtext</Label><Input id="photo-caption" maxLength={1000} value={caption} placeholder="Vad vill du minnas? (valfritt)" onChange={event => setCaption(event.target.value)} /></div>
          <div className="grid gap-2"><Label htmlFor="photo-date">När togs bilden?</Label><Input id="photo-date" type="date" min="1900-01-01" max={localDateKey()} required value={date} onChange={event => setDate(event.target.value)} /></div>
          {plants.length > 0 && <label className="grid gap-2 text-sm font-medium">Koppla foto till krukväxt<select className="album-field" value={plant} onChange={event => { setPlant(event.target.value); if (event.target.value) { setSowing(''); setBed(''); } }}><option value="">Ingen krukväxt</option>{plants.map(row => <option key={row.id} value={row.id}>{row.custom_name || row.plants?.name_sv || 'Min växt'}</option>)}</select></label>}
          {sowings.length > 0 && <label className="grid gap-2 text-sm font-medium">Koppla foto till sådd<select className="album-field" value={sowing} onChange={event => { setSowing(event.target.value); if (event.target.value) { setPlant(''); setBed(sowings.find(row => row.id === event.target.value)?.bed_id || ''); } }}><option value="">Ingen sådd</option>{sowings.filter(row => row.id === sowing || normalizeSowingStatus(row.status, row.plant_kind) !== 'done').map(row => <option key={row.id} value={row.id}>{row.variety} · {row.sow_date}</option>)}</select></label>}
          <label className="grid gap-2 text-sm font-medium">Koppla foto till bädd<select className="album-field" value={bed} onChange={event => setBed(event.target.value)}><option value="">Ingen bädd</option>{beds.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
          {upload.isError && <p role="alert" className="text-sm text-destructive">Uppladdningen misslyckades. {upload.error.message || 'Försök igen.'}</p>}
          <Button type="submit" disabled={!file || !validDate || upload.isPending}>{upload.isPending ? 'Laddar upp…' : 'Ladda upp'}</Button>
        </fieldset>
      </form>
    </DialogContent>
  </Dialog>;
}
