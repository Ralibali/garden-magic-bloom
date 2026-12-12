// @ts-nocheck -- runtime-validated Deno edge function; generic client typing is too strict here
import { enqueueNativePush, nativeRecipientIds, allPushRows } from '../_shared/nativePushServer.ts';
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { fetchGardenNotificationForecast, resolveForecastLocation } from '../_shared/gardenForecast.ts';
import { groupForecastProfiles, notificationFrostText } from '../_shared/gardenNotificationForecast.ts';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};



Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  const secret = req.headers.get("x-cron-secret");
  const expected = Deno.env.get("CRON_SECRET");
  if (!expected || secret !== expected) {
    return new Response(JSON.stringify({ error: "unauthorized" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const vapidPublic = Deno.env.get("VAPID_PUBLIC_KEY");
  const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY");
  const webEnabled = !!vapidPublic && !!vapidPrivate;
  if (webEnabled) webpush.setVapidDetails("mailto:info@auroramedia.se", vapidPublic!, vapidPrivate!);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  let nativeErrors = 0;
  const [profiles, subs, nativeUsers] = await Promise.all([
    allPushRows(admin, 'profiles', 'user_id, climate_zone, location_lat, location_lon, location_name, frost_alerts_enabled', 'frost_alerts_enabled'),
    webEnabled ? allPushRows(admin, 'push_subscriptions', 'user_id, endpoint, p256dh, auth') : Promise.resolve([]),
    nativeRecipientIds(admin).catch(() => { nativeErrors++; console.error('Native recipient lookup failed'); return new Set<string>(); }),
  ]);
  const subsByUser = new Map<string, any[]>();
  for (const s of subs || []) {
    if (!subsByUser.has(s.user_id)) subsByUser.set(s.user_id, []);
    subsByUser.get(s.user_id)!.push(s);
  }

  const groups = groupForecastProfiles(
    (profiles || []).filter(p => subsByUser.has(p.user_id) || nativeUsers.has(p.user_id)),
    resolveForecastLocation,
  );

  let checked = 0;
  let sent = 0;
  let nativeQueued = 0;

  for (const grp of groups.values()) {
    try {
      const weather = await fetchGardenNotificationForecast(grp.users[0], { signal: req.signal });
      if (!weather.night || weather.night.minC > 2) continue;
      const min = weather.night.minC;
      const tomorrowDate = weather.night.date;

      for (const u of grp.users) {
        checked++;
        const { data: existing } = await admin
          .from("frost_alert_log")
          .select("user_id")
          .eq("user_id", u.user_id)
          .eq("alert_date", tomorrowDate)
          .maybeSingle();
        if (existing && !nativeUsers.has(u.user_id)) continue;

        const place = resolveForecastLocation(u);
        const payload = JSON.stringify({
          title: place.locationSource === 'saved' ? "❄️ Frostrisk under nattimmarna" : "❄️ Regional frostrisk",
          body: notificationFrostText(weather, place),
          url: "/app",
        });

        const queued = nativeUsers.has(u.user_id) ? await enqueueNativePush(admin, u.user_id, `frost:${tomorrowDate}`, 'frost').catch(() => { nativeErrors++; console.error('Native frost enqueue failed'); return 0; }) : 0;
        nativeQueued += queued;
        const userSubs = existing ? [] : subsByUser.get(u.user_id) || [];
        let anyDelivered = false;
        for (const s of userSubs) {
          try {
            await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload);
            anyDelivered = true;
          } catch (e: any) {
            const code = e?.statusCode;
            if (code === 404 || code === 410) {
              await admin.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
            } else {
              console.error("push error", e?.statusCode, e?.body);
            }
          }
        }
        if (anyDelivered) {
          sent++;
          await admin.from("frost_alert_log").insert({ user_id: u.user_id, alert_date: tomorrowDate, min_temp: min });
        }
      }
    } catch (e) {
      console.error("group error", e);
    }
  }

  return new Response(JSON.stringify({ checked, sent, nativeQueued, nativeErrors, groups: groups.size }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
