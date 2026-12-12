// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createGardenForecastService, resolveForecastLocation } from '../functions/_shared/gardenForecast';
import { groupForecastProfiles, notificationFrostText, notificationRainHint } from '../functions/_shared/gardenNotificationForecast';

const HOUR = 3_600_000;
const profile = { climate_zone: 3, location_lat: 58.4123, location_lon: 15.6234, location_name: 'Linköping' };
function fixture(now: Date, count = 80) {
  const start = Math.floor(now.getTime() / HOUR) * HOUR - 12 * HOUR;
  return { properties: {
    meta: { updated_at: now.toISOString(), units: { air_temperature: 'celsius', precipitation_amount: 'mm', wind_speed: 'm/s' } },
    timeseries: Array.from({ length: count }, (_, index) => ({
      time: new Date(start + index * HOUR).toISOString(),
      data: {
        instant: { details: { air_temperature: start + index * HOUR <= now.getTime() ? -20 : 6, wind_speed: 2 } },
        next_1_hours: { details: { precipitation_amount: 1 } },
        next_6_hours: { details: { precipitation_amount: 999 } },
      },
    })),
  } };
}
function serviceFor(now: Date, change?: (data: ReturnType<typeof fixture>) => void) {
  const data = fixture(now); change?.(data);
  const fetcher = vi.fn().mockResolvedValue(Response.json(data));
  return { service: createGardenForecastService({ fetcher, now: () => now }), fetcher, data };
}
afterEach(() => vi.useRealTimers());

describe('future MET notification windows', () => {
  it('ignores past frost and selects only the next night, not the next two nights or daytime lows', async () => {
    const now = new Date('2026-12-12T10:30:00Z');
    const { service } = serviceFor(now, data => {
      for (const point of data.properties.timeseries) {
        if (point.time === '2026-12-12T12:00:00.000Z' || point.time === '2026-12-13T21:00:00.000Z') point.data.instant.details.air_temperature = -10;
        if (point.time === '2026-12-13T05:00:00.000Z') point.data.instant.details.air_temperature = 1;
      }
    });
    const weather = await service.notifications(profile);
    expect(weather.night).toEqual({ date: '2026-12-13', from: '2026-12-12T17:00:00.000Z', to: '2026-12-13T08:00:00.000Z', minC: 1 });
    expect(weather.rainLaterToday).toEqual({ from: '2026-12-12T11:00:00.000Z', to: '2026-12-12T23:00:00.000Z', mm: 12 });
  });

  it('uses the remaining current night before09 with today as the event date', async () => {
    const now = new Date('2026-12-12T05:45:00Z');
    const { service } = serviceFor(now);
    const weather = await service.notifications(profile);
    expect(weather.night).toMatchObject({ date: '2026-12-12', from: '2026-12-12T06:00:00.000Z', to: '2026-12-12T08:00:00.000Z', minC: 6 });
  });

  it.each([
    ['2026-03-28T15:00:00Z', '2026-03-28T17:00:00.000Z', '2026-03-29T07:00:00.000Z', 15],
    ['2026-10-24T14:00:00Z', '2026-10-24T16:00:00.000Z', '2026-10-25T08:00:00.000Z', 17],
  ])('steps through the actual DST night for %s', async (value, from, to, expectedPoints) => {
    const now = new Date(value);
    const { service } = serviceFor(now, data => {
      const middle = data.properties.timeseries.find(point => point.time === '2026-10-25T01:00:00.000Z');
      if (middle) middle.data.instant.details.air_temperature = -2;
    });
    const weather = await service.notifications(profile);
    expect(weather.night).toMatchObject({ from, to });
    expect((Date.parse(weather.night!.to) - Date.parse(weather.night!.from)) / HOUR + 1).toBe(expectedPoints);
    if (expectedPoints === 17) expect(weather.night?.minC).toBe(-2);
  });

  it.each(['gap', 'null', 'string'])('withholds a night with incomplete or invalid temperatures (%s)', async failure => {
    const now = new Date('2026-12-12T10:30:00Z');
    const { service } = serviceFor(now, data => {
      const index = data.properties.timeseries.findIndex(point => point.time === '2026-12-13T05:00:00.000Z');
      if (failure === 'gap') data.properties.timeseries.splice(index, 1);
      else data.properties.timeseries[index].data.instant.details.air_temperature = (failure === 'null' ? null : '0') as unknown as number;
    });
    expect((await service.notifications(profile)).night).toBeNull();
  });

  it('preserves actual zero and refuses to replace an unknown rain amount with zero or a six-hour sum', async () => {
    const now = new Date('2026-12-12T10:30:00Z');
    const { service } = serviceFor(now, data => {
      for (const point of data.properties.timeseries) {
        point.data.instant.details.air_temperature = 0;
        point.data.next_1_hours.details.precipitation_amount = 0;
      }
    });
    const weather = await service.notifications(profile);
    expect(weather.night?.minC).toBe(0);
    expect(weather.rainLaterToday?.mm).toBe(0);
    const missing = serviceFor(now, data => {
      const point = data.properties.timeseries.find(point => point.time === '2026-12-12T12:00:00.000Z')!;
      point.data.next_1_hours.details.precipitation_amount = null as unknown as number;
    });
    expect((await missing.service.notifications(profile)).rainLaterToday).toBeNull();
  });

  it('does not present tomorrow rain as later today near midnight', async () => {
    const { service } = serviceFor(new Date('2026-12-12T22:30:00Z'));
    const weather = await service.notifications(profile);
    expect(weather.rainLaterToday).toBeNull();
    expect(weather.night?.from).toBe('2026-12-12T23:00:00.000Z');
  });

  it.each(['stale', 'future', 'units', 'duplicates'])('withholds weather on invalid provider data (%s)', async failure => {
    const now = new Date('2026-12-12T10:30:00Z');
    const { service } = serviceFor(now, data => {
      if (failure === 'stale') data.properties.meta.updated_at = '2026-12-12T02:00:00Z';
      if (failure === 'future') data.properties.meta.updated_at = '2026-12-12T11:00:00Z';
      if (failure === 'units') data.properties.meta.units.precipitation_amount = 'inch';
      if (failure === 'duplicates') data.properties.timeseries[1].time = data.properties.timeseries[0].time;
    });
    expect(await service.notifications(profile)).toMatchObject({ source: 'MET Norway', night: null, rainLaterToday: null });
  });

  it('shares Gro fetch/cache without changing Gro JSON or exposing one user location label to another', async () => {
    const now = new Date('2026-12-12T10:30:00Z');
    const { service, fetcher } = serviceFor(now);
    const gro = await service(profile);
    const weather = await service.notifications(profile);
    const other = await service({ ...profile, location_name: 'Andra kontots plats' });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(gro).not.toHaveProperty('night');
    expect(gro).not.toHaveProperty('rainLaterToday');
    expect(other.locationName).toBe('Andra kontots plats');
    expect(weather).not.toHaveProperty('locationName');
    expect(gro.source).toBe('MET Norway');
  });

  it('keeps neighbouring coordinates in separate groups and sanitizes invalid coordinates through the shared resolver', () => {
    const groups = groupForecastProfiles([profile, { ...profile, location_lat: 58.4199 }, { ...profile, location_name: 'Same point' }], resolveForecastLocation);
    expect(groups.size).toBe(2);
    expect([...groups.values()][0].users).toHaveLength(2);
    expect(resolveForecastLocation({ location_lat: 500, location_lon: 15, climate_zone: 3 })).toMatchObject({ locationSource: 'zone', lat: 58.41, lon: 15.62 });
    expect(resolveForecastLocation({ location_lat: 0, location_lon: 0 })).toMatchObject({ locationSource: 'saved', lat: 0, lon: 0 });
  });


  it('uses a conservative three-hour cache outside the inner Nordic area while respecting longer Expires', async () => {
    const start = new Date('2026-12-12T10:30:00Z');
    let now = start;
    const fetcher = vi.fn().mockImplementation(async () => Response.json(fixture(now)));
    const service = createGardenForecastService({ fetcher, now: () => now });
    const global = { location_lat: 40.7, location_lon: -74.0 };
    await service.notifications(global);
    now = new Date(start.getTime() + 31 * 60_000);
    await service(global);
    expect(fetcher).toHaveBeenCalledOnce();
    now = new Date(start.getTime() + 179 * 60_000);
    await service.notifications(global);
    expect(fetcher).toHaveBeenCalledOnce();
    now = new Date(start.getTime() + 180 * 60_000);
    await service.notifications(global);
    expect(fetcher).toHaveBeenCalledTimes(2);
    const extended = vi.fn().mockImplementation(async () => Response.json(fixture(now), { headers: { Expires: new Date(now.getTime() + 4 * HOUR).toUTCString() } }));
    const cached = createGardenForecastService({ fetcher: extended, now: () => now });
    await cached.notifications(global);
    now = new Date(now.getTime() + 181 * 60_000);
    await cached.notifications(global);
    expect(extended).toHaveBeenCalledOnce();
  });

  it('adds MET attribution and marks regional hints separately for each user', async () => {
    const { service } = serviceFor(new Date('2026-12-12T10:30:00Z'), data => { for (const point of data.properties.timeseries) point.data.instant.details.air_temperature = 0; });
    const weather = await service.notifications(profile);
    expect(notificationFrostText(weather, resolveForecastLocation(profile))).toContain('vid Linköping (MET Norway)');
    expect(notificationFrostText(weather, resolveForecastLocation({ climate_zone: 3 }))).toContain('regional prognos');
    expect(notificationRainHint(weather, resolveForecastLocation({ climate_zone: 3 }))).toContain('regionalt senare i dag enligt MET Norway');
    expect(notificationRainHint({ ...weather, rainLaterToday: null }, resolveForecastLocation(profile))).toBe('');
  });
});
