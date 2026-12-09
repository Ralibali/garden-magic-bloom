import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Settings from '@/pages/Settings';

const state = vi.hoisted(() => ({ profile: vi.fn(), save: vi.fn(), toast: vi.fn() }));
vi.mock('@/lib/api', () => ({ api: { getProfileForAccount: state.profile, saveProfileSettingsForAccount: state.save } }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'A', email: 'a@example.test' } }) }));
vi.mock('@/hooks/use-toast', () => ({ toast: state.toast }));
vi.mock('@/components/LinkedApps', () => ({ default: () => null }));
vi.mock('@/components/garden/GardenSharing', () => ({ default: () => null }));
vi.mock('@/components/NotificationsSettings', () => ({ default: () => null }));
vi.mock('@/components/DataImporter', () => ({ default: () => null }));
vi.mock('@/lib/native', () => ({ isNativeApp: () => false }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
function show() { return render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><MemoryRouter><Settings /></MemoryRouter></QueryClientProvider>); }
beforeEach(() => { vi.clearAllMocks(); state.save.mockResolvedValue({}); });

describe('settings waits for the actual profile', () => {
  it('never exposes a save with empty default preferences before the read finishes', () => {
    state.profile.mockReturnValue(new Promise(() => {}));
    show();
    expect(screen.getByRole('status')).toHaveTextContent('Hämtar din profil');
    expect(screen.queryByRole('button', { name: 'Spara inställningar' })).toBeNull();
    expect(state.save).not.toHaveBeenCalled();
  });
  it('retries a failed read and preserves the entered draft after a failed save', async () => {
    state.profile.mockRejectedValueOnce(new Error('private database details')).mockResolvedValue({ user_id: 'A', display_name: 'Alva', climate_zone: 4, preferences: { garden_categories: ['krukvaxter'] } });
    state.save.mockRejectedValueOnce(new Error('offline'));
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent('Inställningarna kunde inte hämtas');
    expect(screen.queryByLabelText('Namn')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Försök igen' }));
    const input = await screen.findByLabelText('Namn');
    fireEvent.change(input, { target: { value: 'Alva i växthuset' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Spara inställningar' })[0]);
    await waitFor(() => expect(state.save).toHaveBeenCalledWith({ display_name: 'Alva i växthuset', climate_zone: 4, garden_categories: ['krukvaxter'] }, 'A'));
    expect(input).toHaveValue('Alva i växthuset');
    expect(state.toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Inställningarna kunde inte sparas' }));
  });
});
