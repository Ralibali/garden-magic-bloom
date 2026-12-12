// @ts-nocheck -- runtime-validated Deno edge function; generic client typing is too strict here
import { enqueueNativePush, nativeRecipientIds, allPushRows } from '../_shared/nativePushServer.ts';
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { fetchGardenNotificationForecast, resolveForecastLocation } from '../_shared/gardenForecast.ts';
import { groupForecastProfiles, notificationFrostText, notificationRainHint } from '../_shared/gardenNotificationForecast.ts';

// Dagens 3 — proaktiv morgonbriefing.
// Körs via cron (se docs/daily-briefing-cron.sql). Väljer upp till tre
// prioriterade uppgifter per användare utifrån verklig odlingsdata och
// väder, och skickar push endast när något faktiskt behöver göras.
// Deterministisk logik, ingen generativ AI — samma filosofi som
// dashboardPriority på klientsidan.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

const MAX_TASKS = 3;

type Task = { text: string; weight: number };



function stockholmDateKey(date = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Stockholm", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
}

function daysSince(dateStr: string | null, now: Date): number | null {
  if (!dateStr) return null;
  const then = new Date(dateStr).getTime();
  if (!Number.isFinite(then)) return null;
  return Math.floor((now.getTime() - then) / 86400000);
}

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
    allPushRows(admin, 'profiles', 'user_id, climate_zone, location_lat, location_lon, location_name, daily_briefing_enabled', 'daily_briefing_enabled'),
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

  const now = new Date();
  const today = stockholmDateKey(now);
  let checked = 0;
  let sent = 0;
  let nativeQueued = 0;
  let skippedNoTasks = 0;

  for (const grp of groups.values()) {
    const weather = await fetchGardenNotificationForecast(grp.users[0], { signal: req.signal });

    for (const u of grp.users) {
      checked++;
      try {
        // Dedup: max en briefing per användare och dag.
        const { data: existing } = await admin
          .from("daily_briefing_log")
          .select("user_id")
          .eq("user_id", u.user_id)
          .eq("briefing_date", today)
          .maybeSingle();
        if (existing && !nativeUsers.has(u.user_id)) continue;

        const [plantsRes, remindersRes] = await Promise.all([
          admin.from("my_plants")
            .select("custom_name, last_watered, watering_interval_days, last_fertilized, fertilizing_interval_days")
            .eq("user_id", u.user_id).limit(50),
          admin.from("reminder_settings").select("settings").eq("user_id", u.user_id).maybeSingle(),
        ]);

        const plants = plantsRes.data || [];
        const reminderSettings = (remindersRes.data?.settings as any) || {};
        const reminders: any[] = Array.isArray(reminderSettings.reminders) ? reminderSettings.reminders : [];

        const tasks: Task[] = [];

        // A complete future night window, labelled with this user's own location and source.
        const place = resolveForecastLocation(u);
        const frostText = notificationFrostText(weather, place);
        if (frostText) tasks.push({ text: `❄️ ${frostText}`, weight: 0 });

        // 2. Vattning: due när intervallet passerats, urgent efter +2 dagar.
        const wateringDue = plants
          .map((p: any) => {
            const interval = p.watering_interval_days;
            const since = daysSince(p.last_watered, now);
            if (!interval || since == null) return null;
            const overdue = since - interval;
            if (overdue < 0) return null;
            return { name: p.custom_name || "En växt", overdue };
          })
          .filter(Boolean) as Array<{ name: string; overdue: number }>;

        if (wateringDue.length > 0) {
          wateringDue.sort((a, b) => b.overdue - a.overdue);
          const first = wateringDue[0];
          const rainHint = notificationRainHint(weather, place);
          const text = wateringDue.length === 1
            ? `💧 ${first.name} behöver vatten${rainHint}`
            : `💧 ${first.name} och ${wateringDue.length - 1} till behöver vatten${rainHint}`;
          tasks.push({ text, weight: first.overdue >= 2 ? 1 : 3 });
        }

        // 3. Påminnelser som förfaller idag eller är försenade.
        const dueReminders = reminders
          .filter((r: any) => r && !r.done && typeof r.date === "string" && r.date <= today)
          .sort((a: any, b: any) => String(a.date).localeCompare(String(b.date)));

        if (dueReminders.length > 0) {
          const first = dueReminders[0];
          const text = dueReminders.length === 1
            ? `⏰ Påminnelse: ${first.title || "en uppgift"}`
            : `⏰ ${first.title || "En uppgift"} och ${dueReminders.length - 1} påminnelser till väntar`;
          tasks.push({ text, weight: first.date < today ? 2 : 4 });
        }

        // 4. Gödsling: lägre prioritet än vattning.
        const fertDue = plants
          .map((p: any) => {
            const interval = p.fertilizing_interval_days;
            const since = daysSince(p.last_fertilized, now);
            if (!interval || since == null) return null;
            if (since - interval < 0) return null;
            return { name: p.custom_name || "En växt" };
          })
          .filter(Boolean) as Array<{ name: string }>;

        if (fertDue.length > 0) {
          const text = fertDue.length === 1
            ? `🌿 ${fertDue[0].name} är redo för näring`
            : `🌿 ${fertDue.length} växter är redo för näring`;
          tasks.push({ text, weight: 5 });
        }

        // Skicka bara när något faktiskt behöver göras — aldrig tomma pushar.
        if (tasks.length === 0) {
          skippedNoTasks++;
          continue;
        }

        tasks.sort((a, b) => a.weight - b.weight);
        const top = tasks.slice(0, MAX_TASKS);
        const title = top.length === 1 ? "🌱 1 uppgift i trädgården idag" : `🌱 Dagens ${top.length} i trädgården`;
        const body = top.length === 1 ? top[0].text : `${top[0].text} …och ${top.length - 1} till.`;
        const payload = JSON.stringify({ title, body, url: "/app" });

        const queued = nativeUsers.has(u.user_id) ? await enqueueNativePush(admin, u.user_id, `daily:${today}`, 'daily').catch(() => { nativeErrors++; console.error('Native daily enqueue failed'); return 0; }) : 0;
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
          await admin.from("daily_briefing_log").insert({
            user_id: u.user_id,
            briefing_date: today,
            task_count: top.length,
            top_task: top[0].text,
          });
        }
      } catch (e) {
        console.error("user error", u.user_id, e);
      }
    }
  }

  return new Response(JSON.stringify({ checked, sent, nativeQueued, nativeErrors, skippedNoTasks, groups: groups.size }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
