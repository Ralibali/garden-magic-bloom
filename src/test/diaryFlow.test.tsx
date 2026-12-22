import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { DiaryEvent } from '@/lib/diary';
const mocks = vi.hoisted(() => ({ accountId: 'gardener', getDiary: vi.fn(), saveDiaryNote: vi.fn(), deleteDiaryNote: vi.fn(), toast: vi.fn(), getSeasonSummaries: vi.fn(), upsertSeasonSummary: vi.fn() }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: mocks.accountId } }) }));
vi.mock('@/hooks/use-toast', () => ({ toast: mocks.toast }));
vi.mock('@/lib/diaryApi', () => ({ ...mocks, getDiaryPhotoUrl: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { getSeasonSummaries: mocks.getSeasonSummaries, upsertSeasonSummary: mocks.upsertSeasonSummary } }));
import Timeline from '@/pages/Timeline';
import SeasonWrapDialog from '@/components/SeasonWrapDialog';
const event: DiaryEvent = { id: 'sowing-1', sourceId: '1', date: '2026-05-01', kind: 'sowing', title: 'Sådde Tomat', body: 'Växthuset', place: 'Pallkragen', placeId: 'bed:1', subject: 'Tomat', href: '/app/sowings' };
function show(ui: React.ReactElement, state?: Record<string, unknown>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[{ pathname: "/app/timeline", state }]}>{ui}</MemoryRouter></QueryClientProvider>);
}
beforeEach(() => { sessionStorage.clear(); mocks.accountId = 'gardener'; vi.clearAllMocks(); mocks.getDiary.mockResolvedValue([event]); mocks.saveDiaryNote.mockResolvedValue({ id: 'saved' }); });
afterEach(cleanup);

describe('diary interactions', () => {
  it('opens the note editor directly from the home shortcut', async () => {
    show(<Timeline />, { openEditor: true });
    expect(await screen.findByLabelText('Vad hände i odlingen?')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Vad hände i odlingen?'), { target: { value: 'Första röda tomaten.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Spara i dagboken' }));
    await waitFor(() => expect(mocks.saveDiaryNote).toHaveBeenCalledWith(expect.objectContaining({ note: 'Första röda tomaten.' })));
  });

  it('starts a task note with an editable title and preserves an existing draft on the next shortcut', async () => {
    const page = show(<Timeline />, { openEditor: true, taskTitle: '  Vattna   tomaterna  ' });
    const text = await screen.findByLabelText('Vad hände i odlingen?');
    expect(text).toHaveValue('Vattna tomaterna\n');
    expect(sessionStorage.length).toBe(0);
    fireEvent.change(text, { target: { value: 'Jorden var fortfarande fuktig.' } });
    page.unmount();

    show(<Timeline />, { openEditor: true, taskTitle: 'Plantera om gurkan' });
    expect(await screen.findByLabelText('Vad hände i odlingen?')).toHaveValue('Jorden var fortfarande fuktig.');
    expect(mocks.saveDiaryNote).not.toHaveBeenCalled();
  });

  it('resumes a draft from the dashboard after leaving, only for the account that wrote it', async () => {
    const original = show(<Timeline />, { openEditor: true });
    const text = await screen.findByLabelText('Vad hände i odlingen?');
    fireEvent.change(text, { target: { value: 'Jorden var torr under ytan.' } });
    fireEvent.change(screen.getByLabelText('Datum'), { target: { value: '2024-04-19' } });
    original.unmount();

    mocks.accountId = 'other';
    const other = show(<Timeline />, { openEditor: true });
    expect(await screen.findByLabelText('Vad hände i odlingen?')).toHaveValue('');
    other.unmount();

    mocks.accountId = 'gardener';
    show(<Timeline />);
    fireEvent.click(await screen.findByRole('button', { name: 'Fortsätt med utkast' }));
    expect(await screen.findByLabelText('Vad hände i odlingen?')).toHaveValue('Jorden var torr under ytan.');
    expect(screen.getByLabelText('Datum')).toHaveValue('2024-04-19');
    fireEvent.click(screen.getByRole('button', { name: 'Fortsätt senare' }));
    fireEvent.click(screen.getByRole('button', { name: 'Fortsätt med utkast' }));
    expect(screen.getByLabelText('Vad hände i odlingen?')).toHaveValue('Jorden var torr under ytan.');
    expect(mocks.saveDiaryNote).not.toHaveBeenCalled();
  });

  it('removes an explicitly discarded draft', async () => {
    const page = show(<Timeline />, { openEditor: true });
    const text = await screen.findByLabelText('Vad hände i odlingen?');
    fireEvent.change(text, { target: { value: 'Tillfällig anteckning' } });
    fireEvent.keyDown(text, { key: 'Escape' });
    fireEvent.click(await screen.findByRole('button', { name: 'Kasta ändringar' }));
    page.unmount();
    show(<Timeline />, { openEditor: true });
    expect(await screen.findByLabelText('Vad hände i odlingen?')).toHaveValue('');
  });

  it('reveals the saved backdated note beyond the first page and clears its draft', async () => {
    const recent = Array.from({ length: 32 }, (_, i) => ({ ...event, id: `sowing-${i}` }));
    const saved = { ...event, kind: 'note', id: 'note-saved', sourceId: 'saved', date: '2024-03-14', body: 'Första bladparet.' };
    mocks.getDiary.mockResolvedValueOnce(recent).mockResolvedValue([...recent, saved]);
    const page = show(<Timeline />, { openEditor: true });
    fireEvent.change(await screen.findByLabelText('Vad hände i odlingen?'), { target: { value: saved.body } });
    fireEvent.change(screen.getByLabelText('Datum'), { target: { value: saved.date } });
    fireEvent.click(screen.getByRole('button', { name: 'Spara i dagboken' }));
    const article = (await screen.findByText(saved.body, { selector: 'article p' })).closest('article');
    await waitFor(() => expect(article).toHaveFocus());
    expect(mocks.saveDiaryNote).toHaveBeenCalledWith({ accountId: 'gardener', clientId: expect.any(String), date: saved.date, note: saved.body });
    page.unmount();
    show(<Timeline />, { openEditor: true });
    expect(await screen.findByLabelText('Vad hände i odlingen?')).toHaveValue('');
  });

  it.each([
    { entry: event, expected: 'Tomat' },
    { entry: { ...event, id: 'note-1', kind: 'note', subject: '', body: '\nTomaterna behöver tjuvas.\nFölj upp framåt kvällen.' }, expected: 'Tomaterna behöver tjuvas.' },
  ])('opens an account-bound follow-up for $entry.id', async ({ entry, expected }) => {
    mocks.getDiary.mockResolvedValue([entry]);
    function ReminderState() {
      const { state } = useLocation();
      return <output>{state?.sourceAccountId} · {state?.followUp?.eventId} · {state?.followUp?.title}</output>;
    }
    show(<Routes><Route path="/app/timeline" element={<Timeline />} /><Route path="/app/reminders" element={<ReminderState />} /></Routes>);
    fireEvent.click(await screen.findByRole('link', { name: 'Följ upp' }));
    expect(await screen.findByText(`gardener · ${entry.id} · ${expected}`)).toBeInTheDocument();
  });

  it('shows the remaining history when an old reminder points to a deleted entry', async () => {
    show(<Timeline />, { eventId: 'note-deleted', subjectId: 'plant:deleted' });
    expect(await screen.findByText(/Händelsen finns inte längre/)).toBeInTheDocument();
    expect(screen.getByText('Sådde Tomat')).toBeInTheDocument();
  });

  it('does not apply an entry link from a different signed-in account', async () => {
    show(<Timeline />, { eventId: event.id, sourceAccountId: 'previous-account' });
    expect(await screen.findByText(/länken hör till ett annat konto/)).toBeInTheDocument();
    expect((await screen.findByText('Sådde Tomat')).closest('article')).not.toHaveFocus();
  });

  it('reuses the original draft id after a lost save confirmation and a page reload', async () => {
    mocks.saveDiaryNote.mockRejectedValueOnce(new Error('Förlorat svar')).mockResolvedValueOnce({ id: 'saved' });
    const first = show(<Timeline />, { openEditor: true, taskTitle: 'Täck jorden' });
    fireEvent.click(await screen.findByRole('button', { name: 'Spara i dagboken' }));
    await screen.findByText(/Anteckningen kunde inte sparas/);
    first.unmount();
    show(<Timeline />, { openEditor: true });
    expect(await screen.findByLabelText('Vad hände i odlingen?')).toHaveValue('Täck jorden\n');
    fireEvent.click(screen.getByRole('button', { name: 'Spara i dagboken' }));
    await waitFor(() => expect(mocks.saveDiaryNote).toHaveBeenCalledTimes(2));
    const [original, retried] = mocks.saveDiaryNote.mock.calls;
    expect(original[0].clientId).toMatch(/^[a-f0-9-]{36}$/);
    expect(retried[0].clientId).toBe(original[0].clientId);
  });

  it('keeps filters available when a selected type is empty', async () => {
    show(<Timeline />);
    await screen.findByText('Sådde Tomat');
    fireEvent.click(screen.getByRole('button', { name: 'Skörd' }));
    expect(await screen.findByText('Inga ögonblick matchar')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Allt' }));
    expect(screen.getByText('Sådde Tomat')).toBeInTheDocument();
  });
  it('shows a fetch error instead of an empty garden and can retry', async () => {
    mocks.getDiary.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([event]);
    show(<Timeline />);
    expect(await screen.findByText('Dagboken kunde inte hämtas')).toBeInTheDocument();
    expect(screen.queryByText('Här börjar din odlingshistoria')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Försök igen' }));
    expect(await screen.findByText('Sådde Tomat')).toBeInTheDocument();
  });
  it('preserves a draft after a failed save and only announces success after retry', async () => {
    mocks.saveDiaryNote.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ id: 'saved' });
    show(<Timeline />);
    fireEvent.click(screen.getByRole('button', { name: 'Skriv i dagboken' }));
    fireEvent.change(screen.getByLabelText('Vad hände i odlingen?'), { target: { value: 'Tomaterna blommar!\nSpara detta.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Spara i dagboken' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Anteckningen kunde inte sparas');
    expect(screen.getByLabelText('Vad hände i odlingen?')).toHaveValue('Tomaterna blommar!\nSpara detta.');
    expect(mocks.toast).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Spara i dagboken' }));
    await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Sparat i din dagbok' })));
    expect(screen.queryByLabelText('Vad hände i odlingen?')).not.toBeInTheDocument();
  });
});

describe('season learnings', () => {
  const beds = [{ id: 'bed', name: 'Pallkragen' }, { id: 'green', name: 'Växthuset' }];
  const current = { id: 'a', bed_id: 'bed', year: 2026, went_well: 'Tomaterna', grow_again: 'partly', learnings: 'Vattna tidigt' };
  const old = { id: 'b', bed_id: 'bed', year: 2021, went_well: 'Ärterna', grow_again: null, learnings: 'Mer stöd' };

  const sowing = (id: string, variety: string, sow_date: string, bed_id: string | null) => ({ id, variety, sow_date, bed_id });
  const sowings = [sowing('s1', 'Tomat – Sungold', '2026-03-14', 'green'), sowing('s2', 'Gurka', '2026-04-20', 'green'), sowing('s3', 'Morot', '2026-05-02', 'bed'), sowing('s4', 'Dill', '2026-05-02', null)];
  const harvests = [{ variety: 'Tomat', harvest_date: '2026-08-01', weight_grams: 3200, bed_id: 'green', sowing_id: 's1' }];
  const answersFor = (crop: string) => within(screen.getByRole('group', { name: crop }));

  function open(onClose = vi.fn(), logs: Pick<React.ComponentProps<typeof SeasonWrapDialog>, 'sowings' | 'harvests'> = { sowings: [], harvests: [] }) {
    show(<Routes><Route path="/app/timeline" element={<SeasonWrapDialog accountId="gardener" onClose={onClose} beds={beds} {...logs} year={2026} historyYears={[2023, 2026]} />} /><Route path="*" element={<Destination />} /></Routes>);
    return onClose;
  }
  function Destination() { const location = useLocation(); return <pre data-testid="intent">{JSON.stringify({ path: location.pathname, state: location.state })}</pre>; }

  it('asks about each crop grown on the place, next to what was logged, and leads on to the planner', async () => {
    mocks.getSeasonSummaries.mockResolvedValue([]);
    mocks.upsertSeasonSummary.mockResolvedValue({ bed_id: 'green', year: 2026 });
    const close = open(vi.fn(), { sowings, harvests });
    // Öppnar på den första platsen där något har odlats.
    expect(await screen.findByLabelText('Odlingsplats')).toHaveValue('bed');
    expect(screen.getByRole('group', { name: 'Morot' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Odlingsplats'), { target: { value: 'green' } });
    expect(screen.queryByRole('group', { name: 'Morot' })).not.toBeInTheDocument();
    expect(screen.getByText('Sungold · sådd 14 mars · 3,20 kg skördat')).toBeInTheDocument();
    expect(screen.getByText('sådd 20 april · ingen skörd loggad')).toBeInTheDocument();
    expect(screen.getByText('Dill saknar plats 2026 och finns därför inte med här. Välj plats i loggen.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Odla samma saker här nästa år?')).not.toBeInTheDocument();
    fireEvent.click(answersFor('Tomat').getByRole('button', { name: 'Ja, på annan plats' }));
    fireEvent.click(answersFor('Gurka').getByRole('button', { name: 'Ja' }));
    fireEvent.click(answersFor('Gurka').getByRole('button', { name: 'Nej' }));
    expect(answersFor('Gurka').getByRole('button', { name: 'Ja' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Spara lärdomarna' }));
    await waitFor(() => expect(mocks.upsertSeasonSummary).toHaveBeenCalledWith({ bed_id: 'green', year: 2026, crop_choices: { Tomat: 'move', Gurka: 'no' } }, 'gardener'));
    await waitFor(() => expect(close).toHaveBeenCalledOnce());
    const { action } = mocks.toast.mock.calls[0][0];
    act(() => action.props.onClick());
    expect(JSON.parse(screen.getByTestId('intent').textContent!)).toEqual({ path: '/app/calendar', state: { openPlanner: true } });
  });

  it('takes back a saved answer and leaves nothing to save when the answer is restored', async () => {
    mocks.getSeasonSummaries.mockResolvedValue([{ ...current, bed_id: 'green', crop_choices: { Tomat: 'yes' } }]);
    mocks.upsertSeasonSummary.mockResolvedValue({ bed_id: 'green', year: 2026 });
    open(vi.fn(), { sowings: sowings.slice(0, 2), harvests });
    const yes = (await screen.findByRole('group', { name: 'Tomat' })).querySelector('button')!;
    const save = screen.getByRole('button', { name: 'Spara lärdomarna' });
    await waitFor(() => expect(yes).toBeEnabled());
    expect(yes).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(yes);
    expect(save).toBeEnabled();
    fireEvent.click(yes);
    expect(save).toBeDisabled();
    fireEvent.click(yes);
    fireEvent.click(save);
    await waitFor(() => expect(mocks.upsertSeasonSummary).toHaveBeenCalledWith({ bed_id: 'green', year: 2026, crop_choices: null }, 'gardener'));
  });

  it('lets a saved answer be changed after its sowing is gone from the log', async () => {
    mocks.getSeasonSummaries.mockResolvedValue([{ ...current, bed_id: 'green', crop_choices: { Chili: 'yes' } }]);
    mocks.upsertSeasonSummary.mockResolvedValue({ bed_id: 'green', year: 2026 });
    open(vi.fn(), { sowings, harvests });
    fireEvent.change(await screen.findByLabelText('Odlingsplats'), { target: { value: 'green' } });
    expect(screen.getByText('finns inte kvar i loggen')).toBeInTheDocument();
    fireEvent.click(answersFor('Chili').getByRole('button', { name: 'Nej' }));
    fireEvent.click(screen.getByRole('button', { name: 'Spara lärdomarna' }));
    await waitFor(() => expect(mocks.upsertSeasonSummary).toHaveBeenCalledWith({ bed_id: 'green', year: 2026, crop_choices: { Chili: 'no' } }, 'gardener'));
  });

  it('still shows an answer given for the whole place, so it can be changed', async () => {
    mocks.getSeasonSummaries.mockResolvedValue([{ ...current, bed_id: 'green' }]);
    open(vi.fn(), { sowings, harvests });
    fireEvent.change(await screen.findByLabelText('Odlingsplats'), { target: { value: 'green' } });
    expect(screen.getByRole('group', { name: 'Tomat' })).toBeInTheDocument();
    expect(screen.getByLabelText('Odla samma saker här nästa år?')).toHaveValue('partly');
  });

  it('shows historical seasons from both activity and saved reflections and patches only the chosen field', async () => {
    mocks.getSeasonSummaries.mockResolvedValue([old, current]);
    mocks.upsertSeasonSummary.mockResolvedValue({ ...old, learnings: 'Bygg en spaljé' });
    open();
    const year = await screen.findByLabelText('Säsong');
    expect(screen.getByLabelText('Vad gick bra?')).toHaveValue('Tomaterna');
    expect(Array.from((year as HTMLSelectElement).options, option => option.value)).toEqual(['2026', '2023', '2021']);
    fireEvent.change(year, { target: { value: '2021' } });
    expect(screen.getByLabelText('Vad gick bra?')).toHaveValue('Ärterna');
    fireEvent.change(screen.getByLabelText('Viktigaste lärdomen'), { target: { value: 'Bygg en spaljé' } });
    fireEvent.click(screen.getByRole('button', { name: 'Spara lärdomarna' }));
    await waitFor(() => expect(mocks.upsertSeasonSummary).toHaveBeenCalledWith({ bed_id: 'bed', year: 2021, learnings: 'Bygg en spaljé' }, 'gardener'));
  });

  it('keeps drafts apart by bed and year and only retries remaining edits after a partial save', async () => {
    const rows = [current, old];
    mocks.getSeasonSummaries.mockImplementation(async () => [...rows]);
    mocks.upsertSeasonSummary.mockImplementation(async patch => {
      if (patch.bed_id === 'green') throw new Error('offline');
      rows[1] = { ...old, ...patch };
      return rows[1];
    });
    const close = open();
    const year = await screen.findByLabelText('Säsong');
    const place = screen.getByLabelText('Odlingsplats');
    fireEvent.change(year, { target: { value: '2021' } });
    fireEvent.change(screen.getByLabelText('Vad fungerade inte?'), { target: { value: 'Sniglar' } });
    fireEvent.change(year, { target: { value: '2023' } });
    fireEvent.change(place, { target: { value: 'green' } });
    fireEvent.change(screen.getByLabelText('Viktigaste lärdomen'), { target: { value: 'Vädra vid lunch' } });
    fireEvent.change(year, { target: { value: '2021' } });
    expect(screen.getByLabelText('Viktigaste lärdomen')).toHaveValue('');
    fireEvent.change(place, { target: { value: 'bed' } });
    expect(screen.getByLabelText('Vad fungerade inte?')).toHaveValue('Sniglar');
    fireEvent.click(screen.getByRole('button', { name: 'Spara lärdomarna' }));
    await screen.findByText(/Alla ändringar kunde inte sparas/);
    expect(close).not.toHaveBeenCalled();
    const save = screen.getByRole('button', { name: 'Spara lärdomarna' });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.change(year, { target: { value: '2023' } });
    fireEvent.change(place, { target: { value: 'green' } });
    expect(screen.getByLabelText('Viktigaste lärdomen')).toHaveValue('Vädra vid lunch');
    mocks.upsertSeasonSummary.mockResolvedValueOnce({ bed_id: 'green', year: 2023, learnings: 'Vädra vid lunch' });
    fireEvent.click(save);
    await waitFor(() => expect(close).toHaveBeenCalledOnce());
    expect(mocks.upsertSeasonSummary.mock.calls.map(([patch]) => [patch.bed_id, patch.year])).toEqual([['bed', 2021], ['green', 2023], ['green', 2023]]);
  });

  it('retries an unreadable history before editing and allows clearing an earlier choice', async () => {
    mocks.getSeasonSummaries.mockRejectedValueOnce(new Error('offline')).mockResolvedValue([current]);
    mocks.upsertSeasonSummary.mockResolvedValue({ ...current, grow_again: null });
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('Vi kunde inte hämta');
    expect(screen.queryByLabelText('Viktigaste lärdomen')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Försök igen' }));
    const again = await screen.findByLabelText('Odla samma saker här nästa år?');
    fireEvent.change(again, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Spara lärdomarna' }));
    await waitFor(() => expect(mocks.upsertSeasonSummary).toHaveBeenCalledWith({ bed_id: 'bed', year: 2026, grow_again: null }, 'gardener'));
  });

  it('opens a saved reflection directly from its diary card', async () => {
    mocks.getDiary.mockResolvedValue([{ ...event, id: 'season-1', date: '2021-12-31', kind: 'season', placeId: 'bed:green', href: '/app', title: 'Lärdomar från 2021' }]);
    function Destination() { return <pre data-testid="intent">{JSON.stringify(useLocation().state)}</pre>; }
    show(<Routes><Route path="/app/timeline" element={<Timeline />} /><Route path="/app" element={<Destination />} /></Routes>);
    fireEvent.click(await screen.findByRole('link', { name: 'Öppna lärdomen' }));
    expect(JSON.parse(screen.getByTestId('intent').textContent!)).toEqual({ sourceAccountId: 'gardener', seasonReflection: { bedId: 'green', year: 2021 } });
  });
});
