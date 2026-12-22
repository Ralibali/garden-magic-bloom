// Local PostgreSQL only. No Supabase credentials or external calls.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const db = new PGlite();
const sql = await readFile(new URL("../supabase/migrations/20261222171000_brevo_permitted_address.sql", import.meta.url), "utf8");
const id = "8d7f0d7b-bf3a-46f8-bcfb-50a32570da23", uid = "a552504d-5e8e-4e31-b17e-7eafe5d42af6";
const email = "test@example.invalid", calendar = "sakalender-1b1f4181-4289-454c-b7cd-385863929ced";
const invoke = async (args = [id, uid, calendar]) =>
  (await db.query("select public.brevo_permitted_address($1, $2, $3) as address", args)).rows[0].address;
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create table public.profiles(user_id uuid, email text);
    create table public.suppressed_emails(email text);
    create table public.public_leads(
      id uuid primary key default gen_random_uuid(), email text, converted_user_id uuid, source text,
      consent_marketing boolean, calendar_message_id text,
      created_at timestamptz, converted_at timestamptz, synced_to_brevo_at timestamptz
    );
    grant select on public.profiles, public.suppressed_emails, public.public_leads to service_role;
    insert into public.profiles values ('${uid}', '${email}');
    insert into public.public_leads values ('${id}', '${email}', '${uid}', 'sakalender', true,
      '${calendar}', '2026-11-12 12:00Z', '2026-11-12 12:30Z', null);
    insert into public.public_leads select gen_random_uuid(), upper(email), converted_user_id, source,
      consent_marketing, calendar_message_id, created_at, converted_at, null from public.public_leads;
    insert into public.suppressed_emails values ('another@example.invalid');
  `);
  await db.exec(sql);
  for (const role of ["anon", "authenticated"]) {
    await db.exec("set role " + role);
    await assert.rejects(() => invoke(), /permission denied for function/);
    await db.exec("reset role");
  }
  await db.exec("set role service_role");
  assert.equal(await invoke(), email);
  assert.equal(await invoke([uid, uid, calendar]), null);
  assert.equal(await invoke([id, id, calendar]), null);
  assert.equal(await invoke([id, uid, "wrong"]), null);
  await db.exec("reset role");
  const invalid = [
    `update public.public_leads set consent_marketing=false where id <> '${id}'`,
    "update public.suppressed_emails set email=E' \\tTEST@example.invalid '",
    "update public.profiles set email='changed@example.invalid'",
    "insert into public.profiles select user_id,upper(email) from public.profiles",
    "update public.public_leads set consent_marketing=null",
    "update public.public_leads set converted_user_id=null",
    "update public.public_leads set converted_at=null",
    "update public.public_leads set created_at='2026-04-04'",
    "update public.public_leads set converted_at=now()+interval '1 day'",
    "update public.public_leads set source='blogg'",
    "update public.public_leads set calendar_message_id=null",
    "update public.public_leads set synced_to_brevo_at=now()",
  ];
  for (const mutation of invalid) {
    await db.exec("begin; " + mutation + "; set local role service_role");
    assert.equal(await invoke(), null, mutation);
    await db.exec("rollback");
  }
  console.log("Brevo SQL", invalid.length + 6, "isolated checks passed");
} finally {
  await db.close();
}
