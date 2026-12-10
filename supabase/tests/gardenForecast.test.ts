// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { createGardenForecastService, FORECAST_TIMEOUT_MS, formatGardenForecast, normalizeGardenForecast, validClimateZone } from "../functions/_shared/gardenForecast";

const now = new Date("2026-10-24T11:30:00Z");
const location = { locationName: "Uppsala", locationSource: "saved" as const };
const profile = { climate_zone: 3, location_lat: 59.858563, location_lon: 17.638927, location_name: "Uppsala" };
function fixture(start = "2026-10-23T22:00:00Z", hours = 74, updated = now): any {
  return {
    type: "Feature", geometry: { type: "Point", coordinates: [17.6389, 59.8586, 25] },
    properties: {
      meta: { updated_at: updated.toISOString(), units: { air_temperature: "celsius", precipitation_amount: "mm", wind_speed: "m/s" } },
      timeseries: Array.from({ length: hours }, (_, index) => {
        const time = Date.parse(start) + index * 3_600_000;
        return { time: new Date(time).toISOString(), data: {
          instant: { details: { air_temperature: time <= now.getTime() ? -8 : 5 + index % 4, wind_speed: 4 } },
          next_1_hours: { summary: { symbol_code: "cloudy" }, details: { precipitation_amount: 0.1 } },
          // Six-hour amounts overlap the hourly period and must never be added.
          next_6_hours: { details: { precipitation_amount: 600 } },
        } };
      }),
    },
  };
}
const normalize = (data: unknown) => normalizeGardenForecast(data, location, now);
afterEach(() => vi.useRealTimers());

describe("MET forecast normalization", () => {
  it("uses UTC instants through autumn DST, excludes past frost and sums complete future local days", () => {
    const result = normalize(fixture());
    expect(result).toMatchObject({ status: "available", source: "MET Norway", ...location, fetchedAt: now.toISOString() });
    expect(result.days.map(day => day.date)).toEqual(["2026-10-25", "2026-10-26"]);
    expect(result.days.map(day => day.rainMm)).toEqual([2.5, 2.4]);
    expect(result.current).toMatchObject({ at: "2026-10-24T11:00:00.000Z", tempC: -8, weatherCode: null });
    expect(result.next24Hours).toEqual({ from: "2026-10-24T12:00:00.000Z", to: "2026-10-25T11:00:00.000Z", minC: 5, maxC: 8 });
    expect(JSON.stringify(result)).not.toMatch(/latitude|longitude|59\.8586|17\.6389|geometry/);
  });

  it("recognizes the complete 23-hour local day at the spring clock change", () => {
    const spring = new Date("2026-03-28T12:30:00Z");
    const result = normalizeGardenForecast(fixture("2026-03-27T23:00:00Z", 73, spring), location, spring);
    expect(result.days.map(day => day.rainMm)).toEqual([2.3, 2.4]);
    expect(result.days[0].date).toBe("2026-03-29");
  });

  it("preserves unknown rainfall versus zero and never invents rain probability", () => {
    const data = fixture();
    for (const point of data.properties.timeseries) point.data.next_1_hours.details.precipitation_amount = 0;
    data.properties.timeseries.find((point: any) => point.time === "2026-10-25T06:00:00.000Z").data.next_1_hours.details.precipitation_amount = null;
    const result = normalize(data);
    expect(result.days[0].rainMm).toBeNull();
    expect(result.days[1].rainMm).toBe(0);
    expect(result.days.every(day => day.rainProbabilityPct === null)).toBe(true);
  });

  it.each(["air_temperature", "precipitation_amount", "wind_speed"])("rejects unverified %s units", field => {
    const data = fixture(); data.properties.meta.units[field] = "wrong";
    expect(normalize(data)).toMatchObject({ status: "unavailable", days: [], current: null, next24Hours: null, ...location });
  });

  it.each(["old-issue", "future-issue", "old-hours", "reordered", "duplicate", "local-timestamp", "invalid-date"])("rejects %s data without filling it from assumptions", failure => {
    const data = fixture();
    if (failure === "old-issue") data.properties.meta.updated_at = "2026-10-24T04:00:00Z";
    if (failure === "future-issue") data.properties.meta.updated_at = "2026-10-24T12:00:00Z";
    if (failure === "old-hours") data.properties.timeseries.forEach((point: any) => { point.time = new Date(Date.parse(point.time) - 7 * 86400_000).toISOString(); });
    if (failure === "reordered") data.properties.timeseries.reverse();
    if (failure === "duplicate") data.properties.timeseries[1].time = data.properties.timeseries[0].time;
    if (failure === "local-timestamp") data.properties.timeseries[0].time = "2026-10-24T00:00:00";
    if (failure === "invalid-date") data.properties.timeseries[0].time = "2026-02-30T00:00:00Z";
    expect(normalize(data)).toMatchObject({ status: "unavailable", days: [], current: null, next24Hours: null });
  });

  it("rejects numeric strings, infinities and out-of-range values without coercion", () => {
    const data = fixture();
    const point = data.properties.timeseries.find((item: any) => item.time === "2026-10-25T06:00:00.000Z");
    point.data.instant.details.air_temperature = "3";
    point.data.instant.details.wind_speed = Infinity;
    point.data.next_1_hours.details.precipitation_amount = -1;
    const result = normalize(data);
    expect(result.days).toHaveLength(1);
    expect(result.days[0].date).toBe("2026-10-26");
    expect(result.next24Hours).toBeNull();
  });

  it("withholds daily aggregates and future minima when hourly coverage has a gap", () => {
    const data = fixture();
    data.properties.timeseries = data.properties.timeseries.filter((item: any) => item.time !== "2026-10-25T06:00:00.000Z");
    const result = normalize(data);
    expect(result.next24Hours).toBeNull();
    expect(result.days.map(day => day.date)).toEqual(["2026-10-26"]);
  });

  it("does not substitute six-hour amounts or partial days for complete hourly daily data", () => {
    const data = fixture();
    for (const point of data.properties.timeseries) if (point.time >= "2026-10-25T00:00:00.000Z") delete point.data.next_1_hours;
    const result = normalize(data);
    expect(result.days).toEqual([]);
    expect(result.next24Hours).not.toBeNull();
  });

  it("does not present a current point older than two hours", () => {
    const data = fixture();
    data.properties.timeseries = data.properties.timeseries.filter((point: any) => Date.parse(point.time) < now.getTime() - 2 * 3_600_000 || Date.parse(point.time) > now.getTime());
    expect(normalize(data).current).toBeNull();
  });

  it("explains time windows, unknown values and unavailable weather in the model context", () => {
    const text = formatGardenForecast(normalize(fixture()));
    expect(text).toContain("hela framtida kalenderdygnet");
    expect(text).toContain("Ange ingen regnsumma eller dygnsminimum för idag");
    expect(text).toContain("Regnsannolikhet saknas");
    const missing = formatGardenForecast(normalize(null));
    expect(missing).toContain("Ingen verifierad väderprognos");
    expect(missing).toContain("Tidigare chattmeddelanden får inte fylla luckan");
  });

  it.each([0, 9, 2.5, "3", null, undefined, NaN, Infinity])("does not invent a valid zone from %s", value => expect(validClimateZone(value)).toBeNull());
});

describe("server provider access and cache", () => {
  it("prefers saved coordinates, rounds to four decimals and identifies the application", async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json(fixture()));
    const service = createGardenForecastService({ fetcher, now: () => now });
    const result = await service(profile);
    expect(fetcher.mock.calls[0][0]).toBe("https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=59.8586&lon=17.6389");
    expect(fetcher.mock.calls[0][1].headers.get("User-Agent")).toBe("Odlingsdagboken/1.0 (+https://odlingsdagboken.com)");
    expect(result).toMatchObject({ locationName: "Uppsala", locationSource: "saved" });
  });

  it.each([
    [{ climate_zone: 3, location_lat: 999, location_lon: 18 }, "58.4100", "15.6200", "zone"],
    [{ climate_zone: 2.5 }, "58.4100", "15.6200", "regional"],
    [{ climate_zone: 8 }, "67.8600", "20.2200", "zone"],
    [{ location_lat: 0, location_lon: 0 }, "0.0000", "0.0000", "saved"],
  ])("validates coordinates and zones before fallback for %s", async (input, lat, lon, source) => {
    const fetcher = vi.fn().mockResolvedValue(Response.json(fixture()));
    const service = createGardenForecastService({ fetcher, now: () => now });
    const result = await service(input);
    expect(fetcher.mock.calls[0][0]).toContain(`lat=${lat}&lon=${lon}`);
    expect(result.locationSource).toBe(source);
  });

  it("respects both thirty minutes and Expires, revalidates with Last-Modified, and attaches each caller's own label", async () => {
    let clock = new Date(now);
    const modified = "Sat, 24 Oct 2026 11:15:00 GMT";
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json(fixture(), { headers: { "Last-Modified": modified, Expires: "Sat, 24 Oct 2026 12:15:00 GMT" } }))
      .mockResolvedValueOnce(new Response(null, { status: 304, headers: { Expires: "Sat, 24 Oct 2026 12:20:00 GMT" } }));
    const service = createGardenForecastService({ fetcher, now: () => clock });
    const first = await service(profile);
    clock = new Date(now.getTime() + 31 * 60_000);
    const second = await service({ ...profile, location_name: "Annan ortetikett" });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(second.locationName).toBe("Annan ortetikett");
    expect(second.fetchedAt).toBe(first.fetchedAt);
    clock = new Date(now.getTime() + 46 * 60_000);
    const revalidated = await service(profile);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[1][1].headers.get("If-Modified-Since")).toBe(modified);
    expect(revalidated).toMatchObject({ status: "available", fetchedAt: clock.toISOString(), locationName: "Uppsala" });
    clock = new Date(now.getTime() + 60 * 60_000);
    await service(profile);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("coalesces requests without letting one cancelled account abort another caller", async () => {
    let complete: (response: Response) => void;
    let providerSignal: AbortSignal;
    const fetcher = vi.fn((_url, init) => { providerSignal = init.signal; return new Promise<Response>(resolve => { complete = resolve; }); });
    const service = createGardenForecastService({ fetcher, now: () => now });
    const cancel = new AbortController();
    const first = service(profile, { signal: cancel.signal });
    const rejected = expect(first).rejects.toMatchObject({ name: "AbortError" });
    const second = service({ ...profile, location_name: "Nästa konto" });
    cancel.abort();
    await rejected;
    expect(providerSignal!.aborted).toBe(false);
    complete!(Response.json(fixture()));
    expect(await second).toMatchObject({ status: "available", locationName: "Nästa konto" });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("does not bind an old cached payload to the validator of an invalid refresh", async () => {
    let clock = new Date(now);
    const accepted = "Sat, 24 Oct 2026 11:15:00 GMT";
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json(fixture(), { headers: { "Last-Modified": accepted } }))
      .mockResolvedValueOnce(Response.json({ properties: {} }, { headers: { "Last-Modified": "Sat, 24 Oct 2026 12:00:00 GMT" } }))
      .mockResolvedValueOnce(new Response(null, { status: 304 }));
    const service = createGardenForecastService({ fetcher, now: () => clock });
    await service(profile);
    clock = new Date(now.getTime() + 31 * 60_000);
    expect((await service(profile)).status).toBe("unavailable");
    clock = new Date(now.getTime() + 62 * 60_000);
    await service(profile);
    expect(fetcher.mock.calls[2][1].headers.get("If-Modified-Since")).toBe(accepted);
  });

  it("honors Expires even when the response body is malformed JSON", async () => {
    let clock = new Date(now);
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response("{", { headers: { Expires: "Sat, 24 Oct 2026 13:30:00 GMT" } }))
      .mockResolvedValueOnce(Response.json(fixture()));
    const service = createGardenForecastService({ fetcher, now: () => clock });
    expect((await service(profile)).status).toBe("unavailable");
    clock = new Date(now.getTime() + 31 * 60_000);
    await service(profile);
    expect(fetcher).toHaveBeenCalledOnce();
    clock = new Date(now.getTime() + 121 * 60_000);
    await service(profile);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("stops the provider when all readers cancel and does not cache their cancelled request", async () => {
    const fetcher = vi.fn((_url, init) => new Promise<Response>((_resolve, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true })));
    const service = createGardenForecastService({ fetcher, now: () => now });
    const cancel = new AbortController();
    const result = service(profile, { signal: cancel.signal });
    const rejected = expect(result).rejects.toMatchObject({ name: "AbortError" });
    cancel.abort(); await rejected;
    expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
    fetcher.mockImplementationOnce(async () => Response.json(fixture()));
    expect((await service(profile)).status).toBe("available");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("times out within nine seconds with provenance and no fabricated weather", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn((_url, init) => new Promise<Response>((_resolve, reject) => init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true })));
    const service = createGardenForecastService({ fetcher, now: () => now });
    const result = service(profile);
    await vi.advanceTimersByTimeAsync(FORECAST_TIMEOUT_MS);
    expect(await result).toMatchObject({ status: "unavailable", locationName: "Uppsala", locationSource: "saved", days: [], current: null, next24Hours: null });
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([403, 429, 500, 304])("returns unavailable on unusable HTTP %s with no cached payload", async status => {
    const service = createGardenForecastService({ fetcher: vi.fn().mockResolvedValue(new Response(null, { status })), now: () => now });
    expect(await service(profile)).toMatchObject({ status: "unavailable", locationSource: "saved" });
  });
});
