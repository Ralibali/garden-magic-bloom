// @ts-nocheck -- runtime-validated Deno edge function; generic client typing is too strict here
import { enqueueNativePush } from '../_shared/nativePushServer.ts';
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { fetchGardenNotificationForecast, resolveForecastLocation } from '../_shared/gardenForecast.ts';
import { notificationFrostText, notificationRainHint } from '../_shared/gardenNotificationForecast.ts';

// Manuell "Dagens 3"-briefing för den inloggade användaren.
// Autentisering: JWT från Authorization-headern. Kringgår cron-dedup så att
// användaren själv kan trigga en briefing on-demand från Inställningar.
// Använder samma logik och trösklar som daily-briefing.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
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

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return new Response(JSON.stringify({ error: "unauthorized" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anon = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await anon.auth.getUser();
  if (userErr || !userData?.user) {
    return new Response(JSON.stringify({ error: "unauthorized" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const userId = userData.user.id;

  const vapidPublic = Deno.env.get("VAPID_PUBLIC_KEY");
  const vapidPrivate = Deno.env.get("VAPID_PRIVATE_KEY");
  const webEnabled = !!vapidPublic && !!vapidPrivate;
  if (webEnabled) webpush.setVapidDetails("mailto:info@auroramedia.se", vapidPublic!, vapidPrivate!);

  const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: profile, error: profileError } = await admin
    .from("profiles")
    .select("climate_zone, location_lat, location_lon, location_name, daily_briefing_enabled")
    .eq("user_id", userId)
    .maybeSingle();
  if (profileError || !profile) {
    return new Response(JSON.stringify({ error: "Profilen kunde inte hämtas." }), {
      status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const { data: subs } = await admin.from("push_subscriptions")
    .select("endpoint, p256dh, auth").eq("user_id", userId);
  const { data: nativeDevices } = Deno.env.get('NATIVE_PUSH_APP_ID')
    ? await admin.from('native_push_installations').select('id').eq('user_id', userId).eq('enabled', true).limit(10)
    : { data: [] };
  const hasNative = !!nativeDevices?.length;
  const hasSub = (webEnabled && (subs || []).length > 0) || hasNative;

  const now = new Date();
  const today = stockholmDateKey(now);

  const weather = await fetchGardenNotificationForecast(profile, { signal: req.signal });
  const place = resolveForecastLocation(profile);

  const [plantsRes, remindersRes] = await Promise.all([
    admin.from("my_plants")
      .select("custom_name, last_watered, watering_interval_days, last_fertilized, fertilizing_interval_days")
      .eq("user_id", userId).limit(50),
    admin.from("reminder_settings").select("settings").eq("user_id", userId).maybeSingle(),
  ]);

  const plants = plantsRes.data || [];
  const reminderSettings = (remindersRes.data?.settings as any) || {};
  const reminders: any[] = Array.isArray(reminderSettings.reminders) ? reminderSettings.reminders : [];

  const tasks: Task[] = [];

  const frostText = notificationFrostText(weather, place);
  if (frostText) tasks.push({ text: `❄️ ${frostText}`, weight: 0 });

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

  tasks.sort((a, b) => a.weight - b.weight);
  const top = tasks.slice(0, MAX_TASKS);

  const result: any = {
    hasSubscription: hasSub,
    briefingEnabled: profile?.daily_briefing_enabled ?? false,
    taskCount: top.length,
    tasks: top.map(t => t.text),
    pushSent: false,
    pushDelivered: 0,
    pushFailed: 0,
  };

  if (top.length === 0) {
    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  if (!hasSub) {
    return new Response(JSON.stringify(result), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const title = top.length === 1 ? "🌱 1 uppgift i trädgården idag" : `🌱 Dagens ${top.length} i trädgården`;
  const body = top.length === 1 ? top[0].text : `${top[0].text} …och ${top.length - 1} till.`;
  const payload = JSON.stringify({ title, body, url: "/app" });

  for (const s of webEnabled ? subs || [] : []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload);
      result.pushDelivered++;
    } catch (e: any) {
      const code = e?.statusCode;
      if (code === 404 || code === 410) {
        await admin.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      }
      result.pushFailed++;
      console.error("push error", code, e?.body);
    }
  }
  result.nativeQueued = hasNative ? await enqueueNativePush(admin, userId, `manual:${Math.floor(Date.now()/60000)}`, 'daily').catch(() => { result.nativeError = true; return 0; }) : 0;
  result.nativeAlreadyRequested = hasNative && result.nativeQueued === 0 && !result.nativeError;
  result.pushSent = result.pushDelivered > 0;

  return new Response(JSON.stringify(result), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
