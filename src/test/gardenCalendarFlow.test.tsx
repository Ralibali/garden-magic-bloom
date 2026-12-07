import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mocks = vi.hoisted(() => ({
  getProfile: vi.fn(),
  getSowings: vi.fn(),
  getHarvests: vi.fn(),
  getReminderSettings: vi.fn(),
  updateSowing: vi.fn(),
  createSowing: vi.fn(),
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
    updateSowing: mocks.updateSowing,
    createSowing: mocks.createSowing,
    getBeds: async () => [],
    updateProfile: mocks.updateProfile,
  },
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'gardener', is_premium: false } }) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => ({
  select: () => ({ order: async () => ({ data: [] }), not: async () => ({ data: [] }) }),
}) } }));
vi.mock('@/lib/analytics', () => ({ recordProductActivity: vi.fn() }));
vi.mock('@/lib/reminders', () => ({ addReminder: mocks.addReminder }));
vi.mock('@/lib/seedPlans', () => ({ seedRpc: mocks.seedRpc }));
vi.mock('@/lib/native', () => ({ isNativeApp: () => false }));
vi.mock('@/lib/gardenWeather', () => ({ getGardenForecast: mocks.getGardenForecast }));
vi.mock('@/lib/gardenToday', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/gardenToday')>()),
  localDateKey: () => '2026-05-12',
}));

import { buildSeasonPlan } from '@/lib/gardenCalendar';
import Sowings from '@/pages/Sowings';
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

function show(state?: Record<string, unknown>, search = '') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[{ pathname: '/app/calendar', state, search }]}>
        <Routes>
          <Route path="/app/calendar" element={<SowingCalendar />} />
          <Route path="/app/sowings" element={<Sowings />} />
        </Routes>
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

  it('öppnar såloggen med tomat och dagens datum när odlaren väljer att logga', async () => {
    show({ planCrops: ['Tomat'], zone: 5 });
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/enligt zon 5/)).toBeInTheDocument();
    mocks.getSowings.mockResolvedValue([]);
    mocks.createSowing.mockResolvedValue({ id: 'new-tomato' });
    const log = within(dialog).getByRole('button', { name: 'Logga sådd av tomat' });
    fireEvent.click(log);
    const form = await screen.findByRole('dialog');
    expect(within(form).getByDisplayValue('Tomat')).toBeInTheDocument();
    expect(mocks.createSowing).not.toHaveBeenCalled();
    fireEvent.click(within(form).getByRole('button', { name: 'Spara sådd' }));
    await waitFor(() => expect(mocks.createSowing).toHaveBeenCalledWith(
      expect.objectContaining({ variety: 'Tomat', sow_date: '2026-05-12', type: 'indoor' }),
    ));
    expect(mocks.addReminder).not.toHaveBeenCalled();
  });

  it('öppnar säsongsplaneraren med grödan och zonen från en såtidssida', async () => {
    show({ planCrops: ['Morot', 'Okänd gröda'], zone: 5 });
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: /Planera säsongen/ })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /^Morot$/ })).toHaveAttribute('aria-pressed', 'true');
    expect(within(dialog).getByText(/enligt zon 5/)).toBeInTheDocument();
  });
});
