// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const admin = "00000000-0000-4000-8000-000000000001";
const member = "00000000-0000-4000-8000-000000000002";
const referrer = "00000000-0000-4000-8000-000000000003";
const oldMember = "00000000-0000-4000-8000-000000000004";
let db: PGlite;

const file = (path: string) => readFile(new URL(`../../supabase/${path}`, import.meta.url), "utf8");
/** The last definition of one function in a migration, so the test runs the real SQL. */
async function fn(migration: string, name: string) {
  const sql = await file(`migrations/${migration}`);
  const start = sql.toLowerCase().lastIndexOf(`create or replace function public.${name}(`);
  const tag = /\bAS\s+(\$\w*\$)/i.exec(sql.slice(start))![1];
  const body = sql.indexOf(tag, start) + tag.length;
  return sql.slice(start, sql.indexOf(tag, body) + tag.length) + ";";
}
async function as(role: "anon" | "authenticated" | "service_role" | "postgres", user = "") {
  await db.exec(`reset role;${role === "postgres" ? "" : `set role ${role};`}
    select set_config('request.jwt.claim.sub','${user}',false);`);
}
async function profile(id: string) {
  await as("postgres");
  return (await db.query<{ subscription_status: string; premium_expires_at: string | null }>(
    "select subscription_status, premium_expires_at from profiles where user_id=$1", [id])).rows[0];
}
async function attempt(sql: string, params: unknown[] = []) {
  try { await db.query(sql, params); return "ok"; } catch (error) { return (error as Error).message; }
}
const daysLeft = (iso: string) => Math.round((new Date(iso).getTime() - Date.now()) / 86_400_000);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on all functions in schema auth to anon, authenticated, service_role;
    create schema storage; create table storage.buckets(id text primary key, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    insert into storage.buckets(id, public) values ('plant-photos',false),('blog-images',true),('seo-plant-images',true),('email-assets',true);
    create type app_role as enum ('admin','moderator','user');
    create table user_roles(user_id uuid, role app_role);
    create function has_role(_user_id uuid, _role app_role) returns boolean language sql stable security definer set search_path=public
      as $$select exists(select 1 from public.user_roles where user_id=_user_id and role=_role)$$;
    create table profiles(user_id uuid primary key, display_name text, subscription_status text not null default 'free',
      premium_expires_at timestamptz, referral_code text, referred_by text, created_at timestamptz not null default now());
    create table referrals(id uuid primary key default gen_random_uuid(), referrer_user_id uuid, referred_user_id uuid, rewarded boolean);
    create table beds(user_id uuid, created_at timestamptz); create table sowings(user_id uuid, created_at timestamptz);
    create table harvests(user_id uuid, created_at timestamptz); create table plant_photos(user_id uuid, created_at timestamptz);
    create table seed_inventory(user_id uuid); create table pest_logs(user_id uuid);
    insert into user_roles values ('${admin}','admin');
    insert into profiles(user_id, referral_code, created_at) values ('${admin}','ADMIN',now()), ('${member}','MEMBER',now()),
      ('${referrer}','REF1',now() - interval '1 year'), ('${oldMember}','OLD',now() - interval '30 days');
    grant usage on schema public to anon, authenticated, service_role;
    grant select, update on profiles to authenticated;
  `);
  for (const [migration, name] of [
    ["20260305105124_c71fbbc3-36c3-42db-bf90-cafda357b41a.sql", "grant_premium_days"],
    ["20260305105124_c71fbbc3-36c3-42db-bf90-cafda357b41a.sql", "process_referral"],
    ["20260330064357_a7ab53d1-c750-4e65-aa7d-0269ea5ecd07.sql", "prevent_subscription_selfmod"],
    ["20260411084804_10cb1f69-52b4-473e-aa16-e2255ce370fe.sql", "protect_subscription_fields"],
    ["20260328225857_3e6141fb-b44e-4761-9dd2-31874d13938e.sql", "get_user_activity_stats"],
  ]) await db.exec(await fn(migration, name));
  await db.exec(`
    create trigger trg_prevent_subscription_selfmod before update on profiles for each row execute function prevent_subscription_selfmod();
    create trigger protect_profiles_subscription before update on profiles for each row execute function protect_subscription_fields();
    grant execute on all functions in schema public to anon, authenticated, service_role;
  `);
  // Grants as production has them today (20260712203956).
  await db.exec(`
    revoke execute on function grant_premium_days(uuid, integer) from public, anon, authenticated;
    revoke execute on function get_user_activity_stats() from public, anon, authenticated;
    revoke execute on function process_referral(text, uuid) from public, anon;
    grant execute on function process_referral(text, uuid) to authenticated;
  `);
}, 30000);
afterAll(() => db?.close());

describe("before the migration", () => {
  it("leaves every admin premium button without effect", async () => {
    await as("authenticated", admin);
    expect(await attempt("select grant_premium_days($1, 30)", [member])).toMatch(/permission denied/);
    await db.query("update profiles set subscription_status='premium', premium_expires_at=null where user_id=$1", [member]);
    expect((await profile(member)).subscription_status).toBe("free");
    await as("authenticated", admin);
    expect(await attempt("select * from get_user_activity_stats()")).toMatch(/permission denied/);
  });

  it("lets a member attach someone else's account to a referral", async () => {
    await as("authenticated", member);
    expect((await db.query<{ ok: boolean }>("select process_referral('REF1', $1) ok", [oldMember])).rows[0].ok).toBe(true);
    await as("postgres");
    await db.exec("delete from referrals; update profiles set referred_by = null;");
  });
});

describe("after the migration", () => {
  beforeAll(async () => {
    await as("postgres");
    await db.exec(await file("migrations/20261214140000_admin_premium_and_import_limits.sql"));
  });

  it("lets an admin grant days, lifetime and remove premium", async () => {
    await as("authenticated", admin);
    await db.query("select admin_set_premium($1, 'days', 30)", [member]);
    let row = await profile(member);
    expect(row.subscription_status).toBe("premium");
    expect(daysLeft(row.premium_expires_at!)).toBe(30);

    await as("authenticated", admin);
    await db.query("select admin_set_premium($1, 'days', 7)", [member]);
    expect(daysLeft((await profile(member)).premium_expires_at!)).toBe(37);

    await as("authenticated", admin);
    await db.query("select admin_set_premium($1, 'lifetime')", [member]);
    expect(await profile(member)).toEqual({ subscription_status: "premium", premium_expires_at: null });

    await as("authenticated", admin);
    await db.query("select admin_set_premium($1, 'free')", [member]);
    expect(await profile(member)).toEqual({ subscription_status: "free", premium_expires_at: null });
  });

  it("refuses members, anonymous callers and bad input", async () => {
    await as("authenticated", member);
    expect(await attempt("select admin_set_premium($1, 'lifetime')", [member])).toMatch(/Endast administratörer/);
    await as("anon");
    expect(await attempt("select admin_set_premium($1, 'lifetime')", [member])).toMatch(/permission denied/);
    await as("authenticated", admin);
    expect(await attempt("select admin_set_premium($1, 'days', 0)", [member])).toMatch(/mellan 1 och 3650/);
    await as("authenticated", admin);
    expect(await attempt("select admin_set_premium($1, 'forever')", [member])).toMatch(/Okänt läge/);
    expect((await profile(member)).subscription_status).toBe("free");
  });

  it("still reverts subscription changes members write directly, also in the same transaction", async () => {
    await as("authenticated", member);
    await db.query("update profiles set subscription_status='premium', premium_expires_at=now()+interval '9 years' where user_id=$1", [member]);
    expect((await profile(member)).subscription_status).toBe("free");

    await as("authenticated", admin);
    await db.exec(`begin; select admin_set_premium('${admin}', 'days', 1);
      update profiles set premium_expires_at = now() + interval '9 years' where user_id = '${admin}'; commit;`);
    expect(daysLeft((await profile(admin)).premium_expires_at!)).toBe(1);
  });

  it("gives the activity stats back to admins only", async () => {
    await as("authenticated", admin);
    expect((await db.query("select * from get_user_activity_stats()")).rows.length).toBe(4);
    await as("authenticated", member);
    expect((await db.query("select * from get_user_activity_stats()")).rows.length).toBe(0);
  });

  it("accepts a referral only for the caller's own new account", async () => {
    await as("authenticated", member);
    expect((await db.query<{ ok: boolean }>("select process_referral('REF1', $1) ok", [oldMember])).rows[0].ok).toBe(false);
    await as("authenticated", oldMember);
    expect((await db.query<{ ok: boolean }>("select process_referral('REF1', $1) ok", [oldMember])).rows[0].ok).toBe(false);
    await as("anon");
    expect(await attempt("select process_referral('REF1', $1)", [member])).toMatch(/permission denied/);
    await as("authenticated", member);
    expect((await db.query<{ ok: boolean }>("select process_referral('REF1', $1) ok", [member])).rows[0].ok).toBe(true);
  });

  it("caps product imports per user and per day, for the service role only", async () => {
    await as("authenticated", admin);
    expect(await attempt("select reserve_product_import($1)", [admin])).toMatch(/permission denied/);
    await as("service_role");
    const results: boolean[] = [];
    for (let i = 0; i < 31; i += 1) {
      results.push((await db.query<{ ok: boolean }>("select reserve_product_import($1) ok", [admin])).rows[0].ok);
    }
    expect(results.slice(0, 30).every(Boolean)).toBe(true);
    expect(results[30]).toBe(false);
    for (let i = 0; i < 169; i += 1) await db.query("select reserve_product_import($1)", [`00000000-0000-4000-8000-${String(100 + i).padStart(12, "0")}`]);
    expect((await db.query<{ ok: boolean }>("select reserve_product_import($1) ok", [member])).rows[0].ok).toBe(false);
  });

  it("limits uploads in every bucket", async () => {
    await as("postgres");
    const { rows } = await db.query<{ id: string; file_size_limit: string; allowed_mime_types: string[] }>(
      "select id, file_size_limit, allowed_mime_types from storage.buckets order by id");
    const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
    expect(Number(byId["plant-photos"].file_size_limit)).toBe(15 * 1024 * 1024);
    expect(byId["plant-photos"].allowed_mime_types).toContain("image/heic");
    for (const id of ["blog-images", "seo-plant-images", "email-assets"]) {
      expect(Number(byId[id].file_size_limit)).toBe(10 * 1024 * 1024);
      expect(byId[id].allowed_mime_types).not.toContain("image/svg+xml");
    }
  });

  it("rolls back to the previous functions", async () => {
    await as("postgres");
    await db.exec(await file("rollback/20261214140000_admin_premium_and_import_limits.rollback.sql"));
    expect((await db.query<{ n: number }>("select count(*)::int n from pg_proc where proname in ('admin_set_premium','reserve_product_import')")).rows[0].n).toBe(0);
    await as("authenticated", member);
    expect((await db.query<{ ok: boolean }>("select process_referral('REF1', $1) ok", [oldMember])).rows[0].ok).toBe(true);
  });
});
