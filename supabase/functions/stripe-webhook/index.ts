import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { gardenEntitlement } from "../_shared/gardenBilling.ts";

serve(async (req) => {
  if (req.method !== "POST") return new Response(null, { status: 405 });
  const key = Deno.env.get("STRIPE_SECRET_KEY");
  const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
  if (!key || !secret) return new Response(null, { status: 503 });
  const signature = req.headers.get("stripe-signature");
  if (!signature) return new Response(null, { status: 400 });
  const stripe = new Stripe(key, { apiVersion: "2025-08-27.basil" });
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(await req.text(),signature,secret);
  } catch {
    return new Response(null, { status: 400 });
  }

  try {
    let subscriptionId: string | undefined;
    if (event.type === "invoice.paid" || event.type === "invoice.payment_failed") {
      const invoice = event.data.object;
      const ref = invoice.parent?.subscription_details?.subscription ??
        (invoice as unknown as {subscription?: string}).subscription;
      subscriptionId = typeof ref === "string" ? ref : ref?.id;
    } else if (event.type === "customer.subscription.created" ||
               event.type === "customer.subscription.updated" ||
               event.type === "customer.subscription.deleted") {
      subscriptionId = event.data.object.id;
    }
    if (!subscriptionId) return new Response("ok");
    const observed = new Date().toISOString();
    const sub = await stripe.subscriptions.retrieve(subscriptionId);
    const entitlement = gardenEntitlement(sub);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
    const binding = await admin.from("garden_billing_subscriptions").select("user_id,customer_id")
      .eq("subscription_id", sub.id).maybeSingle();
    if (binding.error) throw binding.error;
    if (!entitlement && !binding.data) return new Response("ok");
    if (binding.data && (binding.data.customer_id !== customerId ||
        (sub.metadata.user_id && binding.data.user_id !== sub.metadata.user_id))) throw new Error("Ownership mismatch");
    let userId = binding.data?.user_id || sub.metadata.user_id;
    if (!userId) {
      const customer = await stripe.customers.retrieve(customerId);
      if (customer.deleted || !customer.email) throw new Error("Unmapped customer");
      const legacy = await admin.rpc("resolve_garden_billing_email", { p_email: customer.email });
      if (legacy.error || !legacy.data) throw new Error("Unmapped customer");
      userId = legacy.data;
    }
    const applied = await admin.rpc("apply_garden_subscription", {
      p_user: userId, p_customer: customerId, p_subscription: sub.id,
      p_until: entitlement?.until ?? null, p_observed: observed,
    });
    if (applied.error) throw applied.error;
    return new Response("ok");
  } catch {
    console.error("[stripe-webhook] Could not reconcile event", event.id);
    return new Response(null, { status: 503 });
  }
});
