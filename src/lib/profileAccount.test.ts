import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getProfileForAccount, saveSowingCalendarForAccount, updateProfileForAccount } from './api';

const db = vi.hoisted(() => ({ getUser: vi.fn(), from: vi.fn(), select: vi.fn(), update: vi.fn(), eq: vi.fn(), single: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { getUser: db.getUser }, from: db.from } }));
vi.mock('@/lib/plausible', () => ({ track: vi.fn() }));
beforeEach(() => { vi.clearAllMocks(); for (const fn of [db.from, db.select, db.update, db.eq]) fn.mockReturnValue(db); });

describe('account-bound onboarding saves', () => {
  it('does not copy one account’s profile or plan into another account after a session change', async () => {
    db.getUser.mockResolvedValueOnce({ data: { user: { id: 'alice' } } }).mockResolvedValueOnce({ data: { user: { id: 'bob' } } });
    db.single.mockResolvedValue({ data: { user_id: 'alice', preferences: { private: 'ALICE PLAN' } }, error: null });
    const profile = await getProfileForAccount('alice');
    await expect(updateProfileForAccount({ preferences: profile.preferences }, 'alice')).rejects.toThrow('Kontot har ändrats');
    expect(db.update).not.toHaveBeenCalled(); expect(db.eq).toHaveBeenCalledWith('user_id', 'alice');
  });
  it('merges a calendar under the original account and checks the exact preferences read', async () => {
    db.getUser.mockResolvedValue({ data: { user: { id: 'alice' } } });
    db.single.mockResolvedValueOnce({ data: { user_id: 'alice', preferences: { theme: 'dark', existing: true } }, error: null }).mockResolvedValueOnce({ data: { user_id: 'alice' }, error: null });
    const plan = { type: 'sakalender', crops: ['Tomat'] };
    await saveSowingCalendarForAccount(plan, 'alice');
    expect(db.update).toHaveBeenCalledWith({ preferences: { theme: 'dark', existing: true, sowing_calendar: plan } });
    expect(db.eq).toHaveBeenCalledWith('user_id', 'alice');
    expect(db.eq).toHaveBeenCalledWith('preferences', JSON.stringify({ theme: 'dark', existing: true }));
  });
  it('reports a concurrent profile change instead of claiming the plan was saved', async () => {
    db.getUser.mockResolvedValue({ data: { user: { id: 'alice' } } });
    db.single.mockResolvedValueOnce({ data: { user_id: 'alice', preferences: {} }, error: null }).mockResolvedValueOnce({ data: null, error: { code: 'PGRST116' } });
    await expect(saveSowingCalendarForAccount({ type: 'sakalender', crops: ['Tomat'] }, 'alice')).rejects.toThrow('Profilen ändrades');
  });
});
