import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import SowingComparison from '@/components/SowingComparison';
import type { ComparisonHarvest, ComparisonSowing } from '@/lib/sowingComparison';

const mocks = vi.hoisted(() => ({
  auth: { loading: false, user: { id: 'a', subscription_status: 'premium' } as { id: string; subscription_status: string } | null },
  sowings: vi.fn(), harvests: vi.fn(),
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => mocks.auth }));
vi.mock('@/lib/api', () => ({ api: { getSowingsForAccount: mocks.sowings, getHarvestsForAccount: mocks.harvests } }));

const sowing = (id: string, patch: Partial<ComparisonSowing> = {}): ComparisonSowing => ({
  id, user_id: 'a', variety: 'Tomat', variety_name: 'Sungold', plant_kind: 'edible', sow_date: '2025-03-01', bed_id: 'bed', beds: { name: 'Växthuset' }, ...patch,
});
const harvest = (id: string, patch: Partial<ComparisonHarvest> = {}): ComparisonHarvest => ({
  id, user_id: 'a', sowing_id: 'one', harvest_date: '2025-07-01', weight_grams: 1250, ...patch,
});
const mount = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}><MemoryRouter>{children}</MemoryRouter></QueryClientProvider>;
  return { ...render(<SowingComparison />, { wrapper }), client };
};
const choose = async (column: 'Första såomgången' | 'Andra såomgången', id: string) => {
  fireEvent.change(await screen.findByRole('combobox', { name: column }), { target: { value: id } });
};
const row = (title: string) => screen.getByRole('rowheader', { name: new RegExp('^' + title) }).closest('tr')!;

beforeEach(() => {
  mocks.auth = { loading: false, user: { id: 'a', subscription_status: 'premium' } };
  mocks.sowings.mockReset().mockResolvedValue([sowing('one'), sowing('two', { bed_id: 'outside', beds: { name: 'Friland' } })]);
  mocks.harvests.mockReset().mockResolvedValue([harvest('h1'), harvest('h2', { weight_grams: 0 }), harvest('h3', { sowing_id: null, weight_grams: 9999 })]);
});
afterEach(cleanup);

describe('sowing comparison in Statistics', () => {
  it('starts without invented selections and shows the chosen batches with partial and missing evidence', async () => {
    mount();
    expect(await screen.findByRole('combobox', { name: 'Första såomgången' })).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'Andra såomgången' })).toHaveValue('');
    await choose('Första såomgången', 'one');
    await choose('Andra såomgången', 'two');
    const weights = within(row('Total känd registrerad vikt')).getAllByRole('cell');
    expect(weights[0]).toHaveTextContent('1,25 kg');
    expect(weights[0]).toHaveTextContent('Vikt för 1 av 2 registreringar · ofullständig vikt');
    expect(weights[1]).toHaveTextContent('Ingen skörd loggad');
    expect(weights[1]).not.toHaveTextContent('0 kg');
    expect(within(row('Registrerade skördetillfällen')).getAllByRole('cell')[0]).toHaveTextContent('2');
    expect(screen.getByRole('columnheader', { name: /Såomgång A/ })).toHaveTextContent('#one');
    expect(screen.getByRole('columnheader', { name: /Såomgång B/ })).toHaveTextContent('#two');
    expect(screen.getByText('Visar endast registrerade uppgifter.')).toBeInTheDocument();
    expect(mocks.sowings).toHaveBeenCalledWith('a');
    expect(mocks.harvests).toHaveBeenCalledWith('a');
  });

  it('swaps and clears the actual selected ids and blocks comparison of the same batch', async () => {
    mount();
    await choose('Första såomgången', 'one');
    await choose('Andra såomgången', 'two');
    fireEvent.click(screen.getByRole('button', { name: 'Byt plats' }));
    expect(screen.getByRole('combobox', { name: 'Första såomgången' })).toHaveValue('two');
    expect(screen.getByRole('combobox', { name: 'Andra såomgången' })).toHaveValue('one');
    await choose('Andra såomgången', 'two');
    expect(screen.getByRole('alert')).toHaveTextContent('Välj två olika sådder');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Rensa val' }));
    expect(screen.getByRole('combobox', { name: 'Första såomgången' })).toHaveValue('');
    expect(screen.getByRole('combobox', { name: 'Andra såomgången' })).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('makes date errors explicit rather than showing a plausible duration or zero', async () => {
    mocks.harvests.mockResolvedValue([
      harvest('early', { harvest_date: '2025-02-01' }),
      harvest('bad', { sowing_id: 'two', harvest_date: '2025-02-30', weight_grams: null }),
    ]);
    mount();
    await choose('Första såomgången', 'one');
    await choose('Andra såomgången', 'two');
    const first = within(row('Första registrerade skörd')).getAllByRole('cell');
    expect(first[0]).toHaveTextContent('Före sådatumet');
    expect(first[1]).toHaveTextContent('Kontrollera skördedatum');
    const days = within(row('Dagar till första skörd')).getAllByRole('cell');
    expect(days.every(cell => cell.textContent?.includes('Kräver giltiga datum'))).toBe(true);
    expect(screen.getByRole('note', { name: 'Datum att kontrollera' })).toHaveTextContent('Antal och känd vikt omfattar även dessa kopplade poster');
  });

  it('shows a real empty state and working link when there are fewer than two edible sowings', async () => {
    mocks.sowings.mockResolvedValue([sowing('one'), sowing('flower', { plant_kind: 'ornamental' })]);
    mount();
    expect(await screen.findByText(/minst två sådder av ätbara grödor/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Till mina sådder' })).toHaveAttribute('href', '/app/sowings');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('does not present a failed or incomplete fetch as an empty garden and allows retry', async () => {
    mocks.harvests.mockRejectedValueOnce(new Error('later page failed')).mockResolvedValue([]);
    mount();
    expect(await screen.findByRole('alert')).toHaveTextContent('Jämförelsen kunde inte hämtas');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText(/minst två sådder/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Försök igen' }));
    expect(await screen.findByRole('combobox', { name: 'Första såomgången' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps selection and cached comparison data isolated when the account changes', async () => {
    const view = mount();
    await choose('Första såomgången', 'one');
    await choose('Andra såomgången', 'two');
    let finish!: (value: ComparisonSowing[]) => void;
    mocks.sowings.mockImplementation(account => account === 'b' ? new Promise(resolve => { finish = resolve; }) : Promise.resolve([sowing('one'), sowing('two')]));
    mocks.harvests.mockResolvedValue([]);
    mocks.auth.user = { id: 'b', subscription_status: 'premium' };
    view.rerender(<SowingComparison />);
    expect(screen.getByRole('status')).toHaveTextContent('Hämtar sådder och skördar');
    expect(screen.queryByText(/Sungold/)).not.toBeInTheDocument();
    await act(async () => finish([sowing('b-one', { user_id: 'b', variety: 'Rädisa', variety_name: null }), sowing('b-two', { user_id: 'b', variety: 'Ärt', variety_name: null })]));
    const select = await screen.findByRole('combobox', { name: 'Första såomgången' });
    expect(select).toHaveValue('');
    expect(within(select).getAllByRole('option').map(option => option.textContent).join(' ')).not.toContain('Sungold');
    await choose('Första såomgången', 'b-one');
    mocks.auth.user = null;
    view.rerender(<SowingComparison />);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    await waitFor(() => expect(mocks.sowings).toHaveBeenCalledWith('b'));
  });

  it.each(['loading', 'free', 'signed-out'])('does not fetch or expose comparison records for %s access', mode => {
    if (mode === 'loading') mocks.auth.loading = true;
    else if (mode === 'free') mocks.auth.user!.subscription_status = 'free';
    else mocks.auth.user = null;
    mount();
    expect(mocks.sowings).not.toHaveBeenCalled();
    expect(mocks.harvests).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', { name: 'Jämför två såomgångar' })).not.toBeInTheDocument();
  });
});
