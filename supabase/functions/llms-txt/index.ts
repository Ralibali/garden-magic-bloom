// Dynamiskt /llms.txt — AI-motsvarighet till robots.txt.
// Streamas live från seo_plants/seo_months via Supabase.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { FROST_PATH, SATIDER_CROPS, SATIDER_PATH } from "../_shared/satiderRoutes.ts";

const BASE = "https://odlingsdagboken.com";

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "text/markdown; charset=utf-8",
  "Cache-Control": "public, max-age=600, s-maxage=3600",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  const [{ data: plants = [] }, { data: months = [] }] = await Promise.all([
    supabase.from("seo_plants").select("slug, name, description_short").eq("published", true).order("name"),
    supabase.from("seo_months").select("slug, month_name, intro").eq("published", true).order("month_number"),
  ]);

  const truncate = (s: string | null, n = 80) =>
    !s ? "" : (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

  const lines: string[] = [
    "# Odlingsdagboken",
    "",
    "> Odlingsdagboken är en svensk digital odlingsdagbok och trädgårdsapp som hjälper hobbyodlare att planera, dokumentera och lyckas med sin odling. Byggd av Aurora Media AB (org.nr 559272-0220) för svenska odlingszoner och svenskt klimat.",
    "",
    "## Om sajten",
    `- [Om oss](${BASE}/om-oss): Aurora Media AB och teamet bakom Odlingsdagboken`,
    `- [Priser](${BASE}/priser): Freemium med Plus för 99 kr/år`,
    `- [Gro – AI-odlingscoach](${BASE}/gro): Personlig AI-rådgivare för svenska odlare`,
    `- [Blogg](${BASE}/blogg): Odlingsguider och artiklar`,
    "",
  ];

  lines.push(
    "## Såtider per gröda",
    "",
    `- [Alla såtider](${BASE}${SATIDER_PATH}): När ska man så, förodla, plantera ut och skörda – vecka för vecka i zon 1–8`,
    `- [Jordkalkylator för pallkrage](${BASE}/verktyg/jordkalkylator-pallkrage)`,
    `- [Växtföljd: schema för fyra år](${BASE}/verktyg/vaxtfoljd)`,
    `- [Växtavstånd för grönsaker](${BASE}/verktyg/vaxtavstand)`,
    `- [Sista frost](${BASE}${FROST_PATH}): Normal sista vårfrost och första höstfrost per ort och odlingszon`,
  );
  for (const crop of SATIDER_CROPS) {
    lines.push(`- [Såtider för ${crop.name.toLowerCase()}](${BASE}${crop.route}): Förodling, utplantering, direktsådd och skörd i alla svenska odlingszoner`);
  }
  lines.push("");

  if (plants && plants.length) {
    lines.push("## Växtguider", "");
    if (!plants.some(p => p.slug === "groddar")) lines.push(`- [Groddar](${BASE}/vaxter/groddar)`);
    for (const p of plants) {
      lines.push(`- [${p.name}](${BASE}/vaxter/${p.slug}): ${truncate(p.description_short)}`);
    }
    lines.push("");
  }

  if (months && months.length) {
    lines.push("## Månadsguider", "");
    for (const m of months) {
      lines.push(`- [${m.month_name}](${BASE}/odlingskalender/${m.slug}): ${truncate(m.intro) || `Vad odla i ${m.month_name}`}`);
    }
    lines.push("");
  }

  lines.push("## Odlingszoner", "", `- [Hitta din odlingszon](${BASE}/odlingszon)`);
  for (let zone = 1; zone <= 8; zone++) lines.push(`- [Zon ${zone}](${BASE}/odlingszon/${zone})`);
  lines.push("");

  lines.push(
    "## Kontakt",
    "- E-post: info@auroramedia.se",
    "- Sajt: https://odlingsdagboken.com",
    ""
  );

  return new Response(lines.join("\n"), { headers });
});
