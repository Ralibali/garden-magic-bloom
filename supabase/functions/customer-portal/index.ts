import { dedicatedCustomer } from "../_shared/gardenOwner.ts";
import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import Stripe from "https://esm.sh/stripe@18.5.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = ["https://odlingsdagboken.com", "https://www.odlingsdagboken.com", "https://garden-magic-bloom.lovable.app"];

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

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const support = () => new Response(JSON.stringify({
    error: "Vi kunde inte bekräfta rätt abonnemang. Mejla info@auroramedia.se för hjälp eller uppsägning.",
  }), { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });

  try {
    const token = req.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    if (req.method !== "POST" || !token) return support();
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } });
    const { data: { user }, error } = await admin.auth.getUser(token);
    if (error || !user?.email || !user.email_confirmed_at) return support();
    const links = await admin.from("garden_billing_subscriptions")
      .select("customer_id", { count: "exact" }).eq("user_id", user.id);
    if (links.error || !links.data?.length || links.count !== links.data.length) return support();
    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, { apiVersion: "2025-08-27.basil" });
    let target: string | undefined;
    for (const id of new Set<string>(links.data.map(row => row.customer_id))) {
      if (!id) return support();
      const verified = await dedicatedCustomer(stripe, admin, id, user.id, user.email);
      if (!verified) return support();
      if (!verified.current) continue;
      if (target) return support();
      target = id;
    }
    if (!target) return support();
    const session = await stripe.billingPortal.sessions.create({
      customer: target,
      return_url: "https://odlingsdagboken.com/app/premium",
    });
    return new Response(JSON.stringify({ url: session.url }), {
      headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  } catch {
    return support();
  }
});
