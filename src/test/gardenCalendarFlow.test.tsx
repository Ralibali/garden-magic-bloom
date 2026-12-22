import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mocks = vi.hoisted(() => ({
  getProfile: vi.fn(),
  getSowings: vi.fn(),
  getHarvests: vi.fn(),
  getReminderSettings: vi.fn(),
  getSeasonSummaries: vi.fn(),
  updateSowing: vi.fn(),
  updateProfile: vi.fn(),
  addReminder: vi.fn(),
  seedRpc: vi.fn(),
  getGardenForecast: vi.fn(),
  toast: vi.fn(),
}));

vi.mock('@/hooks/use-toast', () => ({ toast: mocks.toast }));
vi.mock('@/hooks/useSeo', () => ({ Seo: () => null }));
vi.mock('@/lib/api', () => ({
  api: {
    getProfile: mocks.getProfile,
    getSowings: mocks.getSowings,
    getHarvests: mocks.getHarvests,
    getReminderSettings: mocks.getReminderSettings,
    getSeasonSummaries: mocks.getSeasonSummaries,
    updateSowing: mocks.updateSowing,
    updateProfile: mocks.updateProfile,
  },
}));
vi.mock('@/lib/reminders', () => ({ addReminder: mocks.addReminder }));
vi.mock('@/lib/seedPlans', () => ({ seedRpc: mocks.seedRpc }));
vi.mock('@/lib/native', () => ({ isNativeApp: () => false }));
vi.mock('@/lib/gardenWeather', () => ({ getGardenForecast: mocks.getGardenForecast }));
vi.mock('@/lib/gardenToday', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/gardenToday')>()),
  localDateKey: () => '2026-05-12',
}));

import { buildSeasonPlan } from '@/lib/gardenCalendar';
import SowingCalendar from '@/pages/SowingCalendar';

const tomato = {
  id: 'sow-1',
  variety: 'Tomat – Sungold',
  sow_date: '2026-03-23',
  type: 'indoor',
  status: 'indoor',
  plant_kind: 'edible',
  crop_key: 'tomat',
  bed_id: 'bed-1',
  transplant_date: null,
  beds: { name: 'Växthuset' },
};

function Location() {
  const { pathname, state } = useLocation();
  return <pre data-testid="location">{JSON.stringify({ pathname, state })}</pre>;
}

/** Bygger upp sidan, tar bort den och bygger upp den igen. Planeraren ska ändå stå öppen. */
function MountedTwice() {
  const [copy, setCopy] = useState(1);
  useEffect(() => {
    const timer = setTimeout(() => setCopy(2), 50);
    return () => clearTimeout(timer);
  }, []);
  return <><SowingCalendar key={copy} /><span data-testid="copy">{copy}</span></>;
}

function show(state?: Record<string, unknown>, search = '', { cachedLessons, twice }: { cachedLessons?: unknown[]; twice?: boolean } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  if (cachedLessons) client.setQueryData(['season-summaries'], cachedLessons);
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[{ pathname: '/app/calendar', state, search }]}>
        {twice ? <MountedTwice /> : <SowingCalendar />}
        <Location />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  mocks.getProfile.mockResolvedValue({ climate_zone: 3 });
  mocks.getSowings.mockResolvedValue([
    tomato,
    { ...tomato, id: 'old', variety: 'Tomat – Moneymaker', sow_date: '2025-05-13', status: 'done' },
  ]);
  mocks.getGardenForecast.mockResolvedValue({
    daily: { time: ['2026-05-12', '2026-05-13'], temperature_2m_min: [6, -1], temperature_2m_max: [15, 8], precipitation_sum: [0, 2], weather_code: [1, 61] },
  });
  mocks.getHarvests.mockResolvedValue([]);
  mocks.getSeasonSummaries.mockResolvedValue([]);
  mocks.getReminderSettings.mockResolvedValue({
    settings: { reminders: [{ id: 'rem-1', title: 'Beställ jord', type: 'other', date: '2026-05-05', done: false }] },
  });
  mocks.updateSowing.mockResolvedValue({});
  mocks.addReminder.mockResolvedValue(true);
  mocks.seedRpc.mockImplementation(async (name: string) => {
    if (name === 'calendar_feed_status') return [];
    if (name === 'create_calendar_feed_token') return 'b'.repeat(64);
    return {};
  });
});
afterEach(cleanup);

describe('Odlingskalender', () => {
  it('visar beräknad utplantering och sparar den med ett tryck', async () => {
    show();
    const day = await screen.findByRole('button', { name: /^måndag 18 maj – / });
    expect(within(day).getByText('Plantera ut Tomat – Sungold')).toBeInTheDocument();
    fireEvent.click(day);
    const panel = await screen.findByRole('dialog');
    expect(within(panel).getByText('Dags att plantera ut · beräknat')).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: 'Utplanterad idag' }));
    await waitFor(() => expect(mocks.updateSowing).toHaveBeenCalledWith('sow-1', { status: 'transplanted', transplant_date: '2026-05-12' }));
  });

  it('lägger till en egen uppgift på vald dag', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'onsdag 20 maj' }));
    const panel = await screen.findByRole('dialog');
    fireEvent.change(within(panel).getByLabelText('Ny uppgift den här dagen'), { target: { value: 'Gödsla tomaterna' } });
    fireEvent.click(within(panel).getByRole('button', { name: 'Lägg till uppgift' }));
    await waitFor(() => expect(mocks.addReminder).toHaveBeenCalledWith(expect.objectContaining({ title: 'Gödsla tomaterna', date: '2026-05-20', source: 'calendar' })));
  });

  it('bockar av en påminnelse direkt i kalendern', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: /^tisdag 5 maj – / }));
    const panel = await screen.findByRole('dialog');
    fireEvent.click(within(panel).getByRole('button', { name: 'Markera Beställ jord som klar' }));
    await waitFor(() => expect(mocks.seedRpc).toHaveBeenCalledWith('change_garden_reminder', expect.objectContaining({
      p_action: 'replace',
      p_item: expect.objectContaining({ id: 'rem-1', done: true }),
    })));
  });

  it('visar försenade uppgifter och veckans såguide i agendan', async () => {
    localStorage.setItem('odlingskalender:view', 'agenda');
    show();
    expect(await screen.findByText('1 uppgift är försenad')).toBeInTheDocument();
    expect(screen.getByText('Den här veckan')).toBeInTheDocument();
    expect(screen.getAllByText('Plantera ut Tomat – Sungold').length).toBeGreaterThan(0);
  });

  it('exporterar en .ics-fil', async () => {
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:ics');
    const revokeObjectURL = vi.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    show();
    await screen.findByRole('button', { name: /^måndag 18 maj – / });
    fireEvent.click(screen.getByRole('button', { name: /Till min kalender/ }));
    fireEvent.click(await screen.findByRole('button', { name: /\.ics/ }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Kalenderfil skapad 📅' })));
    const blob = createObjectURL.mock.calls[0][0];
    expect(blob.type).toBe('text/calendar;charset=utf-8');
    expect(click).toHaveBeenCalled();
    const text = await new Promise<string>((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.readAsText(blob); });
    expect(text).toContain('SUMMARY:Plantera ut Tomat – Sungold');
    click.mockRestore();
  });

  it('visar prognosens frostnatt och vädret i dagspanelen', async () => {
    show();
    const day = await screen.findByRole('button', { name: /^onsdag 13 maj – / });
    expect(await within(day).findByText('Frostnatt väntas · −1 °C')).toBeInTheDocument();
    fireEvent.click(day);
    const panel = await screen.findByRole('dialog');
    expect(within(panel).getByText(/Prognos −1° till 8°/)).toBeInTheDocument();
    expect(within(panel).getByText(/Vänta med att plantera ut frostkänsligt/)).toBeInTheDocument();
  });

  it('visar vad du gjorde samma vecka förra året', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: /^tisdag 12 maj/ }));
    const panel = await screen.findByRole('dialog');
    expect(within(panel).getByText('Samma vecka förra året')).toBeInTheDocument();
    expect(within(panel).getByText('Sådde Tomat – Moneymaker')).toBeInTheDocument();
  });

  it('flyttar en påminnelse genom att dra den till en annan dag', async () => {
    show();
    const from = await screen.findByRole('button', { name: /^tisdag 5 maj – / });
    const chip = within(from).getByTitle(/Beställ jord – dra till en annan dag/);
    const store: Record<string, string> = {};
    const dataTransfer = {
      setData: (type: string, value: string) => { store[type] = value; },
      getData: (type: string) => store[type] ?? '',
      get types() { return Object.keys(store); },
      effectAllowed: 'all',
    };
    fireEvent.dragStart(chip, { dataTransfer });
    const target = screen.getByRole('button', { name: 'torsdag 7 maj' });
    fireEvent.dragOver(target, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });
    await waitFor(() => expect(mocks.seedRpc).toHaveBeenCalledWith('change_garden_reminder', expect.objectContaining({
      p_action: 'replace',
      p_item: expect.objectContaining({ id: 'rem-1', date: '2026-05-07' }),
    })));
  });

  it('sparar såguidens gröda med vald zon även när profilsidan använder en annan zon', async () => {
    show(undefined, '?crop=Morot&zone=6');
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'Morot' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog).getByRole('button', { name: 'Tomat' })).toHaveAttribute('aria-pressed', 'false');
    expect(dialog).toHaveTextContent('enligt zon 6');
    const expected = buildSeasonPlan(['Morot'], 6, 2026, '2026-05-12');
    fireEvent.click(within(dialog).getByRole('button', { name: /Lägg in .* påminnelse/ }));
    await waitFor(() => expect(mocks.addReminder).toHaveBeenCalledTimes(expected.length));
    expected.forEach(item => expect(mocks.addReminder).toHaveBeenCalledWith(expect.objectContaining({ date: item.date, source_action_id: item.key })));
    expect(mocks.updateProfile).not.toHaveBeenCalled();
  });

  it('planerar säsongen och lägger bara in det som saknas', async () => {
    show();
    await screen.findByRole('button', { name: /^måndag 18 maj – / });
    fireEvent.click(screen.getByRole('button', { name: /Planera säsongen/ }));
    const dialog = await screen.findByRole('dialog');
    // Tomat är förvald eftersom den finns i sålogg. Bara skördestarten ligger kvar framför oss i maj.
    expect(within(dialog).getByRole('button', { name: /^Tomat$/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(dialog).getByRole('button', { name: /^Morot$/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lägg in 2 påminnelser' }));
    await waitFor(() => expect(mocks.addReminder).toHaveBeenCalledTimes(2));
    expect(mocks.addReminder).toHaveBeenCalledWith(expect.objectContaining({ title: 'Skördetid för tomat – kolla mognaden', date: '2026-08-03', source_action_id: 'season-plan:2026:Tomat:skorda' }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Säsongen är planerad 🌱' })));
  });

  it('keeps the active sowing window when continuing an explicit saved starter plan', async () => {
    show({ planCrops: ['Morot'], zone: 3, season: 2026, includeCurrentWindows: true });
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Direktså morot');
    fireEvent.click(within(dialog).getByRole('button', { name: /Lägg in .* påminnelse/ }));
    await waitFor(() => expect(mocks.addReminder).toHaveBeenCalledWith(expect.objectContaining({ title: 'Direktså morot', date: '2026-05-12', source_action_id: 'season-plan:2026:Morot:direktsa' })));
  });

  describe('säsongens lärdomar i planeraren', () => {
    const grown = (variety: string, bed_id: string, name: string) => ({ ...tomato, id: variety, variety, crop_key: null, sow_date: '2026-04-20', bed_id, beds: { name } });
    const greenhouse = { bed_id: 'bed-1', year: 2026, learnings: 'Vädra mitt på dagen', beds: { name: 'Växthuset' } };

    beforeEach(() => {
      mocks.getProfile.mockResolvedValue({ climate_zone: 3, user_id: 'gardener' });
      mocks.getSowings.mockResolvedValue([tomato, grown('Gurka', 'bed-1', 'Växthuset'), grown('Morot', 'bed-2', 'Pallkragen')]);
    });
    async function openPlanner(year = '2027', cachedLessons?: unknown[]) {
      show({ openPlanner: true }, '', { cachedLessons, twice: true });
      await waitFor(() => expect(screen.getByTestId('copy')).toHaveTextContent('2'));
      const dialog = await screen.findByRole('dialog');
      fireEvent.click(within(dialog).getByRole('button', { name: year }));
      return dialog;
    }
    const crop = (dialog: HTMLElement, name: string) => within(dialog).getByRole('button', { name: new RegExp(`^${name}$`) });

    it('väljer bort det som fått nej och skriver ny plats i påminnelsen', async () => {
      mocks.getSeasonSummaries.mockResolvedValue([
        { ...greenhouse, crop_choices: { Tomat: 'move', Gurka: 'no' } },
        { bed_id: 'bed-2', year: 2026, learnings: null, crop_choices: { Morot: 'yes' }, beds: { name: 'Pallkragen' } },
      ]);
      const dialog = await openPlanner();
      expect(await within(dialog).findByText('Gurka. Du svarade nej.', { exact: false })).toHaveTextContent('Inte valt: Gurka.');
      expect(crop(dialog, 'Gurka')).toHaveAttribute('aria-pressed', 'false');
      expect(crop(dialog, 'Tomat')).toHaveAttribute('aria-pressed', 'true');
      expect(crop(dialog, 'Morot')).toHaveAttribute('aria-pressed', 'true');
      expect(within(dialog).getByText('Tomat (Växthuset).', { exact: false })).toHaveTextContent('Inte på samma plats: Tomat (Växthuset).');
      expect(within(dialog).getByText('Vädra mitt på dagen', { exact: false })).toBeInTheDocument();
      expect(within(dialog).queryByText(/saknar svar/)).not.toBeInTheDocument();

      fireEvent.click(within(dialog).getByRole('button', { name: /Lägg in .* påminnelser/ }));
      const expected = buildSeasonPlan(['Tomat', 'Morot'], 3, 2027, '2026-05-12');
      await waitFor(() => expect(mocks.addReminder).toHaveBeenCalledTimes(expected.length));
      const saved = mocks.addReminder.mock.calls.map(([reminder]) => reminder);
      expect(saved.map((reminder) => reminder.source_action_id)).toEqual(expected.map((item) => item.key));
      expect(saved.map((reminder) => reminder.title)).toEqual(expect.arrayContaining(['Förodla tomat', 'Plantera ut tomat – välj annan plats än Växthuset', 'Direktså morot']));
    });

    it('låter användaren ändra sig, även när året byts fram och tillbaka', async () => {
      mocks.getSeasonSummaries.mockResolvedValue([{ ...greenhouse, crop_choices: { Tomat: 'yes', Gurka: 'no' } }]);
      const dialog = await openPlanner();
      await within(dialog).findByText(/Inte valt/);
      fireEvent.click(crop(dialog, 'Gurka'));
      fireEvent.click(crop(dialog, 'Morot'));
      expect(within(dialog).queryByText(/Inte valt/)).not.toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole('button', { name: '2026' }));
      fireEvent.click(within(dialog).getByRole('button', { name: '2027' }));
      expect(crop(dialog, 'Gurka')).toHaveAttribute('aria-pressed', 'true');
      expect(crop(dialog, 'Morot')).toHaveAttribute('aria-pressed', 'false');
    });

    it('väntar på lärdomarna innan planen kan sparas', async () => {
      let answer!: (rows: unknown[]) => void;
      mocks.getSeasonSummaries.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
      const dialog = await openPlanner();
      expect(within(dialog).getByRole('status')).toHaveTextContent('Hämtar dina lärdomar');
      expect(within(dialog).getByRole('button', { name: /Lägg in .* påminnelser/ })).toBeDisabled();
      answer([{ ...greenhouse, crop_choices: { Gurka: 'no' } }]);
      await waitFor(() => expect(crop(dialog, 'Gurka')).toHaveAttribute('aria-pressed', 'false'));
      expect(within(dialog).getByRole('button', { name: /Lägg in .* påminnelser/ })).toBeEnabled();
    });

    it('säger till när lärdomarna inte kunde hämtas, och kan försöka igen', async () => {
      mocks.getSeasonSummaries.mockRejectedValue(new Error('offline'));
      const dialog = await openPlanner();
      expect(await within(dialog).findByRole('alert')).toHaveTextContent('Dina lärdomar kunde inte hämtas');
      expect(crop(dialog, 'Gurka')).toHaveAttribute('aria-pressed', 'true');
      expect(within(dialog).getByRole('button', { name: /Lägg in .* påminnelser/ })).toBeEnabled();
      mocks.getSeasonSummaries.mockResolvedValue([{ ...greenhouse, crop_choices: { Gurka: 'no' } }]);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Försök igen' }));
      await waitFor(() => expect(crop(dialog, 'Gurka')).toHaveAttribute('aria-pressed', 'false'));
    });

    it('följer inte gamla svar när en ny hämtning misslyckas', async () => {
      mocks.getSeasonSummaries.mockRejectedValue(new Error('offline'));
      const dialog = await openPlanner('2027', [{ ...greenhouse, crop_choices: { Gurka: 'no' } }]);
      expect(await within(dialog).findByRole('alert')).toHaveTextContent('Därför är alla grödor du har sått valda.');
      expect(crop(dialog, 'Gurka')).toHaveAttribute('aria-pressed', 'true');
    });

    it('leder till platsen som saknar svar', async () => {
      const dialog = await openPlanner();
      expect(await within(dialog).findByText('3 grödor från 2026 saknar svar.')).toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Svara i Säsongens lärdomar' }));
      expect(JSON.parse(screen.getByTestId('location').textContent!)).toEqual({ pathname: '/app', state: { sourceAccountId: 'gardener', seasonReflection: { bedId: 'bed-1', year: 2026 } } });
    });

    it('glömmer vägen från lärdomarna när planeraren stängs, och går att öppna igen', async () => {
      const dialog = await openPlanner();
      fireEvent.click(within(dialog).getByRole('button', { name: 'Avbryt' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      expect(JSON.parse(screen.getByTestId('location').textContent!)).toEqual({ pathname: '/app/calendar', state: null });
      fireEvent.click(screen.getByRole('button', { name: 'Planera säsongen' }));
      expect(await screen.findByRole('dialog')).toBeInTheDocument();
    });

    it('rör inte grödor som redan är valda på en annan sida', async () => {
      mocks.getSeasonSummaries.mockResolvedValue([{ ...greenhouse, crop_choices: { Gurka: 'no' } }]);
      show({ planCrops: ['Gurka'], season: 2027 });
      const dialog = await screen.findByRole('dialog');
      expect(crop(dialog, 'Gurka')).toHaveAttribute('aria-pressed', 'true');
      expect(crop(dialog, 'Tomat')).toHaveAttribute('aria-pressed', 'false');
      expect(within(dialog).queryByRole('heading', { name: 'Dina lärdomar' })).not.toBeInTheDocument();
    });
  });

  it('skapar en hemlig prenumerationslänk och kan stänga av den', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://abc.supabase.co');
    show();
    await screen.findByRole('button', { name: /^måndag 18 maj – / });
    fireEvent.click(screen.getByRole('button', { name: /Till min kalender/ }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(await within(dialog).findByRole('button', { name: 'Skapa prenumerationslänk' }));
    const input = await within(dialog).findByLabelText('Din kalenderlänk');
    expect(input).toHaveValue(`https://abc.supabase.co/functions/v1/calendar-feed?token=${'b'.repeat(64)}`);
    expect(within(dialog).getByRole('link', { name: 'Apple / iPhone' }).getAttribute('href')).toMatch(/^webcal:\/\//);
    expect(within(dialog).getByRole('link', { name: 'Google' }).getAttribute('href')).toMatch(/^https:\/\/calendar\.google\.com\/calendar\/r\?cid=webcal/);
    expect(within(dialog).getByText(/visas bara nu/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Stäng av länken/ }));
    await waitFor(() => expect(mocks.seedRpc).toHaveBeenCalledWith('revoke_calendar_feed_token', {}));
    await waitFor(() => expect(within(dialog).queryByLabelText('Din kalenderlänk')).not.toBeInTheDocument());
    vi.unstubAllEnvs();
  });

  it('visar att en länk redan är aktiv utan att kunna visa den igen', async () => {
    mocks.seedRpc.mockImplementation(async (name: string) => (name === 'calendar_feed_status'
      ? [{ created_at: '2026-05-01T08:00:00Z', last_accessed_at: '2026-05-11T06:00:00Z' }]
      : {}));
    show();
    await screen.findByRole('button', { name: /^måndag 18 maj – / });
    fireEvent.click(screen.getByRole('button', { name: /Till min kalender/ }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/Din länk är aktiv sedan 1 maj/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Senast hämtad 11 maj/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Skapa ny länk' })).toBeInTheDocument();
  });

  it('öppnar säsongsplaneraren med grödan och zonen från en såtidssida', async () => {
    show({ planCrops: ['Morot', 'Okänd gröda'], zone: 5 });
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: /Planera säsongen/ })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /^Morot$/ })).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog).getByText(/enligt zon 5/)).toBeInTheDocument();
  });
});
