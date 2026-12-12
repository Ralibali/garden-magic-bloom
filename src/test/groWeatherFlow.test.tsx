import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';

const mocks = vi.hoisted(() => ({
  account: 'grower-a', premium: false, fetch: vi.fn(), session: vi.fn(), consent: vi.fn(), toast: vi.fn(), activity: vi.fn(),
  forecast: vi.fn(), pulseWeather: vi.fn(), rain: vi.fn(), pulseRain: vi.fn(),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: mocks.account ? { id: mocks.account, subscription_status: mocks.premium ? 'premium' : 'free' } : null }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { getSession: mocks.session } } }));
vi.mock('@/hooks/use-toast', () => ({ toast: mocks.toast }));
vi.mock('@/lib/analytics', () => ({ recordProductActivity: mocks.activity }));
vi.mock('@/lib/aiConsent', () => ({ requireAiConsent: mocks.consent }));
vi.mock('@/lib/native', () => ({ isNativeApp: () => false }));
vi.mock('@/components/animations', () => ({ FadeIn: ({ children }: { children: ReactNode }) => <>{children}</> }));
vi.mock('@/components/AiReportButton', () => ({ default: () => null }));
vi.mock('@/components/GroProductSuggestion', () => ({ default: () => null }));
vi.mock('@/lib/api', () => ({ api: {
  getProfile: async () => ({ user_id: mocks.account, climate_zone: 3, onboarding_completed: true, location_lat: 58.51, location_lon: 15.5, preferences: { garden_categories: ['krukvaxter'] } }),
  getReminderSettingsForAccount: async () => ({ settings: { reminders: [] } }), getRainHistory: mocks.rain,
} }));
vi.mock('@/lib/cultivationApi', () => ({ getCultivationData: async () => ({ beds: [], sowings: [], plants: [], harvests: [], photos: [], care: [], waterings: [], reminders: [], pests: [] }) }));
vi.mock('@/lib/diaryApi', () => ({ getDiary: async () => [] }));
vi.mock('@/lib/gardenWeather', () => ({ getGardenForecast: mocks.forecast, weatherDescription: () => 'Växlande väder' }));
vi.mock('@/components/GardenPulse', () => ({ default: ({ weather, rainData }: { weather: unknown; rainData: unknown }) => { mocks.pulseWeather(weather); mocks.pulseRain(rainData); return null; } }));
vi.mock('@/components/dashboard/DashboardCultivations', () => ({ default: () => null }));
vi.mock('@/components/dashboard/DashboardDiary', () => ({ default: () => null }));
vi.mock('@/components/dashboard/DashboardGuide', () => ({ default: () => null }));
vi.mock('@/components/dashboard/SeasonMilestones', () => ({ default: () => null }));
vi.mock('@/components/OnboardingFlow', () => ({ default: () => null }));
import Dashboard from '@/pages/Dashboard';
import GardeningCoach from '@/pages/GardeningCoach';
import { GRO_WEATHER_PROMPT, type GroWeather } from '@/lib/groWeather';
import { addDaysToDateKey, localDateKey } from '@/lib/gardenToday';

const weather: GroWeather = {
  status: 'available', source: 'MET Norway', locationName: 'Ljungsbro', locationSource: 'saved', fetchedAt: '2026-12-10T12:05:00Z',
  days: [{ date: '2026-12-11', minC: 0, maxC: 3, rainMm: 0, rainProbabilityPct: null, maxWindMs: 0 }], next24Hours: null,
};
const event = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`;
const textEvent = (content: string) => event({ choices: [{ delta: { content } }] });
function reply(content: string, context?: GroWeather, complete = true) {
  return new Response(new ReadableStream({ start(controller) {
    controller.enqueue(new TextEncoder().encode((context ? event({ type: 'weather_context', weather: context }) : '') + textEvent(content) + (complete ? 'data: [DONE]\n\n' : '')));
    controller.close();
  } }));
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(yes => { resolve = yes; });
  return { promise, resolve };
}
const defaultState = () => ({ prompt: GRO_WEATHER_PROMPT, source: 'weather', sourceAccountId: 'grower-a' });
function show(path = '/app/gro', state: unknown = defaultState()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 0 } } });
  function App() { return <QueryClientProvider client={client}><MemoryRouter initialEntries={[{ pathname: path, state }]}><Routes>
    <Route path="/app" element={<Dashboard />} /><Route path="/app/gro" element={<GardeningCoach />} />
  </Routes></MemoryRouter></QueryClientProvider>; }
  const view = render(<App />);
  return { ...view, client, switchAccount: (account: string) => { mocks.account = account; view.rerender(<App />); } };
}
beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear(); mocks.account = 'grower-a'; mocks.premium = false;
  mocks.session.mockImplementation(async () => ({ data: { session: { user: { id: mocks.account }, access_token: `token-${mocks.account}` } } }));
  mocks.consent.mockImplementation(() => undefined);
  mocks.fetch.mockImplementation(async () => reply('Svar för odlingen', weather));
  mocks.forecast.mockResolvedValue({ source: 'MET Norway', location_source: 'saved', location_label: 'Ljungsbro', current: { temperature_2m: 0, weather_code: null }, daily: { time: [], temperature_2m_min: [] } });
  mocks.rain.mockResolvedValue(null);
  vi.stubGlobal('fetch', mocks.fetch); vi.stubGlobal('crypto', webcrypto);
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('weather to Gro', () => {
  it('uses the real Dashboard shortcut to prefill the question without a startup AI request', async () => {
    show('/app', null);
    const area = await screen.findByRole('region', { name: 'Väder vid odlingen' });
    expect(await within(area).findByText('0°')).toBeVisible();
    expect(within(area).getByText('Temperaturprognos')).toBeVisible();
    expect(within(area).getByRole('link', { name: 'MET Norway' })).toHaveAttribute('href', 'https://www.met.no/');
    expect(mocks.forecast).toHaveBeenCalledWith(3, { lat: 58.51, lon: 15.5 }, 'grower-a');
    fireEvent.click(within(area).getByRole('link', { name: 'Analysera vädret med Gro' }));
    expect(await screen.findByRole('textbox', { name: 'Fråga till Gro' })).toHaveValue(GRO_WEATHER_PROMPT);
    expect(screen.getByText(/Gro hämtar väderunderlaget när du skickar/)).toBeVisible();
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    expect(mocks.fetch).not.toHaveBeenCalled(); expect(mocks.session).not.toHaveBeenCalled(); expect(mocks.consent).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Skicka fråga' }));
    expect(await screen.findByText('Svar för odlingen')).toBeVisible();
    expect(mocks.fetch).toHaveBeenCalledOnce(); expect(mocks.consent).toHaveBeenCalledWith('grower-a');
    expect(mocks.activity).toHaveBeenCalledWith('gro_question_sent', { has_image: false, source: 'weather' });
  });

  it('does not keep showing an old forecast after its refetch fails', async () => {
    const { client } = show('/app', null);
    const area = await screen.findByRole('region', { name: 'Väder vid odlingen' });
    expect(await within(area).findByText('0°')).toBeVisible();
    mocks.forecast.mockRejectedValue(new Error('offline'));
    await act(async () => { await client.invalidateQueries({ queryKey: ['garden-forecast', 'grower-a'] }); });
    expect(await within(area).findByText('Väder saknas just nu')).toBeVisible();
    expect(within(area).queryByText('0°')).not.toBeInTheDocument();
    expect(mocks.pulseWeather).toHaveBeenLastCalledWith(undefined);
  });

  it('also suppresses the welcome for existing non-weather prefilled links', async () => {
    show('/app/gro', { prompt: 'Vad gör jag med basilikan?', source: 'photo_diary' });
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    expect(screen.getByRole('textbox', { name: 'Fråga till Gro' })).toHaveValue('Vad gör jag med basilikan?');
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('continues reading a normal older welcome stream on a direct visit', async () => {
    mocks.fetch.mockResolvedValue(reply('Välkommen till din odling'));
    show('/app/gro', null);
    expect(await screen.findByText('Välkommen till din odling')).toBeVisible();
    expect(mocks.fetch).toHaveBeenCalledOnce();
    expect(JSON.parse(mocks.fetch.mock.calls[0][1].body)).toEqual({ messages: [] });
    expect(screen.queryByRole('button', { name: 'Väderunderlag' })).not.toBeInTheDocument();
  });

  it('attaches each forecast to its own answer and excludes metadata from follow-up requests', async () => {
    const nextWeather = { ...weather, locationName: 'Zonens referensplats', locationSource: 'zone' as const, days: [], status: 'unavailable' as const };
    mocks.fetch.mockResolvedValueOnce(reply('Första väderrådet', weather)).mockResolvedValueOnce(reply('Andra väderrådet', nextWeather));
    show(); fireEvent.click(screen.getByRole('button', { name: 'Skicka fråga' }));
    expect(await screen.findByText('Första väderrådet')).toBeVisible();
    await waitFor(() => expect(screen.getByRole('textbox', { name: 'Fråga till Gro' })).not.toBeDisabled());
    fireEvent.change(screen.getByRole('textbox', { name: 'Fråga till Gro' }), { target: { value: 'Och imorgon?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Skicka fråga' }));
    expect(await screen.findByText('Andra väderrådet')).toBeVisible();
    const disclosures = screen.getAllByRole('region', { name: 'Väderunderlag för svaret' });
    expect(disclosures).toHaveLength(2);
    fireEvent.click(within(disclosures[0]).getByRole('button', { name: 'Väderunderlag' }));
    fireEvent.click(within(disclosures[1]).getByRole('button', { name: 'Väderunderlag' }));
    expect(within(disclosures[0]).getByText('Ljungsbro')).toBeVisible();
    expect(within(disclosures[1]).getByText('Zonens referensplats')).toBeVisible();
    expect(within(disclosures[1]).getByText('Väder saknas för det här svaret.')).toBeVisible();
    expect(JSON.parse(mocks.fetch.mock.calls[1][1].body)).toEqual({ messages: [
      { role: 'user', content: GRO_WEATHER_PROMPT }, { role: 'assistant', content: 'Första väderrådet' }, { role: 'user', content: 'Och imorgon?' },
    ] });
  });

  it('checks consent before the explicit request and prevents synchronous double sending', async () => {
    const pending = deferred<Response>(); mocks.fetch.mockReturnValue(pending.promise);
    show(); const send = screen.getByRole('button', { name: 'Skicka fråga' });
    act(() => { send.click(); send.click(); });
    await waitFor(() => expect(mocks.fetch).toHaveBeenCalledOnce());
    expect(mocks.consent).toHaveBeenCalledOnce();
    await act(async () => pending.resolve(reply('Ett enda svar', weather)));
    expect(await screen.findByText('Ett enda svar')).toBeVisible();
  });

  it('does not request AI if consent is no longer granted', async () => {
    mocks.consent.mockImplementation(() => { throw new Error('Samtycke saknas'); });
    show(); fireEvent.click(screen.getByRole('button', { name: 'Skicka fråga' }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ description: 'Samtycke saknas' })));
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('checks the current account quota again at send time, never the guest quota', async () => {
    show();
    localStorage.setItem('gro-daily-usage:grower-a', JSON.stringify({ count: 3, date: localDateKey() }));
    fireEvent.click(screen.getByRole('button', { name: 'Skicka fråga' }));
    expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Dagskvoten är använd' }));
    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('marks a truncated answer as interrupted without counting it as a complete question', async () => {
    mocks.fetch.mockResolvedValue(reply('Ett avbrutet råd', weather, false));
    show(); fireEvent.click(screen.getByRole('button', { name: 'Skicka fråga' }));
    expect(await screen.findByText('Svaret avbröts. Du kan ställa frågan igen.')).toBeVisible();
    expect(screen.getByText('Ett avbrutet råd')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Väderunderlag' })).toBeVisible();
    expect(localStorage.getItem('gro-daily-usage:grower-a')).toBeNull();
  });
});

describe('Dashboard rain account and outage isolation', () => {
  function rain(rainMm: number) {
    const today = localDateKey();
    const days = Array.from({ length: 7 }, (_, index) => ({ date: addDaysToDateKey(today, index - 7), rain_mm: rainMm }));
    return { source: 'Open-Meteo', data_kind: 'model', location_source: 'saved', from: days[0].date, to: days[6].date,
      fetched_at: new Date().toISOString(), dryDays: rainMm < 1 ? 7 : 0, totalPrecipitation: rainMm * 7, lastThreeDays: rainMm * 3, days };
  }

  it('does not reuse another account’s history when both accounts chose the same coordinates', async () => {
    const old = rain(0);
    const next = rain(4);
    mocks.rain.mockResolvedValueOnce(old).mockResolvedValueOnce(next);
    const { switchAccount } = show('/app', null);
    await waitFor(() => expect(mocks.pulseRain).toHaveBeenLastCalledWith(old));
    switchAccount('grower-b');
    await waitFor(() => expect(mocks.pulseRain).toHaveBeenLastCalledWith(next));
    expect(mocks.rain).toHaveBeenNthCalledWith(1, 3, { lat: 58.51, lon: 15.5 }, 'grower-a', expect.any(AbortSignal));
    expect(mocks.rain).toHaveBeenNthCalledWith(2, 3, { lat: 58.51, lon: 15.5 }, 'grower-b', expect.any(AbortSignal));
  });

  it('removes previously available rain advice when its refresh fails', async () => {
    const available = rain(0);
    mocks.rain.mockResolvedValue(available);
    const { client } = show('/app', null);
    await waitFor(() => expect(mocks.pulseRain).toHaveBeenLastCalledWith(available));
    mocks.rain.mockRejectedValue(new Error('weather provider unavailable'));
    await act(async () => { await client.invalidateQueries({ queryKey: ['rain-history', 'grower-a'] }); });
    await waitFor(() => expect(mocks.pulseRain).toHaveBeenLastCalledWith(undefined));
    const area = screen.getByRole('region', { name: 'Väder vid odlingen' });
    expect(within(area).getByText('0°')).toBeVisible();
    expect(within(area).getByRole('link', { name: 'Analysera vädret med Gro' })).toBeVisible();
  });
});

describe('Gro account and request isolation', () => {
  it('aborts on account change and ignores the old account response arriving later', async () => {
    const old = deferred<Response>();
    mocks.fetch.mockReturnValueOnce(old.promise).mockResolvedValueOnce(reply('Nya kontots välkomstsvar'));
    const { switchAccount } = show(); fireEvent.click(screen.getByRole('button', { name: 'Skicka fråga' }));
    await waitFor(() => expect(mocks.fetch).toHaveBeenCalledOnce());
    const signal = mocks.fetch.mock.calls[0][1].signal as AbortSignal;
    switchAccount('grower-b'); expect(signal.aborted).toBe(true);
    expect(await screen.findByText('Nya kontots välkomstsvar')).toBeVisible();
    await act(async () => old.resolve(reply('Gamla kontots privata svar', weather)));
    expect(screen.queryByText('Gamla kontots privata svar')).not.toBeInTheDocument();
    expect(screen.queryByText(GRO_WEATHER_PROMPT)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Väderunderlag' })).not.toBeInTheDocument();
    expect(localStorage.getItem('gro-daily-usage:grower-a')).toBeNull();
    expect(localStorage.getItem('gro-daily-usage:grower-b')).toBeNull();
  });

  it('does not send an old draft when the resolved auth session belongs to another account', async () => {
    mocks.session.mockResolvedValue({ data: { session: { user: { id: 'grower-b' }, access_token: 'other-token' } } });
    show(); fireEvent.click(screen.getByRole('button', { name: 'Skicka fråga' }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ description: expect.stringContaining('Kontot har ändrats') })));
    expect(mocks.fetch).not.toHaveBeenCalled(); expect(mocks.consent).not.toHaveBeenCalled();
  });

  it('ignores a session lookup that completes after its account was replaced', async () => {
    const old = deferred<{ data: { session: { user: { id: string }; access_token: string } } }>();
    mocks.session.mockReturnValueOnce(old.promise);
    mocks.fetch.mockResolvedValue(reply('B:s välkomstsvar'));
    const { switchAccount } = show(); fireEvent.click(screen.getByRole('button', { name: 'Skicka fråga' }));
    await waitFor(() => expect(mocks.session).toHaveBeenCalledOnce());
    switchAccount('grower-b');
    expect(await screen.findByText('B:s välkomstsvar')).toBeVisible();
    await act(async () => old.resolve({ data: { session: { user: { id: 'grower-a' }, access_token: 'old-token' } } }));
    expect(mocks.fetch).toHaveBeenCalledOnce();
    expect(mocks.fetch.mock.calls[0][1].headers.Authorization).toBe('Bearer token-grower-b');
    expect(mocks.toast).not.toHaveBeenCalled();
  });

  it('cancels the reader on unmount and never counts a late completion', async () => {
    const cancel = vi.fn();
    mocks.fetch.mockResolvedValue(new Response(new ReadableStream({ start(controller) { controller.enqueue(new TextEncoder().encode(event({ type: 'weather_context', weather }))); }, cancel })));
    const { unmount } = show(); fireEvent.click(screen.getByRole('button', { name: 'Skicka fråga' }));
    expect(await screen.findByRole('button', { name: 'Väderunderlag' })).toBeVisible();
    const signal = mocks.fetch.mock.calls[0][1].signal as AbortSignal;
    unmount(); await act(async () => { await Promise.resolve(); });
    expect(signal.aborted).toBe(true); expect(cancel).toHaveBeenCalledOnce();
    expect(mocks.toast).not.toHaveBeenCalled(); expect(localStorage.getItem('gro-daily-usage:grower-a')).toBeNull();
  });

  it('discards a prefill from a different account without starting a welcome request', async () => {
    show('/app/gro', { ...defaultState(), sourceAccountId: 'grower-b', prompt: 'Privat fråga från annat konto' });
    expect(screen.getByRole('textbox', { name: 'Fråga till Gro' })).toHaveValue('');
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});
