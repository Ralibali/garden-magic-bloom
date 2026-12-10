const PHOTO_EDGE = 2048;
const MIN_PHOTO_BYTES = 256 * 1024;
const FORMATS = new Set(['image/jpeg', 'image/png', 'image/webp']);

type DecodedPhoto = { source: CanvasImageSource; width: number; height: number; release: () => void };

// PNG animation control precedes image data. Extended WebP declares animation
// in VP8X; also check its animation chunks. Unknown containers stay untouched.
async function isStillPhoto(file: File): Promise<boolean> {
  if (file.type === 'image/jpeg') return true;
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const tag = (offset: number) => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  if (file.type === 'image/png') {
    if (bytes.length < 20 || ![137, 80, 78, 71, 13, 10, 26, 10].every((value, i) => bytes[i] === value)) return false;
    for (let offset = 8; offset + 12 <= bytes.length;) {
      const length = view.getUint32(offset);
      if (offset + length + 12 > bytes.length) return false;
      const type = tag(offset + 4);
      if (type === 'acTL') return false;
      if (type === 'IDAT') return true;
      offset += length + 12;
    }
    return false;
  }
  if (bytes.length < 20 || tag(0) !== 'RIFF' || tag(8) !== 'WEBP') return false;
  const end = view.getUint32(4, true) + 8;
  if (end > bytes.length) return false;
  let hasImage = false;
  for (let offset = 12; offset + 8 <= end;) {
    const type = tag(offset);
    const length = view.getUint32(offset + 4, true);
    if (offset + 8 + length > end) return false;
    if (type === 'ANIM' || type === 'ANMF' || (type === 'VP8X' && length > 0 && (bytes[offset + 8] & 2))) return false;
    if (type === 'VP8 ' || type === 'VP8L') hasImage = true;
    offset += 8 + length + (length % 2);
  }
  return hasImage;
}

async function decodePhoto(file: File): Promise<DecodedPhoto> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch { /* Older WebViews can still decode through an image element. */ }
  }
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    const release = () => { img.onload = null; img.onerror = null; img.src = ''; URL.revokeObjectURL(url); };
    const timeout = setTimeout(() => { release(); reject(new Error('Bilden kunde inte läsas.')); }, 15000);
    img.onload = () => {
      clearTimeout(timeout);
      resolve({ source: img, width: img.naturalWidth, height: img.naturalHeight, release });
    };
    img.onerror = () => { clearTimeout(timeout); release(); reject(new Error('Bilden kunde inte läsas.')); };
    img.src = url;
  });
}

/** Prepare once per selection. Retrying an upload must reuse the returned File. */
export async function prepareGardenPhoto(file: File): Promise<File> {
  if (!FORMATS.has(file.type) || file.size < MIN_PHOTO_BYTES) return file;
  let decoded: DecodedPhoto | undefined;
  let canvas: HTMLCanvasElement | undefined;
  try {
    if (!await isStillPhoto(file)) return file;
    decoded = await decodePhoto(file);
    if (!Number.isFinite(decoded.width) || !Number.isFinite(decoded.height) || decoded.width <= 0 || decoded.height <= 0) return file;
    const scale = Math.min(1, PHOTO_EDGE / Math.max(decoded.width, decoded.height));
    canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(decoded.width * scale));
    canvas.height = Math.max(1, Math.round(decoded.height * scale));
    const context = canvas.getContext('2d');
    if (!context) return file;
    context.drawImage(decoded.source, 0, 0, canvas.width, canvas.height);
    // PNG/WebP keep their alpha channel. Unsupported WebP encoders return PNG.
    const type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
    const blob = await new Promise<Blob | null>(resolve => canvas!.toBlob(resolve, type, 0.86));
    if (!blob || !FORMATS.has(blob.type) || blob.size >= file.size) return file;
    const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png';
    const name = (file.name.replace(/\.[^.]+$/, '') || 'odling') + '.' + extension;
    return new File([blob], name, { type: blob.type, lastModified: file.lastModified });
  } catch {
    // A photo should remain saveable when the browser cannot optimise it.
    return file;
  } finally {
    decoded?.release();
    if (canvas) { canvas.width = 0; canvas.height = 0; }
  }
}
