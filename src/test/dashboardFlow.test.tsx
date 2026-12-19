import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
const mocks = vi.hoisted(() => ({ account: 'gardener', saveCalendar: vi.fn(), garden: vi.fn(), diary: vi.fn(), profile: vi.fn(), reminders: vi.fn() }));
vi.mock('@/lib/analytics', () => ({ recordProductActivity: vi.fn() }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: mocks.account } }) }));
vi.mock('@/lib/cultivationApi', () => ({ getCultivationData: mocks.garden }));
vi.mock('@/lib/diaryApi', () => ({ getDiary: mocks.diary, getDiaryPhotoUrl: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { saveSowingCalendarForAccount: mocks.saveCalendar, getProfile: mocks.profile, getReminderSettingsForAccount: mocks.reminders, getRainHistory: vi.fn().mockResolvedValue(null) } }));
vi.mock('@/lib/gardenWeather', () => ({ getGardenForecast: vi.fn().mockResolvedValue(null), weatherDescription: () => '' }));
vi.mock('@/components/SeasonWrapDialog', () => ({ default: (props: { historyYears: number[]; initialYear?: number; initialBedId?: string }) =>
  <div data-testid="season-dialog">{JSON.stringify(props)}</div> }));
vi.mock('@/components/OnboardingFlow', () => ({ default: () => <div>Introduktion</div> }));
import Dashboard from '@/pages/Dashboard';
import { localDateKey } from '@/lib/gardenToday';
const empty = { beds: [], sowings: [], plants: [], care: [], waterings: [], photos: [], harvests: [], pests: [], reminders: [] };
function Destination() { const location = useLocation(); return <pre data-testid="destination">{JSON.stringify({ path: location.pathname, state: location.state })}</pre>; }
function show(state?: Record<string, unknown>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[{ pathname: '/app', state }]}><Routes><Route path="/app" element={<Dashboard />} /><Route path="*" element={<Destination />} /></Routes></MemoryRouter></QueryClientProvider>);
}
beforeEach(() => { vi.clearAllMocks(); mocks.account = 'gardener'; mocks.reminders.mockResolvedValue({ settings: {} }); mocks.garden.mockResolvedValue(empty); mocks.diary.mockResolvedValue([]); mocks.profile.mockResolvedValue({ display_name: 'Alex', onboarding_completed: true, preferences: { garden_categories: ['kokstradgard'] } }); });
afterEach(cleanup);
describe('garden home journeys', () => {
  it('does not transfer A’s pending calendar to B while the first save is finishing', async () => {
    const key = 'odlingsdagboken_calendar_to_save';
    let finish!: () => void;
    mocks.saveCalendar.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    localStorage.setItem(key, JSON.stringify({ type: 'sakalender', zone: 3, crops: ['Tomat'], createdAt: new Date().toISOString() }));
    try {
      show();
      await waitFor(() => expect(mocks.saveCalendar).toHaveBeenCalledOnce());
      expect(mocks.saveCalendar.mock.calls[0][1]).toBe('gardener');
      expect(mocks.saveCalendar.mock.calls[0][0].saveForAccountId).toBeUndefined();
      cleanup(); mocks.account = 'other'; show();
      await screen.findByText('Din odling, Alex.');
      expect(mocks.saveCalendar).toHaveBeenCalledOnce();
      finish(); await Promise.resolve();
      expect(JSON.parse(localStorage.getItem(key)!).saveForAccountId).toBe('gardener');
    } finally { localStorage.removeItem(key); }
  });
  it('opens season reflections from the overview outside the autumn season', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-01-05T10:00:00Z'));
    try {
      mocks.garden.mockResolvedValue({ ...empty, beds: [{ id: 'box', name: 'Pallkragen' }] });
      mocks.diary.mockResolvedValue([{ id: 'note', kind: 'note', date: '2022-08-07', title: 'Skörd' }]);
      show();
      fireEvent.click(await screen.findByRole('button', { name: 'Säsongens lärdomar' }));
      expect(JSON.parse(screen.getByTestId('season-dialog').textContent!)).toMatchObject({ year: 2026, historyYears: [2022], accountId: 'gardener' });
    } finally { vi.useRealTimers(); }
  });
  it('opens the exact season and place only for a link from the active account', async () => {
    mocks.garden.mockResolvedValue({ ...empty, beds: [{ id: 'box', name: 'Pallkragen' }] });
    const seasonReflection = { bedId: 'box', year: 2022 };
    show({ sourceAccountId: 'other', seasonReflection });
    await screen.findByRole('button', { name: 'Säsongens lärdomar' });
    expect(screen.queryByTestId('season-dialog')).not.toBeInTheDocument();
    cleanup();
    show({ sourceAccountId: 'gardener', seasonReflection });
    const modal = await screen.findByTestId('season-dialog');
    expect(JSON.parse(modal.textContent!)).toMatchObject({ initialBedId: 'box', initialYear: 2022 });
  });
  it('opens the existing diary editor rather than just navigating to the diary', async () => {
    show(); await screen.findByText('Din odling, Alex.');
    fireEvent.click(screen.getByRole('link', { name: 'Skriv i dagboken' }));
    expect(await screen.findByTestId('destination')).toHaveTextContent('"openEditor":true');
  });
  it('does not present a failed garden read as a first-time user', async () => {
    mocks.garden.mockRejectedValue(new Error('offline'));
    show();
    expect(await screen.findByText('Odlingarna kunde inte hämtas')).toBeInTheDocument();
    expect(screen.queryByText('Det börjar med något litet.')).not.toBeInTheDocument();
    expect(screen.queryByText('En lugn stund.')).not.toBeInTheDocument();
  });
  it('keeps the cultivation identity when opening a home card', async () => {
    mocks.garden.mockResolvedValue({ ...empty, sowings: [{ id: 'tomato', variety: 'Sungold', status: 'sown', sow_date: '2026-09-20', plant_kind: 'edible' }] });
    show();
    const cultivations = await screen.findByRole('region', { name: 'Egna odlingar' });
    fireEvent.click(await within(cultivations).findByRole('link', { name: /Sungold/ }));
    expect(await screen.findByTestId('destination')).toHaveTextContent('"cultivationId":"sowing:tomato"');
  });
  it('lets a failed profile read recover before presenting advice', async () => {
    mocks.profile.mockRejectedValueOnce(new Error('offline'));
    show();
    expect(await screen.findByRole('heading', { name: 'Din odlingsprofil kunde inte hämtas' })).toBeVisible();
    expect(screen.queryByText(/Ungefärligt väder/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Försök igen' }));
    expect(await screen.findByText('Din odling, Alex.')).toBeVisible();
  });
  it('offers retry when a forecast succeeds without a temperature', async () => {
    show();
    expect(await screen.findByText('Väder saknas just nu')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Försök hämta vädret igen' })).toBeEnabled();
  });
  it('passes a dated suggestion from Gro to the current account’s reminder editor', async () => {
    const today = localDateKey();
    mocks.garden.mockResolvedValue({ ...empty, sowings: [
      { id: 'tomato', variety: 'Sungold', status: 'sown', sow_date: today, type: 'indoor' },
    ] });
    show();
    const plan = await screen.findByRole('region', { name: 'Gros plan för sju dagar' });
    expect(plan).toHaveTextContent('Zon saknas');
    expect(plan).toHaveTextContent('Aktuell lokal prognos saknas');
    fireEvent.click(within(plan).getByRole('link', { name: /Påminn mig om Känn på jorden vid Sungold/ }));
    const destination = await screen.findByTestId('destination');
    expect(JSON.parse(destination.textContent!)).toMatchObject({
      path: '/app/reminders',
      state: { sourceAccountId: 'gardener', groDraft: { title: 'Känn på jorden vid Sungold', date: today } },
    });
  });
  it('opens Gro with the question selected on the dashboard', async () => {
    show();
    fireEvent.click(await screen.findByRole('link', { name: 'Vad kan jag lära mig av min odlingsdagbok?' }));
    const destination = await screen.findByTestId('destination');
    expect(destination).toHaveTextContent('/app/gro');
    expect(destination).toHaveTextContent('Vad kan jag lära mig av min odlingsdagbok?');
  });
  it('gives plant-only gardeners a plant action instead of harvest prompts', async () => {
    mocks.profile.mockResolvedValue({ onboarding_completed: true, preferences: { garden_categories: ['krukvaxter'] } });
    show();
    expect(await screen.findByRole('link', { name: 'Ny växt' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Logga skörd' })).not.toBeInTheDocument();
  });
  it('keeps a hidden guide available and restores the preference for this account', async () => {
    try {
      show();
      fireEvent.click(await screen.findByRole('button', { name: 'Dölj guide' }));
      expect(screen.queryByRole('link', { name: /Anteckna vad som hänt/ })).not.toBeInTheDocument();
      cleanup();
      show();
      const toggle = await screen.findByRole('button', { name: 'Visa guide' });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      fireEvent.click(toggle);
      expect(screen.getByRole('link', { name: /Anteckna vad som hänt/ })).toHaveAttribute('href', '/app/timeline');
    } finally {
      localStorage.removeItem('garden-guide-hidden:gardener');
    }
  });

  it.each(['odling', 'anteckning'])('opens compactly for a returning grower with a saved %s unless they choose to show the guide', async source => {
    if (source === 'odling') {
      mocks.garden.mockResolvedValue({ ...empty, sowings: [{ id: 's1', variety: 'Sungold', status: 'sown', sow_date: '2025-06-10', plant_kind: 'edible' }] });
    } else {
      mocks.diary.mockResolvedValue([{ id: 'n1', kind: 'note', date: '2025-06-10', title: 'Fler blad' }]);
    }
    try {
      show();
      const toggle = await screen.findByRole('button', { name: 'Visa guide' });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      fireEvent.click(toggle);
      cleanup();
      show();
      expect(await screen.findByRole('button', { name: 'Dölj guide' })).toHaveAttribute('aria-expanded', 'true');
    } finally { localStorage.removeItem('garden-guide-hidden:gardener'); }
  });

  it('waits for diary history before deciding that an empty garden belongs to a new grower', async () => {
    let finishRead!: (events: unknown[]) => void;
    mocks.diary.mockReturnValue(new Promise(resolve => { finishRead = resolve; }));
    show();
    expect(await screen.findByText('Hämtar din odling…')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Dölj guide' })).not.toBeInTheDocument();
    finishRead([]);
    expect(await screen.findByRole('button', { name: 'Dölj guide' })).toBeVisible();
  });

  it('filters the entire diary by place before limiting the dashboard preview', async () => {
    const today = localDateKey();
    mocks.garden.mockResolvedValue({ ...empty, beds: [{ id: 'empty', name: 'Växthuset' }] });
    mocks.diary.mockResolvedValue([
      ...['a', 'b', 'c'].map(id => ({ id, date: today, title: 'Sådd ' + id, kind: 'sowing', place: 'Pallkragen', placeId: 'bed:first' })),
      { id: 'berry', date: '2025-06-10', title: 'Skördade jordgubbar', kind: 'harvest', place: 'Balkongen', placeId: 'bed:second', subjectId: 'sowing:berry' },
      { id: 'future', date: '2100-06-10', title: 'Framtida händelse', kind: 'sowing', place: 'Balkongen', placeId: 'bed:second' },
    ]);
    show();
    const filters = await screen.findByRole('group', { name: 'Filtrera dagboken efter odlingsplats' });
    expect(screen.queryByRole('link', { name: /Skördade jordgubbar/ })).not.toBeInTheDocument();
    fireEvent.click(within(filters).getByRole('button', { name: 'Växthuset' }));
    expect(screen.getByText('Inga dagboksinlägg från Växthuset ännu.')).toBeVisible();
    fireEvent.click(within(filters).getByRole('button', { name: 'Balkongen' }));
    expect(screen.queryByText('Framtida händelse')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: /Skördade jordgubbar/ }));
    const destination = await screen.findByTestId('destination');
    expect(destination).toHaveTextContent('"eventId":"berry"');
    expect(destination).toHaveTextContent('"subjectId":"sowing:berry"');
    expect(destination).toHaveTextContent('"sourceAccountId":"gardener"');
  });

  it('starts a diary note with the real task title and account', async () => {
    mocks.reminders.mockResolvedValue({ settings: { reminders: [{ id: 'water', date: localDateKey(), title: 'Se över basilikan', type: 'watering', done: false }] } });
    show();
    const shortcut = await screen.findByRole('link', { name: 'Du har en påminnelse idag' });
    expect(shortcut).toHaveAttribute('href', '#' + screen.getByRole('heading', { name: 'Dagens uppgifter' }).id);
    const taskLink = await screen.findByRole('link', { name: 'Anteckna i dagboken' });
    fireEvent.click(taskLink);
    const destination = await screen.findByTestId('destination');
    expect(destination).toHaveTextContent('"taskTitle":"Se över basilikan"');
    expect(destination).toHaveTextContent('"sourceAccountId":"gardener"');
    expect(destination).toHaveTextContent('"openEditor":true');
  });

});
