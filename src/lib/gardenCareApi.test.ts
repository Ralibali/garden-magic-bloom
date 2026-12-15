import { beforeEach, expect, it, vi } from 'vitest';
import { exportGardenCareData } from './gardenCareApi';
const mock = vi.hoisted(() => ({ rpc: vi.fn(), getUser: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mock.rpc, auth: { getUser: mock.getUser } } }));
beforeEach(() => { vi.resetAllMocks(); mock.getUser.mockResolvedValue({ data: { user: { id: 'owner' } }, error: null }); });
it('collects all bounded export pages without losing the full completion history', async () => {
  const history=Array.from({ length: 25 }, (_, n) => ({ note: `Runda ${n}` }));
  mock.rpc.mockResolvedValueOnce({ data: [{ id: 'a', rounds: history }], error: null })
    .mockResolvedValueOnce({ data: [{ id: 'b', rounds: [] }], error: null })
    .mockResolvedValueOnce({ data: [], error: null });
  const result=await exportGardenCareData('owner');
  expect(result).toHaveLength(2); expect(result[0].rounds).toHaveLength(25);
  expect(mock.rpc).toHaveBeenNthCalledWith(2, 'export_garden_care_passes', { p_after: 'a' });
});
it('refuses partial history when a later page fails', async () => {
  mock.rpc.mockResolvedValueOnce({ data: [{ id: 'a' }], error: null }).mockResolvedValueOnce({ data: null, error: new Error('offline') });
  await expect(exportGardenCareData('owner')).rejects.toThrow();
});
it('does not return records if the account changes during a request', async () => {
  mock.rpc.mockImplementation(async () => { mock.getUser.mockResolvedValue({ data: { user: { id: 'other' } }, error: null }); return { data: [{ id: 'a' }], error: null }; });
  await expect(exportGardenCareData('owner')).rejects.toThrow('Kontot har ändrats');
});
it('stops a non-advancing cursor instead of repeatedly downloading the same pass', async () => {
  mock.rpc.mockResolvedValue({ data: [{ id: 'a' }], error: null });
  await expect(exportGardenCareData('owner')).rejects.toThrow('rätt ordning');
  expect(mock.rpc).toHaveBeenCalledTimes(2);
});
