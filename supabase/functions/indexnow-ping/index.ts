// IndexNow-ping för Bing/Yandex/Seznam när en sida publiceras.
// Triggas från Postgres-trigger (pg_net) eller manuellt från admin-panelen.
import { z } from "https://esm.sh/zod@3.23.8";

import { submitIndexNow } from "../_shared/indexNow.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};

const Body = z.object({
  paths: z.array(z.string().min(1).max(500)).min(1).max(10000),
});

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: corsHeaders });
  }

  // Require service-role bearer token (invoked by pg_net triggers or admin only)
  const authHeader = req.headers.get("Authorization");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!authHeader?.startsWith("Bearer ") || !serviceKey || authHeader.slice(7) !== serviceKey) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: corsHeaders });
  }


  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return new Response(JSON.stringify({ error: parsed.error.flatten() }), { status: 400, headers: corsHeaders });
  }

  const { accepted, urlList, results } = await submitIndexNow(parsed.data.paths);
  if (!accepted) {
    return new Response(JSON.stringify({ error: "IndexNow tog inte emot några adresser", pinged: [], results }), {
      status: 502, headers: corsHeaders,
    });
  }
  return new Response(JSON.stringify({ pinged: urlList, results }), { headers: corsHeaders });
});
