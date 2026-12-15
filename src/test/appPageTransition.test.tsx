import { useEffect, useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Link, MemoryRouter, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import AppPageTransition from '@/components/AppPageTransition';

let mounts = 0;
function Layout() {
  return <AppPageTransition><Outlet /></AppPageTransition>;
}
function Seeds() {
  return <Link to="/app/sowings" state={{ prefill: { variety: 'Tomat Sungold' } }}>Så detta frö</Link>;
}
// Gör som såloggen: läser det förifyllda en gång och tömmer sedan navigeringens state.
function Sowings() {
  const location = useLocation();
  const navigate = useNavigate();
  const [variety] = useState<string | undefined>((location.state as { prefill?: { variety: string } } | null)?.prefill?.variety);
  useEffect(() => { mounts++; }, []);
  useEffect(() => {
    if (location.state) navigate(location.pathname, { replace: true, state: null });
  }, [location.state, location.pathname, navigate]);
  return <p>{variety ? `Formulär för ${variety}` : 'Inget formulär'}</p>;
}
afterEach(() => { cleanup(); mounts = 0; });

describe('page transition', () => {
  it('mounts the next page once so it keeps what the link sent along', async () => {
    render(<MemoryRouter initialEntries={['/app/seeds']}><Routes><Route path="/app" element={<Layout />}>
      <Route path="seeds" element={<Seeds />} /><Route path="sowings" element={<Sowings />} />
    </Route></Routes></MemoryRouter>);
    fireEvent.click(screen.getByText('Så detta frö'));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 400)); });
    expect(screen.getByText('Formulär för Tomat Sungold')).toBeInTheDocument();
    expect(mounts).toBe(1);
  });
});
