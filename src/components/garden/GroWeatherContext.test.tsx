import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import GroWeatherContext from './GroWeatherContext';
import type { GroWeather } from '@/lib/groWeather';

const weather: GroWeather = {
  status: 'available', source: 'MET Norway', locationName: 'Ljungsbro', locationSource: 'saved', fetchedAt: '2026-12-10T12:05:00Z',
  days: [{ date: '2026-12-11', minC: 0, maxC: 3, rainMm: 0, rainProbabilityPct: null, maxWindMs: 0 }], next24Hours: null,
};
afterEach(cleanup);

describe('answer-specific weather disclosure', () => {
  it('shows the dated forecast, source, license, local retrieval time and units without confusing missing data with zero', () => {
    render(<GroWeatherContext weather={weather} />);
    const toggle = screen.getByRole('button', { name: 'Väderunderlag' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByText('Ljungsbro')).not.toBeVisible();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Ljungsbro')).toBeVisible();
    expect(screen.getByText('Väderprognos, inte en mätning vid din odling.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'MET Norway' })).toHaveAttribute('href', 'https://www.met.no/');
    expect(screen.getByRole('link', { name: 'CC BY 4.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/');
    const fetched = screen.getByText('Hämtningstid').nextElementSibling!;
    expect(fetched.textContent).toContain('10 dec. 2026'); expect(fetched.textContent).toContain('13:05');
    const days = screen.getByRole('list', { name: 'Daterade prognosvärden' });
    expect(within(days).getByText('11 dec. 2026')).toBeVisible();
    for (const value of ['0 °C', '3 °C', '0 mm', '0 m/s', 'Saknas']) expect(within(days).getByText(value)).toBeVisible();
    fireEvent.click(toggle); expect(screen.getByText('Ljungsbro')).not.toBeVisible();
  });

  it('labels approximate locations even while the disclosure is closed', () => {
    render(<GroWeatherContext weather={{ ...weather, locationName: 'Mellansverige', locationSource: 'zone' }} />);
    expect(screen.getByText('Ungefärlig plats från odlingszonen.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Väderunderlag' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('shows unavailable weather as unavailable and labels the failed retrieval attempt', () => {
    render(<GroWeatherContext weather={{ ...weather, status: 'unavailable', days: [], locationName: '', locationSource: 'regional' }} />);
    expect(screen.getByText('Väder saknas för det här svaret.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Väderunderlag' }));
    expect(screen.getByText('Plats saknas')).toBeVisible();
    expect(screen.getByText('Hämtningsförsök')).toBeVisible();
    expect(screen.getByText(/Prognosen kunde inte hämtas/)).toBeVisible();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.queryByText('0 mm')).not.toBeInTheDocument();
  });

  it('uses the actual future interval when there are no complete calendar days', () => {
    render(<GroWeatherContext weather={{ ...weather, days: [], next24Hours: { from: '2026-12-10T14:00:00Z', to: '2026-12-11T14:00:00Z', minC: -2, maxC: 0 } }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Väderunderlag' }));
    expect(screen.getByText('Lägst −2 °C · högst 0 °C')).toBeVisible();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
    expect(screen.getAllByText(/10 dec. 2026.*15:00/)).toHaveLength(2);
    expect(screen.getAllByText(/11 dec. 2026.*15:00/)).toHaveLength(2);
  });
});
