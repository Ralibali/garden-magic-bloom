import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import GroWeekPlan from '@/components/dashboard/GroWeekPlan';
import Reminders from '@/pages/Reminders';
import { localDateKey } from '@/lib/gardenToday';

const mocks = vi.hoisted(() => ({ settings: vi.fn(), change: vi.fn(), notify: vi.fn() }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'tester' } }) }));
vi.mock('@/lib/api', () => ({ api: { getReminderSettingsForAccount: mocks.settings } }));
vi.mock('@/lib/seedPlans', () => ({ seedRpc: mocks.change }));
vi.mock('@/hooks/use-toast', () => ({ toast: mocks.notify }));

const step = { title: 'Kontrollera tomaten', date: localDateKey(), reason: 'Se efter nya blad.' };
function show(accountId = 'tester', reminders: typeof step[] = []) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}>
    <MemoryRouter initialEntries={['/app']}><Routes>
      <Route path="/app" element={<GroWeekPlan accountId={accountId} reminders={reminders}
        plan={{ zone: 3, weatherNote: 'Prognos saknas.', steps: [step] }} />} />
      <Route path="/app/reminders" element={<Reminders />} />
    </Routes></MemoryRouter>
  </QueryClientProvider>);
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.settings.mockResolvedValue({ settings: {} });
  mocks.change.mockResolvedValue({});
});
afterEach(cleanup);

describe('Veckoplan till påminnelse', () => {
  it('opens the editable draft and writes only on explicit submit', async () => {
    show();
    fireEvent.click(screen.getByRole('link', { name: /Påminn mig/ }));
    const title = await screen.findByLabelText('Vad vill du göra?');
    expect(title).toHaveValue(step.title);
    expect(screen.getByLabelText('Datum')).toHaveValue(step.date);
    expect(mocks.change).not.toHaveBeenCalled();
    fireEvent.change(title, { target: { value: 'Titta på bladen' } });
    fireEvent.click(screen.getByRole('button', { name: 'Spara påminnelse' }));
    await waitFor(() => expect(mocks.change).toHaveBeenCalledWith('change_garden_reminder',
      expect.objectContaining({ p_action: 'add', p_item: expect.objectContaining({
        title: 'Titta på bladen', date: step.date, type: 'other',
      }) }), 'tester'));
    expect(mocks.change).toHaveBeenCalledTimes(1);
  });

  it('never opens a draft for another account', async () => {
    show('different');
    fireEvent.click(screen.getByRole('link', { name: /Påminn mig/ }));
    await screen.findByRole('heading', { name: 'Påminnelser' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(mocks.change).not.toHaveBeenCalled();
  });

  it('links to existing reminders instead of suggesting a duplicate', () => {
    show('tester', [step]);
    expect(screen.getByRole('link', { name: 'Visa påminnelser' })).toHaveAttribute('href', '/app/reminders');
    expect(screen.queryByRole('link', { name: /Påminn mig/ })).toBeNull();
  });

  it('rechecks the loaded list before saving a draft', async () => {
    mocks.settings.mockResolvedValue({ settings: { reminders: [{ ...step, id: 'existing', type: 'other' }] } });
    show();
    fireEvent.click(screen.getByRole('link', { name: /Påminn mig/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Spara påminnelse' }));
    expect(mocks.notify).toHaveBeenCalledWith({ title: 'Påminnelsen finns redan' });
    expect(mocks.change).not.toHaveBeenCalled();
  });
});
