import type { PhotoAlbumEntry } from '@/lib/photoAlbum';
import { orderPhotoPair, photoDate, photoDayDistance, sharedPhotoSubject } from '@/lib/photoAlbum';
import { isDiaryDate } from '@/lib/diary';
import { isNativeApp } from '@/lib/native';
import { satiderHref } from '@/lib/guideRoutes';
import { sowingMatrix } from '@/data/sowingMatrix';

export interface PhotoComparisonModel {
  title: string;
  subject: string;
  related: boolean;
  days: number;
  photos: { url: string; date: string; label: string }[];
  publicUrl: string;
  filename: string;
}

export function photoComparisonModel(first: PhotoAlbumEntry, second: PhotoAlbumEntry, accountId: string, includeName = false): PhotoComparisonModel {
  if (!accountId || first.user_id !== accountId || second.user_id !== accountId) throw new Error('Välj två foton från ditt eget konto.');
  if (first.id === second.id || !first.display_url || !second.display_url) throw new Error('Välj två olika foton som går att visa.');
  if (!isDiaryDate(first.taken_at) || !isDiaryDate(second.taken_at)) throw new Error('Fotona behöver giltiga datum innan de kan delas.');
  const pair = orderPhotoPair(first, second);
  const related = Boolean((first.sowing_id && first.sowing_id === second.sowing_id) || (first.my_plant_id && first.my_plant_id === second.my_plant_id));
  const days = photoDayDistance(pair[0].taken_at, pair[1].taken_at);
  const name = sharedPhotoSubject(first, second);
  const crop = sowingMatrix.find(item => name.toLocaleLowerCase('sv-SE') === item.name.toLocaleLowerCase('sv-SE'));
  const path = includeName && crop ? satiderHref(crop.name) : first.sowing_id && first.sowing_id === second.sowing_id ? '/sakalender' : '/funktioner';
  return {
    title: related && days > 0 ? 'Min odling, då och nu' : 'Två ögonblick i min odling',
    subject: includeName && related ? name.slice(0, 100) : '', related, days,
    photos: pair.map((photo, i) => ({ url: photo.display_url, date: photo.taken_at, label: related && days > 0 ? i === 0 ? 'Före' : 'Efter' : `Foto ${i + 1}` })),
    publicUrl: `https://odlingsdagboken.com${path}?via=fotodagbok`,
    filename: `min-odling-${pair[0].taken_at}-${pair[1].taken_at}.png`,
  };
}

function abortError() { return new DOMException('Avbruten', 'AbortError'); }

async function loadPhoto(url: string, signal: AbortSignal): Promise<HTMLImageElement> {
  const response = await fetch(url, { signal, credentials: 'omit' });
  if (!response.ok) throw new Error('Ett foto kunde inte hämtas. Uppdatera fotona och försök igen.');
  const blob = await response.blob();
  if (blob.size > 20_000_000 || !blob.type.startsWith('image/')) throw new Error('Ett foto kunde inte användas. Prova en mindre bild.');
  if (signal.aborted) throw abortError();
  const localUrl = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      const stop = () => { img.src = ''; reject(abortError()); };
      signal.addEventListener('abort', stop, { once: true });
      img.onload = () => { signal.removeEventListener('abort', stop); resolve(img); };
      img.onerror = () => { signal.removeEventListener('abort', stop); reject(new Error('Ett foto kunde inte läsas. Prova att öppna det i albumet.')); };
      img.src = localUrl;
    });
  } finally { URL.revokeObjectURL(localUrl); }
}

function textFit(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number) {
  let value = text;
  while (ctx.measureText(value).width > maxWidth && value.length > 1) value = value.slice(0, -2) + '…';
  ctx.fillText(value, x, y);
}

/** Local re-encoding includes only visible pixels and selected text, never original EXIF or image URLs. */
export async function createPhotoComparisonPng(model: PhotoComparisonModel, signal: AbortSignal): Promise<Blob> {
  if (signal.aborted) throw abortError();
  const images = await Promise.all(model.photos.map(photo => loadPhoto(photo.url, signal)));
  if (signal.aborted) throw abortError();
  const canvas = document.createElement('canvas');
  canvas.width = 1080; canvas.height = 1200;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Bilden kunde inte skapas i den här webbläsaren.');
  ctx.fillStyle = '#f6f2e9'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#6f7464'; ctx.font = '26px sans-serif';
  textFit(ctx, model.subject || 'MIN ODLINGSDAGBOK', 60, 85, 680);
  ctx.textAlign = 'right'; ctx.fillText(model.days === 0 ? 'Samma dag' : `${model.days} dagar`, 1020, 85); ctx.textAlign = 'left';
  ctx.fillStyle = '#29251f'; ctx.font = 'bold 54px Georgia, serif';
  textFit(ctx, model.title, 60, 170, 960);
  images.forEach((img, i) => {
    const x = 60 + i * 492, y = 225, width = 468, height = 624;
    ctx.fillStyle = '#edece5'; ctx.fillRect(x, y, width, height);
    // Keep the entire photograph: preview and export do not silently crop the user's subject.
    const scale = Math.min(width / img.naturalWidth, height / img.naturalHeight);
    const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
    ctx.drawImage(img, x + (width - w) / 2, y + (height - h) / 2, w, h);
    ctx.fillStyle = i === 1 && model.related ? '#526d40' : '#29251f'; ctx.fillRect(x + 16, y + 16, 110, 44);
    ctx.fillStyle = '#ffffff'; ctx.font = '24px sans-serif'; ctx.fillText(model.photos[i].label, x + 30, y + 47);
    ctx.fillStyle = '#29251f'; ctx.font = '26px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(photoDate(model.photos[i].date), x + width / 2, y + height + 52); ctx.textAlign = 'left';
  });
  ctx.strokeStyle = '#dedbd2'; ctx.beginPath(); ctx.moveTo(60, 970); ctx.lineTo(1020, 970); ctx.stroke();
  ctx.fillStyle = '#29251f'; ctx.font = 'bold 38px Georgia, serif'; ctx.fillText('Odlingsdagboken', 60, 1040);
  ctx.fillStyle = '#6f7464'; ctx.font = '24px sans-serif'; ctx.fillText('Följ din egen odling', 60, 1095);
  textFit(ctx, model.publicUrl.replace('https://', '').split('?')[0], 60, 1140, 960);
  return await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
    if (signal.aborted) reject(abortError());
    else if (blob) resolve(blob);
    else reject(new Error('Bilden kunde inte sparas. Försök igen.'));
  }, 'image/png'));
}

export function shareWasCancelled(error: unknown): boolean {
  return !!error && typeof error === 'object' && 'name' in error && error.name === 'AbortError'
    || error instanceof Error && /\b(cancelled|canceled|avbruten)\b/i.test(error.message);
}

export async function exportPhotoComparison(blob: Blob, model: Pick<PhotoComparisonModel, 'title' | 'filename' | 'publicUrl'>, action: 'share' | 'save', canContinue: () => boolean = () => true): Promise<'shared' | 'saved' | 'cancelled'> {
  try {
    if (!canContinue()) return 'cancelled';
    if (isNativeApp()) {
      const { shareNativeFile } = await import('@/lib/nativeExport');
      await shareNativeFile(blob, model.filename, { title: model.title, text: `Följ din egen odling: ${model.publicUrl}`, dialogTitle: 'Spara eller dela din odlingsbild', canContinue });
      return 'shared';
    }
    const file = new File([blob], model.filename, { type: 'image/png' });
    if (action === 'share' && navigator.share && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: model.title, text: `Följ din egen odling: ${model.publicUrl}` });
      return 'shared';
    }
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = model.filename;
    document.body.appendChild(anchor);
    try { anchor.click(); } finally { anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); }
    return 'saved';
  } catch (error) {
    if (shareWasCancelled(error)) return 'cancelled';
    throw error;
  }
}
