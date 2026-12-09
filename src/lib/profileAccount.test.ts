import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getProfileForAccount, saveProfileSettingsForAccount, saveSowingCalendarForAccount, updateProfileForAccount } from './api';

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
  it('saves a public growing plan to a returning account without fabricating sowings', async () => {
    db.getUser.mockResolvedValue({ data: { user: { id: 'alice' } } });
    db.single.mockResolvedValueOnce({ data: { user_id: 'alice', preferences: { old: true } }, error: null }).mockResolvedValueOnce({ data: { user_id: 'alice' }, error: null });
    const plan = { type: 'odlingsplan', crops: ['Basilika'], zone: 3 };
    await saveSowingCalendarForAccount(plan, 'alice');
    expect(db.update).toHaveBeenCalledWith({ preferences: { old: true, sowing_calendar: plan } });
    expect(db.from.mock.calls.every(([table]) => table === 'profiles')).toBe(true);
  });
  it('preserves the latest plan and consent preferences when saving the gardening settings', async () => {
    db.getUser.mockResolvedValue({ data: { user: { id: 'alice' } } });
    const preferences = { starter_plan: { crops: ['Tomat'] }, ai: false };
    db.single.mockResolvedValueOnce({ data: { user_id: 'alice', preferences }, error: null }).mockResolvedValueOnce({ data: { user_id: 'alice' }, error: null });
    await saveProfileSettingsForAccount({ display_name: ' Alice ', climate_zone: 4, garden_categories: ['krukvaxter'] }, 'alice');
    expect(db.update).toHaveBeenCalledWith({ display_name: 'Alice', climate_zone: 4, preferences: { ...preferences, garden_categories: ['krukvaxter'] } });
    expect(db.eq).toHaveBeenCalledWith('preferences', JSON.stringify(preferences));
  });
  it('rejects a settings update after an account switch before writing anything', async () => {
    db.getUser.mockResolvedValue({ data: { user: { id: 'bob' } } });
    await expect(saveProfileSettingsForAccount({ display_name: 'Alice', climate_zone: 4, garden_categories: [] }, 'alice')).rejects.toThrow('Kontot har ändrats');
    expect(db.update).not.toHaveBeenCalled();
  });
});
