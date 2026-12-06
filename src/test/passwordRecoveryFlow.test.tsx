import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ResetPassword from '@/pages/ResetPassword';

const auth = vi.hoisted(() => ({
  getSession: vi.fn(),
  updateUser: vi.fn(),
  unsubscribe: vi.fn(),
  listener: null as null | ((event: string, session: object | null) => void),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: {
  getSession: auth.getSession, updateUser: auth.updateUser,
  onAuthStateChange: (cb: typeof auth.listener) => {
    auth.listener = cb;
    return { data: { subscription: { unsubscribe: auth.unsubscribe } } };
  },
} } }));
vi.mock('@/hooks/useSeo', () => ({ Seo: () => null }));
function Address() { return <output>{useLocation().search}</output>; }
function openPage(url = '/reset-password') {
  return render(<MemoryRouter initialEntries={[url]}><Routes>
    <Route path="/reset-password" element={<ResetPassword />} /><Route path="*" element={<Address />} />
  </Routes></MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.listener = null;
  auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'current' } } } });
  auth.updateUser.mockResolvedValue({ error: null });
});

describe('lösenordsåterställning', () => {
  it.each(['#error=access_denied', '?error_description=expired', '#error_code=otp_expired'])(
    'nekar en utgången callback med befintlig inloggning (%s)', async callback => {
      openPage('/reset-password' + callback);
      expect(screen.getByRole('alert')).toHaveTextContent('Länken är ogiltig eller har gått ut');
      expect(screen.queryByLabelText('Nytt lösenord')).toBeNull();
      expect(auth.getSession).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: /Begär en ny/ }));
      expect(await screen.findByText('?mode=forgot')).toBeInTheDocument();
    },
  );

  it('stöder fördröjd recovery-händelse och tar bort sin lyssnare', async () => {
    auth.getSession.mockResolvedValue({ data: { session: null } });
    const page = openPage();
    await act(async () => { auth.listener?.('PASSWORD_RECOVERY', { user: { id: 'current' } }); });
    expect(screen.getByLabelText('Nytt lösenord')).toBeInTheDocument();
    page.unmount();
    expect(auth.unsubscribe).toHaveBeenCalled();
  });

  it('låter utloggning vinna över ett sent initialt sessionssvar', async () => {
    let resolve!: (result: unknown) => void;
    auth.getSession.mockReturnValueOnce(new Promise(done => { resolve = done; }));
    openPage();
    await act(async () => {
      auth.listener?.('SIGNED_OUT', null);
      resolve({ data: { session: { user: { id: 'old' } } } });
    });
    expect(screen.queryByLabelText('Nytt lösenord')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('Länken är ogiltig eller har gått ut');
  });

  it('uppdaterar lösenordet efter verifierad session', async () => {
    openPage();
    fireEvent.change(await screen.findByLabelText('Nytt lösenord'), { target: { value: 'ny-lösenfras' } });
    fireEvent.change(screen.getByLabelText('Bekräfta lösenord'), { target: { value: 'ny-lösenfras' } });
    fireEvent.click(screen.getByRole('button', { name: /Uppdatera lösenord/ }));
    await waitFor(() => expect(auth.updateUser).toHaveBeenCalledWith({ password: 'ny-lösenfras' }));
    expect(await screen.findByText('Lösenord uppdaterat!')).toBeInTheDocument();
  });

  it('förhindrar uppdatering om bekräftelsen skiljer sig', async () => {
    openPage();
    const password = await screen.findByLabelText('Nytt lösenord');
    expect(password).toHaveAttribute('minlength', '8');
    fireEvent.change(password, { target: { value: 'första-frasen' } });
    fireEvent.change(screen.getByLabelText('Bekräfta lösenord'), { target: { value: 'andra-frasen' } });
    fireEvent.click(screen.getByRole('button', { name: /Uppdatera lösenord/ }));
    expect(screen.getByRole('alert')).toHaveTextContent('matchar inte');
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
});
