import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { isSoilBed, soilEstimate } from '@/lib/soilCalculator';
import { destinationFromSearch, loadProductIntent } from '@/lib/productIntent';
import SoilCalculator from '@/pages/SoilCalculator';

vi.mock('@/hooks/useSeo', () => ({ Seo: () => null }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ isAuthenticated: false }) }));
vi.mock('@/lib/analytics', () => ({ trackEvent: () => {} }));

describe('jordkalkylatorn', () => {
  const standard = { length: 120, width: 80, depth: 20, layers: 1, beds: 1 };

  it('uses cubic centimetres and rounds bags only after adding all beds', () => {
    expect(soilEstimate(standard)).toMatchObject({ litres: 192, bags: 4 });
    expect(soilEstimate({ length: 80, width: 40, depth: 20, layers: 1, beds: 3 })).toMatchObject({ litres: 192, bags: 4 });
    expect(isSoilBed({ ...standard, layers: 1.5 })).toBe(false);
    expect(isSoilBed({ ...standard, depth: 0 })).toBe(false);
    expect(isSoilBed({ ...standard, beds: Infinity })).toBe(false);
  });

  it('carries a custom calculation through registration into an unsaved bed draft', () => {
    render(<MemoryRouter><SoilCalculator /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Storlek i centimeter'), { target: { value: 'Egna mått' } });
    fireEvent.change(screen.getByLabelText('Invändig längd (cm)'), { target: { value: '100' } });
    fireEvent.change(screen.getByLabelText('Invändig bredd (cm)'), { target: { value: '50' } });
    fireEvent.change(screen.getByLabelText('Kragar på höjden'), { target: { value: '2' } });
    expect(screen.getByRole('heading', { name: '200 liter jord' })).toBeInTheDocument();
    expect(screen.getByText('4 säckar à 50 liter')).toBeInTheDocument();
    const packs = within(screen.getByRole('table', { name: 'Jordsäckar för 200 liter jord' }));
    expect(packs.getByRole('row', { name: '40 liter 5 0 liter' })).toBeInTheDocument();
    expect(packs.getByRole('row', { name: '50 liter 4 0 liter' })).toBeInTheDocument();
    expect(packs.getByRole('row', { name: '60 liter 4 40 liter' })).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /Planera dina pallkragar/ });
    const url = new URL(link.getAttribute('href')!, 'https://odlingsdagboken.com');
    fireEvent.click(link);
    expect(url.pathname).toBe('/login');
    const dest = destinationFromSearch(url.searchParams, loadProductIntent());
    expect(dest.path).toBe('/app/beds');
    expect(destinationFromSearch(url.searchParams, null)).toEqual(dest);
    expect(dest.state).toMatchObject({ soilDraft: { name: 'Pallkrage', description: expect.stringContaining('200 liter') } });
    fireEvent.change(screen.getByLabelText('Antal bäddar'), { target: { value: '' } });
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('link', { name: /Planera dina pallkragar/ })).toBeNull();
  });
});

it.each([['120 × 80', '115.3'], ['60 × 80', '57.3']])('använder guidens innermått för %s och behåller antalet bäddar', (size, length) => {
  render(<MemoryRouter><SoilCalculator /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText('Storlek i centimeter'), { target: { value: size } });
  fireEvent.change(screen.getByLabelText('Antal bäddar'), { target: { value: '3' } });
  fireEvent.change(screen.getByLabelText('Kragar på höjden'), { target: { value: '2' } });
  fireEvent.click(screen.getByRole('button', { name: /guidens innermått/ }));
  expect(screen.getByLabelText('Invändig längd (cm)')).toHaveValue(Number(length));
  expect(screen.getByLabelText('Invändig bredd (cm)')).toHaveValue(75.3);
  expect(screen.getByLabelText('Jorddjup per krage (cm)')).toHaveValue(19.5);
  expect(screen.getByLabelText('Antal bäddar')).toHaveValue(3);
  expect(screen.getByLabelText('Kragar på höjden')).toHaveValue(2);
  expect(screen.queryByRole('button', { name: /guidens innermått/ })).toBeNull();
});

it.each([['hel', 115.3], ['halv', 57.3]] as const)('tar med %s pallkrage från guiden till ett redigerbart utkast', (choice, length) => {
  render(<MemoryRouter initialEntries={['/?krage=' + choice]}><SoilCalculator /></MemoryRouter>);
  expect(screen.getByLabelText('Invändig längd (cm)')).toHaveValue(length);
  expect(screen.getByLabelText('Invändig bredd (cm)')).toHaveValue(75.3);
  fireEvent.change(screen.getByLabelText('Antal bäddar'), { target: { value: '3' } });
  fireEvent.change(screen.getByLabelText('Kragar på höjden'), { target: { value: '2' } });
  const url = new URL(screen.getByRole('link', { name: /Planera dina pallkragar/ }).getAttribute('href')!, 'https://odlingsdagboken.com');
  const draft = destinationFromSearch(url.searchParams, null);
  const dimensions = String(length).replace('.', ',') + ' × 75,3 cm. 2 kragar på höjden, 19,5 cm';
  expect(draft).toMatchObject({ path: '/app/beds', state: { soilDraft: {
    name: 'Pallkragar (3 bäddar)', description: expect.stringContaining(dimensions),
  } } });
});

it('behåller standardmåtten för okända alternativ', () => {
  render(<MemoryRouter initialEntries={['/?krage=annat']}><SoilCalculator /></MemoryRouter>);
  expect(screen.getByRole('heading', { name: '192 liter jord' })).toBeInTheDocument();
});
