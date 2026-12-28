// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { checkGardenAiBudget } from "../../supabase/functions/_shared/gardenAiBudget";

const heavy = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
const free = "00000000-0000-4000-8000-000000000003";
let db: PGlite;

const file = (path: string) => readFile(new URL(`../../supabase/${path}`, import.meta.url), "utf8");
/** The last reserve_garden_ai definition in a file, so the test runs the real SQL. */
async function reserveFunction(path: string) {
  const sql = await file(path);
  const lower = sql.toLowerCase();
  const head = Math.max(lower.lastIndexOf("create or replace function public.reserve_garden_ai("),
    lower.lastIndexOf("create function public.reserve_garden_ai("));
  const end = sql.indexOf("$$;", sql.indexOf("$$", head) + 2);
  return sql.slice(head, end + 3).replace(/^create function/i, "create or replace function");
}
async function reserve(user: string, freeQuestion = false) {
  return (await db.query<{ r: string }>("select public.reserve_garden_ai($1, $2) r", [user, freeQuestion])).rows[0].r;
}
/** Sets how many calls a user has made today, as if spread over the day. */
async function usedToday(user: string, calls: number) {
  await db.query(`insert into public.garden_ai_counters values ($1, date_trunc('day', now(), 'UTC'), $2)
    on conflict (scope) do update set window_start = excluded.window_start, calls = excluded.calls`, [`user-day/${user}`, calls]);
  await db.query("delete from public.garden_ai_counters where scope = $1", [`user/${user}`]);
}
const counter = async (scope: string) =>
  (await db.query<{ calls: number }>("select calls from public.garden_ai_counters where scope = $1", [scope])).rows[0]?.calls ?? 0;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create table public.gro_usage(user_id uuid not null, usage_date date not null, message_count integer not null default 0,
      created_at timestamptz not null default now(), updated_at timestamptz not null default now(), primary key (user_id, usage_date));
  `);
  await db.exec(await file("migrations/20261205125900_reserve_garden_ai.sql"));
}, 30000);
afterAll(() => db?.close());

describe("before the migration", () => {
  it("lets one account keep calling after 150 calls in a day", async () => {
    await usedToday(heavy, 500);
    expect(await reserve(heavy)).toBe("ok");
  });
});

describe("after the migration", () => {
  beforeAll(async () => {
    await db.exec(await reserveFunction("migrations/20261214230000_admin_premium_and_import_limits.sql"));
  });
  beforeEach(async () => {
    await db.exec("delete from public.garden_ai_counters; delete from public.gro_usage;");
  });

  it("allows 150 calls a day per account, then refuses that account only", async () => {
    await usedToday(heavy, 149);
    expect(await reserve(heavy)).toBe("ok");
    await usedToday(heavy, 150);
    expect(await reserve(heavy)).toBe("daily");
    expect(await reserve(other)).toBe("ok");
    expect(await counter("global")).toBe(2);
  });

  it("uses no free question, burst or global budget for a refused call", async () => {
    await usedToday(free, 150);
    expect(await reserve(free, true)).toBe("daily");
    expect((await db.query("select * from public.gro_usage")).rows).toEqual([]);
    expect(await counter(`user/${free}`)).toBe(0);
    expect(await counter("global")).toBe(0);
  });

  it("keeps the three free questions and the per-minute limit as before", async () => {
    expect([await reserve(free, true), await reserve(free, true), await reserve(free, true), await reserve(free, true)])
      .toEqual(["ok", "ok", "ok", "free"]);
    for (let i = 0; i < 8; i += 1) await reserve(other);
    expect(await reserve(other)).toBe("burst");
    expect(await counter(`user-day/${other}`)).toBe(8);
  });

  it("starts a new count the next day", async () => {
    await db.query(`insert into public.garden_ai_counters values ($1, date_trunc('day', now(), 'UTC') - interval '1 day', 150)`, [`user-day/${heavy}`]);
    expect(await reserve(heavy)).toBe("ok");
    expect(await counter(`user-day/${heavy}`)).toBe(1);
  });

  it("is callable by the service role only", async () => {
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await expect(reserve(heavy)).rejects.toThrow(/permission denied/);
      await db.exec("reset role");
    }
  });

  it("tells the app why it refused", async () => {
    const response = await checkGardenAiBudget({ rpc: async () => ({ data: "daily", error: null }) }, heavy, {});
    expect(response?.status).toBe(429);
    expect(await response?.json()).toEqual({ error: "daily_limit_reached", message: "Du har använt dagens AI-frågor. Gro svarar igen i morgon." });
  });

  it("restores the previous function on rollback", async () => {
    await db.exec(await reserveFunction("rollback/20261214230000_admin_premium_and_import_limits.rollback.sql"));
    await usedToday(heavy, 500);
    expect(await reserve(heavy)).toBe("ok");
  });
});
