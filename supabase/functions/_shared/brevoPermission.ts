import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

type Lead = {
  id: string;
  email: string;
  source: string;
  created_at: string;
  consent_marketing: boolean;
  calendar_message_id: string | null;
  converted_user_id: string | null;
  converted_at: string | null;
  synced_to_brevo_at: string | null;
};

function address(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

// Incomplete history could hide a refusal. Ask for the exact size on every
// page and reject truncated, changing or overlapping results before any POST.
async function readAll<T extends { id: string }>(
  page: (start: number, end: number) => PromiseLike<{
    data: unknown[] | null; error: unknown; count: number | null;
  }>,
): Promise<T[]> {
  const rows = new Map<string, T>();
  let total: number | null = null;
  do {
    const { data, error, count } = await page(rows.size, rows.size + 499);
    if (error || !Array.isArray(data) || count === null || !Number.isSafeInteger(count) ||
      count < 0 || (total !== null && count !== total) || data.length !== Math.min(500, count - rows.size)) {
      throw new Error("Incomplete contact records");
    }
    total = count;
    for (const row of data as T[]) {
      if (!row.id || rows.has(row.id)) throw new Error("Inconsistent contact records");
      rows.set(row.id, row);
    }
  } while (rows.size < total);
  return [...rows.values()];
}

// Historical public_leads rows defaulted to true. A bare boolean, account
// conversion, pilot or cookie choice cannot authorize the transfer. Restrict
// this job to the dedicated calendar opt-in with a server-issued reference.
function eligible(row: Lead, now: number) {
  const created = Date.parse(row.created_at);
  const converted = Date.parse(row.converted_at ?? "");
  return row.consent_marketing === true && row.source === "sakalender" &&
    /^sakalender-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(row.calendar_message_id ?? "") &&
    created >= Date.parse("2026-11-11T00:00:00Z") && created <= converted && converted <= now &&
    Boolean(row.converted_user_id) && row.synced_to_brevo_at === null;
}

export async function syncBrevoPermission() {
  const apiKey = Deno.env.get("BREVO_API_KEY");
  const listId = Number(Deno.env.get("BREVO_LEADS_LIST_ID"));
  const secret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const url = Deno.env.get("SUPABASE_URL");
  if (!apiKey || !Number.isSafeInteger(listId) || listId < 1 || !url || !secret) {
    throw new Error("Missing sync configuration");
  }
  const admin = createClient(url, secret);
  const fields = "id,email,consent_marketing,created_at,source,calendar_message_id,converted_user_id,converted_at,synced_to_brevo_at";
  const leads = await readAll<Lead>((start, end) => admin.from("public_leads")
    .select(fields, { count: "exact" })
    .order("id").range(start, end));
  const pending = new Map<string, Lead>();
  const blocked = new Set<string>();
  const now = Date.now();
  for (const lead of leads) {
    const email = address(lead.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) continue;
    const previous = pending.get(email);
    if (!eligible(lead, now) || (previous && previous.converted_user_id !== lead.converted_user_id)) {
      blocked.add(email);
    } else {
      pending.set(email, lead);
    }
  }
  if (![...pending.keys()].some(email => !blocked.has(email))) {
    return { synced: 0, existing: 0, errors: 0, total: 0, remaining: 0 };
  }
  const profiles = await readAll<{ id: string; user_id: string; email: string | null }>(
    (start, end) => admin.from("profiles").select("id,user_id,email", { count: "exact" }).order("id").range(start, end),
  );
  const owners = new Map<string, string>();
  for (const profile of profiles) {
    const email = address(profile.email);
    if (owners.has(email)) blocked.add(email);
    owners.set(email, profile.user_id);
  }
  const suppressed = await readAll<{ id: string; email: string }>(
    (start, end) => admin.from("suppressed_emails").select("id,email", { count: "exact" }).order("id").range(start, end),
  );
  for (const row of suppressed) blocked.add(address(row.email));
  const allowed = [...pending].filter(([email, lead]) =>
    !blocked.has(email) && owners.get(email) === lead.converted_user_id);

  let synced = 0;
  let errors = 0;
  let existing = 0;
  // Rotate bounded batches so persistent conflicts cannot block the queue.
  const offset = (Math.floor(now / 86400000) % Math.max(1, Math.ceil(allowed.length / 100))) * 100;
  for (const [email, lead] of allowed.slice(offset, offset + 100)) {
    if (!lead.converted_user_id) continue;
    const { data: account, error } = await admin.auth.admin.getUserById(lead.converted_user_id);
    if (error) throw new Error("Account unavailable");
    const user = account.user;
    if (!user?.email_confirmed_at || user.id !== lead.converted_user_id ||
      address(user.email) !== email || user.deleted_at != null || user.is_anonymous ||
      (user.banned_until != null && !(Date.parse(user.banned_until) <= Date.now()))) continue;

    // Counts cannot detect replacements. One SQL snapshot checks all choices
    // for the address, the profile and suppressions after account verification.
    // Send only opaque IDs, avoiding email addresses in request URLs.
    const permission = await admin.rpc("brevo_permitted_address", {
      p_lead_id: lead.id,
      p_user_id: user.id,
      p_calendar_id: lead.calendar_message_id,
    });
    if (permission.error) throw new Error("Permission unavailable");
    if (permission.data !== email) continue;
    // Create only. Never change an existing contact, subscription or blocklist.
    const result = await fetch("https://api.brevo.com/v3/contacts", {
      method: "POST",
      headers: { "api-key": apiKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ email, listIds: [listId] }),
    });
    if (!result.ok) {
      if (result.status === 400 && (await result.json().catch(() => null))?.code === "duplicate_parameter") existing++;
      else errors++;
      continue;
    }
    const saved = await admin.from("public_leads").update({ synced_to_brevo_at: new Date().toISOString() })
      .eq("id", lead.id).eq("consent_marketing", true).is("synced_to_brevo_at", null).select("id");
    if (saved.error || saved.data?.length !== 1) errors++;
    else synced++;
  }
  return { synced, existing, errors, total: allowed.length, remaining: allowed.length - synced };
}
