import { supabase } from '@/integrations/supabase/client';
import type { CareCompletion, CareDraft, CareOutcome, CareOwnerPass, CareView } from './gardenCare';

// Additive RPCs: keep the generated production schema unchanged until migration.
type CareRpc = 'create_garden_care_pass' | 'list_garden_care_passes' | 'revoke_garden_care_pass' | 'read_garden_care_pass' | 'complete_garden_care_task' | 'export_garden_care_passes';
const db = supabase as unknown as { rpc: (name: CareRpc, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> };
async function call<T>(name: CareRpc, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error('Passet kunde inte uppdateras. Kontrollera anslutningen och hämta det igen.');
  return data as T;
}
export const listGardenCarePasses = () => call<CareOwnerPass[]>('list_garden_care_passes');
export const revokeGardenCarePass = (id: string) => call<void>('revoke_garden_care_pass', { p_pass_id: id });
export const readGardenCarePass = (token: string) => call<CareView>('read_garden_care_pass', { p_token: token });
export const createGardenCarePass = (draft: CareDraft) => call<{ id: string; token: string }>('create_garden_care_pass', {
  p_title: draft.title.trim(), p_starts_on: draft.starts_on, p_ends_on: draft.ends_on,
  p_instructions: draft.instructions.trim(), p_contact: draft.contact.trim(), p_tasks: draft.tasks,
});
export const completeGardenCareTask = (token: string, taskId: string, day: string, outcome: CareOutcome, note: string) =>
  call<CareCompletion>('complete_garden_care_task', { p_token: token, p_task_id: taskId, p_day: day, p_outcome: outcome, p_note: note.trim() });

export async function exportGardenCareData(expectedAccountId: string): Promise<Record<string, unknown>[]> {
  const rows: Record<string, unknown>[] = [];
  let after: string | null = null;
  for (;;) {
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || user?.id !== expectedAccountId) throw new Error('Kontot har ändrats. Starta exporten igen.');
    const page = await call<(Record<string, unknown> & { id: string })[]>('export_garden_care_passes', { p_after: after });
    const current = await supabase.auth.getUser();
    if (current.error || current.data.user?.id !== expectedAccountId) throw new Error('Kontot har ändrats. Starta exporten igen.');
    if (!Array.isArray(page) || page.length > 1) throw new Error('Exporten kunde inte kontrolleras.');
    if (!page.length) return rows;
    const id = page[0].id;
    if (typeof id !== 'string' || (after && id <= after)) throw new Error('Exporten kunde inte läsas i rätt ordning.');
    rows.push(...page);
    after = id;
  }
}
