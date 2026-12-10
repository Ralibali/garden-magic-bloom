import { describe, expect, it } from 'vitest';
import { getFrostWarning } from './frostWarning';

const makeForecast = (mins: (number | null)[]) => ({
  location_source: 'saved',
  daily: {
    time: ['2026-04-20', '2026-04-21', '2026-04-22', '2026-04-23', '2026-04-24'],
    temperature_2m_min: mins,
  },
});

const today = new Date(2026, 3, 20); // måndag 20 april 2026

describe('frostWarning', () => {
  it('returnerar null utan prognosdata', () => {
    expect(getFrostWarning(null)).toBeNull();
    expect(getFrostWarning({})).toBeNull();
    expect(getFrostWarning({ daily: {} })).toBeNull();
  });

  it('returnerar null när alla nätter är milda', () => {
    expect(getFrostWarning(makeForecast([5, 8, 6, 7, 9]), today)).toBeNull();
  });

  it('gör inte redan passerat dygnsminimum till kommande nattfrost', () => {
    const w = getFrostWarning(makeForecast([-1, 5, 6]), today);
    expect(w).toBeNull();
  });

  it('varnar i förväg för frost om två dygn', () => {
    const w = getFrostWarning(makeForecast([6, 5, -2]), today);
    expect(w).not.toBeNull();
    expect(w!.firstNight.date).toBe('2026-04-22');
    expect(w!.headline).toContain('prognosen för onsdag');
    expect(w!.headline).not.toContain('natten');
  });

  it('klassar 1–2 °C som risk, inte frost', () => {
    const w = getFrostWarning(makeForecast([5, 2, 6]), today);
    expect(w).not.toBeNull();
    expect(w!.firstNight.severity).toBe('risk');
    expect(w!.headline).toContain('Låg temperatur');
  });

  it('räknar totala kalla nätter i prognosen', () => {
    const w = getFrostWarning(makeForecast([5, 1, -1]), today);
    expect(w!.totalColdNights).toBe(2);
  });

  it('tittar högst tre dygn framåt', () => {
    // Frost på dygn 4 ska inte ge varning
    expect(getFrostWarning(makeForecast([6, 6, 6, -3]), today)).toBeNull();
  });

  it('ger frost-råd även om första natten bara är risk', () => {
    const w = getFrostWarning(makeForecast([6, 2, -1]), today);
    // Det finns äkta frost i prognosen → frost-råd
    expect(w!.advice).toContain('fiberduk');
    expect(w!.headline).toContain('Låg temperatur');
  });

  it('använder verifierade framtida timmar och visar prognosperioden', () => {
    const forecast = { ...makeForecast([null, 8, 8]), next24Hours: {
      from: '2026-04-20T01:00:00Z', to: '2026-04-21T00:00:00Z', minC: -2, maxC: 8,
    } };
    expect(getFrostWarning(forecast, today)?.headline).toContain('kommande prognostimmarna (-2 °C)');
  });

  it('använder inte en äldre timperiod eller zonens grova väder som lokal varning', () => {
    expect(getFrostWarning({ ...makeForecast([null, -2, -1]), location_source: 'zone' }, today)).toBeNull();
    expect(getFrostWarning({ ...makeForecast([null, 8, 8]), next24Hours: {
      from: '2026-04-19T00:00:00Z', to: '2026-04-20T00:00:00Z', minC: -8, maxC: 3,
    } }, today)).toBeNull();
  });
});
