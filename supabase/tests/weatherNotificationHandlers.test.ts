// @vitest-environment node
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  serve: vi.fn(), getUser: vi.fn(), from: vi.fn(), env: vi.fn(), weather: vi.fn(), forecast: vi.fn(),
  allRows: vi.fn(), nativeUsers: vi.fn(), enqueueNative: vi.fn(), send: vi.fn(), vapid: vi.fn(),
  enqueueEmail: vi.fn(), token: vi.fn(),
}));
vi.mock('https://esm.sh/@supabase/supabase-js@2', () => ({ createClient: () => ({ auth: { getUser: mocks.getUser }, from: mocks.from }) }));
vi.mock('npm:web-push@3.6.7', () => ({ default: { setVapidDetails: mocks.vapid, sendNotification: mocks.send } }));
vi.mock('../functions/_shared/nativePushServer', () => ({ allPushRows: mocks.allRows, nativeRecipientIds: mocks.nativeUsers, enqueueNativePush: mocks.enqueueNative }));
vi.mock('../functions/_shared/gardenForecast', async original => ({
  ...await original<typeof import('../functions/_shared/gardenForecast')>(), fetchGardenNotificationForecast: mocks.weather, fetchGardenForecast: mocks.forecast,
}));
vi.mock('../functions/_shared/email', () => ({
  baseLayout: ({ bodyHtml }: { bodyHtml: string }) => bodyHtml,
  enqueueTransactional: mocks.enqueueEmail, getOrCreateUnsubToken: mocks.token,
  normalizeEmail: (value: string) => value, unsubscribeUrl: () => 'https://example.invalid/unsubscribe',
}));

type Handler = (request: Request) => Promise<Response>;
const handlers: Record<string, Handler> = {};
type Row = Record<string, any>;
let rows: Record<string, Row[]>;
let errors: Record<string, unknown>;
let queries: { table: string; selected: string; filters: [string, unknown][]; inserted?: Row }[];
const owner = { user_id: 'owner', climate_zone: 3, location_lat: 58.4123, location_lon: 15.6234, location_name: 'Min ort', daily_briefing_enabled: true, frost_alerts_enabled: true, weekly_email_enabled: true, email: 'owner@example.invalid' };
const weather = {
  source: 'MET Norway', fetchedAt: '2026-12-12T05:45:00.000Z',
  night: { date: '2026-12-12', from: '2026-12-12T06:00:00.000Z', to: '2026-12-12T08:00:00.000Z', minC: 0 },
  rainLaterToday: null,
};
function request(name: string, authorized = true) {
  return new Request(`https://example.invalid/${name}`, { method: 'POST', headers: authorized ? { 'x-cron-secret': 'test-cron', Authorization: 'Bearer test-user' } : {}, body: '{}' });
}

beforeAll(async () => {
  vi.stubGlobal('Deno', { serve: mocks.serve, env: { get: mocks.env } });
  await import('../functions/frost-alert/index'); handlers.frost = mocks.serve.mock.calls.at(-1)![0];
  await import('../functions/daily-briefing/index'); handlers.daily = mocks.serve.mock.calls.at(-1)![0];
  await import('../functions/run-my-briefing/index'); handlers.manual = mocks.serve.mock.calls.at(-1)![0];
  await import('../functions/weekly-digest/index'); handlers.weekly = mocks.serve.mock.calls.at(-1)![0];
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-12T05:45:00Z'));
  vi.stubGlobal('Deno', { serve: mocks.serve, env: { get: mocks.env } });
  mocks.env.mockImplementation(key => key === 'CRON_SECRET' ? 'test-cron' : key === 'NATIVE_PUSH_APP_ID' ? undefined : 'test-config');
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'owner' } }, error: null });
  mocks.weather.mockResolvedValue(structuredClone(weather));
  mocks.forecast.mockResolvedValue({ source: 'MET Norway', locationName: 'Min ort', locationSource: 'saved', next24Hours: { from: '2026-12-12T06:00:00Z', to: '2026-12-13T05:00:00Z', minC: 0, maxC: 5 } });
  mocks.nativeUsers.mockResolvedValue(new Set()); mocks.enqueueNative.mockResolvedValue(1);
  mocks.send.mockResolvedValue({}); mocks.enqueueEmail.mockResolvedValue({ enqueued: true }); mocks.token.mockResolvedValue('test-token');
  rows = {
    profiles: [structuredClone(owner)],
    push_subscriptions: [{ user_id: 'owner', endpoint: 'https://push.example.invalid/owner', p256dh: 'public', auth: 'test-auth' }],
    my_plants: [], reminder_settings: [], daily_briefing_log: [], frost_alert_log: [],
    native_push_installations: [], sowings: [], harvests: [], plant_photos: [], email_send_log: [],
  };
  errors = {}; queries = [];
  mocks.allRows.mockImplementation((_admin, table, _fields, preference) => Promise.resolve((rows[table] || []).filter(row => !preference || row[preference] === true)));
  mocks.from.mockImplementation(table => {
    const query: typeof queries[number] = { table, selected: '', filters: [] }; queries.push(query);
    const result = () => ({ data: (rows[table] || []).filter(row => query.filters.every(([field, value]) => row[field] === value)), error: errors[table] ?? null });
    const builder = {
      select: (selected: string) => { query.selected = selected; return builder; },
      eq: (field: string, value: unknown) => { query.filters.push([field, value]); return builder; },
      order: () => builder, limit: () => builder, not: () => builder, gte: () => builder, lte: () => builder, range: () => builder,
      insert: (value: Row) => { query.inserted = value; return builder; }, delete: () => builder,
      maybeSingle: async () => ({ ...result(), data: result().data[0] ?? null }),
      then: (resolve: (value: ReturnType<typeof result>) => unknown) => Promise.resolve(result()).then(resolve),
    };
    return builder;
  });
  vi.stubGlobal('fetch', vi.fn(() => { throw new Error('Unmocked network request'); }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('real notification handlers with isolated transports', () => {
  it.each(['frost', 'daily', 'manual', 'weekly'])('preserves %s authentication before weather or any transport', async name => {
    expect((await handlers[name](request(name, false))).status).toBe(401);
    expect(mocks.weather).not.toHaveBeenCalled(); expect(mocks.forecast).not.toHaveBeenCalled();
    expect(mocks.send).not.toHaveBeenCalled(); expect(mocks.enqueueNative).not.toHaveBeenCalled(); expect(mocks.enqueueEmail).not.toHaveBeenCalled();
  });

  it('uses the verified remaining-night date for frost dedup and preserves native event transport', async () => {
    mocks.nativeUsers.mockResolvedValue(new Set(['owner']));
    const response = await handlers.frost(request('frost'));
    expect(response.status).toBe(200);
    expect(mocks.enqueueNative).toHaveBeenCalledWith(expect.anything(), 'owner', 'frost:2026-12-12', 'frost');
    expect(queries.find(query => query.table === 'frost_alert_log')?.filters).toEqual([['user_id', 'owner'], ['alert_date', '2026-12-12']]);
    const payload = JSON.parse(mocks.send.mock.calls[0][1]);
    expect(payload.body).toContain('0,0 °C'); expect(payload.body).toContain('MET Norway');
    expect(queries.find(query => query.inserted)?.inserted).toMatchObject({ alert_date: '2026-12-12', min_temp: 0 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not send frost on missing weather or replay a web event already recorded', async () => {
    mocks.weather.mockResolvedValue({ ...weather, night: null });
    await handlers.frost(request('frost'));
    expect(mocks.send).not.toHaveBeenCalled(); expect(mocks.enqueueNative).not.toHaveBeenCalled();
    mocks.weather.mockResolvedValue(weather);
    rows.frost_alert_log = [{ user_id: 'owner', alert_date: '2026-12-12' }];
    await handlers.frost(request('frost'));
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('fetches close but distinct positions separately and uses each users own place label at a shared position', async () => {
    rows.profiles.push({ ...owner, user_id: 'neighbour', location_lat: 58.4199, location_name: 'Grannens ort' });
    rows.profiles.push({ ...owner, user_id: 'same-position', location_name: 'Mitt andra ortsnamn' });
    rows.push_subscriptions.push(...rows.profiles.slice(1).map(profile => ({ user_id: profile.user_id, endpoint: `https://push.example.invalid/${profile.user_id}` })));
    const response = await handlers.frost(request('frost'));
    expect((await response.json()).groups).toBe(2);
    expect(mocks.weather).toHaveBeenCalledTimes(2);
    const bodies = mocks.send.mock.calls.map(call => JSON.parse(call[1]).body);
    expect(bodies.join('\n')).toContain('vid Min ort'); expect(bodies.join('\n')).toContain('vid Grannens ort'); expect(bodies.join('\n')).toContain('vid Mitt andra ortsnamn');
  });

  it('labels zone-fallback frost regional in web push', async () => {
    rows.profiles[0] = { ...owner, location_lat: null, location_lon: null };
    await handlers.frost(request('frost'));
    const payload = JSON.parse(mocks.send.mock.calls[0][1]);
    expect(payload.title).toContain('Regional'); expect(payload.body).toContain('regional prognos');
    expect(payload.body).not.toContain('vid Min ort');
  });

  it.each(['daily', 'manual'])('keeps %s nonweather reminders when MET is unavailable without an invented rain hint', async name => {
    mocks.weather.mockResolvedValue({ ...weather, night: null });
    rows.my_plants = [{ user_id: 'owner', custom_name: 'Pelargon', last_watered: '2026-12-01', watering_interval_days: 4 }];
    const response = await handlers[name](request(name));
    expect(response.status).toBe(200);
    expect(mocks.send).toHaveBeenCalledOnce();
    const body = JSON.parse(mocks.send.mock.calls[0][1]).body;
    expect(body).toContain('Pelargon'); expect(body).not.toMatch(/regn|Frost|°/);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reads the manual briefings location only from its authenticated account and fails safely on profile errors', async () => {
    await handlers.manual(new Request('https://example.invalid/manual', { method: 'POST', headers: { Authorization: 'Bearer test-user' }, body: JSON.stringify({ user_id: 'victim', location_lat: 0 }) }));
    expect(queries.find(query => query.table === 'profiles')?.filters).toEqual([['user_id', 'owner']]);
    expect(mocks.weather.mock.calls[0][0].location_lat).toBe(owner.location_lat);
    mocks.weather.mockClear(); mocks.send.mockClear(); errors.profiles = new Error('Database offline');
    expect((await handlers.manual(request('manual'))).status).toBe(503);
    expect(mocks.weather).not.toHaveBeenCalled(); expect(mocks.send).not.toHaveBeenCalled();
  });

  it('retains the daily opt-in and web dedup gates', async () => {
    rows.profiles[0].daily_briefing_enabled = false;
    await handlers.daily(request('daily')); expect(mocks.weather).not.toHaveBeenCalled();
    rows.profiles[0].daily_briefing_enabled = true;
    rows.daily_briefing_log = [{ user_id: 'owner', briefing_date: '2026-12-12' }];
    await handlers.daily(request('daily')); expect(mocks.send).not.toHaveBeenCalled();
  });

  it('uses a bounded24h forecast in weekly email with exact dates and clickable attribution', async () => {
    const response = await handlers.weekly(request('weekly'));
    expect(response.status).toBe(200); expect(mocks.enqueueEmail).toHaveBeenCalledOnce();
    const html = mocks.enqueueEmail.mock.calls[0][1].html;
    expect(html).toContain('mellan 12 dec.'); expect(html).toContain('och 13 dec.'); expect(html).toContain('0 °C');
    expect(html).toContain('https://www.met.no/'); expect(html).toContain('https://creativecommons.org/licenses/by/4.0/');
    expect(html).not.toContain('°C kommande veckan');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('does not coerce missing weekly temperature to a zero-degree frost warning', async () => {
    mocks.forecast.mockResolvedValue({ source: 'MET Norway', next24Hours: null });
    rows.sowings = [{ user_id: 'owner', id: 'sowing', variety: 'Tomat', status: 'sown', sow_date: '2026-12-01' }];
    await handlers.weekly(request('weekly'));
    expect(mocks.enqueueEmail).toHaveBeenCalledOnce();
    expect(mocks.enqueueEmail.mock.calls[0][1].html).not.toContain('<strong>Frostrisk:');
  });
});
