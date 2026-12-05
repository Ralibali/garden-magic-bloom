import { checkGardenAiBudget } from "../_shared/gardenAiBudget.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("Missing authorization");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error("Not authenticated");

    const { weekData } = await req.json();
    if (!weekData || typeof weekData !== "object" || JSON.stringify(weekData).length > 2048) {
      return Response.json({ error: "Veckounderlaget är ogiltigt." }, { status: 400, headers: corsHeaders });
    }
    const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY not configured");

    const prompt = `Du är en kunnig trädgårdsrådgivare. Analysera denna veckodata för en svensk hobbyodlare och ge 2-3 korta, personliga insikter på svenska. Var uppmuntrande men konkret. Max 100 ord totalt.

Veckodata:
- Nya sådder denna vecka: ${weekData.newSowings ?? 0}
- Skördar denna vecka: ${weekData.harvestsThisWeek ?? 0}
- Total skörd i kg: ${weekData.totalHarvestKg ?? 0}
- Antal aktiva bäddar: ${weekData.activeBeds ?? 0}
- Klimatzon: ${weekData.climateZone ?? 3}
- Kostnader veckan: ${weekData.weekCost ?? 0} kr
- Säsong: ${weekData.season ?? 'okänd'}

Svara med exakt JSON-format: {"insights": ["insikt 1", "insikt 2", "insikt 3"]}`;

    const paused = await checkGardenAiBudget(admin, user.id, corsHeaders);
    if (paused) return paused;
    const aiResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash-lite",
        max_tokens: 450,
        messages: [{ role: "user", content: prompt }],
      }),
    });

    if (!aiResponse.ok) {
      if (aiResponse.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded, try again later." }), {
          status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (aiResponse.status === 402) {
        return new Response(JSON.stringify({ error: "Payment required." }), {
          status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      throw new Error(`AI gateway error: ${aiResponse.status}`);
    }

    const aiData = await aiResponse.json();
    const content = aiData.choices?.[0]?.message?.content || "";

    let insights: string[] = [];
    try {
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        insights = parsed.insights || [];
      }
    } catch {
      insights = content.split("\n").filter((l: string) => l.trim().length > 10).slice(0, 3);
    }

    return new Response(JSON.stringify({ insights }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("weekly-insights error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
