import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import NativeStart from '@/components/NativeStart';
import NativeStartSetting from '@/components/NativeStartSetting';
import { getStartAccount, saveStartAccount } from '@/lib/nativeStartPage';

const auth = vi.hoisted(() => ({ user: { id: 'owner' } as { id: string } | null, loading: false }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));

function launch(path = '/') {
  return render(<MemoryRouter initialEntries={[path]}><Routes>
    <Route path="/" element={<NativeStart loadingScreen={<p>Hämtar konto</p>} />} />
    <Route path="/app" element={<h1>Översikt</h1>} />
    <Route path="/faltdagbok" element={<h1>Fältdagbok</h1>} />
  </Routes></MemoryRouter>);
}

beforeEach(() => {
  auth.user = { id: 'owner' };
  auth.loading = false;
  localStorage.clear();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('mobile start page', () => {
  it('starts immediately in the local journal by default', () => {
    auth.loading = true;
    launch();
    expect(screen.getByRole('heading')).toHaveTextContent('Fältdagbok');
  });

  it('opens the account overview after its owner opts in from settings', () => {
    const settings = render(<NativeStartSetting accountId="owner" />);
    fireEvent.click(screen.getByRole('switch', { name: 'Öppna min översikt vid appstart' }));
    settings.unmount();
    launch();
    expect(screen.getByRole('heading')).toHaveTextContent('Översikt');
  });

  it.each(['signed-out', 'different-account', 'offline', 'field-notification'])('opens the local journal for %s', reason => {
    saveStartAccount('owner', true);
    if (reason === 'signed-out') auth.user = null;
    if (reason === 'different-account') auth.user = { id: 'other' };
    if (reason === 'offline') {
      vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
      auth.loading = true;
    }
    launch(reason === 'field-notification' ? '/faltdagbok' : '/');
    expect(screen.getByRole('heading')).toHaveTextContent('Fältdagbok');
  });

  it('preserves the previous setting when the device refuses to write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage unavailable'); });
    render(<NativeStartSetting accountId="owner" />);
    const toggle = screen.getByRole('switch');
    fireEvent.click(toggle);
    expect(screen.getByRole('alert')).toBeVisible();
    expect(toggle).not.toBeChecked();
    expect(getStartAccount()).toBeNull();
  });
});
