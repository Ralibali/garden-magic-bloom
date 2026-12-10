import { localDateKey } from './gardenToday';

/** Local forecast warning. A daily minimum cannot establish the coming night. */

export interface FrostNight {
  /** Datum för den kalla prognosperioden (YYYY-MM-DD). Legacy field name. */
  date: string;
  /** Lägsta temperatur i prognosperioden */
  minTemp: number;
  /** 'frost' vid ≤0 °C, 'risk' vid ≤2 °C */
  severity: 'frost' | 'risk';
}

export interface FrostWarning {
  firstNight: FrostNight;
  /** Antal nätter med frost/risk inom prognosen */
  totalColdNights: number;
  /** Färdig svensk rubrik, t.ex. "Frost väntas natten till lördag" */
  headline: string;
  /** Rådgivande text */
  advice: string;
}

const DAY_NAMES = ['söndag', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag'];

/**
 * Hittar kommande frostnätter i en Open-Meteo-prognos.
 * Tittar på upp till 3 dygn framåt — längre än så är prognosen osäker
 * och varningen riskerar att bli brus.
 */
export function getFrostWarning(forecast: any, today: Date = new Date()): FrostWarning | null {
  if (forecast?.location_source !== 'saved' || forecast?.status === 'unavailable') return null;
  const todayKey = localDateKey(today);
  const upcoming = forecast?.next24Hours;
  const hasFutureHours = upcoming && Number.isFinite(upcoming.minC) &&
    Date.parse(upcoming.from) >= today.getTime() && Date.parse(upcoming.to) > Date.parse(upcoming.from);
  if (hasFutureHours && upcoming.minC <= 2) {
    const min = upcoming.minC;
    return {
      firstNight: { date: localDateKey(new Date(upcoming.from)), minTemp: min, severity: min <= 0 ? 'frost' : 'risk' },
      totalColdNights: 1,
      headline: `${min <= 0 ? 'Frostrisk' : 'Låg temperatur'} de kommande prognostimmarna (${Math.round(min)} °C)`,
      advice: 'Kontrollera skyddet för känsliga plantor och krukor. Prognosen gäller utomhus; temperaturen i ditt växthus kan skilja sig.',
    };
  }
  const times: string[] | undefined = forecast?.daily?.time;
  const minTemps: number[] | undefined = forecast?.daily?.temperature_2m_min;
  if (!times?.length || !minTemps?.length) return null;

  const nights: FrostNight[] = [];
  const lookahead = Math.min(3, times.length);
  for (let i = 0; i < lookahead; i++) {
    const min = minTemps[i];
    // Today's minimum can already have passed. Only fully future dated days
    // are suitable when the hourly forecast is unavailable.
    if (typeof min !== 'number' || !Number.isFinite(min) || !/^\d{4}-\d{2}-\d{2}$/.test(times[i]) || times[i] <= todayKey) continue;
    if (min <= 0) nights.push({ date: times[i], minTemp: min, severity: 'frost' });
    else if (min <= 2) nights.push({ date: times[i], minTemp: min, severity: 'risk' });
  }
  if (!nights.length) return null;

  const first = nights[0];
  const hasRealFrost = nights.some((n) => n.severity === 'frost');
  const tempText = `${Math.round(first.minTemp)} °C`;
  const when = DAY_NAMES[new Date(`${first.date}T12:00:00Z`).getUTCDay()];

  return {
    firstNight: first,
    totalColdNights: nights.length,
    headline: first.severity === 'frost'
      ? `Frostrisk i prognosen för ${when} (${tempText})`
      : `Låg temperatur i prognosen för ${when} (${tempText})`,
    advice: hasRealFrost
      ? 'Täck frostkänsliga grödor med fiberduk, ta in krukväxter och skjut upp utplantering. Tomat, gurka, chili och basilika är extra känsliga.'
      : 'Det närmar sig frostgränsen. Håll fiberduk redo och vänta med att plantera ut känsliga plantor.',
  };
}
