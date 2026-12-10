import { Camera, Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isDiaryDate } from '@/lib/diary';

export interface FirstSowingPhotoChoice {
  accountId: string;
  sowingId: string;
  variety: string;
  bedId: string | null;
  bedName?: string;
  sowDate: string;
}

interface Props {
  sowing: FirstSowingPhotoChoice;
  onAddPhoto: () => void;
  onLater: () => void;
}

/** Optional follow-up to a confirmed save, using the Juice first-sowing flow. */
export default function FirstSowingPhotoPrompt({ sowing, onAddPhoto, onLater }: Props) {
  const date = isDiaryDate(sowing.sowDate) ? new Intl.DateTimeFormat('sv-SE', {
    day: 'numeric', month: 'long', year: 'numeric',
  }).format(new Date(`${sowing.sowDate}T12:00:00`)) : '';

  return <section className="space-y-4 rounded-[18px] border border-border bg-card p-5 shadow-sm" aria-labelledby="first-sowing-photo-heading">
    <div className="flex items-start gap-3 rounded-[14px] bg-accent/10 p-3.5" role="status">
      <span className="mt-px grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent text-white dark:text-background"><Check className="h-4 w-4" aria-hidden="true" /></span>
      <div className="min-w-0"><h2 id="first-sowing-photo-heading" className="font-serif text-base font-semibold leading-snug">Första sådden sparad</h2>
        <p className="mt-0.5 break-words text-[13px] leading-relaxed text-muted-foreground">{[sowing.variety, sowing.bedName, date].filter(Boolean).join(' · ')}</p>
      </div>
    </div>
    <div className="flex flex-col gap-4 rounded-[14px] border border-border bg-background/70 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-3"><span className="inline-flex rounded-full border border-border bg-card px-2.5 py-1 text-xs text-muted-foreground">Valfritt nästa steg</span>
        <div><h3 className="font-serif text-[19px] font-semibold leading-snug">Vill du lägga till ett första foto?</h3>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">En bild på sådden ger dig något att jämföra med när odlingen förändras.</p>
        </div>
      </div>
      <div className="grid shrink-0 gap-2 sm:w-48">
        <Button className="min-h-11 gap-2 rounded-[13px]" onClick={onAddPhoto}><Camera className="h-4 w-4" aria-hidden="true" />Lägg till foto</Button>
        <Button variant="outline" className="min-h-11 rounded-[13px] bg-card" onClick={onLater}>Senare</Button>
      </div>
    </div>
  </section>;
}
