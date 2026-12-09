import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Bot, Camera, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import ConfirmDeleteButton from '@/components/ConfirmDeleteButton';
import { PhotoUploadDialog, type PhotoContext } from '@/components/photos/PhotoUploadDialog';
import { PhotoGallery, AlbumImage } from '@/components/photos/PhotoGallery';
import { useAuth } from '@/hooks/useAuth';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { api } from '@/lib/api';
import { approximateDataUrlBytes, imageUrlToDataUrl } from '@/lib/images';
import { recordProductActivity } from '@/lib/analytics';
import { getPhotoAlbum, invalidatePhotoAlbum, photoDate, photoSubject, type PhotoAlbumEntry } from '@/lib/photoAlbum';
import '@/styles/photo-album.css';

interface EntryState { sourceAccountId?: string; filterPlant?: string; filterSowing?: string; prefill?: PhotoContext; openUpload?: boolean }

export default function PhotoDiary() {
  const { user } = useAuth();
  return user ? <AccountPhotoDiary key={user.id} accountId={user.id} /> : null;
}

function AccountPhotoDiary({ accountId }: { accountId: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [uploadContext, setUploadContext] = useState<PhotoContext | null>(null);
  const [openPhotoId, setOpenPhotoId] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [subject, setSubject] = useState('');
  const [bedFilter, setBedFilter] = useState('');
  useEffect(() => {
    const state: EntryState | null = location.state;
    if (!state) return;
    if (state.sourceAccountId && state.sourceAccountId !== accountId) {
      navigate(location.pathname + location.search, { replace: true, state: null });
      return;
    }
    if (state.filterSowing) setSubject(`sowing:${state.filterSowing}`);
    else if (state.filterPlant) setSubject(`plant:${state.filterPlant}`);
    if (state.openUpload) setUploadContext(state.prefill || { sowing_id: state.filterSowing, my_plant_id: state.filterPlant });
    navigate(location.pathname + location.search, { replace: true, state: null });
  }, [accountId, location.state, location.pathname, location.search, navigate]);

  const album = useQuery({ queryKey: ['plant-photos', 'album', accountId], queryFn: () => getPhotoAlbum(accountId), staleTime: 5 * 60_000, refetchInterval: 45 * 60_000 });
  const { data: beds = [] } = useQuery({ queryKey: ['beds', accountId], queryFn: api.getBeds });
  const { data: sowings = [] } = useQuery({ queryKey: ['sowings', accountId], queryFn: api.getSowings });
  const { data: plants = [] } = useQuery({ queryKey: ['photo-plants', accountId], queryFn: async () => {
    const { data, error } = await supabase.from('my_plants').select('id, custom_name, plants(name_sv)').eq('user_id', accountId).order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  } });
  const photos = album.data || [];
  const openPhoto = photos.find(photo => photo.id === openPhotoId);
  const openUpload = (fromPhoto?: PhotoAlbumEntry) => {
    if (fromPhoto) {
      setUploadContext({ sowing_id: fromPhoto.sowing_id, my_plant_id: fromPhoto.my_plant_id, bed_id: fromPhoto.bed_id });
    } else if (subject.startsWith('sowing:')) {
      const sowingId = subject.slice(7);
      setUploadContext({ sowing_id: sowingId, bed_id: bedFilter || sowings.find(row => row.id === sowingId)?.bed_id });
    } else if (subject.startsWith('plant:')) {
      setUploadContext({ my_plant_id: subject.slice(6), bed_id: bedFilter });
    } else setUploadContext({ bed_id: bedFilter });
  };
  const remove = useMutation({
    mutationFn: async (photo: PhotoAlbumEntry) => {
      const { error } = await supabase.from('plant_photos').delete().eq('id', photo.id).eq('user_id', accountId).select('id').single();
      if (error) throw error;
      if (photo.storage_path) {
        const { error: storageError } = await supabase.storage.from('plant-photos').remove([photo.storage_path]);
        if (storageError) console.error('Kunde inte radera bildfilen', storageError);
      }
      return photo.id;
    },
    onSuccess: id => {
      setOpenPhotoId('');
      void invalidatePhotoAlbum(queryClient);
      void recordProductActivity('garden_photo_deleted', { photo_id: id });
      toast({ title: 'Foto borttaget' });
    },
    onError: error => toast({ title: 'Kunde inte ta bort fotot', description: error.message || 'Försök igen.', variant: 'destructive' }),
  });
  const analyzeWithGro = async (photo: PhotoAlbumEntry) => {
    setAnalyzing(true);
    try {
      const imageData = await imageUrlToDataUrl(photo.display_url);
      if (approximateDataUrlBytes(imageData) > 1_500_000) throw new Error('Bilden blev för stor för analys');
      const context = [photo.beds?.name && `Bädd: ${photo.beds.name}.`, photo.caption && `Min bildtext: ${photo.caption}.`].filter(Boolean).join(' ');
      const prompt = `Analysera det här odlingsfotot från ${photo.taken_at}. ${context} Beskriv först vad du faktiskt ser, ange hur säker du är och ge konkreta nästa steg.`;
      void recordProductActivity('garden_photo_opened_in_gro', { photo_id: photo.id });
      navigate('/app/gro', { state: { prompt, imageData, source: 'photo_diary' } });
    } catch (error) {
      toast({ title: 'Kunde inte förbereda bilden för Gro', description: error instanceof Error ? error.message : 'Försök igen.', variant: 'destructive' });
    } finally { setAnalyzing(false); }
  };
  return <div className="photo-album">
    <header className="album-header">
      <div><Link className="album-back" to="/app/timeline"><ArrowLeft aria-hidden="true" />Min dagbok</Link>
        <h1>Fotodagboken</h1><p>Följ hur dina plantor och sådder växer. Välj två egna foton och se utvecklingen sida vid sida.</p></div>
      <Button className="album-upload" onClick={() => openUpload()}><Plus aria-hidden="true" />Lägg till foto</Button>
    </header>
    {album.isPending ? <div role="status" className="album-state">Hämtar dina foton…</div>
      : album.isError && !album.data ? <div role="alert" className="album-state"><h2>Fotodagboken kunde inte hämtas</h2><Button variant="outline" onClick={() => void album.refetch()}>Försök igen</Button></div>
      : <>{album.isError && <div role="alert" className="album-state">Det gick inte att uppdatera bilderna. <Button variant="outline" onClick={() => void album.refetch()}>Försök igen</Button></div>}
        <PhotoGallery accountId={accountId} photos={photos} sowings={sowings} plants={plants} subject={subject} onSubject={setSubject} bed={bedFilter} onBed={setBedFilter} onUpload={openUpload} onOpen={photo => setOpenPhotoId(photo.id)} onRetry={() => void album.refetch()} /></>}
    {uploadContext && <PhotoUploadDialog accountId={accountId} initial={uploadContext} beds={beds} sowings={sowings} plants={plants} onClose={() => setUploadContext(null)} />}
    <Dialog open={!!openPhoto} onOpenChange={open => { if (!open) setOpenPhotoId(''); }}>
      {openPhoto && <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl"><DialogHeader>
        <DialogTitle className="break-words">{openPhoto.caption || photoSubject(openPhoto) || 'Odlingsfoto'}</DialogTitle>
        <DialogDescription>{[photoDate(openPhoto.taken_at), photoSubject(openPhoto), openPhoto.beds?.name].filter(Boolean).join(' · ')}</DialogDescription>
      </DialogHeader><AlbumImage photo={openPhoto} className="max-h-[60dvh] w-full rounded-xl bg-muted object-contain" retry={() => void album.refetch()} />
        <div className="flex flex-wrap items-center gap-2"><Button variant="outline" onClick={() => { setOpenPhotoId(''); openUpload(openPhoto); }}><Camera className="mr-2 h-4 w-4" />Lägg till nästa foto</Button>
          <Button variant="ghost" disabled={!openPhoto.display_url || analyzing} onClick={() => void analyzeWithGro(openPhoto)}><Bot className="mr-2 h-4 w-4" />{analyzing ? 'Förbereder…' : 'Analysera med Gro'}</Button>
          <ConfirmDeleteButton itemName={openPhoto.caption || 'fotot'} disabled={remove.isPending} onConfirm={() => remove.mutate(openPhoto)} /></div>
      </DialogContent>}
    </Dialog>
  </div>;
}
