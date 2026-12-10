import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ getUser: vi.fn(), insert: vi.fn(), single: vi.fn(), track: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  auth: { getUser: mocks.getUser }, from: () => ({ insert: mocks.insert }),
} }));
vi.mock('@/lib/plausible', () => ({ track: mocks.track }));
import { createSowing } from './api';

const payload = { variety: 'Sungold', sow_date: '2026-04-28', type: 'indoor' };
beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'grower-a' } } });
  mocks.insert.mockReturnValue({ select: () => ({ single: mocks.single }) });
  mocks.single.mockResolvedValue({ data: { id: 'saved', user_id: 'grower-a' }, error: null });
});
describe('account-bound sowing save', () => {
  it('does not insert when auth has changed since the form was submitted', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { id: 'grower-b' } } });
    await expect(createSowing(payload, 'grower-a')).rejects.toThrow('Kontot har ändrats');
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(mocks.track).not.toHaveBeenCalled();
  });
  it('inserts under the expected account after auth confirms it', async () => {
    await expect(createSowing(payload, 'grower-a')).resolves.toMatchObject({ id: 'saved' });
    expect(mocks.insert).toHaveBeenCalledWith({ ...payload, user_id: 'grower-a' });
  });
});
