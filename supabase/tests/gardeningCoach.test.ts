// @vitest-environment node
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { GardenForecast } from "../functions/_shared/gardenForecast";

const mocks = vi.hoisted(() => ({
  serve: vi.fn(), getUser: vi.fn(), from: vi.fn(), env: vi.fn(), forecast: vi.fn(), budget: vi.fn(), bundle: vi.fn(),
}));
vi.mock("https://deno.land/std@0.168.0/http/server.ts", () => ({ serve: mocks.serve }));
vi.mock("https://esm.sh/@supabase/supabase-js@2", () => ({ createClient: () => ({ auth: { getUser: mocks.getUser }, from: mocks.from }) }));
vi.mock("../functions/_shared/gardenAiBudget", () => ({ checkGardenAiBudget: mocks.budget }));
vi.mock("../functions/_shared/bundleEntitlement", () => ({ readBundleAccess: mocks.bundle }));
vi.mock("../functions/_shared/gardenForecast", async original => ({ ...await original<typeof import("../functions/_shared/gardenForecast")>(), fetchGardenForecast: mocks.forecast }));

let handler: (request: Request) => Promise<Response>;
const profile = { display_name: "Testodlare", climate_zone: 3, location_lat: 59.8586, location_lon: 17.6389, location_name: "Uppsala", subscription_status: "free", preferences: {} };
const weather: GardenForecast = {
  status: "available", source: "MET Norway", locationName: "Uppsala", locationSource: "saved",
  fetchedAt: "2026-12-10T12:30:00.000Z", days: [],
  current: { at: "2026-12-10T12:00:00.000Z", tempC: 4, windMs: 2, weatherCode: null },
  next24Hours: { from: "2026-12-10T13:00:00.000Z", to: "2026-12-11T12:00:00.000Z", minC: -2, maxC: 5 },
};
type Query = { table: string; selected: string; filters: [string, unknown][] };
let queries: Query[];
let results: Record<string, { data: unknown; error: unknown }>;
const request = (body: unknown, signal?: AbortSignal) => new Request("https://example.invalid/functions/v1/gardening-coach", { method: "POST", headers: { Authorization: "Bearer user-token", "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
const gatewayText = 'data: {"choices":[{"delta":{"content":"Känn på jorden."}}]}\n\ndata: [DONE]\n\n';

beforeAll(async () => {
  vi.stubGlobal("Deno", { env: { get: mocks.env } });
  await import("../functions/gardening-coach/index");
  handler = mocks.serve.mock.calls[0][0];
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("Deno", { env: { get: mocks.env } });
  mocks.env.mockImplementation(key => key === "LOVABLE_API_KEY" ? undefined : "test-config");
  mocks.getUser.mockResolvedValue({ data: { user: { id: "actual-owner" } }, error: null });
  mocks.forecast.mockResolvedValue(weather);
  mocks.budget.mockResolvedValue(null);
  mocks.bundle.mockResolvedValue({ active: false, until: null });
  queries = [];
  results = { profiles: { data: profile, error: null }, reminder_settings: { data: { settings: {} }, error: null } };
  mocks.from.mockImplementation(table => {
    const record = { table, selected: "", filters: [] as [string, unknown][] };
    queries.push(record);
    const result = () => results[table] ?? { data: [], error: null };
    const builder = {
      select: (selected: string) => { record.selected = selected; return builder; },
      eq: (field: string, value: unknown) => { record.filters.push([field, value]); return builder; },
      order: () => builder, limit: () => builder,
      maybeSingle: async () => result(),
      then: (resolve: (value: ReturnType<typeof result>) => unknown) => Promise.resolve(result()).then(resolve),
    };
    return builder;
  });
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response(gatewayText, { headers: { "Content-Type": "text/event-stream" } })));
});
afterEach(() => vi.unstubAllGlobals());

describe("authenticated forecast-only access", () => {
  it("returns saved-profile MET weather with no-store without any AI key, budget, premium or cultivation query", async () => {
    const response = await handler(request({ intent: "weather_context", user_id: "someone-else", climate_zone: 8, latitude: 0, weather: { rainMm: 999 } }));
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ weather });
    expect(queries).toHaveLength(1);
    expect(queries[0]).toMatchObject({ table: "profiles", filters: [["user_id", "actual-owner"]] });
    expect(mocks.forecast).toHaveBeenCalledWith(profile, { signal: expect.any(AbortSignal) });
    expect(mocks.bundle).not.toHaveBeenCalled();
    expect(mocks.budget).not.toHaveBeenCalled();
    expect(mocks.env).not.toHaveBeenCalledWith("LOVABLE_API_KEY");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("still requires verified authentication", async () => {
    const absent = new Request("https://example.invalid", { method: "POST", body: '{"intent":"weather_context"}' });
    const unauthenticated = await handler(absent);
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.headers.get("X-Gro-Weather-Version")).toBe("2026-12-10-met-v1");
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: new Error("expired") });
    expect((await handler(request({ intent: "weather_context" }))).status).toBe(401);
    expect(mocks.from).not.toHaveBeenCalled();
    expect(mocks.forecast).not.toHaveBeenCalled();
    expect(mocks.budget).not.toHaveBeenCalled();
  });

  it.each([null, new Error("database unavailable")])("fails safely when own profile is absent or unreadable (%s)", async error => {
    results.profiles = { data: null, error };
    const response = await handler(request({ intent: "weather_context" }));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "Din profil kunde inte hämtas. Försök igen." });
    expect(mocks.forecast).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps provenance when the provider is unavailable, without spending AI budget on fallback", async () => {
    const unavailable = { ...weather, status: "unavailable", current: null, next24Hours: null, days: [] };
    mocks.forecast.mockResolvedValue(unavailable);
    const response = await handler(request({ intent: "weather_context" }));
    expect(await response.json()).toEqual({ weather: unavailable });
    expect(mocks.budget).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("Gro grounded chat", () => {
  beforeEach(() => mocks.env.mockImplementation(() => "test-config"));

  it("keeps the existing model and budget, uses only own cultivation rows and prefixes verified weather", async () => {
    results.sowings = { data: [{ variety: "Ringblomma", crop_key: "ringblomma", plant_kind: "ornamental", sow_date: "2026-04-04", transplant_date: "2026-05-15", status: "transplanted", type: "indoor", beds: { name: "Växthus" } }], error: null };
    const response = await handler(request({ messages: [{ role: "user", content: "Vad bör jag göra?" }], weather: { minC: -90 }, user_id: "someone-else" }));
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("text/event-stream");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.text()).toBe(`data: ${JSON.stringify({ type: "weather_context", weather })}\n\n${gatewayText}`);
    expect(mocks.budget).toHaveBeenCalledWith(expect.anything(), "actual-owner", expect.anything(), true);
    expect(queries.every(query => query.filters.some(([field, value]) => field === "user_id" && value === "actual-owner"))).toBe(true);
    expect(queries.find(query => query.table === "sowings")?.selected).toContain("crop_key, plant_kind, sow_date, transplant_date");
    const sent = JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string);
    expect(sent).toMatchObject({ model: "google/gemini-2.5-pro", max_tokens: 1800, stream: true });
    const context = sent.messages[0].content;
    expect(context).toContain("Ringblomma");
    expect(context).toContain("ornamental");
    expect(context).toContain("registrerat utplanteringsdatum 2026-05-15");
    expect(context).toContain("Regn vattnar inte växter under tak");
    expect(context).toContain("bestämmer inte sista vårfrosten");
    expect(context).not.toContain("Zon 1: sista frost");
    expect(context).not.toMatch(/59\.8586|17\.6389|latitude|longitude|-90/);
  });

  it("distinguishes failed cultivation reads from an empty garden and blocks unsupported weather claims", async () => {
    results.sowings = { data: null, error: new Error("database unavailable") };
    mocks.forecast.mockResolvedValue({ ...weather, status: "unavailable", days: [], current: null, next24Hours: null });
    const response = await handler(request({ messages: [{ role: "user", content: "Behöver min odling vatten?" }] }));
    await response.text();
    const context = JSON.parse(vi.mocked(fetch).mock.calls[0][1]!.body as string).messages[0].content;
    expect(context).toContain("### Sådder (underlag saknas)");
    expect(context).not.toContain("Inga sådder");
    expect(context).toContain("Ingen verifierad väderprognos finns");
    expect(context).toContain("Ange INTE temperatur, regnmängd");
  });

  it("does not contact the gateway when the existing budget rejects the question", async () => {
    mocks.budget.mockResolvedValue(Response.json({ error: "free_limit_reached" }, { status: 429 }));
    expect((await handler(request({ messages: [{ role: "user", content: "Fråga" }] }))).status).toBe(429);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not spend AI budget or open a gateway stream after a cancelled weather request", async () => {
    const cancel = new AbortController();
    mocks.forecast.mockImplementation(async () => { cancel.abort(); throw cancel.signal.reason; });
    const response = await handler(request({ messages: [{ role: "user", content: "Fråga" }] }, cancel.signal));
    expect(response.status).toBe(499);
    expect(mocks.budget).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
