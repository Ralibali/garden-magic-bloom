import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleProductImport } from "../_shared/productImport.ts";

Deno.serve((req) => {
  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  return handleProductImport(req, {
    async userId(authHeader) {
      const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: { user }, error } = await userClient.auth.getUser();
      return error || !user ? null : user.id;
    },
    async isAdmin(userId) {
      const { data, error } = await admin.rpc("has_role", { _user_id: userId, _role: "admin" });
      return !error && data === true;
    },
    async reserve(userId) {
      const { data, error } = await admin.rpc("reserve_product_import", { p_user: userId });
      if (error) console.error("product import cap unavailable", error.message);
      return !error && data === true;
    },
    async scrape(target) {
      const apiKey = Deno.env.get("FIRECRAWL_API_KEY");
      if (!apiKey) return { ok: false, status: 503, data: null };
      const response = await fetch("https://api.firecrawl.dev/v1/scrape", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ url: target, formats: ["markdown"], onlyMainContent: true }),
      });
      return { ok: response.ok, status: response.status, data: await response.json().catch(() => null) };
    },
  });
});
