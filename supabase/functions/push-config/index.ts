// Lämnar ut den publika VAPID-nyckeln, som webbläsaren behöver för att slå på notiser.
// Nyckeln är avsedd att vara publik. Saknas den eller den privata nyckeln svarar vi null,
// så att appen inte erbjuder notiser som aldrig kan skickas.
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY");
  const ready = Boolean(publicKey && Deno.env.get("VAPID_PRIVATE_KEY"));
  return new Response(JSON.stringify({ publicKey: ready ? publicKey : null }), {
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" },
  });
});
