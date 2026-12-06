import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Login from '@/pages/Login';
import ProtectedRoute from '@/components/ProtectedRoute';

const auth = vi.hoisted(() => ({
  login: vi.fn(), register: vi.fn(), resend: vi.fn(), resetPasswordForEmail: vi.fn(), signedIn: false,
}));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({
  isAuthenticated: auth.signedIn, loading: false, login: auth.login, register: auth.register,
}) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: { resend: auth.resend, resetPasswordForEmail: auth.resetPasswordForEmail } } }));
vi.mock('@/integrations/lovable/index', () => ({ lovable: { auth: {} } }));
vi.mock('@/hooks/useSeo', () => ({ Seo: () => null }));
vi.mock('@/components/PublicLayout', () => ({ default: ({ children }: { children: ReactNode }) => <><Link to="/login?mode=login">Till inloggning</Link>{children}</> }));
function Address() {
  const { pathname, search, hash } = useLocation();
  return <output aria-label="adress">{pathname + search + hash}</output>;
}
function openPage(path: string) {
  return render(<MemoryRouter initialEntries={[path]}><Address /><Routes>
    <Route path="/login" element={<Login />} />
    <Route path="/app/*" element={<ProtectedRoute fallback={null}><p>Min odling</p></ProtectedRoute>} />
  </Routes></MemoryRouter>);
}
function fillLogin() {
  fireEvent.change(screen.getByLabelText('E-post'), { target: { value: 'test@example.se' } });
  fireEvent.change(screen.getByLabelText('Lösenord'), { target: { value: 'lösenfras' } });
}
beforeEach(() => {
  vi.clearAllMocks();
  auth.signedIn = false;
  auth.login.mockResolvedValue(undefined);
  auth.resend.mockResolvedValue({ error: null });
  auth.resetPasswordForEmail.mockResolvedValue({ error: null });
  localStorage.clear();
  sessionStorage.clear();
});
describe('kontoflöden', () => {
  it('bevarar hela appsidan genom inloggning', async () => {
    const deep = '/app/calendar?month=2027-03#vecka12';
    openPage(deep);
    expect(await screen.findByRole('heading', { name: 'Välkommen tillbaka' })).toBeInTheDocument();
    expect(new URL(screen.getByLabelText('adress').textContent!, 'https://example.se').searchParams.get('return')).toBe(deep);
    fillLogin();
    auth.login.mockImplementationOnce(async () => { auth.signedIn = true; });
    fireEvent.click(screen.getByRole('button', { name: 'Logga in' }));
    expect(await screen.findByText('Min odling')).toBeInTheDocument();
    expect(screen.getByLabelText('adress')).toHaveTextContent(deep);
  });
  it('följer ett nytt läge i URL när användaren klickar en länk i sidhuvudet', async () => {
    openPage('/login?mode=register');
    fireEvent.click(screen.getByRole('link', { name: 'Till inloggning' }));
    expect(await screen.findByRole('heading', { name: 'Välkommen tillbaka' })).toBeInTheDocument();
  });
  it('bevarar returadressen när läget växlar', () => {
    openPage('/login?mode=login&return=%2Fapp%2Ftimeline');
    fireEvent.click(screen.getByRole('button', { name: 'Glömt lösenord?' }));
    expect(screen.getByLabelText('adress')).toHaveTextContent('mode=forgot&return=%2Fapp%2Ftimeline');
  });
  it('kan begära återställning för rätt konto också vid befintlig session', async () => {
    auth.signedIn = true;
    openPage('/login?mode=forgot');
    fireEvent.change(screen.getByLabelText('E-post'), { target: { value: 'other@example.se' } });
    fireEvent.click(screen.getByRole('button', { name: 'Skicka återställningslänk' }));
    await waitFor(() => expect(auth.resetPasswordForEmail).toHaveBeenCalledWith('other@example.se', expect.any(Object)));
    expect(await screen.findByText(/Om e-postadressen är registrerad/)).toBeInTheDocument();
  });
  it('erbjuder rätt mottagare att få ny bekräftelselänk efter nekad inloggning', async () => {
    auth.login.mockRejectedValueOnce(new Error('Email not confirmed'));
    openPage('/login?mode=login');
    fillLogin();
    fireEvent.click(screen.getByRole('button', { name: 'Logga in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Bekräfta e-postadressen');
    fireEvent.click(screen.getByRole('button', { name: 'Skicka en ny bekräftelselänk' }));
    await waitFor(() => expect(auth.resend).toHaveBeenCalledWith(expect.objectContaining({ type: 'signup', email: 'test@example.se' })));
  });
  it('visar verifieringssteget efter nyregistrering utan session', async () => {
    auth.register.mockResolvedValueOnce({ session: null, user: { id: 'new' } });
    openPage('/login?mode=register');
    fillLogin();
    fireEvent.change(screen.getByLabelText('Förnamn'), { target: { value: 'Odlare' } });
    fireEvent.click(screen.getByRole('button', { name: /Skapa gratis konto/ }));
    expect(await screen.findByRole('heading', { name: 'Bekräfta din e-post' })).toBeInTheDocument();
    expect(screen.getByText('test@example.se')).toBeInTheDocument();
  });
});
