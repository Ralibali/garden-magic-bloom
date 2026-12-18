import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { hasGroReminder, readGroDraft } from '@/lib/groWeekPlan';
import { diaryFollowUpSource, readDiaryFollowUp, reminderDestination } from '@/lib/diaryFollowUp';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Plus, Sprout, Shovel, Droplets, Check, Bell, AlertTriangle, BellRing, Clock3, Sparkles } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { seedRpc } from '@/lib/seedPlans';
import { toast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { Skeleton } from '@/components/ui/skeleton';
import ConfirmDeleteButton from '@/components/ConfirmDeleteButton';
import AppEmptyState from '@/components/AppEmptyState';
import { addDaysToDateKey, localDateKey } from '@/lib/gardenToday';

interface Reminder {
  id: string;
  title: string;
  type: 'sowing' | 'transplant' | 'watering' | 'other';
  date: string;
  done: boolean;
  bed?: string;
  created_at?: string;
  completed_at?: string | null;
  source_action_id?: string;
}

const typeConfig = {
  sowing: { icon: Sprout, label: 'Sådd', color: 'text-primary', background: 'bg-primary/9' },
  transplant: { icon: Shovel, label: 'Utplantering', color: 'text-accent', background: 'bg-accent/10' },
  watering: { icon: Droplets, label: 'Vattning', color: 'text-blue-600 dark:text-blue-300', background: 'bg-blue-500/10' },
  other: { icon: Bell, label: 'Övrigt', color: 'text-muted-foreground', background: 'bg-muted' },
};

function DiarySourceLink({ reminder, accountId }: { reminder: Reminder; accountId: string }) {
  const { actionPath, actionLabel, diaryEventId } = reminderDestination(reminder);
  if (!diaryEventId) return null;
  return <Link to={actionPath} state={{ eventId: diaryEventId, sourceAccountId: accountId }} className="inline-flex min-h-10 items-center text-sm font-medium text-primary underline underline-offset-4">{actionLabel}</Link>;
}

function daysUntil(dateString: string) {
  const [targetYear, targetMonth, targetDay] = dateString.split('-').map(Number);
  const [todayYear, todayMonth, todayDay] = localDateKey().split('-').map(Number);
  return Math.round((Date.UTC(targetYear, targetMonth - 1, targetDay) - Date.UTC(todayYear, todayMonth - 1, todayDay)) / 86400000);
}

export default function Reminders() {
  const { user } = useAuth();
  return user ? <AccountReminders key={user.id} accountId={user.id} /> : null;
}

function AccountReminders({ accountId }: { accountId: string }) {
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const followUp = location.state?.sourceAccountId === accountId ? readDiaryFollowUp(location.state?.followUp) : null;
  const [groDraft, setGroDraft] = useState(() => !followUp && location.state?.sourceAccountId === accountId
    ? readGroDraft(location.state?.groDraft, localDateKey()) : null);
  const [open, setOpen] = useState(Boolean(followUp || groDraft));
  const [newTitle, setNewTitle] = useState(() => followUp ? ('Följ upp ' + followUp.title).slice(0, 300) : groDraft?.title ?? '');
  const [newType, setNewType] = useState<Reminder['type']>(followUp || groDraft ? 'other' : 'sowing');
  const [newDate, setNewDate] = useState(() => groDraft?.date ?? addDaysToDateKey(localDateKey(), followUp ? 1 : 0));
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(() => typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);

  const { data: settingsData, isLoading, error: loadError, refetch } = useQuery({ queryKey: ['reminder-settings', accountId], queryFn: () => api.getReminderSettingsForAccount(accountId) });
  const settings = ((settingsData?.settings as any) || {}) as { reminders?: Reminder[]; notifications_enabled?: boolean; smart_action_state?: Record<string, any> };
  const reminders = useMemo(() => settings.reminders || [], [settings.reminders]);

  const saveSettings = useMutation({
    mutationFn: (change: { action: string; item: Record<string, unknown>; expected?: Reminder }) => seedRpc('change_garden_reminder', { p_action: change.action, p_item: change.item, p_expected: change.expected || null }, accountId),
    onSuccess: () => Promise.all([
      queryClient.invalidateQueries({ queryKey: ['reminder-settings'] }),
      queryClient.invalidateQueries({ queryKey: ['cultivations'] }),
    ]),
    onError: (error: any) => toast({ title: 'Kunde inte spara', description: error?.message || 'Försök igen.', variant: 'destructive' }),
  });

  const upcoming = useMemo(() => reminders.filter((reminder) => !reminder.done).sort((a, b) => a.date.localeCompare(b.date)), [reminders]);
  const completed = useMemo(() => reminders.filter((reminder) => reminder.done).sort((a, b) => String(b.completed_at || '').localeCompare(String(a.completed_at || ''))), [reminders]);
  const urgent = upcoming.filter((reminder) => daysUntil(reminder.date) <= 3);
  const completedThisWeek = completed.filter((reminder) => reminder.completed_at && Date.now() - new Date(reminder.completed_at).getTime() <= 7 * 86400000).length;

  useEffect(() => {
    if (permission !== 'granted' || !settings.notifications_enabled) return;
    const due = upcoming.filter((reminder) => daysUntil(reminder.date) <= 0);
    if (!due.length) return;
    const storageKey = `odlingsdagboken_reminder_notice_${accountId}_${localDateKey()}`;
    let shownIds: string[] = [];
    try { shownIds = JSON.parse(localStorage.getItem(storageKey) || '[]'); } catch {}
    const alreadyShown = new Set(shownIds);
    const unseen = due.filter((reminder) => !alreadyShown.has(reminder.id));
    if (!unseen.length) return;
    try {
      new Notification(unseen.length === 1 ? unseen[0].title : `${unseen.length} odlingspåminnelser`, {
        body: unseen.length === 1 ? 'Öppna Odlingsdagboken och markera uppgiften när den är klar.' : 'Du har uppgifter som är förfallna eller ska göras idag.',
        icon: '/pwa-192x192.png',
      });
      localStorage.setItem(storageKey, JSON.stringify([...alreadyShown, ...unseen.map((reminder) => reminder.id)]));
    } catch {
      // Vissa inbäddade webbläsare tillåter permission men blockerar själva aviseringen.
    }
  }, [accountId, permission, settings.notifications_enabled, upcoming]);

  const requestNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result === 'granted') saveSettings.mutate({ action: 'preferences', item: { notifications_enabled: true } }, {
      onSuccess: () => toast({ title: 'Webbläsaraviseringar aktiverade', description: 'Visas när appen öppnas.' }),
    });
  };
  const toggleDone = (id: string) => {
    const target = reminders.find(r => r.id === id);
    if (!target || saveSettings.isPending) return;
    saveSettings.mutate({ action: 'replace', expected: target, item: { ...target, done: !target.done, completed_at: target.done ? null : new Date().toISOString() } });
  };
  const snooze = (id: string, days = 1) => {
    const target = reminders.find(r => r.id === id);
    if (!target || saveSettings.isPending) return;
    const today = localDateKey();
    saveSettings.mutate({ action: 'replace', expected: target, item: { ...target, date: addDaysToDateKey(target.date < today ? today : target.date, days) } }, {
      onSuccess: () => toast({ title: days === 1 ? 'Flyttad till imorgon' : `Flyttad ${days} dagar` }),
    });
  };
  const removeReminder = (id: string) => {
    const target = reminders.find(r => r.id === id);
    if (target) saveSettings.mutate({ action: 'delete', item: { id }, expected: target });
  };
  const [newId, setNewId] = useState(() => crypto.randomUUID());
  const closeEditor = () => {
    setOpen(false);
    setNewId(crypto.randomUUID());
    setNewTitle('');
    setNewType('sowing');
    setNewDate(localDateKey());
    if (followUp || groDraft) navigate(location.pathname + location.search + location.hash, { replace: true, state: null });
    setGroDraft(null);
  };
  const handleAdd = () => {
    if (!newTitle.trim() || !newDate || saveSettings.isPending) return;
    if (groDraft && hasGroReminder({ title: newTitle.trim(), date: newDate }, reminders)) {
      toast({ title: 'Påminnelsen finns redan' });
      return;
    }
    saveSettings.mutate({ action: 'add', item: { id: newId, title: newTitle.trim(), type: newType, date: newDate, done: false, completed_at: null, ...(followUp && { source_action_id: diaryFollowUpSource(followUp.eventId) }) } }, {
      onSuccess: () => { closeEditor(); toast({ title: 'Påminnelse sparad' }); },
    });
  };
  if (loadError) return <div role="alert">Påminnelserna kunde inte hämtas. <Button onClick={() => void refetch()}>Försök igen</Button></div>;

  if (isLoading) return <div className="max-w-6xl mx-auto space-y-4"><Skeleton className="h-36 rounded-[1.35rem]" /><Skeleton className="h-64 rounded-[1.35rem]" /></div>;

  return (
    <div className="max-w-6xl mx-auto space-y-6 animate-fade-in">
      <section className="premium-panel relative overflow-hidden p-5 sm:p-6">
        <div className="absolute right-0 top-0 h-32 w-32 rounded-full bg-primary/8 blur-3xl" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div><span className="section-kicker mb-3"><Sparkles className="h-3.5 w-3.5" /> Din personliga arbetslista</span><h1 className="page-title">Påminnelser</h1><p className="mt-2 max-w-2xl text-sm text-muted-foreground">Samla sådant du själv planerat och sådant som dagens smarta rekommendationer har gjort till riktiga uppgifter.</p></div>
          <Button onClick={() => setOpen(true)} className="gap-2"><Plus className="h-4 w-4" /> Ny påminnelse</Button>
        </div>
        <div className="relative mt-6 grid grid-cols-3 gap-3 max-w-xl">
          <div className="metric-card p-3 sm:p-4"><p className="text-2xl font-bold">{upcoming.length}</p><p className="text-[9px] uppercase tracking-[0.1em] text-muted-foreground">kommande</p></div>
          <div className="metric-card p-3 sm:p-4"><p className="text-2xl font-bold text-destructive">{urgent.length}</p><p className="text-[9px] uppercase tracking-[0.1em] text-muted-foreground">behöver fokus</p></div>
          <div className="metric-card p-3 sm:p-4"><p className="text-2xl font-bold text-primary">{completedThisWeek}</p><p className="text-[9px] uppercase tracking-[0.1em] text-muted-foreground">klara 7 dagar</p></div>
        </div>
      </section>

      <Dialog open={open} onOpenChange={next => { if (!next && !saveSettings.isPending) closeEditor(); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{followUp ? 'Följ upp i odlingen' : 'Ny påminnelse'}</DialogTitle>
            <DialogDescription>{followUp ? 'Välj när du vill titta till odlingen igen. Påminnelsen länkar tillbaka till dagbokshändelsen.' : 'Välj uppgift och datum för din arbetslista.'}</DialogDescription>
          </DialogHeader>
          <form className="space-y-4" onSubmit={event => { event.preventDefault(); handleAdd(); }}>
            <div className="space-y-1"><Label htmlFor="reminder-title">Vad vill du göra?</Label>
              <Input id="reminder-title" required disabled={saveSettings.isPending} maxLength={300} placeholder="Förodla tomater" value={newTitle} onChange={event => setNewTitle(event.target.value)} />
            </div>
            <div className="space-y-1"><Label htmlFor="reminder-type">Typ av uppgift</Label>
              <Select value={newType} disabled={saveSettings.isPending} onValueChange={value => setNewType(value as Reminder['type'])}>
                <SelectTrigger id="reminder-type"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="sowing">Sådd</SelectItem><SelectItem value="transplant">Utplantering</SelectItem><SelectItem value="watering">Vattning</SelectItem><SelectItem value="other">Övrigt</SelectItem></SelectContent>
              </Select>
            </div>
            <div className="space-y-2"><Label htmlFor="reminder-date">Datum</Label>
              <Input id="reminder-date" type="date" required disabled={saveSettings.isPending} value={newDate} onChange={event => setNewDate(event.target.value)} />
              {followUp && <div className="flex flex-wrap gap-2">{[{ days: 1, label: 'I morgon' }, { days: 3, label: 'Om tre dagar' }, { days: 7, label: 'Om en vecka' }].map(({ days, label }) => {
                const date = addDaysToDateKey(localDateKey(), days);
                return <Button key={days} type="button" size="sm" className="min-h-10" variant={newDate === date ? 'secondary' : 'outline'} aria-pressed={newDate === date} disabled={saveSettings.isPending} onClick={() => setNewDate(date)}>{label}</Button>;
              })}</div>}
            </div>
            <Button type="submit" className="w-full" disabled={!newTitle.trim() || !newDate || saveSettings.isPending}>{saveSettings.isPending ? 'Sparar…' : 'Spara påminnelse'}</Button>
          </form>
        </DialogContent>
      </Dialog>

      {permission !== 'unsupported' && (!settings.notifications_enabled || permission !== 'granted') && <Card className="border-primary/20 bg-primary/5"><CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="flex gap-3"><BellRing className="h-5 w-5 text-primary mt-0.5" /><div><p className="font-semibold text-sm">Aktivera webbläsaraviseringar</p><p className="text-xs text-muted-foreground mt-1">Aviserar om uppgifter som är idag eller försenade när du öppnar appen.</p></div></div><Button size="sm" variant="outline" disabled={saveSettings.isPending} onClick={requestNotifications}>Aktivera</Button></CardContent></Card>}

      {urgent.length > 0 && <Card className="border-destructive/25 bg-destructive/5"><CardContent className="p-4"><div className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-destructive" /><p className="font-semibold text-sm text-destructive">{urgent.length} {urgent.length === 1 ? 'uppgift behöver' : 'uppgifter behöver'} uppmärksamhet</p></div></CardContent></Card>}

      {upcoming.length === 0 ? (
        <AppEmptyState icon={Bell} eyebrow="Lugn arbetslista" title="Inga öppna påminnelser" description="Dagens smarta rekommendationer visas på översikten. Därifrån kan du skapa en påminnelse med ett tryck, eller lägga in något eget här." actionLabel="Skapa påminnelse" onAction={() => setOpen(true)} />
      ) : (
        <Card>
          <CardHeader><CardTitle className="text-lg">Kommande</CardTitle></CardHeader>
          <CardContent>
            <ul className="space-y-2">{upcoming.map(reminder => {
              const config = typeConfig[reminder.type] || typeConfig.other;
              const Icon = config.icon;
              const days = daysUntil(reminder.date);
              const timing = days < 0 ? `${Math.abs(days)} ${days === -1 ? 'dag' : 'dagar'} sen` : days === 0 ? 'Idag' : days === 1 ? 'I morgon' : `Om ${days} dagar`;
              return (
                <li key={reminder.id} className="flex items-start gap-2 rounded-2xl border border-border/60 bg-card/70 p-3 sm:gap-3 sm:p-4">
                  <button type="button" aria-label={`Markera ${reminder.title} som klar`} disabled={saveSettings.isPending}
                    className="inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-muted"
                    onClick={() => toggleDone(reminder.id)}><span aria-hidden="true" className="size-6 rounded-full border-2 border-border" /></button>
                  <div className="min-w-0 flex-1 py-1.5">
                    <p className="break-words text-sm font-semibold">{reminder.title}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <Icon className={`size-3.5 ${config.color}`} aria-hidden="true" /><time dateTime={reminder.date}>{reminder.date}</time> · {config.label}
                    </p>
                    <DiarySourceLink reminder={reminder} accountId={accountId} />
                  </div>
                  <Badge variant={days <= 0 ? 'destructive' : days <= 3 ? 'default' : 'secondary'} className="mt-2 hidden sm:inline-flex">{timing}</Badge>
                  <Button variant="ghost" size="sm" className="min-h-11 min-w-11 px-2" aria-label={`Skjut upp ${reminder.title} en dag`} disabled={saveSettings.isPending} onClick={() => snooze(reminder.id)}>
                    <Clock3 aria-hidden="true" className="size-4" /><span className="hidden lg:inline">Skjut upp</span>
                  </Button>
                  <ConfirmDeleteButton itemName={reminder.title} description="Påminnelsen tas bort permanent." disabled={saveSettings.isPending} onConfirm={() => removeReminder(reminder.id)} />
                </li>
              );
            })}</ul>
          </CardContent>
        </Card>
      )}

      {completed.length > 0 && <Card>
        <CardHeader><CardTitle className="text-lg">Avklarade</CardTitle></CardHeader>
        <CardContent>
          <ul className="space-y-2">{completed.slice(0, 12).map(reminder => (
            <li key={reminder.id} className="flex items-start gap-2 rounded-2xl bg-muted/35 p-3">
              <button type="button" aria-label={`Öppna ${reminder.title} igen`} disabled={saveSettings.isPending} className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-primary hover:bg-muted" onClick={() => toggleDone(reminder.id)}>
                <Check aria-hidden="true" className="size-6 rounded-full border border-primary p-1" />
              </button>
              <div className="min-w-0 flex-1 py-1.5">
                <p className="break-words text-sm font-medium">{reminder.title}</p>
                <p className="mt-1 text-xs text-muted-foreground">Klar {reminder.completed_at ? new Date(reminder.completed_at).toLocaleDateString('sv-SE') : reminder.date}</p>
                <DiarySourceLink reminder={reminder} accountId={accountId} />
              </div>
              <ConfirmDeleteButton itemName={reminder.title} description="Påminnelsen tas bort permanent." disabled={saveSettings.isPending} onConfirm={() => removeReminder(reminder.id)} />
            </li>
          ))}</ul>
        </CardContent>
      </Card>}
    </div>
  );
}
