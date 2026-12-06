/** Safe post-login destinations. Only in-app paths are allowed. */

const DEFAULT_RETURN = '/app';

export function safeAppReturnPath(value: string | null | undefined): string {
  if (!value || value.length > 4096 || value.includes('\\') || Array.from(value).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)) return DEFAULT_RETURN;
  const [path] = value.split(/[?#]/);
  if (!/^\/app(?:\/[a-z0-9_-]+)*\/?$/i.test(path)) return DEFAULT_RETURN;
  return value;
}

export function registerUrl(options: {
  source: string;
  returnTo?: string;
  crop?: string;
  zone?: number | string;
  symptom?: string;
}): string {
  const params = new URLSearchParams({ mode: 'register', source: options.source });
  if (options.returnTo) params.set('return', safeAppReturnPath(options.returnTo));
  if (options.crop) params.set('crop', options.crop.slice(0, 80));
  if (options.zone != null && options.zone !== '') params.set('zone', String(options.zone));
  if (options.symptom) params.set('symptom', options.symptom.slice(0, 80));
  return `/login?${params.toString()}`;
}
