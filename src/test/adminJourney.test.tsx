import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import Admin from '@/pages/Admin';

const mocks = vi.hoisted(() => ({ role: vi.fn(), read: vi.fn(), from: vi.fn() }));

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'admin-a' } }) }));
vi.mock('@/components/admin/PlatformOverview', () => ({ default: () => <p>Plattformsöversikt</p> }));
vi.mock('@/components/admin/BlogEditor', () => ({ default: () => null }));
vi.mock('@/components/admin/GlossaryManager', () => ({ default: () => null }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  rpc: (name: string) => name === 'has_role' ? mocks.role() : Promise.resolve({ data: [], error: null }),
  from: mocks.from,
} }));

function renderAdmin() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<MemoryRouter><QueryClientProvider client={client}><Admin /></QueryClientProvider></MemoryRouter>);
}

async function openTab(name: string) {
  fireEvent.mouseDown(await screen.findByRole('tab', { name }), { button: 0, ctrlKey: false });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.role.mockResolvedValue({ data: true, error: null });
  mocks.read.mockResolvedValue({ data: [], error: null });
  mocks.from.mockImplementation((table: string) => {
    const request = {
      select: () => request,
      order: () => request,
      limit: () => request,
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) => mocks.read(table).then(resolve, reject),
    };
    return request;
  });
});

afterEach(cleanup);

describe('admin journey read states', () => {
  it('distinguishes a failed role check from denied access and retries without loading private lists', async () => {
    mocks.role.mockResolvedValue({ data: null, error: new Error('Offline') });
    renderAdmin();
    expect(await screen.findByRole('alert')).toHaveTextContent('Behörigheten kunde inte kontrolleras');
    expect(screen.queryByText('Åtkomst nekad')).not.toBeInTheDocument();
    expect(mocks.from).not.toHaveBeenCalled();

    mocks.role.mockResolvedValue({ data: false, error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Försök igen' }));
    expect(await screen.findByText('Åtkomst nekad')).toBeInTheDocument();
    expect(mocks.role).toHaveBeenCalledTimes(2);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('preserves a user-list failure until retry succeeds and exposes supported, named actions', async () => {
    mocks.read.mockResolvedValue({ data: null, error: new Error('Offline') });
    renderAdmin();
    await openTab('Användare');
    expect(await screen.findByRole('alert')).toHaveTextContent('Användarna kunde inte hämtas');
    expect(screen.queryByText('Inga användare hittades.')).not.toBeInTheDocument();

    mocks.read.mockResolvedValue({ data: [{ id: 'profile-a', user_id: 'user-a', display_name: 'Lina', email: 'lina@example.com', subscription_status: 'free' }], error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Försök igen' }));
    expect(await screen.findByText('Lina')).toBeInTheDocument();
    const panel = screen.getByRole('tabpanel', { name: 'Användare' });
    expect(within(panel).getByText('Kontoägaren kan radera sitt konto i Inställningar.')).toBeInTheDocument();
    for (const button of within(panel).getAllByRole('button')) expect(button).toHaveAccessibleName();
    expect(within(panel).queryByRole('button', { name: /radera/i })).not.toBeInTheDocument();
  });

  it('shows an empty feedback state only after a successful read', async () => {
    mocks.read.mockResolvedValue({ data: null, error: new Error('Offline') });
    renderAdmin();
    await openTab('Feedback');
    expect(await screen.findByRole('alert')).toHaveTextContent('Feedback kunde inte hämtas');
    expect(screen.queryByText('Ingen feedback ännu.')).not.toBeInTheDocument();

    mocks.read.mockResolvedValue({ data: [], error: null });
    fireEvent.click(screen.getByRole('button', { name: 'Försök igen' }));
    await waitFor(() => expect(screen.getByText('Ingen feedback ännu.')).toBeInTheDocument());
  });
});
