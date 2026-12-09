export type PublicPlanType = 'sakalender' | 'odlingsplan' | 'odlingsakuten';

export interface ImportedPublicPlan {
  type: PublicPlanType;
  zone: number | null;
  method: string;
  crops: string[];
  raw: Record<string, unknown>;
}

const PUBLIC_PLAN_KEYS = [
  'odlingsdagboken_latest_public_plan',
  'odlingsdagboken_public_sakalender',
  'odlingsdagboken_public_odlingsplan',
] as const;

function normalizeZone(value: unknown): number | null {
  const zone = Number(value);
  return Number.isInteger(zone) && zone >= 1 && zone <= 8 ? zone : null;
}

function normalizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const normalized = value
    .filter(item => typeof item === 'string' || typeof item === 'number')
    .map(item => String(item).trim())
    .filter(Boolean);
  return Array.from(new Set(normalized)).slice(0, 30);
}

export function parsePublicPlan(value: unknown): ImportedPublicPlan | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  const raw = value as Record<string, unknown>;
  const type = raw.type;
  if (type !== 'sakalender' && type !== 'odlingsplan' && type !== 'odlingsakuten') return null;

  const crops = normalizeStringArray(
    raw.crops ?? raw.recommendedCrops ?? raw.selectedCrops ?? raw.plants ?? (typeof raw.crop === 'string' ? [raw.crop] : []),
  );
  const method = String(raw.method ?? normalizeStringArray(raw.methods)[0] ?? raw.growingMethod ?? raw.place ?? '').trim();

  return {
    type,
    zone: normalizeZone(raw.zone ?? raw.climateZone),
    method,
    crops,
    raw,
  };
}

export function loadPublicPlan(): ImportedPublicPlan | null {
  if (typeof window === 'undefined') return null;

  for (const key of PUBLIC_PLAN_KEYS) {
    try {
      const stored = localStorage.getItem(key);
      if (!stored) continue;
      const parsed = parsePublicPlan(JSON.parse(stored));
      if (parsed) return parsed;
    } catch {}
  }

  return null;
}

export function clearPublicPlan() {
  if (typeof window === 'undefined') return;
  try { for (const key of PUBLIC_PLAN_KEYS) localStorage.removeItem(key); } catch { /* Storage can be unavailable. */ }
  window.dispatchEvent(new Event('public-plan-cleared'));
}

export const PENDING_CALENDAR_KEY = 'odlingsdagboken_calendar_to_save';

/** Bind an anonymous draft to the first signed-in recipient before any asynchronous save starts. */
export function claimPendingCalendar(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, accountId: string, now = Date.now()): { plan: Record<string, unknown>; claimedRaw: string } | null {
  if (!accountId) return null;
  const raw = storage.getItem(PENDING_CALENDAR_KEY);
  if (!raw) return null;
  let plan: Record<string, unknown>;
  try { plan = JSON.parse(raw); } catch { storage.removeItem(PENDING_CALENDAR_KEY); return null; }
  const created = typeof plan?.createdAt === 'string' ? Date.parse(plan.createdAt) : NaN;
  if (!plan || !['sakalender', 'odlingsplan'].includes(String(plan.type)) || !Number.isFinite(created) || now - created > 172800000 || created > now + 300000) {
    storage.removeItem(PENDING_CALENDAR_KEY); return null;
  }
  if (plan.saveForAccountId && plan.saveForAccountId !== accountId) return null;
  const claimedRaw = JSON.stringify({ ...plan, saveForAccountId: accountId });
  storage.setItem(PENDING_CALENDAR_KEY, claimedRaw);
  // The account marker belongs to the local transfer, never the saved/public calendar data.
  const { saveForAccountId: _recipient, ...calendar } = plan;
  return { plan: calendar, claimedRaw };
}
