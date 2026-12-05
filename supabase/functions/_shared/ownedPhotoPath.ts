/** Older clients stored Supabase public URLs. All accepted references still belong to the signed-in user's folder. */
export function ownedPhotoPath(reference: unknown, userId: string, backend: string): string | null {
  if (typeof reference !== 'string' || !userId) return null;
  const prefix = `${backend.replace(/\/$/, '')}/storage/v1/object/public/plant-photos/`;
  const path = reference.startsWith(prefix) ? reference.slice(prefix.length) : reference;
  const parts = path.split('/');
  if (parts.length < 2 || parts[0] !== userId) return null;
  if (parts.some(part => !part || part === '.' || part === '..' || /[\\%?#\x00-\x1f]/.test(part))) return null;
  return path;
}
