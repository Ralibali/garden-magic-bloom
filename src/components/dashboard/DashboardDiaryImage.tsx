import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Camera, Carrot, NotebookPen, Sprout } from 'lucide-react';
import { getDiaryPhotoUrl } from '@/lib/diaryApi';
import type { DiaryEvent } from '@/lib/diary';

export default function DashboardDiaryImage({ event }: { event: DiaryEvent }) {
  const { data: url } = useQuery({
    queryKey: ['diary-photo-url', event.imagePath],
    queryFn: () => getDiaryPhotoUrl(event.imagePath!),
    enabled: !!event.imagePath, staleTime: 45 * 60_000, retry: 1,
  });
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  const Icon = event.kind === 'photo' ? Camera : event.kind === 'harvest' ? Carrot : event.kind === 'note' ? NotebookPen : Sprout;
  return url && !failed
    ? <img src={url} alt={event.title} width={112} height={112} loading="lazy" onError={() => setFailed(true)} className="garden-diary-thumb" />
    : <span className="garden-diary-thumb garden-diary-placeholder" aria-hidden="true"><Icon className="h-7 w-7" strokeWidth={1.4} /></span>;
}
