import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ save: vi.fn(), remind: vi.fn(), garden: vi.fn(), toast: vi.fn() }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'gardener' } }) }));
vi.mock('@/lib/analytics', () => ({ recordProductActivity: vi.fn() }));
vi.mock('@/hooks/use-toast', () => ({ toast: mocks.toast }));
vi.mock('@/lib/reminders', () => ({ addReminder: mocks.remind }));
vi.mock('@/lib/cultivationApi', () => ({ getCultivationData: mocks.garden }));
vi.mock('@/lib/diaryApi', () => ({ getDiary: vi.fn().mockResolvedValue([]), saveDiaryNote: mocks.save }));
vi.mock('@/lib/api', () => ({ api: { getProfile: vi.fn().mockResolvedValue({ climate_zone: 3, preferences: {} }) } }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { from: () => ({ select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }) }) } }));
vi.mock('@/hooks/usePushNotifications', () => ({ usePushNotifications: () => ({ supported: false }) }));
import WeekRound from '@/pages/WeekRound';

beforeEach(() => {
  vi.clearAllMocks();
  window.scrollTo = vi.fn() as never;
  mocks.remind.mockResolvedValue(true);
  mocks.garden.mockResolvedValue({ beds: [], plants: [], care: [], waterings: [], photos: [], harvests: [], pests: [], reminders: [],
    sowings: ['Tomat', 'Chili'].map(variety => ({ id: variety, user_id: 'gardener', variety, status: 'sown', sow_date: '2026-03-01', type: 'indoor', plant_kind: 'edible' })) });
});
afterEach(cleanup);
const show = () => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><WeekRound /></MemoryRouter></QueryClientProvider>);

it('sparar svaren i dagboken och påminner bara om det som behöver en koll', async () => {
  mocks.save.mockResolvedValue({ id: 'n' });
  show();
  fireEvent.click(within(await screen.findByRole('group', { name: 'Tomat' })).getByRole('button', { name: 'Mår bra' }));
  fireEvent.click(within(screen.getByRole('group', { name: 'Chili' })).getByRole('button', { name: 'Behöver en koll' }));
  fireEvent.click(screen.getByRole('button', { name: 'Spara rundan' }));
  expect(await screen.findByRole('heading', { name: 'Klart för den här veckan.' })).toBeVisible();
  expect(mocks.save.mock.calls[0][0].note).toMatch(/Mår bra: Tomat\nBehöver en koll: Chili/);
  expect(mocks.remind).toHaveBeenCalledOnce();
  expect(mocks.remind.mock.calls[0][0]).toMatchObject({ title: 'Titta till Chili igen', sowing_id: 'Chili' });
});

it('behåller svaren och samma id när sparandet misslyckas', async () => {
  mocks.save.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ id: 'n' });
  show();
  fireEvent.click(within(await screen.findByRole('group', { name: 'Tomat' })).getByRole('button', { name: 'Mår bra' }));
  fireEvent.click(screen.getByRole('button', { name: 'Spara rundan' }));
  await waitFor(() => expect(mocks.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Rundan kunde inte sparas' })));
  expect(mocks.remind).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Spara rundan' }));
  await screen.findByRole('heading', { name: 'Klart för den här veckan.' });
  expect(mocks.save.mock.calls[0][0].clientId).toBe(mocks.save.mock.calls[1][0].clientId);
});
