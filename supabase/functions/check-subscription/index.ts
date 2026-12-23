// @ts-nocheck -- runtime-validated Deno edge function; generic client typing is too strict here
import { gardenOwner } from "../_shared/gardenOwner.ts";
import { gardenEntitlement } from '../_shared/gardenBilling.ts';
import { readBundleAccess } from '../_shared/bundleEntitlement.ts';
import { profileAccess } from '../_shared/subscriptionAccess.ts';
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseClient = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    { auth: { persistSession: false } }
  );

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("No authorization header");

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: userError } = await supabaseClient.auth.getUser(token);
    if (userError) throw new Error(`Auth error: ${userError.message}`);
    const user = userData.user;
    if (!user?.email) throw new Error("User not authenticated");

    const bundle=await readBundleAccess(supabaseClient,user.id);
    if(bundle.active) return new Response(JSON.stringify({subscribed:true,access_type:'bundle',premium_type:'bundle',subscription_end:bundle.until,can_manage_subscription:false,source:'bundle'}),{headers:{...corsHeaders,'Content-Type':'application/json'}});

    const { data: profile, error: profileError } = await supabaseClient
      .from('profiles').select('subscription_status, premium_expires_at, created_at')
      .eq('user_id', user.id).single();
    if (profileError) throw profileError;
    const fallback = profileAccess(profile);
    const respond = (body: object) => new Response(JSON.stringify(body), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
    const stripeKey = Deno.env.get("STRIPE_SECRET_KEY");
    if (!stripeKey) return respond({ ...fallback, access_type: fallback.subscribed ? 'unknown' : 'free', can_manage_subscription: null });

    const stripe = new Stripe(stripeKey, { apiVersion: "2025-08-27.basil" });
    if (!user.email_confirmed_at) return respond(fallback);
    const observed = new Date().toISOString();
    let subscription = null;
    let end = 0;
    const history = await supabaseClient.from("garden_billing_subscriptions")
      .select("customer_id", { count: "exact" }).eq("user_id", user.id);
    if (history.error || !history.data || history.count !== history.data.length) throw new Error("Incomplete billing history");
    const customers = new Set<string>(history.data.map(row => row.customer_id));
    // Email can help locate candidates, never grant access to one.
    for await (const customer of stripe.customers.list({ email: user.email, limit: 100 })) {
      if ((customer.metadata?.user_id && customer.metadata.user_id !== user.id) ||
          (customer.metadata?.app && customer.metadata.app !== "odlingsdagboken")) {
        customers.delete(customer.id);
        continue;
      }
      customers.add(customer.id);
    }
    for (const customerId of customers) {
      if (!customerId) throw new Error("Incomplete customer");
      for await (const candidate of stripe.subscriptions.list({ customer: customerId, status: "all", limit: 100 })) {
        if (candidate.items.has_more) throw new Error("Incomplete subscription");
        const access = gardenEntitlement(candidate);
        if (!access) continue;
        const binding = await supabaseClient.from("garden_billing_subscriptions")
          .select("user_id,customer_id").eq("subscription_id", candidate.id).maybeSingle();
        if (binding.error) throw binding.error;
        const actualId = typeof candidate.customer === "string" ? candidate.customer : candidate.customer.id;
        if (actualId !== customerId || gardenOwner(candidate, binding.data) !== user.id) continue;
        const { error } = await supabaseClient.rpc('apply_garden_subscription', {
          p_user: user.id, p_customer: customerId, p_subscription: candidate.id,
          p_until: access.until, p_observed: observed,
        });
        if (error) throw error;
        const expires = access.until ? Date.parse(access.until) / 1000 : 0;
        if (expires > Date.now() / 1000 && expires > end) { subscription = candidate; end = expires; }
      }
    }
    if (!subscription) {
      const { data: refreshed, error } = await supabaseClient.from('profiles')
        .select('subscription_status,premium_expires_at,created_at').eq('user_id',user.id).single();
      if (error) throw error;
      return respond(profileAccess(refreshed));
    }
    const trial = subscription.status === 'trialing';
    return respond({
      subscribed: true,
      access_type: trial ? 'stripe_trial' : 'stripe',
      can_manage_subscription: true,
      product_id: subscription.items.data[0]?.price.product,
      subscription_end: end ? new Date(end * 1000).toISOString() : null,
      trial_end: trial && end ? new Date(end * 1000).toISOString() : null,
    });
  } catch {
    return new Response(JSON.stringify({ error: "Abonnemanget kunde inte bekräftas. Kontakta info@auroramedia.se för hjälp eller uppsägning." }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
