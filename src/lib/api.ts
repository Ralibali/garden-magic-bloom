import { readAll } from '@/lib/diaryApi';
import { assertWebPurchase } from '@/lib/native';
import { supabase } from '@/integrations/supabase/client';
import { invokeWeatherSupport } from '@/lib/weatherSupport';
import { parseRainHistory, type ModelRainHistory } from '@/lib/rainHistory';
import { track } from '@/lib/plausible';

// Helper to get current user id
async function getUserId(expectedAccountId?: string): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not authenticated');
  if (expectedAccountId && user.id !== expectedAccountId) throw new Error('Kontot har ändrats. Öppna sidan på nytt.');
  return user.id;
}

// ==================== BEDS ====================

export async function getBeds() {
  const { data, error } = await supabase.from('beds').select('*').order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data;
}

export async function createBed(bedData: { name: string; description?: string }) {
  const userId = await getUserId();
  const { data, error } = await supabase.from('beds').insert({ ...bedData, user_id: userId }).select().single();
  if (error) throw new Error(error.message);
  return data;
}

export async function updateBed(id: string, bedData: any) {
  const { data, error } = await supabase.from('beds').update(bedData).eq('id', id).select().single();
  if (error) throw new Error(error.message);
  return data;
}

export async function deleteBed(id: string) {
  const { error } = await supabase.from('beds').delete().eq('id', id).select('id').single();
  if (error) throw new Error(error.message);
}

// ==================== SOWINGS ====================

export async function getSowings() {
  return readAll((from,to)=>supabase.from('sowings').select('*, beds(name)').order('sow_date',{ascending:false}).order('id').range(from,to));
}

export async function createSowing(record: {
  variety: string;
  bed_id?: string;
  sow_date: string;
  type: string;
  transplant_date?: string;
  status?: string;
  notes?: string;
  seed_brand?: string;
  plant_kind?: string;
  crop_key?: string;
  variety_name?: string | null;
  seed_inventory_id?: string;
}, expectedAccountId?: string) {
  const userId = await getUserId(expectedAccountId);
  const { data, error } = await supabase.from('sowings').insert({ ...record, user_id: userId } as any).select().single();
  if (error) throw new Error(error.message);
  if (data) track('Sowing Created', {});
  return data;
}

export async function updateSowing(id: string, record: any) {
  const { data, error } = await supabase.from('sowings').update(record).eq('id', id).select().single();
  if (error) throw new Error(error.message);
  return data;
}

export async function deleteSowing(id: string) {
  const { error } = await supabase.from('sowings').delete().eq('id', id).select('id').single();
  if (error) throw new Error(error.message);
}

// ==================== HARVESTS ====================

export async function getHarvests() {
  return readAll((from,to)=>supabase.from('harvests').select('*, beds(name), sowings(variety)').order('harvest_date',{ascending:false}).order('id').range(from,to));
}

export async function createHarvest(record: {
  variety: string;
  bed_id?: string;
  sowing_id?: string;
  harvest_date: string;
  weight_grams: number;
  notes?: string;
}) {
  const userId = await getUserId();
  const { data, error } = await supabase.from('harvests').insert({ ...record, user_id: userId }).select().single();
  if (error) throw new Error(error.message);
  if (data) track('Harvest Created', {});
  return data;
}

export async function updateHarvest(id: string, record: {
  variety?: string;
  bed_id?: string | null;
  sowing_id?: string | null;
  harvest_date?: string;
  weight_grams?: number;
  notes?: string | null;
}) {
  const { data, error } = await supabase.from('harvests').update(record).eq('id', id).select().single();
  if (error) throw new Error(error.message);
  return data;
}

export async function deleteHarvest(id: string) {
  const { error } = await supabase.from('harvests').delete().eq('id', id).select('id').single();
  if (error) throw new Error(error.message);
}

// ==================== FEEDBACK ====================

export async function submitFeedback(feedbackData: any) {
  const userId = await getUserId();
  const { data, error } = await supabase.from('feedback').insert({ ...feedbackData, user_id: userId }).select().single();
  if (error) throw new Error(error.message);
  return data;
}

// ==================== REMINDER SETTINGS ====================

export async function getReminderSettings() {
  return getReminderSettingsForAccount(await getUserId());
}

export async function getReminderSettingsForAccount(userId: string) {
  const { data, error } = await supabase.from('reminder_settings').select('*').eq('user_id', userId).single();
  if (error && error.code === 'PGRST116') {
    const { data: newData, error: insertError } = await supabase
      .from('reminder_settings')
      .insert({ user_id: userId })
      .select()
      .single();
    if (insertError) throw new Error(insertError.message);
    return newData;
  }
  if (error) throw new Error(error.message);
  return data;
}

export async function updateReminderSettings(settings: any, expectedSettings?: unknown, accountId?: string) {
  const userId = accountId ?? await getUserId();
  let query = supabase.from('reminder_settings').update(settings).eq('user_id', userId);
  if (expectedSettings !== undefined) query = query.eq('settings', JSON.stringify(expectedSettings));
  const { data, error } = await query.select().maybeSingle();
  if (!error && !data) throw new Error('Påminnelserna har ändrats. Ladda om och försök igen.');
  if (error) throw new Error(error.message);
  return data;
}

// ==================== SEASON SUMMARIES ====================

export async function getSeasonSummaries(year?: number, accountId?: string) {
  const userId = await getUserId(accountId);
  return readAll((from, to) => {
    let query = supabase.from('season_summaries').select('*, beds(name)').eq('user_id', userId);
    if (year !== undefined) query = query.eq('year', year);
    return query.order('created_at', { ascending: false }).order('id').range(from, to);
  });
}

export async function upsertSeasonSummary(record: {
  bed_id: string;
  year: number;
  went_well?: string;
  didnt_work?: string;
  grow_again?: string | null;
  learnings?: string;
}, accountId: string) {
  const userId = await getUserId(accountId);
  const { data, error } = await supabase.from('season_summaries')
    .upsert({ ...record, user_id: userId }, { onConflict: 'user_id,bed_id,year' })
    .select().single();
  if (error) throw new Error(error.message);
  return data;
}

// ==================== STATISTICS ====================

export async function getSummaryStats() {
  const currentYear = new Date().getFullYear();
  const yearStart = `${currentYear}-01-01`;
  const yearEnd = `${currentYear}-12-31`;

  const [bedRows, sowingRows, harvestRows] = await Promise.all([
    readAll((from,to)=>supabase.from('beds').select('id').order('id').range(from,to)),
    readAll((from,to)=>supabase.from('sowings').select('id').gte('sow_date',yearStart).lte('sow_date',yearEnd).order('id').range(from,to)),
    readAll((from,to)=>supabase.from('harvests').select('weight_grams').gte('harvest_date',yearStart).lte('harvest_date',yearEnd).order('id').range(from,to)),
  ]);
  const beds=bedRows.length,sowings=sowingRows.length;
  const totalHarvestGrams=harvestRows.reduce((sum,row)=>sum+(row.weight_grams||0),0);

  return {
    active_beds: beds,
    sowings_this_year: sowings,
    harvest_kg: totalHarvestGrams / 1000,
  };
}

// ==================== WEATHER ====================

/** Compatibility arguments are deliberately not sent: the server reads the authenticated profile. */
export async function getRainHistory(
  _climateZone?: number | null,
  _location?: { lat?: number | null; lon?: number | null } | null,
  expectedAccountId?: string,
  signal?: AbortSignal,
): Promise<ModelRainHistory> {
  const data = await invokeWeatherSupport({ intent: 'rain_history' }, { expectedAccountId, signal });
  const rain = parseRainHistory((data as { rain?: unknown }).rain);
  if (!rain) throw new Error('Nederbördsunderlaget är ofullständigt eller inaktuellt.');
  return rain;
}

// ==================== AI ====================

export async function getDailyTip() {
  const { data, error } = await supabase.functions.invoke('get-daily-tip');
  if (error) throw new Error(error.message);
  return data;
}

// ==================== PREMIUM ====================

export async function getPremiumStatus() {
  const { data, error } = await supabase.functions.invoke('check-subscription');
  if (error) throw new Error(error.message);
  return { is_premium: data?.subscribed ?? false, status: data?.subscribed ? 'premium' : 'free', subscription_end: data?.subscription_end };
}

export async function createCheckoutSession(priceId?: string) {
  assertWebPurchase();
  const { data, error } = await supabase.functions.invoke('create-checkout', {
    body: { priceId: priceId || 'default' },
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function openCustomerPortal() {
  assertWebPurchase();
  const { data, error } = await supabase.functions.invoke('customer-portal');
  if (error) throw new Error(error.message);
  return data;
}

// ==================== PROFILE ====================

export async function getProfile() {
  return getProfileForAccount();
}

export async function getProfileForAccount(expectedAccountId?: string) {
  const userId = await getUserId(expectedAccountId);
  const { data, error } = await supabase.from('profiles').select('*').eq('user_id', userId).single();
  if (error) throw new Error(error.message);
  return data;
}

export async function updateProfile(profileData: any) {
  return updateProfileForAccount(profileData);
}

export async function updateProfileForAccount(profileData: any, expectedAccountId?: string) {
  const userId = await getUserId(expectedAccountId);
  const { data, error } = await supabase.from('profiles').update(profileData).eq('user_id', userId).select().single();
  if (error) throw new Error(error.message);
  return data;
}

/** Read the latest preferences before changing settings, and reject concurrent writes. */
export async function saveProfileSettingsForAccount(input: { display_name: string; climate_zone: number; garden_categories: string[] }, accountId: string) {
  const profile = await getProfileForAccount(accountId);
  if (!accountId || profile.user_id !== accountId) throw new Error('Kontot har ändrats. Öppna sidan på nytt.');
  const preferences = profile.preferences && typeof profile.preferences === 'object' && !Array.isArray(profile.preferences) ? profile.preferences : {};
  let query = supabase.from('profiles').update({
    display_name: input.display_name.trim(), climate_zone: input.climate_zone,
    preferences: { ...preferences, garden_categories: input.garden_categories },
  }).eq('user_id', accountId);
  query = profile.preferences == null ? query.is('preferences', null) : query.eq('preferences', JSON.stringify(profile.preferences));
  const { data, error } = await query.select('user_id').single();
  if (error || !data) throw new Error('Inställningarna ändrades eller kunde inte sparas. Försök igen.');
}

/** Preserve other preferences, reject a concurrent update, and keep the original account in the WHERE clause. */
export async function saveSowingCalendarForAccount(plan: Record<string, unknown>, accountId: string) {
  if (!accountId || !['sakalender', 'odlingsplan'].includes(String(plan.type)) || !Array.isArray(plan.crops) || new TextEncoder().encode(JSON.stringify(plan)).length > 10000) throw new Error('Såkalendern kunde inte sparas. Kontrollera planen.');
  const profile = await getProfileForAccount(accountId);
  if (profile.user_id !== accountId) throw new Error('Kontot har ändrats. Öppna sidan på nytt.');
  const preferences = profile.preferences && typeof profile.preferences === 'object' && !Array.isArray(profile.preferences) ? profile.preferences : {};
  let query = supabase.from('profiles').update({ preferences: { ...preferences, sowing_calendar: plan } } as any).eq('user_id', accountId);
  query = profile.preferences == null ? query.is('preferences', null) : query.eq('preferences', JSON.stringify(profile.preferences));
  const { data, error } = await query.select('user_id').single();
  if (error || !data) throw new Error('Profilen ändrades eller kunde inte sparas. Försök igen.');
}

// ==================== EXPORT ====================

export async function exportUserData() {
  const [beds, sowings, harvests] = await Promise.all([
    getBeds(),
    getSowings(),
    getHarvests(),
  ]);
  return { beds, sowings, harvests };
}

// ==================== NAMESPACE EXPORT ====================

export const api = {
  getBeds,
  createBed,
  updateBed,
  deleteBed,
  getSowings,
  createSowing,
  updateSowing,
  deleteSowing,
  getHarvests,
  createHarvest,
  updateHarvest,
  deleteHarvest,
  submitFeedback,
  getReminderSettings,
  getReminderSettingsForAccount,
  updateReminderSettings,
  getSeasonSummaries,
  upsertSeasonSummary,
  getSummaryStats,
  getRainHistory,
  getDailyTip,
  getPremiumStatus,
  createCheckoutSession,
  openCustomerPortal,
  getProfile,
  getProfileForAccount,
  updateProfile,
  updateProfileForAccount,
  saveProfileSettingsForAccount,
  saveSowingCalendarForAccount,
  exportUserData,
};
