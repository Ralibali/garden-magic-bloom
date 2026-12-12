import type { ForecastProfile, ForecastLocationSource } from './gardenForecast.ts';

export interface NotificationHour {
  at: number;
  tempC: number | null;
  rainMm: number | null;
  hourlyPeriod: boolean;
}
export interface NotificationWeather {
  source: 'MET Norway';
  fetchedAt: string;
  night: { date: string; from: string; to: string; minC: number } | null;
  rainLaterToday: { from: string; to: string; mm: number } | null;
}
const HOUR_MS = 3_600_000;
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', hour: '2-digit', hourCycle: 'h23' });
const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', year: 'numeric', month: '2-digit', day: '2-digit' });
const shortDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm', day: 'numeric', month: 'short' });
const localHour = (at: number) => Number(clock.format(new Date(at)));
const nightHour = (at: number) => localHour(at) >= 18 || localHour(at) <= 9;

/** Only complete, future hourly windows. UTC stepping preserves the repeated/missing DST hour. */
export function summarizeNotificationWeather(
  data: { updatedAt: number; hours: NotificationHour[] } | null,
  _location: unknown,
  now: Date,
  fetchedAt: Date,
): NotificationWeather {
  const result: NotificationWeather = { source: 'MET Norway', fetchedAt: fetchedAt.toISOString(), night: null, rainLaterToday: null };
  if (!data || data.updatedAt > now.getTime() + 300_000 || now.getTime() - data.updatedAt > 6 * HOUR_MS) return result;
  const byTime = new Map(data.hours.map(hour => [hour.at, hour]));
  const firstFutureHour = Math.floor(now.getTime() / HOUR_MS) * HOUR_MS + HOUR_MS;
  let firstNightHour = firstFutureHour;
  while (!nightHour(firstNightHour)) firstNightHour += HOUR_MS;
  const nightTimes: number[] = [];
  for (let at = firstNightHour; nightHour(at) && nightTimes.length < 20; at += HOUR_MS) nightTimes.push(at);
  const temperatures = nightTimes.map(at => byTime.get(at)?.tempC ?? null);
  if (nightTimes.length && temperatures.every((value): value is number => value !== null)) {
    const lastHour = nightTimes[nightTimes.length - 1];
    result.night = { date: date.format(new Date(lastHour)), from: new Date(firstNightHour).toISOString(), to: new Date(lastHour).toISOString(), minC: Math.min(...temperatures) };
  }

  const today = date.format(now);
  const rainTimes: number[] = [];
  for (let at = firstFutureHour; date.format(new Date(at)) === today && rainTimes.length < 25; at += HOUR_MS) rainTimes.push(at);
  const rain = rainTimes.map(at => { const hour = byTime.get(at); return hour?.hourlyPeriod ? hour.rainMm : null; });
  if (rainTimes.length && rain.every((value): value is number => value !== null)) {
    result.rainLaterToday = {
      from: new Date(firstFutureHour).toISOString(),
      to: new Date(rainTimes[rainTimes.length - 1] + HOUR_MS).toISOString(),
      mm: Math.round(rain.reduce((sum, mm) => sum + mm, 0) * 1000) / 1000,
    };
  }
  return result;
}

export type NotificationLocation = { locationName: string; locationSource: ForecastLocationSource; lat: number; lon: number };

/** The same four-decimal coordinate key as MET; do not merge neighbours into the first user's forecast. */
export function groupForecastProfiles<T extends ForecastProfile>(profiles: T[], resolve: (profile: ForecastProfile) => NotificationLocation) {
  const groups = new Map<string, { users: T[] }>();
  for (const profile of profiles) {
    const location = resolve(profile);
    const key = `${location.lat.toFixed(4)},${location.lon.toFixed(4)}`;
    if (!groups.has(key)) groups.set(key, { users: [] });
    groups.get(key)!.users.push(profile);
  }
  return groups;
}

export function notificationFrostText(weather: NotificationWeather, location: NotificationLocation): string | null {
  if (!weather.night || weather.night.minC > 2) return null;
  const place = location.locationSource === 'saved' ? `vid ${location.locationName}` : `i en regional prognos för ${location.locationName}`;
  const temperature = weather.night.minC.toLocaleString('sv-SE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `Ner mot ${temperature} °C natten mot ${shortDate.format(new Date(weather.night.to))} ${place} (MET Norway). Kontrollera känsliga plantor och skydda vid behov.`;
}

export function notificationRainHint(weather: NotificationWeather, location: NotificationLocation): string {
  if (!weather.rainLaterToday || weather.rainLaterToday.mm < 8) return '';
  const scope = location.locationSource === 'saved' ? '' : ' regionalt';
  return ` (regn väntas${scope} senare i dag enligt MET Norway – känn på jorden ute)`;
}
