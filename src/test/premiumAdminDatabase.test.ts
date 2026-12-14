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
/** Creates an account the way Auth does: an auth.users row, then the signup trigger. */
async function signUp(id: string, opts: { referral?: string; confirmed?: boolean } = {}) {
  await as("postgres");
  await db.query("insert into auth.users(id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, $3, $4)", [
    id, `${id.slice(-4)}@example.test`, opts.confirmed ? new Date().toISOString() : null,
    JSON.stringify(opts.referral ? { name: "Test", referral_code: opts.referral } : { name: "Test" }),
  ]);
}
async function confirmEmail(id: string) {
  await as("postgres");
  await db.query("update auth.users set email_confirmed_at = now() where id = $1", [id]);
}
async function referralOf(id: string) {
  await as("postgres");
  return (await db.query<{ referrer_user_id: string; rewarded: boolean }>(
    "select referrer_user_id, rewarded from referrals where referred_user_id = $1", [id])).rows[0];
}
const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const daysLeft = (iso: string) => Math.round((new Date(iso).getTime() - Date.now()) / 86_400_000);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users(id uuid primary key, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb not null default '{}');
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to anon, authenticated, service_role;
    grant execute on all functions in schema auth to anon, authenticated, service_role;
    create schema storage; create table storage.buckets(id text primary key, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    insert into storage.buckets(id, public) values ('plant-photos',false),('blog-images',true),('seo-plant-images',true),('email-assets',true);
    -- A limit set by hand in the dashboard: the rollback must bring it back.
    update storage.buckets set file_size_limit = 2097152, allowed_mime_types = array['image/png'] where id = 'email-assets';
    create type app_role as enum ('admin','moderator','user');
    create table user_roles(user_id uuid, role app_role);
    create function has_role(_user_id uuid, _role app_role) returns boolean language sql stable security definer set search_path=public
      as $$select exists(select 1 from public.user_roles where user_id=_user_id and role=_role)$$;
    create table profiles(user_id uuid primary key, email text, display_name text, subscription_status text not null default 'free',
      premium_expires_at timestamptz, referral_code text, referred_by text, created_at timestamptz not null default now());
    create table referrals(id uuid primary key default gen_random_uuid(), referrer_user_id uuid not null, referred_user_id uuid not null unique,
      rewarded boolean not null default false, created_at timestamptz not null default now());
    alter table referrals enable row level security;
    create policy "Users can insert referrals" on referrals for insert to authenticated with check (auth.uid() = referred_user_id);
    create policy "Users can view own referrals" on referrals for select to authenticated using (auth.uid() = referrer_user_id or auth.uid() = referred_user_id);
    grant select, insert on referrals to authenticated;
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
    ["20260305105124_c71fbbc3-36c3-42db-bf90-cafda357b41a.sql", "generate_referral_code"],
    ["20260610221614_d84c4f45-3834-4a80-92ee-da316af11d73.sql", "handle_new_user"],
  ]) await db.exec(await fn(migration, name));
  await db.exec(`
    create trigger set_referral_code before insert on profiles for each row when (new.referral_code is null) execute function generate_referral_code();
    create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();
  `);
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

  it("records a legitimate referral but the subscription triggers undo the reward", async () => {
    await signUp(uid(50), { confirmed: true });
    const before = await profile(uid(50));
    const referrerBefore = await profile(referrer);
    await as("authenticated", uid(50));
    expect((await db.query<{ ok: boolean }>("select process_referral('REF1', $1) ok", [uid(50)])).rows[0].ok).toBe(true);
    expect(await profile(uid(50))).toEqual(before);
    expect(await profile(referrer)).toEqual(referrerBefore);
    await as("postgres");
    await db.exec(`delete from referrals; update profiles set referred_by = null; delete from profiles where user_id = '${uid(50)}';
      delete from user_roles where user_id = '${uid(50)}'; delete from auth.users;`);
  });
});

describe("after the migration", () => {
  beforeAll(async () => {
    await as("postgres");
    await db.exec(await file("migrations/20261214230000_admin_premium_and_import_limits.sql"));
  });

  it("lets an admin grant days, lifetime and remove premium", async () => {
    await as("authenticated", admin);
    await db.query("select admin_set_premium($1, 'days', 30)", [member]);
    const row = await profile(member);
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

  it("records a referral at sign-up and pays both accounts 7 days once the address is confirmed", async () => {
    const referrerBefore = await profile(referrer);
    expect(referrerBefore.subscription_status).toBe("free");
    await signUp(uid(60), { referral: "ref1" });
    const trial = await profile(uid(60));
    expect(daysLeft(trial.premium_expires_at!)).toBe(14);
    expect(await referralOf(uid(60))).toEqual({ referrer_user_id: referrer, rewarded: false });
    expect(await profile(referrer)).toEqual(referrerBefore);

    await confirmEmail(uid(60));
    expect(daysLeft((await profile(uid(60))).premium_expires_at!)).toBe(21);
    const paid = await profile(referrer);
    expect(paid.subscription_status).toBe("premium");
    expect(daysLeft(paid.premium_expires_at!)).toBe(7);
    expect((await referralOf(uid(60))).rewarded).toBe(true);

    // Confirming again (e.g. after an address change) pays nothing more.
    await as("postgres");
    await db.query("update auth.users set email_confirmed_at = null where id = $1", [uid(60)]);
    await confirmEmail(uid(60));
    expect(daysLeft((await profile(referrer)).premium_expires_at!)).toBe(7);
    expect(daysLeft((await profile(uid(60))).premium_expires_at!)).toBe(21);
  });

  it("pays at once when Auth creates the account confirmed", async () => {
    await signUp(uid(61), { referral: "REF1", confirmed: true });
    expect(daysLeft((await profile(uid(61))).premium_expires_at!)).toBe(21);
    expect(daysLeft((await profile(referrer)).premium_expires_at!)).toBe(14);
  });

  it("never shortens lifetime premium and ignores unknown or own codes", async () => {
    await as("authenticated", admin);
    await db.query("select admin_set_premium($1, 'lifetime')", [admin]);
    await signUp(uid(62), { referral: "ADMIN", confirmed: true });
    expect(await profile(admin)).toEqual({ subscription_status: "premium", premium_expires_at: null });
    expect(daysLeft((await profile(uid(62))).premium_expires_at!)).toBe(21);

    await signUp(uid(63), { referral: "FINNS", confirmed: true });
    expect(await referralOf(uid(63))).toBeUndefined();
    expect(daysLeft((await profile(uid(63))).premium_expires_at!)).toBe(14);
  });

  it("does not let a failing reward block sign-up or confirmation", async () => {
    await as("postgres");
    await db.exec(`alter function grant_referral_reward(uuid) rename to grant_referral_reward_saved;
      create function grant_referral_reward(uuid) returns boolean language plpgsql as $$begin raise exception 'boom'; end$$;`);
    await signUp(uid(64), { referral: "REF1" });
    await confirmEmail(uid(64));
    await as("postgres");
    expect((await db.query<{ c: string | null }>("select email_confirmed_at c from auth.users where id=$1", [uid(64)])).rows[0].c).not.toBeNull();
    expect((await referralOf(uid(64))).rewarded).toBe(false);
    await db.exec(`drop function grant_referral_reward(uuid); alter function grant_referral_reward_saved(uuid) rename to grant_referral_reward;`);
  });

  it("keeps referral rows and reward functions away from API callers", async () => {
    await as("authenticated", uid(65));
    expect(await attempt("insert into referrals(referrer_user_id, referred_user_id) values ($1, $2)", [referrer, uid(65)]))
      .toMatch(/row-level security/);
    for (const role of ["anon", "authenticated"] as const) {
      await as(role, member);
      expect(await attempt("select grant_referral_reward($1)", [member])).toMatch(/permission denied/);
      await as(role, member);
      expect(await attempt("select record_referral($1, 'REF1')", [member])).toMatch(/permission denied/);
      await as(role, member);
      expect(await attempt("select grant_referral_days($1, 365)", [member])).toMatch(/permission denied/);
    }
  });

  it("still pays through process_referral for app versions that call it with a session", async () => {
    await signUp(uid(66), { confirmed: true });
    const referrerDays = daysLeft((await profile(referrer)).premium_expires_at!);
    await as("authenticated", uid(66));
    expect((await db.query<{ ok: boolean }>("select process_referral('REF1', $1) ok", [uid(66)])).rows[0].ok).toBe(true);
    expect(daysLeft((await profile(uid(66))).premium_expires_at!)).toBe(21);
    expect(daysLeft((await profile(referrer)).premium_expires_at!)).toBe(referrerDays + 7);
    await as("authenticated", uid(66));
    expect((await db.query<{ ok: boolean }>("select process_referral('REF1', $1) ok", [uid(66)])).rows[0].ok).toBe(false);
  });

  it("saves the bucket limits that were set before the migration", async () => {
    await as("postgres");
    const { rows } = await db.query<{ bucket_id: string; file_size_limit: string | null; allowed_mime_types: string[] | null }>(
      "select bucket_id, file_size_limit, allowed_mime_types from migration_backup.storage_bucket_settings order by bucket_id");
    expect(rows.map((row) => row.bucket_id)).toEqual(["blog-images", "email-assets", "plant-photos", "seo-plant-images"]);
    const custom = rows.find((row) => row.bucket_id === "email-assets")!;
    expect([Number(custom.file_size_limit), custom.allowed_mime_types]).toEqual([2097152, ["image/png"]]);
    await as("authenticated", member);
    expect(await attempt("select * from migration_backup.storage_bucket_settings")).toMatch(/permission denied/);
  });

  it("rolls back to the previous functions", async () => {
    await as("postgres");
    await db.exec(await file("rollback/20261214230000_admin_premium_and_import_limits.rollback.sql"));
    expect((await db.query<{ n: number }>("select count(*)::int n from pg_proc where proname in ('admin_set_premium','reserve_product_import')")).rows[0].n).toBe(0);
    await as("authenticated", member);
    expect((await db.query<{ ok: boolean }>("select process_referral('REF1', $1) ok", [oldMember])).rows[0].ok).toBe(true);
  });

  it("restores the saved bucket limits on rollback, custom values included, and keeps referral history", async () => {
    await as("postgres");
    const { rows } = await db.query<{ id: string; file_size_limit: string | null; allowed_mime_types: string[] | null }>(
      "select id, file_size_limit, allowed_mime_types from storage.buckets order by id");
    const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
    expect([Number(byId["email-assets"].file_size_limit), byId["email-assets"].allowed_mime_types]).toEqual([2097152, ["image/png"]]);
    for (const id of ["blog-images", "seo-plant-images", "plant-photos"]) {
      expect(byId[id]).toMatchObject({ file_size_limit: null, allowed_mime_types: null });
    }
    expect((await db.query<{ n: number }>("select count(*)::int n from pg_namespace where nspname = 'migration_backup'")).rows[0].n).toBe(0);
    expect((await referralOf(uid(60))).rewarded).toBe(true);
    expect((await referralOf(uid(64))).rewarded).toBe(false);
    expect((await db.query<{ n: number }>("select count(*)::int n from pg_trigger where tgname like 'on_auth_user_referral%'")).rows[0].n).toBe(0);
  });
});
