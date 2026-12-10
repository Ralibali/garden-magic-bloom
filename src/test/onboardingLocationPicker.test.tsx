import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import OnboardingLocationPicker from '@/components/OnboardingLocationPicker';
import type { GardenLocation } from '@/lib/gardenLocationSearch';

const state = vi.hoisted(() => ({ search: vi.fn(), changed: vi.fn() }));
vi.mock('@/lib/gardenLocationSearch', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/gardenLocationSearch')>(), searchGardenLocations: state.search,
}));
const linkoping: GardenLocation = { name: 'Linköping', lat: 58.41, lon: 15.62, region: 'Östergötland', country: 'Sverige' };
const umea: GardenLocation = { name: 'Umeå', lat: 63.83, lon: 20.26, region: 'Västerbotten', country: 'Sverige' };

function Picker({ disabled = false }: { disabled?: boolean }) {
  const [value, setValue] = useState<GardenLocation | null>(null);
  return <OnboardingLocationPicker value={value} onChange={next => { setValue(next); state.changed(next); }} disabled={disabled} />;
}
function search(query = 'Linköping') {
  fireEvent.change(screen.getByRole('searchbox', { name: 'Ort (valfritt)' }), { target: { value: query } });
  fireEvent.click(screen.getByRole('button', { name: 'Sök ort' }));
}

beforeEach(() => { vi.clearAllMocks(); localStorage.clear(); state.search.mockResolvedValue([linkoping]); });
afterEach(cleanup);

describe('optional onboarding location picker', () => {
  it('only searches after an explicit action and only selects a clicked result', async () => {
    render(<Picker />);
    expect(state.search).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sök ort' })).toBeDisabled();
    search();
    const result = await screen.findByRole('button', { name: 'Linköping, Östergötland, Sverige' });
    expect(state.changed).not.toHaveBeenCalled();
    fireEvent.click(result);
    expect(state.changed).toHaveBeenLastCalledWith(linkoping);
    expect(screen.getByText('Linköping, Östergötland, Sverige')).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveFocus();
    expect(localStorage.length).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Ångra ortval' }));
    expect(state.changed).toHaveBeenLastCalledWith(null);
    expect(screen.queryByText('Linköping, Östergötland, Sverige')).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveFocus();
  });

  it('blocks duplicate search and ignores an old response even when abort is ignored by the provider', async () => {
    let first!: (places: GardenLocation[]) => void;
    let second!: (places: GardenLocation[]) => void;
    state.search.mockImplementationOnce(() => new Promise(resolve => { first = resolve; }))
      .mockImplementationOnce(() => new Promise(resolve => { second = resolve; }));
    render(<Picker />);
    search();
    const input = screen.getByRole('searchbox');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(state.search).toHaveBeenCalledTimes(1);
    const firstSignal = state.search.mock.calls[0][1] as AbortSignal;
    search('Umeå');
    expect(firstSignal.aborted).toBe(true);
    await act(async () => { second([umea]); });
    expect(screen.getByRole('button', { name: 'Umeå, Västerbotten, Sverige' })).toBeInTheDocument();
    await act(async () => { first([linkoping]); });
    expect(screen.queryByRole('button', { name: 'Linköping, Östergötland, Sverige' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Umeå, Västerbotten, Sverige' })).toBeInTheDocument();
  });

  it('shows a retryable failure and distinguishes it from no matching places', async () => {
    state.search.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([]);
    render(<Picker />);
    search();
    expect(await screen.findByRole('alert')).toHaveTextContent('Försök igen eller fortsätt');
    fireEvent.click(screen.getByRole('button', { name: 'Sök ort' }));
    expect(await screen.findByText(/Ingen ort hittades/)).toHaveAttribute('role', 'status');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(state.changed).not.toHaveBeenCalled();
  });

  it('aborts on unmount and never carries an old result into another account’s picker', async () => {
    let finish!: (places: GardenLocation[]) => void;
    state.search.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const view = render(<Picker key="account-a" />);
    search();
    const signal = state.search.mock.calls[0][1] as AbortSignal;
    view.rerender(<Picker key="account-b" />);
    expect(signal.aborted).toBe(true);
    await act(async () => { finish([linkoping]); });
    expect(screen.getByRole('searchbox')).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Linköping, Östergötland, Sverige' })).not.toBeInTheDocument();
    expect(state.changed).not.toHaveBeenCalled();
  });

  it('disables choosing or searching while the profile is saving', async () => {
    const view = render(<Picker />);
    search();
    const result = await screen.findByRole('button', { name: 'Linköping, Östergötland, Sverige' });
    view.rerender(<Picker disabled />);
    expect(screen.getByRole('searchbox')).toBeDisabled();
    expect(result).toBeDisabled();
    fireEvent.click(result);
    expect(state.changed).not.toHaveBeenCalled();
  });
});
