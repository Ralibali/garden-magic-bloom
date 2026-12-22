import { syncBrevoPermission } from "../_shared/brevoPermission.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const key = Deno.env.get("CRON_SECRET");
  if (!key || req.headers.get("x-cron-secret") !== key) {
    return json({ error: "unauthorized" }, 401);
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    return json(await syncBrevoPermission());
  } catch {
    return json({ error: "Contact sync failed" }, 500);
  }
});
