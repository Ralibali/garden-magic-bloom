// Enabled after the recorded production migration; false remains a build-time off switch.
export const gardenCareEnabled = (import.meta.env.VITE_GARDEN_CARE_ENABLED ?? 'true') === 'true';
export const CARE_ROUTE = '/auth/garden-care';
export const CARE_TIMING = { morning: 'Morgon', evening: 'Kväll' } as const;
export const CARE_OUTCOME = { watered: 'Vattnat', checked: 'Behövde inte vatten', problem: 'Problem upptäckt' } as const;
export type CareOutcome = keyof typeof CARE_OUTCOME;
export type CareTiming = keyof typeof CARE_TIMING;
export type CareTaskDraft = { bed_id: string; timing: CareTiming; instruction: string };
export type CareDraft = { title: string; starts_on: string; ends_on: string; instructions: string; contact: string; tasks: CareTaskDraft[] };
export type CareCompletion = { outcome: CareOutcome; note: string; completed_at: string };
export type CareTask = { id: string; bed_name: string; timing: CareTiming; instruction: string; completion: CareCompletion | null };
export type CarePass = { status: 'active'; title: string; today: string; starts_on: string; ends_on: string; instructions: string; contact: string; tasks: CareTask[] };
export type CareView = CarePass | { status: 'scheduled'; starts_on: string; ends_on: string } | null;
export type CareOwnerPass = {
  id: string; title: string; starts_on: string; ends_on: string; revoked_at: string | null; task_count: number;
  recent_rounds: (CareCompletion & { bed_name: string; timing: CareTiming; care_day: string })[];
};

const DAY = 86_400_000;
function dateNumber(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const parsed = new Date(value + 'T12:00:00Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? parsed.getTime() : NaN;
}
export function careDraftError(draft: CareDraft, today: string, ownBedIds: ReadonlySet<string>): string | null {
  if (!draft.title.trim() || draft.title.trim().length > 80) return 'Ge passet ett namn med högst 80 tecken.';
  const start = dateNumber(draft.starts_on), end = dateNumber(draft.ends_on), now = dateNumber(today);
  if (![start, end, now].every(Number.isFinite) || start < now || start > now + 366 * DAY || end < start || end - start > 89 * DAY) {
    return 'Välj en period på högst 90 dagar, med start från idag och inom ett år.';
  }
  if (draft.instructions.length > 1800 || draft.contact.length > 250) return 'Korta instruktionen eller kontaktuppgiften.';
  if (!draft.tasks.length || draft.tasks.length > 30) return 'Lägg till mellan en och trettio uppgifter.';
  const keys = new Set<string>();
  for (const task of draft.tasks) {
    if (!ownBedIds.has(task.bed_id)) return 'Välj en odlingsplats som du själv äger.';
    if (!Object.hasOwn(CARE_TIMING, task.timing) || !task.instruction.trim() || task.instruction.trim().length > 600) {
      return 'Varje uppgift behöver en tid och en instruktion med högst 600 tecken.';
    }
    const key = `${task.bed_id}:${task.timing}`;
    if (keys.has(key)) return 'Samma odlingsplats kan ha en uppgift per morgon och kväll.';
    keys.add(key);
  }
  return null;
}
export function careShareLink(token: string): string {
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error('Passlänken är inte giltig.');
  return `https://odlingsdagboken.com${CARE_ROUTE}#pass=${token}`;
}
/** Keep the capability out of query strings, server logs and later navigation. */
export function readCareToken(hash: string, storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>): string {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const supplied = hash.replace(/^#/, '').length > 0;
  let token = supplied ? params.get('pass') : '';
  try {
    if (!supplied) token = storage?.getItem('garden-care-token');
    if (token && /^[a-f0-9]{64}$/.test(token)) { storage?.setItem('garden-care-token', token); return token; }
    storage?.removeItem('garden-care-token');
  } catch { if (token && /^[a-f0-9]{64}$/.test(token)) return token; }
  return '';
}
