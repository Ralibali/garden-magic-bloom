import React, { useId, useRef, useState } from 'react';
import { BellRing, Loader2 } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/hooks/use-toast';
import { supabase } from '@/integrations/supabase/client';
import { api } from '@/lib/api';
import { addDaysToDateKey, localDateKey } from '@/lib/gardenToday';
import { recordProductActivity } from '@/lib/analytics';
import type { PlantCareProfile } from '@/lib/plantCareIntelligence';

const SOIL_OPTIONS = [
  { value: 'very_dry', label: 'Mycket torr', help: 'Torr långt ner i krukan' },
  { value: 'dry', label: 'Torr', help: 'Översta centimetrarna är torra' },
  { value: 'moist', label: 'Lagom fuktig', help: 'Jorden känns sval och lätt fuktig' },
  { value: 'wet', label: 'Blöt', help: 'Jorden är tydligt våt' },
];

const HEALTH_OPTIONS = [
  { value: 5, label: 'Pigg' },
  { value: 4, label: 'Ser bra ut' },
  { value: 3, label: 'Lite trött' },
  { value: 2, label: 'Mår dåligt' },
];

const SYMPTOMS = [
  { value: 'wilting', label: 'Slokar' },
  { value: 'yellow_leaves', label: 'Gula blad' },
  { value: 'dry_edges', label: 'Torra kanter' },
  { value: 'spots', label: 'Fläckar' },
  { value: 'pests', label: 'Skadedjur' },
  { value: 'soft_stem', label: 'Mjuk stjälk' },
];

const choiceClass = 'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm hover:border-primary/50 has-[:checked]:border-primary has-[:checked]:bg-primary/5 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring';
const inputClass = 'h-4 w-4 shrink-0 accent-primary';

interface PlantCareCheckInProps {
  plant: any;
  plantName: string;
  profile: PlantCareProfile;
  trigger: React.ReactNode;
  onSaved?: () => void;
}

async function getUserId() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Du behöver vara inloggad.');
  return user.id;
}

export default function PlantCareCheckIn({ plant, plantName, profile, trigger, onSaved }: PlantCareCheckInProps) {
  const groupId = useId();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const attemptId = useRef<string | null>(null);
  const [soil, setSoil] = useState('');
  const [health, setHealth] = useState<number | null>(null);
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [waterAmount, setWaterAmount] = useState('normal');
  const [note, setNote] = useState('');
  const [remindMe, setRemindMe] = useState(true);

  const reset = () => {
    attemptId.current = null;
    setSoil('');
    setHealth(null);
    setSymptoms([]);
    setWaterAmount('normal');
    setNote('');
    setRemindMe(true);
  };

  const saveMutation = useMutation({
    mutationFn: async (watered: boolean) => {
      if (!soil || !health) throw new Error('Välj hur jorden känns och hur växten mår.');
      const userId = await getUserId();
      const now = new Date();
      const today = localDateKey(now);
      const id = attemptId.current ||= crypto.randomUUID();
      const eventType = watered ? 'watered' : 'health_check';
      const summary = `${SOIL_OPTIONS.find(option => option.value === soil)?.label || soil}; ${HEALTH_OPTIONS.find(option => option.value === health)?.label || health}${symptoms.length ? `; ${symptoms.join(', ')}` : ''}`;

      const { error: eventError } = await supabase.from('plant_care_events').upsert({
        id,
        user_id: userId,
        plant_id: plant.id,
        event_type: eventType,
        occurred_at: now.toISOString(),
        soil_moisture: soil,
        health_rating: health,
        symptoms,
        water_amount: watered ? waterAmount : null,
        note: note.trim() || null,
        metadata: {
          recommended_interval_days: profile.recommendedIntervalDays,
          confidence: profile.confidence,
          health_score_before: profile.healthScore,
        },
      }, { onConflict: 'id' });
      if (eventError) throw eventError;

      // The structured event is the authoritative record. Compatibility writes
      // must never turn a saved check-in into a failed, duplicated retry.
      let syncWarning = false;
      if (watered) {
        const { error: updateError } = await supabase.from('my_plants').update({ last_watered: today }).eq('id', plant.id).eq('user_id', userId);
        const { error: wateringError } = await supabase.from('watering_log').upsert({ id, user_id: userId, plant_id: plant.id, watered_at: now.toISOString() }, { onConflict: 'id' });
        syncWarning = !!updateError || !!wateringError;
      }

      const fallbackNote = note.trim() || summary;
      const { error: logError } = await supabase.from('plant_logs').upsert({
        id,
        user_id: userId,
        plant_id: plant.id,
        log_type: eventType,
        note: fallbackNote,
      }, { onConflict: 'id' });
      syncWarning = syncWarning || !!logError;

      let nextCheckDays: number | null = null;
      let reminderFailed = false;
      if (remindMe) {
        const stressed = health <= 2 || symptoms.length > 0;
        nextCheckDays = stressed
          ? 2
          : soil === 'wet' || soil === 'moist'
            ? 2
            : watered ? profile.recommendedIntervalDays : 1;

        try {
          const settingsData = await api.getReminderSettings();
          const settings = ((settingsData?.settings as any) || {}) as Record<string, any>;
          const reminders = Array.isArray(settings.reminders) ? settings.reminders : [];
          const sourceActionId = `plant-care-${plant.id}`;
          const reminder = {
            id: crypto.randomUUID(),
            title: `Kolla jorden hos ${plantName}`,
            type: 'watering',
            date: addDaysToDateKey(localDateKey(), nextCheckDays),
            done: false,
            created_at: now.toISOString(),
            completed_at: null,
            source_action_id: sourceActionId,
            plant_id: plant.id,
          };
          await api.updateReminderSettings({
            settings: {
              ...settings,
              reminders: [...reminders.map((item: any) => item.source_action_id === sourceActionId && !item.done ? { ...item, done: true, completed_at: now.toISOString() } : item), reminder],
            },
          }, settings);
        } catch (reminderError) {
          console.warn('[plant-care-reminder]', reminderError);
          nextCheckDays = null;
          reminderFailed = true;
        }
      }

      void recordProductActivity(watered ? 'plant_watered_with_checkin' : 'plant_health_checked', {
        plant_id: plant.id,
        soil_moisture: soil,
        health_rating: health,
        symptoms_count: symptoms.length,
        reminder_days: nextCheckDays,
      });

      return { nextCheckDays, syncWarning, reminderFailed };
    },
    onSuccess: (result, watered) => {
      for (const key of ['cultivations', 'garden-diary', 'adaptive-care-plants', 'plant-weekly-summary']) void queryClient.invalidateQueries({ queryKey: [key] });
      queryClient.invalidateQueries({ queryKey: ['my-plants'] });
      queryClient.invalidateQueries({ queryKey: ['plant-care-events'] });
      queryClient.invalidateQueries({ queryKey: ['watering-log'] });
      queryClient.invalidateQueries({ queryKey: ['plant-logs', plant.id] });
      queryClient.invalidateQueries({ queryKey: ['reminder-settings'] });
      toast({
        title: watered ? `${plantName} är vattnad 💧` : `Hälsokollen är sparad 🌿`,
        description: result.reminderFailed ? 'Kontrollen är sparad, men påminnelsen kunde inte skapas. Planera nästa kontroll under Påminnelser.' : result.syncWarning ? 'Kontrollen finns i dagboken. Några äldre vyer kunde inte uppdateras ännu.' : result.nextCheckDays
          ? `Nästa jordkontroll är planerad om ${result.nextCheckDays} ${result.nextCheckDays === 1 ? 'dag' : 'dagar'}.`
          : watered
            ? 'Nästa vattningsråd anpassas efter hur jorden och växten mådde idag.'
            : 'Bra! Varje kontroll gör rekommendationerna mer personliga.',
      });
      setOpen(false);
      reset();
      onSaved?.();
    },
    onError: (error: any) => toast({ title: 'Kunde inte spara kontrollen', description: error?.message || 'Försök igen.', variant: 'destructive' }),
  });

  const toggleSymptom = (value: string) => {
    setSymptoms(current => current.includes(value) ? current.filter(item => item !== value) : [...current, value]);
  };

  const shouldWait = soil === 'moist' || soil === 'wet';

  return (
    <Dialog open={open} onOpenChange={next => { if (saveMutation.isPending) return; setOpen(next); if (!next) reset(); }}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-w-xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-words">Hur mår {plantName}?</DialogTitle>
          <DialogDescription>Välj hur jorden känns och hur växten mår.</DialogDescription>
        </DialogHeader>

        <fieldset disabled={saveMutation.isPending} className="space-y-6">
          <div className="rounded-2xl border border-primary/15 bg-primary/5 p-4">
            <div className="flex items-center justify-between gap-3">
              <div><p className="text-xs font-semibold uppercase tracking-wide text-primary">Just nu</p><p className="font-medium mt-1">{profile.statusLabel}</p></div>
              <div className="text-right"><p className="text-sm font-semibold">{profile.observationsCount ? profile.confidenceLabel : 'Första kontrollen'}</p><p className="text-[10px] text-muted-foreground">{profile.observationsCount} observationer</p></div>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{profile.recommendation}</p>
          </div>

          <fieldset className="min-w-0">
            <legend className="mb-2 text-sm font-semibold">Hur känns jorden?</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {SOIL_OPTIONS.map(option => (
                <label key={option.value} className={choiceClass}>
                  <input type="radio" name={groupId + '-soil'} value={option.value} checked={soil === option.value}
                    onChange={() => setSoil(option.value)} className={inputClass} />
                  <span>
                    <span className="block font-medium">{option.label}</span>
                    <span className="block text-xs text-muted-foreground">{option.help}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="min-w-0">
            <legend className="mb-2 text-sm font-semibold">Hur ser växten ut?</legend>
            <div className="grid grid-cols-2 gap-2">
              {HEALTH_OPTIONS.map(option => (
                <label key={option.value} className={choiceClass}>
                  <input type="radio" name={groupId + '-health'} value={option.value} checked={health === option.value}
                    onChange={() => setHealth(option.value)} className={inputClass} />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="min-w-0">
            <legend className="mb-2 text-sm font-semibold">Symtom <span className="font-normal text-muted-foreground">(valfritt)</span></legend>
            <div className="flex flex-wrap gap-2">
              {SYMPTOMS.map(symptom => (
                <label key={symptom.value} className={choiceClass}>
                  <input type="checkbox" value={symptom.value} checked={symptoms.includes(symptom.value)}
                    onChange={() => toggleSymptom(symptom.value)} className={inputClass} />
                  <span>{symptom.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {!shouldWait && soil && (
            <fieldset className="min-w-0">
              <legend className="mb-2 text-sm font-semibold">Hur mycket vatten gav du?</legend>
              <div className="flex flex-wrap gap-2">
                {[['little', 'Lite'], ['normal', 'Lagom'], ['thorough', 'Ordentligt']].map(([value, label]) => (
                  <label key={value} className={choiceClass}>
                    <input type="radio" name={groupId + '-water'} value={value} checked={waterAmount === value}
                      onChange={() => setWaterAmount(value)} className={inputClass} />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          <Textarea aria-label="Anteckning om växtkontrollen" maxLength={5000} value={note} onChange={event => setNote(event.target.value)} placeholder="Egen anteckning, till exempel nya blad eller ändrad placering (valfritt)" />

          {shouldWait && (
            <div className="rounded-2xl border border-amber-500/20 bg-amber-500/8 p-3 text-sm">
              <p className="font-medium">Jorden är fortfarande fuktig</p>
              <p className="mt-1 text-xs text-muted-foreground">Spara hellre kontrollen utan att vattna. Registrera en ny jordkontroll inom två dagar; vänta inte om växten visar tecken på stress.</p>
            </div>
          )}

          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-border/70 bg-muted/25 p-3">
            <input type="checkbox" checked={remindMe} onChange={event => setRemindMe(event.target.checked)} className="mt-0.5" />
            <span><span className="flex items-center gap-1.5 text-sm font-medium"><BellRing className="h-4 w-4 text-primary" /> Påminn mig om nästa jordkontroll</span><span className="mt-1 block text-xs text-muted-foreground">Tidpunkten anpassas efter måendet, jorden och den inlärda rytmen.</span></span>
          </label>

          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button variant={shouldWait ? 'default' : 'outline'} onClick={() => saveMutation.mutate(false)} disabled={!soil || !health || saveMutation.isPending}>
              {saveMutation.isPending && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />} Spara kontroll
            </Button>
            <Button variant={shouldWait ? 'outline' : 'default'} onClick={() => saveMutation.mutate(true)} disabled={!soil || !health || saveMutation.isPending} className="gap-2">
              {saveMutation.isPending && <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />}
              {shouldWait ? 'Vattna ändå' : 'Vattnad nu'}
            </Button>
          </div>
        </fieldset>
      </DialogContent>
    </Dialog>
  );
}
