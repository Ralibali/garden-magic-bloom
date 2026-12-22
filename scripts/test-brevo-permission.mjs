// Run with Node 24. No network, credentials or customer rows.
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";

const root = new URL("../supabase/functions/", import.meta.url);
const js = path => stripTypeScriptTypes(readFileSync(new URL(path, root), "utf8")
  .replace(/^import .*$/gm, "").replace(/^export /gm, ""));
const shared = "_shared/brevoPermission.ts";
const code = existsSync(new URL(shared, root)) ? js(shared) : "";
const email = "test@example.invalid", detail = "SyntheticSensitiveValue";
const user = "d2de92c1-3d4c-42d7-a39b-e627caf85083";
const lead = { id: "one", email, consent_marketing: true, source: "sakalender",
  converted_user_id: user, created_at: "2026-12-01T12:00:00Z", converted_at: "2026-12-02T12:00:00Z",
  calendar_message_id: "sakalender-1b1f4181-4289-454c-b7cd-385863929ced", synced_to_brevo_at: null };
const profile = { id: "p", email, user_id: user };

for (const name of ["sync-brevo-contacts", "sync-brevo-leads"]) {
  const handler = js(name + "/index.ts");
  async function run({ leads = [lead], profiles = [profile], suppressed = [], failure, status = 201, authorized = true } = {}) {
    const rows = { public_leads: leads, profiles, suppressed_emails: suppressed };
    let serve, writes = 0;
    const reads = {};
    const sends = [], logs = [];
    const db = { auth: { admin: { getUserById: async () => {
      if (failure === "replaced") rows.suppressed_emails = [{ id: "new", email }];
      if (failure === "other-row") rows.public_leads = [{ ...lead, id: "other", consent_marketing: false }, lead];
      if (failure === "new-profile") rows.profiles = [{ ...profile, email: "other@example.invalid" }];
      return { data: { user: { id: user, email: failure === "changed" ? "other@example.invalid" : email,
        email_confirmed_at: lead.converted_at,
        deleted_at: failure === "deleted" ? lead.converted_at : null,
        banned_until: failure === "banned" ? "2029-01-01T00:00:00Z" : null,
        is_anonymous: failure === "anonymous" } }, error: failure === "account" ? new Error(detail) : null };
    } } }, rpc(name, args) {
      assert.equal(name, "brevo_permitted_address");
      assert.deepEqual(Object.keys(args).sort(), ["p_calendar_id", "p_lead_id", "p_user_id"]);
      if (failure === "rpc") return {error: new Error(detail)};
      const permitted = rows.public_leads.some(r => r.id === args.p_lead_id && r.converted_user_id === args.p_user_id &&
        r.calendar_message_id === args.p_calendar_id) && rows.public_leads.every(r => r.consent_marketing === true) &&
        rows.profiles.some(r => r.user_id === args.p_user_id && r.email === email) &&
        !rows.suppressed_emails.some(r => r.email.trim().toLowerCase() === email) && !["unsubscribed", "withdrawn"].includes(failure);
      return { data: permitted ? email : null, error: null };
    }, from(table) {
      let items = rows[table], write = false, pageCount;
      reads[table] = (reads[table] ?? 0) + 1;
      if (table === "public_leads" && reads[table] > 1 && failure === "withdrawn") {
        items = [{ ...lead, consent_marketing: false }];
      }
      if (table === "suppressed_emails" && reads[table] > 1 && failure === "unsubscribed") {
        items = [{ id: "stop", email }];
      }
      assert.ok(items);
      return {
        select() { return this; }, order() { return this; },
        range(start, end) { pageCount = items.length; items = items.slice(start, end + 1); return this; },
        eq(key, value) { items = items.filter(row => row[key] === value); return this; },
        is(key, value) { return this.eq(key, value); },
        update(record) { assert.deepEqual(Object.keys(record), ["synced_to_brevo_at"]); writes++; write = true; return this; },
        then(resolve) {
          if (table === failure || (write && failure === "write")) return resolve({ error: new Error(detail) });
          resolve({ data: items, count: (pageCount ?? items.length) + (table + "-partial" === failure ? 1 : 0), error: null });
        },
      };
    } };
    const Deno = { serve: callback => { serve = callback; }, env: { get: key => key === "BREVO_LEADS_LIST_ID" ? "7" : "test" } };
    runInNewContext(code + "\n" + handler, { Deno, Response,
      Date: class extends Date { static now() { return Date.parse("2026-12-22T12:00:00Z"); } },
      console: { error: (...args) => logs.push(args.join(" ")) },
      createClient: () => { if (failure === "startup") throw Error(detail); return db; },
      fetch: async (_, options) => {
        sends.push(JSON.parse(options.body));
        if (failure === "network") throw Error(detail);
        return new Response(JSON.stringify({ code: failure === "duplicate" ? "duplicate_parameter" : "bad", message: detail }), { status });
      } }, { timeout: 1000 });
    const res = await serve(new Request("https://unit.invalid", { method: "POST",
      headers: authorized ? { Authorization: "Bearer test", "x-cron-secret": "test" } : {} }));
    const raw = await res.text();
    assert.doesNotMatch([raw, ...logs].join(" "), /SyntheticSensitiveValue|test@example/i);
    return { sends, writes, status: res.status, data: JSON.parse(raw) };
  }

  const page = Array.from({ length: 500 }, (_, i) => ({ ...lead, id: "page-" + i }));
  for (const options of [{ authorized: false }, { leads: [] },
    { leads: [...page, { ...lead, consent_marketing: false }] },
    { leads: [{ ...lead, converted_at: "2030-01-01T10:00:00Z" }] }, { leads: [{ ...lead, consent_marketing: false }] },
    { leads: [lead, { ...lead, id: "two", email: email.toUpperCase(), created_at: "2026-12-03T00:00:00Z", consent_marketing: false }] },
    { leads: [{ ...lead, source: "blogg" }] }, { leads: [{ ...lead, calendar_message_id: null }] },
    { leads: [{ ...lead, converted_user_id: null }] }, { leads: [{ ...lead, synced_to_brevo_at: lead.converted_at }] },
    { profiles: [{ ...profile, email: "changed@example.invalid" }] }, { profiles: [] },
    { suppressed: [{ id: "s", email: "  TEST@example.invalid " }] },
    { failure: "other-row", leads: [{ ...lead, id: "other" }, lead] },
    { failure: "replaced", suppressed: [{ id: "old", email: "old@example.invalid" }] },
    { failure: "new-profile" }, { failure: "banned" }, { failure: "deleted" }, { failure: "anonymous" },
    { failure: "unsubscribed" }, { failure: "withdrawn" }, { failure: "changed" }, { leads: [{ ...lead, consent_marketing: null }] },
    { leads: [{ ...lead, created_at: "2026-04-04T00:00:00Z" }] }]) {
    const result = await run(options);
    assert.equal(result.sends.length, 0, "unexpected transfer for " + JSON.stringify(options));
    assert.equal(result.writes, 0);
  }
  for (const failure of ["rpc", "startup", "account", "profiles", "public_leads", "suppressed_emails", "public_leads-partial", "suppressed_emails-partial"]) {
    const result = await run({ failure });
    assert.equal(result.status, 500);
    assert.equal(result.sends.length, 0);
  }
  const ok = await run();
  assert.deepEqual(ok.sends, [{ email, listIds: [7] }]);
  assert.equal(ok.data.synced, 1);
  assert.equal(ok.writes, 1);
  assert.equal((await run({ leads: [...page, lead] })).sends.length, 1);
  for (const [failure, status] of [["provider", 400], ["duplicate", 400], ["network", 500], ["write", 201]]) {
    const result = await run({ failure, status });
    assert.ok(result.status >= 400 || result.data.synced === 0);
    if (failure !== "write") assert.equal(result.writes, 0);
  }
  console.log(name, "38 isolated scenarios passed");
}
