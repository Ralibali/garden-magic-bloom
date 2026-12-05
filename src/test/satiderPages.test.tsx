import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const auth = vi.hoisted(() => ({ isAuthenticated: false }));
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: auth.isAuthenticated, loading: false, user: null }),
  AuthProvider: ({ children }: { children: ReactNode }) => children,
}));
vi.mock('@/lib/analytics', () => ({ trackEvent: () => {} }));
// The sowing calendar saves plans with an RPC; these tests never call it.
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: vi.fn() } }));
vi.mock('@/components/PublicEmailCapture', () => ({ default: () => null }));
vi.mock('@/hooks/useSeo', () => ({ Seo: () => null }));
vi.mock('@/hooks/usePublishedSeoSlugs', () => ({
  usePublishedSeoSlugs: () => ({ data: { plants: [{ slug: 'tomat', name: 'Tomat' }], zones: [{ slug: 'zon-3', zone_number: 3 }] } }),
}));

import SatiderCrop from '@/pages/SatiderCrop';
import Sakalender from '@/pages/Sakalender';
import SistaFrost from '@/pages/SistaFrost';
import RelatedSowingTimes from '@/components/RelatedSowingTimes';
import { destinationFromSearch, navigationForIntent } from '@/lib/productIntent';

function Where() {
  const location = useLocation();
  return <output data-testid="where">{location.pathname}{JSON.stringify(location.state)}</output>;
}

function show(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/sakalender" element={<Sakalender />} />
          <Route path="/sakalender/:slug" element={<SatiderCrop />} />
          <Route path="/sista-frost" element={<SistaFrost />} />
          <Route path="/blogg/test" element={<RelatedSowingTimes text="Så lyckas du med tomater och vitlök" />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => { localStorage.clear(); auth.isAuthenticated = false; });
afterEach(cleanup);

describe('/sakalender/:gröda', () => {
  it('visar svaret, tabellen för alla zoner och länkar vidare', () => {
    show('/sakalender/tomat');
    expect(screen.getByRole('heading', { level: 1, name: 'När ska man så tomater?' })).toBeInTheDocument();
    expect(screen.getByTestId('quick-answer')).toHaveTextContent('förodlar du tomater inomhus vecka');
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('row')).toHaveLength(9);
    expect(within(table).getByRole('link', { name: 'Zon 3' })).toHaveAttribute('href', '/odlingszon/3');
    expect(screen.getByRole('link', { name: 'Odla tomat – hela odlingsguiden' })).toHaveAttribute('href', '/vaxter/tomat');
    expect(screen.getByRole('link', { name: 'Odlingskalender för mars' })).toHaveAttribute('href', '/odlingskalender/mars');
    expect(screen.getByText('Hur långt före sista frost ska man förodla tomater?')).toBeInTheDocument();
  });

  it('markerar besökarens zon och kommer ihåg valet', () => {
    show('/sakalender/tomat');
    fireEvent.click(screen.getByRole('button', { name: '5' }));
    expect(localStorage.getItem('odlingszon')).toBe('5');
    const rows = within(screen.getByRole('table')).getAllByRole('row');
    expect(rows[5]).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('link', { name: 'Google Kalender' }).getAttribute('href')).toContain('sakalender-zon-5.ics');
  });

  it('skickar nya besökare via registreringen till kalenderns planerare', () => {
    show('/sakalender/morot');
    fireEvent.click(screen.getByRole('button', { name: '6' }));
    const cta = screen.getByRole('link', { name: 'Planera morötter i zon 6' });
    const href = new URL(cta.getAttribute('href')!, 'https://odlingsdagboken.com');
    expect(href.pathname).toBe('/login');
    expect(href.searchParams.get('return')).toBe('/app/calendar');
    expect(href.searchParams.get('crop')).toBe('Morot');
    expect(href.searchParams.get('source')).toBe('satider');
    expect(destinationFromSearch(href.searchParams, { kind: 'plan-season', crops: ['Tomat'], zone: 3, returnTo: '/app/calendar' }).state).toEqual({ planCrops: ['Morot'], zone: 6 });
  });

  it('tar inloggade direkt till planeraren med grödan förvald', () => {
    auth.isAuthenticated = true;
    show('/sakalender/morot');
    fireEvent.click(screen.getByRole('button', { name: '5' }));
    fireEvent.click(screen.getByRole('link', { name: 'Planera morötter i zon 5' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/app/calendar{"planCrops":["Morot"],"zone":5}');
  });

  it('visar en hjälpsam 404 för okända grödor', () => {
    show('/sakalender/fikon');
    expect(screen.getByText('Grödan finns inte i såtiderna')).toBeInTheDocument();
  });
});

describe('/sakalender', () => {
  it('listar alla grödor per kategori med länkar', () => {
    show('/sakalender');
    expect(screen.getByRole('heading', { level: 1, name: /Såkalender \d{4} för din odlingszon/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Såtider för tomat/ })).toHaveAttribute('href', '/sakalender/tomat');
    expect(screen.getByRole('heading', { level: 2, name: 'Bär' })).toBeInTheDocument();
  });
});

describe('avsikten "planera säsongen"', () => {
  it('leder till kalendern med grödan efter registrering', () => {
    const search = new URLSearchParams({ return: '/app/calendar', crop: 'Tomat', zone: '4' });
    expect(destinationFromSearch(search, null)).toEqual({ path: '/app/calendar', state: { planCrops: ['Tomat'], zone: 4 } });
    expect(navigationForIntent({ kind: 'plan-season', crops: ['Tomat'], returnTo: '/app/calendar' })).toEqual({ path: '/app/calendar', state: { planCrops: ['Tomat'] } });
  });

  it('behåller den gamla zonvägen', () => {
    const search = new URLSearchParams({ return: '/app/calendar', zone: '6' });
    expect(destinationFromSearch(search, null)).toEqual({ path: '/app/calendar', state: { zone: 6 } });
  });
});

describe('/sista-frost', () => {
  it('svarar för en sökt ort och erbjuder frostvarning', () => {
    show('/sista-frost');
    expect(screen.getByRole('heading', { level: 1, name: /När är sista frosten/ })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Ort'), { target: { value: 'umeå' } });
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('För Umeå visar kalendern zon 6 som riktvärde');
    expect(status).toHaveTextContent('Riktvärde för sista vårfrost: vecka 23');
    fireEvent.click(screen.getByRole('button', { name: 'Spara zon 6 som min zon på sajten' }));
    expect(localStorage.getItem('odlingszon')).toBe('6');
    const alert = new URL(screen.getByRole('link', { name: /Slå på frostvarning/ }).getAttribute('href')!, 'https://x.se');
    expect(alert.searchParams.get('return')).toBe('/app/settings');
  });

  it('säger ifrån vänligt för okända orter', () => {
    show('/sista-frost');
    fireEvent.change(screen.getByLabelText('Ort'), { target: { value: 'Atlantis' } });
    expect(screen.getByRole('status')).toHaveTextContent('Vi har ingen uppgift om orten');
  });
});

describe('såtidsrutan i bloggartiklar', () => {
  it('länkar till grödorna artikeln handlar om, med rätt verb', () => {
    show('/blogg/test');
    expect(screen.getByRole('link', { name: 'När ska man så tomater?' })).toHaveAttribute('href', '/sakalender/tomat');
    expect(screen.getByRole('link', { name: 'När ska man sätta vitlök?' })).toHaveAttribute('href', '/sakalender/vitlok');
  });
});
