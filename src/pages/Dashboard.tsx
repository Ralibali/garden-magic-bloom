import WateringAdvice from '@/components/garden/WateringAdvice';
import { subscriptionDescription } from '@/lib/subscriptionStatus';
import { formatKg } from '@/lib/formatNumber';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Bell, Camera, Carrot, ChevronDown, CloudSun, Flower2, MapPin, MessageCircle, Plus, Snowflake, Sprout } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { getCultivationData } from '@/lib/cultivationApi';
import { buildCultivations } from '@/lib/cultivations';
import { getDiary } from '@/lib/diaryApi';
import { localDateKey, type GardenReminder, type GardenActionState } from '@/lib/gardenToday';
import { getGardenForecast, weatherDescription } from '@/lib/gardenWeather';
import { getFrostWarning } from '@/lib/frostWarning';
import type { GardenCategory } from '@/lib/gardenModules';
import PublicPlanHandoff from '@/components/PublicPlanHandoff';
import OnboardingFlow from '@/components/OnboardingFlow';
import GardenPulse from '@/components/GardenPulse';
import SeasonWrapDialog from '@/components/SeasonWrapDialog';
import CalendarWeekCard from '@/components/calendar/CalendarWeekCard';
import GroWeekPlan from '@/components/dashboard/GroWeekPlan';
import { buildGroWeekPlan } from '@/lib/groWeekPlan';
import WeekRoundCard from '@/components/week/WeekRoundCard';
import DashboardWeek from '@/components/dashboard/DashboardWeek';
import DashboardDiary from '@/components/dashboard/DashboardDiary';
import DashboardCultivations from '@/components/dashboard/DashboardCultivations';
import DashboardGuide from '@/components/dashboard/DashboardGuide';
import SeasonMilestones from '@/components/dashboard/SeasonMilestones';
import { isoWeekOfKey } from '@/lib/gardenCalendar';
import type { CalendarHarvest, CalendarReminder, CalendarSowing } from '@/lib/gardenCalendar';
import { buildStarterPlan, readStarterPlan } from '@/lib/starterPlan';
import { gardenProgress } from '@/lib/gardenProgress';
import { claimPendingCalendar, PENDING_CALENDAR_KEY } from '@/lib/publicPlan';
import { GRO_WEATHER_PROMPT, GRO_WEATHER_SOURCES } from '@/lib/groWeather';

const AchievementsSection = lazy(() => import('@/components/AchievementsSection'));
const WeeklyGardenSummary = lazy(() => import('@/components/WeeklyGardenSummary'));
const PlantWeeklyCareSummary = lazy(() => import('@/components/PlantWeeklyCareSummary'));

const dateLabel = (date: string) => new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'short' }).format(new Date(`${date}T12:00:00`));

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const client = useQueryClient();
  const [planDismissed, setPlanDismissed] = useState(false);
  const [wrapOpen, setWrapOpen] = useState(false);
  const [showProgress, setShowProgress] = useState(false);
  const [showSide, setShowSide] = useState(false);
  const profile = useQuery({ queryKey: ['profile', user?.id], queryFn: api.getProfile, enabled: !!user?.id });
  const [saveAttempt, setSaveAttempt] = useState(0);
  const [calendarSaveFailed, setCalendarSaveFailed] = useState(false);
  const hasProfile = Boolean(profile.data?.onboarding_completed);
  useEffect(() => {
    if (!user?.id || !hasProfile) return;
    let active = true;
    async function finishSave() {
      try {
        if (!active || !user?.id) return;
        const pending = claimPendingCalendar(localStorage, user.id);
        if (!pending) return;
        const { plan, claimedRaw } = pending;
        const datedPlan = buildStarterPlan({ crops: Array.isArray(plan.crops) ? plan.crops : [], zone: Number(plan.zone), season: plan.season });
        const payload = { ...plan, starter_plan: datedPlan };
        // Keep the existing RPC's size limit; large saved calendars can derive the same dates on read.
        await api.saveSowingCalendarForAccount(new TextEncoder().encode(JSON.stringify(payload)).length <= 10000 ? payload : plan, user.id);
        if (!active) return;
        if (localStorage.getItem(PENDING_CALENDAR_KEY) === claimedRaw) localStorage.removeItem(PENDING_CALENDAR_KEY);
        setCalendarSaveFailed(false);
        await client.invalidateQueries({ queryKey: ['profile'] });
      } catch { if (active) setCalendarSaveFailed(true); }
    }
    void finishSave();
    return () => { active = false; };
  }, [user?.id, hasProfile, saveAttempt, client]);
  const garden = useQuery({ queryKey: ['cultivations', user?.id], queryFn: getCultivationData, enabled: !!user?.id });
  const diary = useQuery({ queryKey: ['garden-diary', user?.id], queryFn: getDiary, enabled: !!user?.id });
  const reminders = useQuery({ queryKey: ['reminder-settings', user?.id], queryFn: () => api.getReminderSettingsForAccount(user!.id), enabled: !!user?.id });
  const climateZone = profile.data?.climate_zone ?? 3;
  const lat = profile.data?.location_lat;
  const lon = profile.data?.location_lon;
  const weather = useQuery({
    queryKey: ['garden-forecast', user?.id, climateZone, lat, lon],
    queryFn: () => getGardenForecast(climateZone, { lat, lon }, user?.id),
    enabled: profile.isSuccess, staleTime: 600_000, retry: 1,
    refetchInterval: 600_000, refetchOnWindowFocus: true,
  });
  const rain = useQuery({
    queryKey: ['rain-history', climateZone, lat, lon],
    queryFn: () => api.getRainHistory(climateZone, { lat, lon }),
    enabled: profile.isSuccess, staleTime: 600_000, retry: 1,
  });
  const items = useMemo(() => garden.data ? buildCultivations(garden.data) : [], [garden.data]);
  const active = items.filter(item => item.status !== 'done');
  const overduePlants = items.filter(item => item.plant && item.profile && ['urgent', 'due'].includes(item.profile.status)).map(item => ({ ...item.plant, care_profile: item.profile }));
  const prefs = (profile.data?.preferences || {}) as { starter_plan?: unknown; sowing_calendar?: Record<string, unknown>; garden_categories?: GardenCategory[]; onboarding_plan?: { crops?: string[]; methods?: string[]; public_plan?: Record<string, unknown> | null } };
  const starterPlan = readStarterPlan(prefs.starter_plan);
  const savedCalendarPlan = prefs.sowing_calendar
    ? readStarterPlan(prefs.sowing_calendar.starter_plan) ?? buildStarterPlan({ crops: Array.isArray(prefs.sowing_calendar.crops) ? prefs.sowing_calendar.crops : [], zone: Number(prefs.sowing_calendar.zone), season: prefs.sowing_calendar.season })
    : null;
  const plantOnly = !!prefs.garden_categories?.length && prefs.garden_categories.every(category => category === 'krukvaxter');
  const firstName = profile.data?.display_name?.trim().split(' ')[0];
  const now = new Date();
  const today = localDateKey(now);
  const year = Number(today.slice(0, 4));
  const pastEvents = useMemo(() => (diary.data ?? []).filter(event => event.date <= today), [diary.data, today]);
  const historyYears = useMemo(() => [...new Set(pastEvents.map(event => Number(event.date.slice(0, 4))))], [pastEvents]);
  const linkedReflection = location.state?.sourceAccountId === user?.id ? location.state?.seasonReflection : undefined;
  const linkedBed = garden.data?.beds.find(bed => bed.id === linkedReflection?.bedId);
  const linkedYear = linkedReflection?.year;
  const openLinkedReflection = !!linkedBed && Number.isInteger(linkedYear) && linkedYear > 0 && linkedYear <= year;
  function closeReflection() {
    setWrapOpen(false);
    if (location.state?.seasonReflection) navigate(location.pathname, { replace: true, state: null });
  }
  const seasonEvents = pastEvents.filter(event => event.date.startsWith(String(year)));
  const hasCultivations = garden.isSuccess ? items.length > 0 : undefined;
  const guideContextPending = (garden.isPending || diary.isPending) && !hasCultivations && !pastEvents.length
    && !garden.isError && !diary.isError;
  const newGarden = hasCultivations === false && diary.isSuccess && pastEvents.length === 0;
  const settings = reminders.data?.settings as { reminders?: GardenReminder[]; smart_action_state?: Record<string, GardenActionState> } | null;
  const pendingReminders = reminders.isSuccess && settings?.reminders?.filter(reminder => {
    const state = settings.smart_action_state?.['reminder-' + reminder.id] ?? settings.smart_action_state?.['upcoming-' + reminder.id];
    return !reminder.done && reminder.date === today && !state?.completedAt && !state?.dismissedAt
      && (!state?.snoozedUntil || state.snoozedUntil <= today);
  }).length;
  const welcomeText = newGarden ? (plantOnly ? 'Börja med att lägga till din första växt.' : 'Börja med att lägga till din första sådd.')
    : diary.isSuccess && pastEvents.length ? 'Senast i dagboken den ' + dateLabel(pastEvents[0].date)
    : (plantOnly ? 'En liten stund med dina växter.' : 'En liten stund i det gröna.');
  const harvested = garden.data?.harvests.filter(h => h.harvest_date.startsWith(String(year))).reduce((sum, h) => sum + h.weight_grams, 0) ?? 0;
  const currentForecast = weather.isError ? undefined : weather.data;
  const groPlan = !plantOnly && garden.isSuccess && reminders.isSuccess ? buildGroWeekPlan({
    now, zone: profile.data?.climate_zone, forecast: currentForecast,
    sowings: garden.data.sowings, beds: garden.data.beds,
  }) : null;
  const frost = plantOnly ? null : getFrostWarning(currentForecast);
  const temperature = currentForecast?.current?.temperature_2m;
  const weatherCode = currentForecast?.current?.weather_code;
  const weatherSource = currentForecast?.source === 'MET Norway' ? 'MET Norway' : currentForecast?.source === 'Open-Meteo' ? 'Open-Meteo' : null;
  const hasLocation = lat != null && lon != null;

  const completeOnboarding = async () => {
    await client.invalidateQueries({ queryKey: ['profile'] });
  };
  if (profile.isPending || (profile.data?.onboarding_completed && guideContextPending)) return (
    <section className="mx-auto max-w-6xl space-y-6" aria-busy="true" aria-label="Hämtar din odling">
      <p role="status" className="text-sm text-muted-foreground">Hämtar din odling…</p>
      <Skeleton className="h-12 w-2/3 max-w-sm" /><Skeleton className="h-24 rounded-2xl" />
    </section>
  );
  if (profile.isError || !profile.data) return (
    <section className="garden-paper mx-auto max-w-lg p-6 sm:p-8" role="alert">
      <h1 className="text-2xl">Din odlingsprofil kunde inte hämtas</h1>
      <p className="mt-3 text-sm text-muted-foreground">Försök igen för att hämta dina inställningar och rätt råd för din odling.</p>
      <Button className="mt-5 min-h-11" disabled={profile.isFetching} onClick={() => void profile.refetch()}>
        {profile.isFetching ? 'Hämtar profilen…' : 'Försök igen'}
      </Button>
    </section>
  );
  if (!profile.data.onboarding_completed) return <OnboardingFlow key={user?.id} onComplete={completeOnboarding} />;

  const guide = <DashboardGuide key={user?.id} userId={user?.id} plantOnly={plantOnly} defaultExpanded={newGarden} hasCultivations={hasCultivations}
        hasNotes={diary.isSuccess && pastEvents.some(event => event.kind === 'note')}
        progress={diary.isSuccess ? gardenProgress(pastEvents, user?.id ?? '', today) : null}
        hasPlan={!!starterPlan || !!savedCalendarPlan} />;

  return (
    <div className="garden-home mx-auto max-w-6xl space-y-7 sm:space-y-9">
      {newGarden && guide}
      <header className="garden-welcome-row">
        <div>
          <p className="garden-eyebrow"><time dateTime={today}>{new Intl.DateTimeFormat('sv-SE', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(today + 'T12:00:00'))}</time> · Vecka {isoWeekOfKey(today)}</p>
          <h1 className="garden-welcome-heading">{firstName ? `Din odling, ${firstName}.` : 'Din odling.'}</h1>
          <p className="mt-2 text-base text-muted-foreground">{pendingReminders
            ? <a href="#dashboard-tasks-heading" className="garden-today-shortcut">Du har {pendingReminders === 1 ? 'en påminnelse' : pendingReminders + ' påminnelser'} idag <ArrowRight aria-hidden="true" /></a>
            : welcomeText}</p>
        </div>
        <section className="garden-weather-card flex-col !items-stretch" aria-label="Väder vid odlingen">
          <div className="flex min-w-0 items-center gap-3">
          <span className="garden-weather-icon" aria-hidden="true"><CloudSun /></span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
            <p className={temperature != null ? 'garden-weather-temperature' : 'text-sm font-medium'}>{temperature != null ? Math.round(temperature) + '°' : weather.isPending ? 'Hämtar vädret…' : 'Väder saknas just nu'}</p>
            <Link to="/app/settings" className="garden-location-link shrink-0"><MapPin aria-hidden="true" />{hasLocation ? 'Ändra plats' : 'Ange plats'}</Link>
            </div>
            {temperature != null && <p className="mt-1 text-sm text-muted-foreground">{weatherCode == null ? 'Temperaturprognos' : weatherDescription(weatherCode)}</p>}
            <p className="mt-1 text-xs text-muted-foreground">{hasLocation ? 'Vid din sparade plats' : 'Ungefärligt väder · zon ' + climateZone}</p>
            {!weather.isPending && temperature == null && <button type="button" disabled={weather.isFetching} onClick={() => void weather.refetch()} className="mt-1 min-h-10 text-sm font-medium text-primary underline underline-offset-4">{weather.isFetching ? 'Hämtar vädret…' : 'Försök hämta vädret igen'}</button>}
          </div>
          </div>
          {weatherSource && <p className="text-[11px] text-muted-foreground">Väderdata: <a href={GRO_WEATHER_SOURCES[weatherSource]} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{weatherSource}</a>{weatherSource === 'MET Norway' && <> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">CC BY 4.0</a>)</>}</p>}
          <Link to="/app/gro" state={{ prompt: GRO_WEATHER_PROMPT, source: 'weather', sourceAccountId: user?.id }} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[13px] border border-border bg-card px-3 py-2 text-center text-sm font-medium hover:border-muted-foreground hover:shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            <Sprout className="size-4 shrink-0" aria-hidden="true" />Analysera vädret med Gro
          </Link>
        </section>
      </header>

      {!newGarden && diary.isSuccess && <WeekRoundCard events={pastEvents} today={today} />}
      <section aria-labelledby="dashboard-actions-heading">
        <h2 id="dashboard-actions-heading" className="garden-actions-heading">Vad vill du göra härnäst?</h2>
        <nav aria-label="Lägg till i odlingen" className="garden-dashboard-actions">
          <Link className="is-primary" to={plantOnly ? '/app/my-plants' : '/app/sowings'} state={plantOnly ? { openCreate: true } : { prefill: {} }} aria-label={plantOnly ? 'Ny växt' : 'Ny sådd'}>
            <span className="garden-action-icon"><Sprout aria-hidden="true" /></span><span><strong>{plantOnly ? 'Ny växt' : 'Ny sådd'}</strong><small>{plantOnly ? 'Lägg till en planta' : 'Från första fröet'}</small></span>
          </Link>
          {plantOnly ? <Link to="/app/reminders"><span className="garden-action-icon"><Bell aria-hidden="true" /></span><span><strong>Påminn mig</strong><small>Planera nästa steg</small></span></Link>
            : <Link to="/app/my-plants" state={{ openCreate: true }} aria-label="Ny växt"><span className="garden-action-icon"><Plus aria-hidden="true" /></span><span><strong>Ny växt</strong><small>Lägg till en planta</small></span></Link>}
          <Link to="/app/photos" state={{ openUpload: true }} aria-label="Lägg till foto"><span className="garden-action-icon"><Camera aria-hidden="true" /></span><span><strong>Lägg till foto</strong><small>Spara ett ögonblick</small></span></Link>
          <Link to={plantOnly ? '/app/my-plants' : '/app/harvests'} state={plantOnly ? undefined : { prefill: {} }} aria-label={plantOnly ? 'Titta till växter' : 'Logga skörd'}>
            <span className="garden-action-icon">{plantOnly ? <Flower2 aria-hidden="true" /> : <Carrot aria-hidden="true" />}</span><span><strong>{plantOnly ? 'Titta till växter' : 'Logga skörd'}</strong><small>{plantOnly ? 'En stund av omsorg' : 'Se vad odlingen ger'}</small></span>
          </Link>
          <Link className="is-gro" to="/app/gro" aria-label="Fråga Gro"><span className="garden-action-icon"><MessageCircle aria-hidden="true" /></span><span><strong>Fråga Gro</strong><small>Din odlingscoach</small></span></Link>
        </nav>
      </section>

      {calendarSaveFailed && <div role="alert" className="rounded-xl border p-4">Din såkalender kunde inte sparas. <button className="underline" onClick={() => setSaveAttempt(n => n + 1)}>Försök igen</button></div>}
      {!planDismissed && prefs.sowing_calendar ? <PublicPlanHandoff plan={prefs.sowing_calendar} starterPlan={savedCalendarPlan} onDismiss={() => setPlanDismissed(true)} onNavigate={(path, state) => navigate(path, { state })} /> :
        !planDismissed && !garden.isPending && !garden.isError && !active.length && prefs.onboarding_plan && ((prefs.onboarding_plan.crops?.length ?? 0) > 0 || prefs.onboarding_plan.public_plan) && <PublicPlanHandoff plan={prefs.onboarding_plan.public_plan ?? prefs.onboarding_plan} starterPlan={starterPlan} onDismiss={() => setPlanDismissed(true)} onNavigate={(path, state) => navigate(path, { state })} />}

      {frost && <section role="status" className="flex items-start gap-3 rounded-2xl border border-sky-300/60 bg-sky-50 p-4 text-sky-950 dark:border-sky-800 dark:bg-sky-950 dark:text-sky-100"><Snowflake className="mt-0.5 h-5 w-5 shrink-0" /><div><h2 className="font-sans text-base font-semibold text-inherit">{frost.headline}</h2><p className="mt-1 text-sm">{frost.advice}</p></div></section>}

      <div className="garden-dashboard-grid">
        <div className="garden-dashboard-main min-w-0 space-y-7">
          <div className="garden-dashboard-card garden-today-panel">
            <div className="garden-section-heading"><h2 id="dashboard-tasks-heading" tabIndex={-1}>Dagens uppgifter</h2><Link to="/app/reminders">Alla påminnelser <ArrowRight aria-hidden="true" /></Link></div>
          <GardenPulse accountId={user?.id} weather={currentForecast} rainData={rain.data} climateZone={climateZone} remindersData={reminders.data} sowings={garden.data?.sowings} beds={garden.data?.beds} overduePlants={overduePlants} isLoading={garden.isLoading || reminders.isLoading} isError={garden.isError || reminders.isError} compact />
          </div>
          <DashboardCultivations key={`cultivations-${user?.id}`} accountId={user?.id} items={items} photos={garden.data?.photos ?? []}
            today={today} plantOnly={plantOnly} loading={garden.isLoading} error={garden.isError} retry={() => void garden.refetch()} />

          <DashboardDiary key={`diary-${user?.id}`} accountId={user?.id} events={pastEvents} beds={garden.data?.beds} loading={diary.isLoading}
            error={diary.isError} retry={() => void diary.refetch()} />
        </div>

        <button type="button" aria-expanded={showSide} aria-controls="garden-dashboard-side" onClick={() => setShowSide(value => !value)}
          className="flex min-h-12 w-full items-center justify-between gap-3 rounded-2xl border border-border/70 bg-card px-4 text-left text-sm font-medium md:hidden">
          Kalender, Gro och din säsong<ChevronDown aria-hidden="true" className={`h-4 w-4 transition-transform ${showSide ? 'rotate-180' : ''}`} />
        </button>
        <aside id="garden-dashboard-side" className={`garden-dashboard-side min-w-0 space-y-7 ${showSide ? '' : 'is-folded'}`} aria-label="Kalender, odlingscoach och statistik">
          {!plantOnly && <DashboardWeek today={today} zone={climateZone}
            sowings={(garden.data?.sowings ?? []) as unknown as CalendarSowing[]}
            harvests={(garden.data?.harvests ?? []) as unknown as CalendarHarvest[]}
            reminders={((reminders.data?.settings as { reminders?: CalendarReminder[] } | null)?.reminders ?? [])}
            loading={garden.isLoading || reminders.isLoading} error={garden.isError || reminders.isError} />}
          {!plantOnly && garden.data && <CalendarWeekCard sowings={garden.data.sowings as unknown as CalendarSowing[]} zone={climateZone} today={today} />}
          <section className="garden-dashboard-card garden-gro-card" aria-labelledby="dashboard-gro-heading">
            <div className="flex items-center gap-3"><span className="garden-gro-avatar"><Sprout aria-hidden="true" /></span>
              <div><h2 id="dashboard-gro-heading">Odlingscoachen Gro</h2><p className="mt-1 text-xs text-muted-foreground">AI-hjälp utifrån din odling</p></div>
            </div>
            {groPlan && user?.id
              ? <GroWeekPlan plan={groPlan} accountId={user.id} reminders={settings?.reminders ?? []} />
              : <p className="garden-gro-intro">Fastnat i något? Fråga om en växt, planera nästa steg eller fundera över det du har loggat.</p>}
            <div className="space-y-2">
              {(plantOnly ? ['Hur vet jag om min växt behöver vatten?', 'Vad ska jag titta efter när bladen gulnar?'] : [profile.data.climate_zone ? 'Vad kan jag planera för i zon ' + climateZone + ' just nu?' : 'Hur tar jag reda på min odlingszon?', 'Vad kan jag lära mig av min odlingsdagbok?']).map(prompt =>
                <Link key={prompt} to="/app/gro" state={{ prompt, source: 'dashboard' }} className="garden-gro-prompt">{prompt}<ArrowRight aria-hidden="true" /></Link>)}
            </div>
          </section>
          {!plantOnly && <WateringAdvice rain={rain.data} temperature={temperature} />}
          <section className="garden-dashboard-card" aria-labelledby="dashboard-season-heading">
            <div className="garden-section-heading"><h2 id="dashboard-season-heading">Din säsong {year}</h2></div>
            {diary.isSuccess && <SeasonMilestones events={seasonEvents} plantOnly={plantOnly} />}
            <div className="garden-stats-grid">
              <Link to="/app/odlingar"><strong>{garden.isPending || garden.isError ? '–' : active.length}</strong><span>aktiva odlingar</span></Link>
              <Link to={plantOnly ? '/app/photos' : '/app/harvests'}><strong>{garden.isPending || garden.isError ? '–' : plantOnly ? garden.data?.photos.filter(photo => photo.taken_at.startsWith(String(year))).length : formatKg(harvested / 1000)}</strong><span>{plantOnly ? 'foton i år' : 'kg skördat i år'}</span></Link>
              <Link to={plantOnly ? '/app/my-plants' : '/app/sowings'}><strong>{garden.isPending || garden.isError ? '–' : plantOnly ? garden.data?.plants.length : garden.data?.sowings.filter(sowing => sowing.sow_date.startsWith(String(year))).length}</strong><span>{plantOnly ? 'växter' : 'sådder i år'}</span></Link>
              <Link to="/app/timeline"><strong>{diary.isPending || diary.isError ? '–' : seasonEvents.length}</strong><span>dagbokshändelser i år</span></Link>
            </div>
            <div className="flex flex-wrap items-center gap-x-5">
              {!!garden.data?.beds.length && <button type="button" onClick={() => setWrapOpen(true)} className="garden-card-link">Säsongens lärdomar <ArrowRight aria-hidden="true" /></button>}
              <Link to="/app/statistics" className="garden-card-link">Se din statistik <ArrowRight aria-hidden="true" /></Link>
            </div>
            {linkedReflection && garden.isSuccess && !linkedBed && <p role="status" className="mt-2 text-sm text-muted-foreground">Odlingsplatsen för den här lärdomen finns inte längre här.</p>}
          </section>
        </aside>
      </div>
      {!newGarden && guide}
      {(user?.access_type === 'trial' || user?.access_type === 'stripe_trial') && <section className="rounded-2xl border border-primary/20 bg-primary/5 p-4"><p className="font-semibold">Du provar Plus</p><p className="mt-1 text-sm text-muted-foreground">{subscriptionDescription(user)}</p><Link to="/app/settings" className="mt-2 inline-block text-sm font-medium text-primary">Visa abonnemang</Link></section>}
      <section className="border-t border-border/70 pt-5"><button type="button" aria-expanded={showProgress} aria-controls="garden-progress" onClick={() => setShowProgress(value => !value)} className="flex w-full items-center justify-between gap-3 py-2 text-left text-sm font-medium">Veckan & dina framsteg<ChevronDown className={`h-4 w-4 transition-transform ${showProgress ? 'rotate-180' : ''}`} /></button>{showProgress && <div id="garden-progress" className="mt-4 space-y-4"><Suspense fallback={<Skeleton className="h-32 rounded-2xl" />}>{plantOnly ? <PlantWeeklyCareSummary variant="compact" /> : <><WeeklyGardenSummary sowings={garden.data?.sowings || []} harvests={garden.data?.harvests || []} photos={garden.data?.photos || []} remindersData={reminders.data} /><AchievementsSection /></>}</Suspense></div>}</section>
      {(wrapOpen || openLinkedReflection) && user && garden.data && <SeasonWrapDialog key={user.id} accountId={user.id} onClose={closeReflection}
        beds={garden.data.beds} year={year} historyYears={historyYears}
        initialBedId={openLinkedReflection ? linkedBed?.id : undefined} initialYear={openLinkedReflection ? linkedYear : undefined} />}
    </div>
  );
}
