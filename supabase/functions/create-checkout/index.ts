import { dedicatedCustomer, gardenOwner } from "../_shared/gardenOwner.ts";
import { gardenEntitlement } from "../_shared/gardenBilling.ts";
import { profileAccess } from "../_shared/subscriptionAccess.ts";
import { readBundleAccess } from '../_shared/bundleEntitlement.ts';
import { GARDEN_YEARLY_PRICE } from "../_shared/accountDeletion.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = ["https://odlingsdagboken.com", "https://www.odlingsdagboken.com", "https://garden-magic-bloom.lovable.app"];

function isHostedCheckout(value: unknown): value is string {
  if (typeof value !== "string" || !value.startsWith("https://checkout.stripe.com/") || /[\s\\]/.test(value)) return false;
  const url = new URL(value);
  return url.origin === "https://checkout.stripe.com" && /^\/[\w-]+(?:\/[\w-]+)*\/?$/.test(url.pathname);
}

function getCorsHeaders(req: Request) {
  const origin = req.headers.get("origin") || "";
  const allowedOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  };
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  const json = (body: object, status = 200) => new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
    status,
  });
  const unavailable = () => json({ error: "Kassan kunde inte öppnas just nu. Försök igen senare." }, 503);
  const checkAccount = () => json({ error: "Vi kunde inte bekräfta rätt abonnemang. Mejla info@auroramedia.se för hjälp eller uppsägning." }, 409);

  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Ogiltig förfrågan." }, 405);

  try {
    const token = req.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return json({ error: "Logga in igen." }, 401);
    const url = Deno.env.get("SUPABASE_URL")!;
    const client = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!);
    const { data: { user }, error } = await client.auth.getUser(token);
    if (error || !user?.email) return json({ error: "Logga in igen." }, 401);
    if (!user.email_confirmed_at) return json({ error: "Bekräfta din e-postadress först." }, 403);

    const body = await req.json().catch(() => null);
    if (body?.priceId !== GARDEN_YEARLY_PRICE && body?.priceId !== "default") {
      return json({ error: "Ogiltigt abonnemang." }, 400);
    }
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    if ((await readBundleAccess(admin, user.id)).active) return checkAccount();
    const profile = await admin.from("profiles").select("subscription_status,premium_expires_at,created_at")
      .eq("user_id", user.id).single();
    if (profile.error || !profile.data || !profile.data.subscription_status) return unavailable();
    const access = profileAccess(profile.data);
    if (access.subscribed && access.access_type !== "trial") return checkAccount();

    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY") || "", {
      apiVersion: "2025-08-27.basil",
    });

    // A changed email must not hide an existing subscription. Inspect every
    // billing link and every matching customer, including legacy duplicates.
    const history = await admin.from("garden_billing_subscriptions")
      .select("customer_id,subscription_id", { count: "exact" }).eq("user_id", user.id);
    if (history.error || !history.data || history.count !== history.data.length) return unavailable();
    const customers = new Set<string>();
    const unresolved = new Set<string>();
    for (const link of history.data) {
      if (!link.customer_id || !link.subscription_id) return unavailable();
      customers.add(link.customer_id);
      unresolved.add(link.subscription_id);
    }
    const candidates = new Set(customers);
    let unidentified = false;
    for await (const customer of stripe.customers.list({ email: user.email, limit: 100 })) {
      customers.add(customer.id);
      // A shared email alone does not authorise reuse of saved payment details.
      if (customer.metadata?.app === "odlingsdagboken" && customer.metadata.user_id === user.id) {
        candidates.add(customer.id);
      } else if (!customer.metadata?.app) unidentified = true;
    }
    let previous = false;
    for (const customer of customers) {
      for await (const subscription of stripe.subscriptions.list({ customer, status: "all", limit: 100 })) {
        if (subscription.items.has_more) return unavailable();
        if (!gardenEntitlement(subscription)) continue;
        const binding = await admin.from("garden_billing_subscriptions")
          .select("user_id,customer_id").eq("subscription_id", subscription.id).maybeSingle();
        if (binding.error) return unavailable();
        const customerId = typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id;
        if (customerId !== customer || gardenOwner(subscription, binding.data) !== user.id) return checkAccount();
        unresolved.delete(subscription.id);
        candidates.add(customer);
        if (subscription.status === "incomplete_expired") continue;
        if (subscription.status !== "canceled") return checkAccount();
        previous = true;
      }
    }
    if (unresolved.size) return checkAccount();
    if (candidates.size > 1 || (!candidates.size && unidentified)) return checkAccount();
    const [linkedCustomer] = candidates;
    if (linkedCustomer) {
      const account = await dedicatedCustomer(stripe, admin, linkedCustomer, user.id, user.email);
      if (!account || account.current) return checkAccount();
    }

    // Trial eligibility and the price are determined here, never by client input.
    const renew = body.offer === "renew-now-99-v1";
    if (body.offer !== undefined && !renew) return checkAccount();
    if (previous && access.subscribed) return checkAccount();
    if (previous && !renew) {
      // Old clients never receive a checkout URL that skips their advertised trial.
      return json({
        code: "returning_customer",
        error: "Du har redan haft Plus. För att beställa igen behöver du godkänna 99 kr direkt utan ny provperiod.",
      }, 409);
    }
    if (!previous && renew) return checkAccount();
    const timing = renew ? {} : { trial_period_days: 14 };
    const offer = renew ? "renew-now-99-v1" : "plus-trial-v1";
    const due = renew ? 9900 : 0;

    // Before payment customer_details may be null. Stripe has no server-side
    // client_reference_id filter. Inspect only open sessions in their maximum
    // lifetime, without expansions or logs. Stop if the scan cannot complete.
    let pendingId: string | undefined;
    let scanned = 0;
    for await (const pending of stripe.checkout.sessions.list({
      created: { gte: Math.floor(Date.now() / 1000) - 86400 }, status: "open", limit: 100,
    })) {
      if (++scanned > 1000) return unavailable();
      if (pending.mode !== "subscription") continue;
      const owner = typeof pending.customer === "string" ? pending.customer : pending.customer?.id;
      if (pending.client_reference_id !== user.id && (!owner || owner !== linkedCustomer)) continue;
      if (pendingId || !pending.id || pending.metadata?.app !== "odlingsdagboken" ||
          pending.metadata.user_id !== user.id || pending.metadata.offer !== offer ||
          (pending.client_reference_id && pending.client_reference_id !== user.id) ||
          (owner && owner !== linkedCustomer) ||
          pending.amount_total !== due || pending.currency !== "sek") return checkAccount();
      pendingId = pending.id;
    }

    // Canonical URLs keep retries identical across www, mobile and desktop.
    // The same key covers the entire 24-hour default lifetime of Checkout.
    const metadata = { user_id: user.id, app: "odlingsdagboken", offer };
    const session = pendingId ? { id: pendingId } : await stripe.checkout.sessions.create({
      ...(linkedCustomer ? { customer: linkedCustomer } : { customer_email: user.email }),
      line_items: [{ price: GARDEN_YEARLY_PRICE, quantity: 1 }],
      mode: "subscription",
      client_reference_id: user.id,
      metadata,
      subscription_data: { metadata, ...timing },
      success_url: `${ALLOWED_ORIGINS[0]}/app/premium?success=true`,
      cancel_url: `${ALLOWED_ORIGINS[0]}/app/premium?canceled=true`,
    }, { idempotencyKey: `garden-checkout-v1:${user.id}:${GARDEN_YEARLY_PRICE}` });

    // A replayed create response can contain a link to a now closed session.
    const current = await stripe.checkout.sessions.retrieve(session.id, { expand: ["line_items"] });
    if (!Number.isSafeInteger(current.expires_at) || current.expires_at <= Math.floor(Date.now() / 1000)) {
      return unavailable();
    }
    // A zero total at trial start says nothing about the recurring charge.
    const lines = current.line_items;
    if (!lines || lines.has_more !== false || lines.data.length !== 1 || lines.data[0].quantity !== 1) {
      return checkAccount();
    }
    const price = lines.data[0].price;
    if (!price || price.active !== true || price.id !== GARDEN_YEARLY_PRICE || price.currency !== "sek" ||
        price.unit_amount !== 9900 || (price.unit_amount_decimal != null && !/^9900(?:\.0+)?$/.test(price.unit_amount_decimal)) ||
        price.type !== "recurring" || price.billing_scheme !== "per_unit" ||
        price.custom_unit_amount != null || price.transform_quantity != null ||
        price.recurring?.interval !== "year" || price.recurring.interval_count !== 1 ||
        price.recurring.usage_type !== "licensed") return checkAccount();
    for (const address of [current.customer_email, current.customer_details?.email]) {
      if (address && address.toLowerCase() !== user.email.toLowerCase()) return checkAccount();
    }
    const owner = typeof current.customer === "string" ? current.customer : current.customer?.id;
    const matches = current.client_reference_id ? current.client_reference_id === user.id : owner && owner === linkedCustomer;
    if (!matches || (owner && owner !== linkedCustomer) || current.id !== session.id ||
      current.status !== "open" || !isHostedCheckout(current.url) || current.mode !== "subscription" ||
      current.metadata?.app !== "odlingsdagboken" || current.metadata.user_id !== user.id ||
      current.metadata.offer !== offer || current.amount_total !== due || current.currency !== "sek") return unavailable();
    return json({ url: current.url, offer });
  } catch {
    return unavailable();
  }
});
