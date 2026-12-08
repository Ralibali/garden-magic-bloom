// Hämtar Soro-artiklar och pingar IndexNow för nya/uppdaterade slugs.
// Lagrar redan-pingade slugs i en KV-liknande tabell via Supabase för att undvika dubletter.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import { submitIndexNow } from "../_shared/indexNow.ts";
import { blogDestination } from "../_shared/publicSeoRoutes.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};

const SORO_URL = "https://app.trysoro.com/api/embed/7cadf781-f963-4b64-83b3-705e8bdbbbc7";
type SoroArticle = { slug: string; title?: string; isoDate?: string };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  // Require service-role bearer token (invoked by scheduled cron or admin only)
  const authHeader = req.headers.get("Authorization");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!authHeader?.startsWith("Bearer ") || !serviceKey || authHeader.slice(7) !== serviceKey) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: corsHeaders });
  }


  try {
    // 1. Hämta Soro-artiklar
    const soroRes = await fetch(SORO_URL);
    if (!soroRes.ok) throw new Error("Soro returned HTTP " + soroRes.status);
    const soroText = await soroRes.text();
    const match = soroText.match(/var SORO_ARTICLES = (\[[\s\S]*?\]);/);
    if (!match) {
      return new Response(JSON.stringify({ error: "Kunde inte parsa Soro-artiklar" }), { status: 500, headers: corsHeaders });
    }
    const articles = (JSON.parse(match[1]) as SoroArticle[])
      .filter(a => a && typeof a.slug === "string" && a.slug.length > 0);

    // 2. Identifiera nya/uppdaterade artiklar via state-tabell
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { data: existing, error: readError } = await supabase
      .from("soro_indexnow_state")
      .select("slug, last_iso_date");

    if (readError) throw readError;
    const existingMap = new Map((existing ?? []).map(r => [r.slug as string, r.last_iso_date as string | null]));
    const toPing: SoroArticle[] = [];
    const toUpsert: Array<{ slug: string; last_iso_date: string | null }> = [];

    for (const art of articles) {
      const prev = existingMap.get(art.slug);
      const current = art.isoDate ?? null;
      if (prev === undefined || prev !== current) {
        toPing.push(art);
        toUpsert.push({ slug: art.slug, last_iso_date: current });
      }
    }

    if (toPing.length === 0) {
      return new Response(JSON.stringify({ message: "Inga nya Soro-artiklar att pinga", total: articles.length }), { headers: corsHeaders });
    }

    const { accepted, results } = await submitIndexNow(toPing.map(article => blogDestination(article.slug)));
    if (!accepted) {
      return new Response(JSON.stringify({
        error: "IndexNow tog inte emot några adresser",
        pinged_count: 0,
        pinged_slugs: [],
        total_articles: articles.length,
        results,
      }), { status: 502, headers: corsHeaders });
    }

    const { error: saveError } = await supabase.from("soro_indexnow_state").upsert(toUpsert, { onConflict: "slug" });
    if (saveError) {
      return new Response(JSON.stringify({
        error: "IndexNow tog emot adresserna men status kunde inte sparas",
        pinged_count: toPing.length,
        pinged_slugs: toPing.map(article => article.slug),
        total_articles: articles.length,
        results,
      }), { status: 500, headers: corsHeaders });
    }

    return new Response(JSON.stringify({
      pinged_count: toPing.length,
      pinged_slugs: toPing.map(a => a.slug),
      total_articles: articles.length,
      results,
    }), { headers: corsHeaders });
  } catch (e) {
    console.error("soro-indexnow-sync error:", e);
    return new Response(JSON.stringify({ error: String(e) }), { status: 500, headers: corsHeaders });
  }
});
