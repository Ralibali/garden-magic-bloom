import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import OnboardingFlow from '@/components/OnboardingFlow';

const state = vi.hoisted(() => ({ account: 'A', profile: vi.fn(), update: vi.fn(), complete: vi.fn(), search: vi.fn(), toast: vi.fn() }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: state.account } }) }));
vi.mock('@/lib/api', () => ({ api: { getProfileForAccount: state.profile, updateProfileForAccount: state.update } }));
vi.mock('@/lib/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('@/lib/plausible', () => ({ plausibleEvent: vi.fn() }));
vi.mock('@/hooks/use-toast', () => ({ toast: state.toast }));
vi.mock('@/lib/gardenLocationSearch', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/gardenLocationSearch')>(), searchGardenLocations: state.search,
}));

const planKey = 'odlingsdagboken_latest_public_plan';
const publicPlan = { type: 'sakalender', zone: 4, method: 'Växthus', crops: ['Gurka'] };
const place = { name: 'Linköping', lat: 58.41, lon: 15.62, country: 'Sverige' };

beforeEach(() => {
  vi.clearAllMocks(); localStorage.clear(); state.account = 'A';
  localStorage.setItem(planKey, JSON.stringify(publicPlan));
  state.profile.mockResolvedValue({ user_id: 'A', preferences: { keep: true }, location_name: 'Umeå', location_lat: 63.83, location_lon: 20.26 });
  state.update.mockResolvedValue({ user_id: 'A' });
  state.search.mockResolvedValue([place]);
});
afterEach(cleanup);

async function choosePlace() {
  fireEvent.change(screen.getByRole('searchbox', { name: 'Ort (valfritt)' }), { target: { value: 'Linköping' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sök ort' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Linköping, Sverige' }));
}
const finish = () => fireEvent.click(screen.getByRole('button', { name: 'Spara och öppna min dagbok' }));

describe('onboarding saves a voluntarily selected place', () => {
  it('offers place search on an imported plan and saves it without changing the imported zone or plan', async () => {
    render(<OnboardingFlow onComplete={state.complete} />);
    expect(screen.getByRole('heading', { name: 'Spara planen i din odlingsdagbok' })).toBeInTheDocument();
    await choosePlace();
    expect(state.update).not.toHaveBeenCalled();
    finish();
    await waitFor(() => expect(state.complete).toHaveBeenCalledOnce());
    expect(state.update).toHaveBeenCalledWith(expect.objectContaining({
      location_name: 'Linköping', location_lat: 58.41, location_lon: 15.62, climate_zone: 4,
      preferences: expect.objectContaining({ keep: true, preferred_crops: ['Gurka'], growing_methods: ['Växthus'], onboarding_plan: expect.objectContaining({ imported_from: 'sakalender' }) }),
    }), 'A');
    const patch = state.update.mock.calls[0][0];
    for (const notification of ['frost_alerts_enabled', 'daily_briefing_enabled', 'weekly_email_enabled']) expect(patch).not.toHaveProperty(notification);
  });

  it.each([false, true])('preserves the stored location when no new choice is saved (undo=%s)', async undo => {
    render(<OnboardingFlow onComplete={state.complete} />);
    if (undo) { await choosePlace(); fireEvent.click(screen.getByRole('button', { name: 'Ångra ortval' })); }
    finish();
    await waitFor(() => expect(state.complete).toHaveBeenCalledOnce());
    for (const key of ['location_name', 'location_lat', 'location_lon']) expect(state.update.mock.calls[0][0]).not.toHaveProperty(key);
    expect(state.update.mock.calls[0][0].preferences.onboarding_plan.public_plan).toMatchObject(publicPlan);
  });

  it('keeps the existing global skip behavior without saving a pending location', async () => {
    render(<OnboardingFlow onComplete={state.complete} />);
    await choosePlace();
    fireEvent.click(screen.getByRole('button', { name: 'Hoppa över' }));
    await waitFor(() => expect(state.complete).toHaveBeenCalledOnce());
    expect(state.update).toHaveBeenCalledExactlyOnceWith({ onboarding_completed: true }, 'A');
    expect(state.profile).not.toHaveBeenCalled();
  });

  it('keeps the manual zone selection independent when choosing a place', async () => {
    render(<OnboardingFlow onComplete={state.complete} />);
    fireEvent.click(screen.getByRole('button', { name: 'Justera planen' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Nästa' }));
    expect(await screen.findByRole('group', { name: 'Välj odlingszon separat' })).toBeInTheDocument();
    const selectedZone = screen.getByRole('button', { name: /Zon 4 Vald/ });
    await choosePlace();
    expect(selectedZone).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Nästa' }));
    await screen.findByRole('heading', { name: 'Spara planen i din odlingsdagbok' });
    expect(screen.getByText('Linköping, Sverige')).toBeInTheDocument();
    finish();
    await waitFor(() => expect(state.update).toHaveBeenCalledOnce());
    expect(state.update.mock.calls[0][0]).toMatchObject({ climate_zone: 4, location_name: 'Linköping' });
  });

  it('prevents duplicate completion while preserving choices and the plan on failure', async () => {
    let reject!: (error: Error) => void;
    state.update.mockImplementationOnce(() => new Promise((_resolve, rejectPromise) => { reject = rejectPromise; }));
    render(<OnboardingFlow onComplete={state.complete} />);
    await choosePlace();
    finish();
    await waitFor(() => expect(state.update).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole('button', { name: 'Sparar din plan…' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hoppa över' }));
    expect(state.update).toHaveBeenCalledOnce();
    expect(screen.getByRole('searchbox')).toBeDisabled();
    await act(async () => { reject(new Error('offline')); });
    expect(state.complete).not.toHaveBeenCalled();
    expect(localStorage.getItem(planKey)).toBe(JSON.stringify(publicPlan));
    expect(screen.getByText('Linköping, Sverige')).toBeInTheDocument();
    finish();
    await waitFor(() => expect(state.complete).toHaveBeenCalledOnce());
    expect(state.update).toHaveBeenCalledTimes(2);
    expect(state.update.mock.calls[1][0]).toMatchObject({ location_name: 'Linköping', climate_zone: 4 });
  });

  it('does not save a location after the account changes during the profile read', async () => {
    let resolveProfile!: (profile: object) => void;
    state.profile.mockImplementationOnce(() => new Promise(resolve => { resolveProfile = resolve; }));
    const view = render(<OnboardingFlow key={state.account} onComplete={state.complete} />);
    await choosePlace();
    finish();
    await waitFor(() => expect(state.profile).toHaveBeenCalledOnce());
    state.account = 'B';
    view.rerender(<OnboardingFlow key={state.account} onComplete={state.complete} />);
    await act(async () => { resolveProfile({ user_id: 'A', preferences: {} }); });
    expect(state.update).not.toHaveBeenCalled();
    expect(state.complete).not.toHaveBeenCalled();
    expect(screen.queryByText('Linköping, Sverige')).not.toBeInTheDocument();
    expect(localStorage.getItem(planKey)).toBe(JSON.stringify(publicPlan));
  });
});
