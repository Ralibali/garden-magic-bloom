import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OnboardingFlow from '@/components/OnboardingFlow';

const state = vi.hoisted(() => ({ profile: vi.fn(), update: vi.fn(), complete: vi.fn() }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'A' } }) }));
vi.mock('@/lib/api', () => ({ api: { getProfileForAccount: state.profile, updateProfileForAccount: state.update } }));
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('@/lib/plausible', () => ({ plausibleEvent: vi.fn() }));
beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); state.profile.mockResolvedValue({ user_id: 'A', preferences: {} }); state.update.mockResolvedValue({}); });

describe('onboarding follows the chosen kind of garden', () => {
  it('keeps the public plan’s methods, plant groups and experience', async () => {
    localStorage.setItem('odlingsdagboken_latest_public_plan', JSON.stringify({ type: 'odlingsplan', zone: 3, methods: ['Pallkrage', 'Växthus'], cropTypes: ['Örter', 'Bär'], level: 'Nybörjare', recommendedCrops: ['Basilika', 'Jordgubbar'] }));
    render(<OnboardingFlow onComplete={state.complete} />);
    expect(screen.getByRole('heading', { name: 'Spara planen i din odlingsdagbok' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Jag är ganska ny/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Spara och öppna min dagbok' }));
    await waitFor(() => expect(state.update).toHaveBeenCalledWith(expect.objectContaining({ preferences: expect.objectContaining({ garden_categories: ['kokstradgard', 'bar_frukt'], growing_methods: ['Pallkrage', 'Växthus'], preferred_crops: ['Basilika', 'Jordgubbar'], experience_level: 'beginner' }) }), 'A'));
  });

  it('does not require outdoor sowing or a climate zone for an indoor-only gardener', async () => {
    render(<OnboardingFlow onComplete={state.complete} />);
    fireEvent.click(screen.getByRole('button', { name: 'Anpassa min dagbok' }));
    fireEvent.click(await screen.findByRole('button', { name: /Köksträdgård/ }));
    fireEvent.click(screen.getByRole('button', { name: /Krukväxter & inomhus/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Nästa' }));
    expect(await screen.findByRole('heading', { name: 'Hur mycket guidning passar dig?' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Vilken odlingszon ligger närmast?' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Öppna min Odlingsdagbok' }));
    await waitFor(() => expect(state.update).toHaveBeenCalledWith(expect.objectContaining({ preferences: expect.objectContaining({ garden_categories: ['krukvaxter'], starter_plan: null, growing_methods: [], preferred_crops: [] }) }), 'A'));
    expect(state.update.mock.calls[0][0]).not.toHaveProperty('climate_zone');
  });
});
