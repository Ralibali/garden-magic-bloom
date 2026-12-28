// Product import for the blog editor: reads title, description, image and
// price from a shop page through Firecrawl. Admins only, with a usage cap,
// because every call spends Firecrawl credits.

export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

export type ProductImportDeps = {
  /** The signed-in user's id, or null when the token is missing or invalid. */
  userId(authHeader: string): Promise<string | null>;
  isAdmin(userId: string): Promise<boolean>;
  /** Counts one import. False when the cap is reached or the count fails. */
  reserve(userId: string): Promise<boolean>;
  scrape(url: string): Promise<{ ok: boolean; status: number; data: any }>;
};

const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".home.arpa", ".lan", ".intranet", ".corp"];

function blockedIpv4(host: string): boolean {
  const parts = host.split(".");
  if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}$/.test(p))) return false;
  const [a, b] = parts.map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19));
}

/**
 * The URL to send to Firecrawl, or null when it is not a public web page:
 * no other schemes, ports, credentials, IP literals in private ranges, IPv6
 * literals, single-label or internal host names.
 */
export function productImportUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  let value = raw.trim();
  if (!value || value.length > 2048) return null;
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password || url.port) return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host.includes(".") || host.startsWith("[")) return null;
  if (host === "localhost" || BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) return null;
  if (host === "metadata.google.internal" || blockedIpv4(host)) return null;
  return url.toString();
}

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

export async function handleProductImport(req: Request, deps: ProductImportDeps): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ success: false, error: "Method not allowed" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ success: false, error: "Unauthorized" }, 401);
  const userId = await deps.userId(authHeader);
  if (!userId) return json({ success: false, error: "Not authenticated" }, 401);
  if (!(await deps.isAdmin(userId))) return json({ success: false, error: "Forbidden" }, 403);

  let body: { url?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ success: false, error: "Invalid JSON" }, 400);
  }
  if (!body?.url) return json({ success: false, error: "URL is required" }, 400);
  const url = productImportUrl(body.url);
  if (!url) return json({ success: false, error: "URL not allowed" }, 400);

  if (!(await deps.reserve(userId))) {
    return json({ success: false, error: "För många produktimporter just nu. Försök igen senare." }, 429);
  }

  const { ok, status, data } = await deps.scrape(url);
  if (!ok) {
    console.error("Firecrawl error:", status);
    return json({ success: false, error: "Sidan kunde inte läsas." }, status >= 500 ? 502 : 400);
  }

  const metadata = data?.data?.metadata || data?.metadata || {};
  const result = {
    success: true,
    title: metadata.title || metadata.og_title || metadata["og:title"] || "",
    description: metadata.description || metadata.og_description || metadata["og:description"] || "",
    image: metadata.og_image || metadata["og:image"] || metadata.image || "",
    price: "",
    url,
  };
  const markdown = data?.data?.markdown || data?.markdown || "";
  const priceMatch = String(markdown).match(/(\d[\d\s]*[,:]\d{2}\s*(?:kr|SEK|:-)|(?:kr|SEK)\s*\d[\d\s]*[,:]\d{2}|\d+\s*kr)/i);
  if (priceMatch) result.price = priceMatch[0].trim();
  return json(result, 200);
}
