import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PUBLIC_NAV } from '@/components/PublicLayout';
import AddPlantCta from '@/components/AddPlantCta';

vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: false, loading: false, user: null }),
  AuthProvider: ({ children }: { children: ReactNode }) => children,
}));

vi.mock('@/lib/analytics', () => ({
  trackEvent: () => {},
}));

function wrap(ui: ReactElement, path: string) {
  return render(<MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>);
}

describe('standalone marketing routes (hydrate must not 404)', () => {
  it('keeps nav on real paths, not homepage hashes', () => {
    const how = PUBLIC_NAV.find((item) => item.label === 'Hur det fungerar');
    const features = PUBLIC_NAV.find((item) => item.label === 'Funktioner');
    expect(how?.to).toBe('/hur-det-fungerar');
    expect(features?.to).toBe('/funktioner');
    expect(how?.to).not.toContain('#');
    expect(features?.to).not.toContain('#');
  });

  it('moves old month URLs permanently to the gardening calendar', () => {
    const config = JSON.parse(readFileSync(join(process.cwd(), 'vercel.json'), 'utf8'));
    expect(config.redirects).toContainEqual({ source: '/manad/:slug', destination: '/odlingskalender/:slug', statusCode: 301 });
  });

  it('gates the Din trädgård Annons to /odlingskalender/maj in the month page', () => {
    const page = readFileSync(join(process.cwd(), 'src/pages/OdlingskalenderManad.tsx'), 'utf8');
    expect(page).toContain('isDinTradgardMajRoute(location.pathname)');
    expect(page).toContain('AnnonsCta');
    expect(page).toContain('DIN_TRADGARD_MAJ_ANNONS');
  });

  it('registers /funktioner and /hur-det-fungerar as router paths', () => {
    const app = readFileSync(join(process.cwd(), 'src/App.tsx'), 'utf8');
    const funktioner = readFileSync(join(process.cwd(), 'src/pages/Funktioner.tsx'), 'utf8');
    const how = readFileSync(join(process.cwd(), 'src/pages/HurDetFungerar.tsx'), 'utf8');
    expect(app).toContain('path="/funktioner"');
    expect(app).toContain('path="/hur-det-fungerar"');
    expect(app).toContain('element={<Funktioner />}');
    expect(app).toContain('element={<HurDetFungerar />}');
    expect(app).toMatch(/import Funktioner from ["'].\/pages\/Funktioner["']/);
    expect(app).toMatch(/import HurDetFungerar from ["'].\/pages\/HurDetFungerar["']/);
    expect(app).not.toMatch(/lazy\(\(\) => import\(["'].\/pages\/Funktioner["']\)\)/);
    expect(app).not.toMatch(/lazy\(\(\) => import\(["'].\/pages\/HurDetFungerar["']\)\)/);
    expect(funktioner).toContain('Funktioner som gör odlingen lättare att minnas');
    expect(how).toContain('Så fungerar Odlingsdagboken i praktiken');
    expect(funktioner).toContain('path="/funktioner"');
    expect(how).toContain('path="/hur-det-fungerar"');
  });

  it('opens the anonymous calendar and offers account saving separately', () => {
    wrap(<AddPlantCta crop="Morot" slug="morot" />, '/vaxter/morot');
    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Lägg till morot i min odling');
    const calendar = screen.getByRole('link', { name: /visa min såkalender/i });
    expect(calendar.getAttribute('href')).toBe('/sakalender?crop=Morot');
    const link = screen.getByRole('link', { name: /spara till konto/i });
    expect(link.getAttribute('href')).toContain('/login');
    expect(link.getAttribute('href')).toContain('crop=Morot');
  });
});
