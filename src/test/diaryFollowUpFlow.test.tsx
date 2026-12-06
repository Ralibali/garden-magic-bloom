import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import Reminders from '@/pages/Reminders';
import Timeline from '@/pages/Timeline';
import GardenPulse from '@/components/GardenPulse';
import type { DiaryEvent } from '@/lib/diary';
import { buildGardenPulse } from '@/lib/gardenPulse';
import { addDaysToDateKey, localDateKey, type GardenReminder } from '@/lib/gardenToday';

const mocks = vi.hoisted(() => ({ settings: vi.fn(), change: vi.fn(), diary: vi.fn(), accountId: 'my-account' }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: mocks.accountId } }) }));
vi.mock('@/lib/api', () => ({ api: { getReminderSettingsForAccount: mocks.settings } }));
vi.mock('@/lib/seedPlans', () => ({ seedRpc: mocks.change }));
vi.mock('@/lib/analytics', () => ({ recordProductActivity: vi.fn() }));
vi.mock('@/lib/diaryApi', () => ({ getDiary: mocks.diary, getDiaryPhotoUrl: vi.fn(), saveDiaryNote: vi.fn(), deleteDiaryNote: vi.fn() }));
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }));

function SourceEvent() {
  const { state } = useLocation();
  return <h1>{state?.sourceAccountId} · {state?.eventId}</h1>;
}
function show(followUp?: { eventId: string; title: string }, sourceAccountId = 'my-account') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={[{ pathname: '/app/reminders', state: { followUp, sourceAccountId } }]}>
      <Routes>
        <Route path="/app/reminders" element={<Reminders />} />
        <Route path="/app/timeline" element={<SourceEvent />} />
      </Routes>
    </MemoryRouter>
  </QueryClientProvider>);
}

const event = { eventId: 'sowing-abc', title: 'Sungold' };
beforeEach(() => {
  mocks.accountId = 'my-account';
  mocks.settings.mockReset().mockResolvedValue({ settings: { reminders: [] } });
  mocks.change.mockReset();
});
afterEach(cleanup);

describe('follow up a diary event', () => {
  it('accepts a chosen date and reopens the original event from the saved reminder', async () => {
    mocks.change.mockImplementation(async (_name, { p_item }) => {
      mocks.settings.mockResolvedValue({ settings: { reminders: [p_item] } });
      return p_item;
    });
    show(event);
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByLabelText('Vad vill du göra?')).toHaveValue('Följ upp Sungold');
    fireEvent.click(dialog.getByRole('button', { name: 'Om tre dagar' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Spara påminnelse' }));
    expect(await screen.findByRole('link', { name: 'Visa i dagboken' })).toBeInTheDocument();
    expect(mocks.change).toHaveBeenCalledWith('change_garden_reminder', expect.objectContaining({
      p_item: expect.objectContaining({ title: 'Följ upp Sungold', date: addDaysToDateKey(localDateKey(), 3), type: 'other', source_action_id: 'diary-follow-up:sowing-abc' }),
    }), 'my-account');
    fireEvent.click(screen.getByRole('link', { name: 'Visa i dagboken' }));
    expect(await screen.findByRole('heading', { name: 'my-account · sowing-abc' })).toBeInTheDocument();
  });

  it.each([false, true])('completes the diary → reminder → overview → source route with account switch %s', async switchAccount => {
    const entry: DiaryEvent = {
      id: 'note-abc', sourceId: 'abc', kind: 'note', title: 'Anteckning från odlingen', body: 'Tomaterna blommar.',
      date: '2024-05-12', place: '', placeId: '', subject: '', href: '/app/timeline',
    };
    mocks.diary.mockImplementation(async () => mocks.accountId === 'my-account' ? [entry] : []);
    mocks.change.mockImplementation(async (_name, { p_item }) => {
      mocks.settings.mockResolvedValue({ settings: { reminders: [p_item] } });
      return p_item;
    });
    function Overview() {
      const { data } = useQuery({ queryKey: ['reminder-settings', mocks.accountId], queryFn: () => mocks.settings(mocks.accountId) });
      return <GardenPulse accountId={mocks.accountId} remindersData={data} climateZone={3} compact />;
    }
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(<QueryClientProvider client={client}><MemoryRouter initialEntries={['/app/timeline']}>
      <Link to="/app">Översikt</Link>
      <Routes>
        <Route path="/app" element={<Overview />} />
        <Route path="/app/timeline" element={<Timeline />} />
        <Route path="/app/reminders" element={<Reminders />} />
      </Routes>
    </MemoryRouter></QueryClientProvider>);

    fireEvent.click(await screen.findByRole('link', { name: 'Följ upp' }));
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByLabelText('Vad vill du göra?')).toHaveValue('Följ upp Tomaterna blommar.');
    fireEvent.click(dialog.getByRole('button', { name: 'I morgon' }));
    fireEvent.click(dialog.getByRole('button', { name: 'Spara påminnelse' }));
    await screen.findByRole('link', { name: 'Visa i dagboken' });

    fireEvent.click(screen.getByRole('link', { name: 'Översikt' }));
    const row = (await screen.findByRole('heading', { name: 'Följ upp Tomaterna blommar.' })).closest('article')!;
    if (switchAccount) mocks.accountId = 'different-account';
    fireEvent.click(within(row).getByRole('button', { name: 'Visa i dagboken' }));
    if (switchAccount) {
      expect(await screen.findByText(/länken hör till ett annat konto/)).toBeInTheDocument();
      expect(screen.queryByText(entry.body)).not.toBeInTheDocument();
    } else {
      const note = (await screen.findByText(entry.body)).closest('article');
      await waitFor(() => expect(note).toHaveFocus());
    }
  });

  it('retains user input on failure and retries with the same reminder id', async () => {
    mocks.change.mockRejectedValueOnce(new Error('Tillfälligt nätfel')).mockResolvedValueOnce({});
    show(event);
    const dialog = within(await screen.findByRole('dialog'));
    fireEvent.change(dialog.getByLabelText('Vad vill du göra?'), { target: { value: 'Mät höjden' } });
    const save = dialog.getByRole('button', { name: 'Spara påminnelse' });
    fireEvent.click(save);
    await waitFor(() => expect(mocks.change).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(save).toBeEnabled());
    expect(dialog.getByLabelText('Vad vill du göra?')).toHaveValue('Mät höjden');
    fireEvent.click(save);
    await waitFor(() => expect(mocks.change).toHaveBeenCalledTimes(2));
    expect(mocks.change.mock.calls[0][1].p_item.id).toBe(mocks.change.mock.calls[1][1].p_item.id);
  });

  it('ignores a follow-up left in history by another account', async () => {
    show(event, 'another-account');
    await screen.findByRole('heading', { name: 'Påminnelser' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByDisplayValue('Följ upp Sungold')).toBeNull();
  });

  it.each(['2026-12-04', '2026-12-06','2026-12-09'])('links the daily list to its source for a reminder dated %s', date => {
    const reminder: GardenReminder = { id: 'r', title: 'Titta till tomaterna', date, done: false, type: 'other', source_action_id: 'diary-follow-up:sowing-abc' };
    const pulse = buildGardenPulse({ reminders: [reminder], climateZone: 3, today: '2026-12-06' });
    expect([...pulse.late, ...pulse.today, ...pulse.week]).toEqual([expect.objectContaining({ actionPath: '/app/timeline', diaryEventId: event.eventId })]);
  });
});
