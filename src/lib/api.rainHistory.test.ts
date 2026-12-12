import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getRainHistory } from './api';

const calls = vi.hoisted(() => ({ invoke: vi.fn(), getSession: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { getSession: calls.getSession }, functions: { invoke: calls.invoke } } }));
vi.mock('@/lib/plausible', () => ({ track: vi.fn() }));
const rain = {
  source: 'Open-Meteo', data_kind: 'model', location_source: 'saved', from: '2026-12-05', to: '2026-12-11',
  fetched_at: '2026-12-12T10:00:00Z', dryDays: 7, totalPrecipitation: 0, lastThreeDays: 0,
  days: Array.from({ length: 7 }, (_, index) => ({ date: `2026-12-${String(5 + index).padStart(2, '0')}`, rain_mm: 0 })),
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-12T10:30:00Z'));
  vi.clearAllMocks();
  calls.getSession.mockResolvedValue({ data: { session: { user: { id: 'A' }, access_token: 'test-token' } }, error: null });
  calls.invoke.mockResolvedValue({ data: { rain }, error: null });
});
afterEach(() => vi.useRealTimers());

describe('rain history API uses authenticated server coordinates', () => {
  it('does not send caller coordinates or zone and accepts real zero precipitation', async () => {
    const controller = new AbortController();
    await expect(getRainHistory(8, { lat: 1, lon: 2 }, 'A', controller.signal)).resolves.toEqual(rain);
    expect(calls.invoke).toHaveBeenCalledWith('weather-support', expect.objectContaining({ body: { intent: 'rain_history' }, signal: controller.signal }));
  });

  it('does not interpret an unavailable provider as seven dry days', async () => {
    calls.invoke.mockResolvedValue({ data: { error: 'unavailable', code: 'provider_not_configured' }, error: null });
    await expect(getRainHistory(3, null, 'A')).rejects.toThrow('inte tillgängligt');
    expect(calls.invoke).toHaveBeenCalledTimes(1);
  });

  it('rejects incomplete or stale gateway data', async () => {
    calls.invoke.mockResolvedValueOnce({ data: { rain: { ...rain, days: rain.days.slice(1) } }, error: null });
    await expect(getRainHistory(3, null, 'A')).rejects.toThrow('ofullständigt eller inaktuellt');
    vi.setSystemTime(new Date('2026-12-13T10:30:00Z'));
    await expect(getRainHistory(3, null, 'A')).rejects.toThrow('ofullständigt eller inaktuellt');
  });

  it('cannot attach a new account’s history to the old account request', async () => {
    calls.getSession.mockResolvedValueOnce({ data: { session: { user: { id: 'B' } } }, error: null });
    await expect(getRainHistory(3, null, 'A')).rejects.toThrow('Logga in igen');
    expect(calls.invoke).not.toHaveBeenCalled();
  });
});
