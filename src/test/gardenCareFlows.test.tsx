import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HelmetProvider } from 'react-helmet-async';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { CarePass } from '@/lib/gardenCare';
import GardenCarePass from '@/pages/GardenCarePass';
import GardenCareManager from '@/components/garden/GardenCareManager';

const api = vi.hoisted(() => ({ read: vi.fn(), complete: vi.fn(), list: vi.fn(), create: vi.fn(), revoke: vi.fn() }));
vi.mock('@/lib/gardenCare', async importOriginal => ({ ...await importOriginal<typeof import('@/lib/gardenCare')>(), gardenCareEnabled: true }));
vi.mock('@/lib/gardenCareApi', () => ({ readGardenCarePass: api.read, completeGardenCareTask: api.complete, listGardenCarePasses: api.list, createGardenCarePass: api.create, revokeGardenCarePass: api.revoke }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'owner' } }) }));
const token = 'b'.repeat(64);
const active: CarePass = { status: 'active', title: 'Växthuset', today: '2026-12-14', starts_on: '2026-12-14', ends_on: '2026-12-20', instructions: 'Kannan finns vid dörren.', contact: '', tasks: [{ id: 'task-1', bed_name: 'Tomater', timing: 'morning', instruction: 'Kontrollera jorden först.', completion: null }] };
const clients: QueryClient[] = [];
function show(component: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  clients.push(client);
  return render(<HelmetProvider><QueryClientProvider client={client}>{component}</QueryClientProvider></HelmetProvider>);
}
beforeEach(() => {
  vi.clearAllMocks(); sessionStorage.clear(); window.history.replaceState({}, '', `/auth/garden-care#pass=${token}`);
  api.read.mockResolvedValue(active); api.list.mockResolvedValue([]);
});
afterEach(() => { cleanup(); clients.splice(0).forEach(client => client.clear()); });

it('opens without an account, clears the fragment and shows a saved receipt only after the server returns it', async () => {
  const receipt = { outcome: 'checked', note: 'Fortfarande fuktig.', completed_at: '2026-12-14T08:00:00Z' };
  api.complete.mockImplementation(async () => { api.read.mockResolvedValue({ ...active, tasks: [{ ...active.tasks[0], completion: receipt }] }); return receipt; });
  show(<GardenCarePass />);
  expect(await screen.findByRole('heading', { name: 'Växthuset' })).toBeVisible();
  expect(window.location.hash).toBe('');
  expect(screen.getByRole('button', { name: 'Kvittera uppgiften' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Resultat för Tomater'), { target: { value: 'checked' } });
  fireEvent.change(screen.getByLabelText('Anteckning för Tomater (valfri)'), { target: { value: 'Fortfarande fuktig.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Kvittera uppgiften' }));
  await waitFor(() => expect(api.complete).toHaveBeenCalledWith(token, 'task-1', active.today, 'checked', 'Fortfarande fuktig.'));
  expect(await screen.findByText('Klart: Behövde inte vatten')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Kvittera uppgiften' })).not.toBeInTheDocument();
});
it('requires a problem description and preserves it when saving fails', async () => {
  api.complete.mockRejectedValue(new Error('offline'));
  show(<GardenCarePass />);
  await screen.findByRole('heading', { name: 'Tomater' });
  fireEvent.change(screen.getByLabelText('Resultat för Tomater'), { target: { value: 'problem' } });
  expect(screen.getByRole('button', { name: 'Kvittera uppgiften' })).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Anteckning för Tomater (obligatorisk)'), { target: { value: 'Slangen läcker.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Kvittera uppgiften' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('kunde inte sparas');
  expect(screen.getByLabelText('Anteckning för Tomater (obligatorisk)')).toHaveValue('Slangen läcker.');
  expect(screen.queryByText(/^Klart:/)).not.toBeInTheDocument();
});
it('removes caretaker controls when the refreshed pass has been revoked', async () => {
  show(<GardenCarePass />);
  await screen.findByRole('heading', { name: 'Tomater' });
  api.read.mockResolvedValue(null);
  fireEvent.click(screen.getByRole('button', { name: 'Hämta dagens status' }));
  expect(await screen.findByRole('heading', { name: 'Passet kan inte öppnas' })).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Kvittera uppgiften' })).not.toBeInTheDocument();
});
it('only offers the owner’s beds and requires explicit confirmation to revoke a pass', async () => {
  api.list.mockResolvedValue([{ id: 'pass-1', title: 'Sommarpass', starts_on: '2026-01-01', ends_on: '2099-12-31', task_count: 1, revoked_at: null, recent_rounds: [] }]);
  api.revoke.mockResolvedValue(undefined);
  show(<GardenCareManager beds={[{ id: 'own', name: 'Egen bädd', user_id: 'owner' }, { id: 'shared', name: 'Någon annans bädd', user_id: 'other' }]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Nytt vattningspass' }));
  fireEvent.click(screen.getByRole('button', { name: 'Lägg till uppgift' }));
  expect(screen.getByRole('option', { name: 'Egen bädd' })).toBeInTheDocument();
  expect(screen.queryByRole('option', { name: 'Någon annans bädd' })).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole('button', { name: 'Återkalla pass' }));
  expect(api.revoke).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Ja, återkalla' }));
  await waitFor(() => expect(api.revoke).toHaveBeenCalledWith('pass-1'));
});
