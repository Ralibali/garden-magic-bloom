import { OnboardingFrame } from '../../packages/app-foundation/src/OnboardingFrame';
import { subscriptionDescription } from '@/lib/subscriptionStatus';
import { useAuth } from '@/hooks/useAuth';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { GARDEN_CATEGORIES, GardenCategory } from '@/lib/gardenModules';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowRight, Check, Leaf, MapPin, Sparkles } from 'lucide-react';
import { trackEvent } from '@/lib/analytics';
import { plausibleEvent } from '@/lib/plausible';
import { clearPublicPlan, loadPublicPlan } from '@/lib/publicPlan';
import { ZONE_PLACES } from '@/lib/swedishZones';
import { toast } from '@/hooks/use-toast';
import { api } from '@/lib/api';
import { buildStarterPlan } from '@/lib/starterPlan';
import { localDateKey } from '@/lib/gardenToday';
import OnboardingLocationPicker from '@/components/OnboardingLocationPicker';
import { onboardingLocationPatch, type GardenLocation } from '@/lib/gardenLocationSearch';

const ZONE_CITIES = ZONE_PLACES.map(({ zone, places }) => ({ zone, cities: places }));

const GROWING_METHODS = ['Pallkrage', 'Växthus', 'Friland', 'Balkong', 'Krukor', 'Kolonilott'];
const POPULAR_CROPS = ['Tomat', 'Gurka', 'Chili', 'Morot', 'Sallat', 'Potatis', 'Lök', 'Basilika', 'Jordgubbar', 'Ärtor'];
const EXPERIENCE_LEVELS = [
  { id: 'beginner', title: 'Jag är ganska ny', text: 'Visa tydliga steg och förklara varför.' },
  { id: 'intermediate', title: 'Jag har odlat några år', text: 'Blanda snabba råd med fördjupning.' },
  { id: 'experienced', title: 'Jag är erfaren', text: 'Prioritera statistik, historik och planering.' },
];

interface OnboardingFlowProps {
  onComplete: () => void | Promise<void>;
}

function ToggleButton({ active, children, onClick }: { active: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={`text-left p-3.5 rounded-2xl border transition-all duration-200 ${active ? 'border-primary bg-primary/10 shadow-sm text-primary' : 'border-border hover:border-primary/35 bg-card text-foreground'}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">{children}</span>
        {active && <span className="w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center"><Check className="h-3 w-3" /></span>}
      </div>
    </button>
  );
}

export default function OnboardingFlow({ onComplete }: OnboardingFlowProps) {
  const { user } = useAuth();
  const currentAccount = useRef(user?.id);
  currentAccount.current = user?.id;
  useEffect(() => { currentAccount.current = user?.id; return () => { currentAccount.current = undefined; }; }, [user?.id]);
  const [publicContext] = useState(loadPublicPlan);
  const importedPlan = publicContext?.type !== 'odlingsakuten' ? publicContext : null;
  const [step, setStep] = useState(importedPlan?.zone && importedPlan.method ? 4 : 0);
  const [selectedCategories, setSelectedCategories] = useState<GardenCategory[]>(() => {
    const groups = importedPlan?.raw.cropTypes;
    if (!Array.isArray(groups)) return ['kokstradgard'];
    const categories: GardenCategory[] = [];
    if (groups.includes('Grönsaker') || groups.includes('Örter')) categories.push('kokstradgard');
    if (groups.includes('Bär')) categories.push('bar_frukt');
    if (groups.includes('Blommor')) categories.push('blommor');
    return categories.length ? categories : ['kokstradgard'];
  });
  const [climateZone, setClimateZone] = useState(importedPlan?.zone ?? null);
  const [methods, setMethods] = useState<string[]>(Array.isArray(importedPlan?.raw.methods) ? importedPlan.raw.methods.filter((method): method is string => typeof method === 'string' && GROWING_METHODS.includes(method)) : importedPlan?.method ? [importedPlan.method] : []);
  const [crops, setCrops] = useState<string[]>(importedPlan?.crops ?? []);
  const [experience, setExperience] = useState(importedPlan?.raw.level === 'Nybörjare' ? 'beginner' : importedPlan?.raw.level === 'Erfaren' ? 'experienced' : 'intermediate');
  const [saving, setSaving] = useState(false);
  const savingLock = useRef(false);
  const [locationChoice, setLocationChoice] = useState<{ accountId: string | undefined; place: GardenLocation | null }>({ accountId: user?.id, place: null });
  const selectedLocation = locationChoice.accountId === user?.id ? locationChoice.place : null;
  const chooseLocation = (place: GardenLocation | null) => setLocationChoice({ accountId: user?.id, place });
  const today = localDateKey();
  const plantOnly = selectedCategories.length > 0 && selectedCategories.every(category => category === 'krukvaxter');
  const starterPlan = useMemo(() => plantOnly || climateZone === null ? null : buildStarterPlan({
    crops, zone: climateZone, today, season: importedPlan?.raw.season,
  }), [crops, climateZone, today, plantOnly, importedPlan?.raw.season]);

  const toggleCategory = (category: GardenCategory) => {
    setSelectedCategories(current => current.includes(category) ? current.filter(item => item !== category) : [...current, category]);
  };

  const toggleArray = (value: string, setter: React.Dispatch<React.SetStateAction<string[]>>) => {
    setter(current => current.includes(value) ? current.filter(item => item !== value) : [...current, value]);
  };

  const skip = async () => {
    const accountId = user?.id;
    if (!accountId || savingLock.current) return;
    savingLock.current = true;
    setSaving(true);
    try {
      await api.updateProfileForAccount({ onboarding_completed: true }, accountId);
      if (currentAccount.current !== accountId) return;
      clearPublicPlan();
      await onComplete();
    } catch {
      if (currentAccount.current !== accountId) return;
      toast({ title: 'Kunde inte hoppa över introduktionen', description: 'Försök igen.', variant: 'destructive' });
      savingLock.current = false;
      setSaving(false);
    }
  };

  const finish = async () => {
    const accountId = user?.id;
    if (!accountId || savingLock.current) return;
    if (!plantOnly && climateZone === null) { setStep(3); return; }
    if (!selectedCategories.length) {
      toast({ title: 'Välj minst ett odlingsområde', description: 'Det gör att vi kan visa rätt verktyg för dig.', variant: 'destructive' });
      setStep(1);
      return;
    }

    savingLock.current = true;
    setSaving(true);
    const plan = {
      categories: selectedCategories,
      methods: plantOnly ? [] : methods,
      crops: plantOnly ? [] : crops,
      experience,
      climateZone,
      imported_from: importedPlan?.type ?? null,
      public_plan: publicContext?.type === 'odlingsakuten' ? publicContext.raw : importedPlan ? { ...importedPlan.raw, zone: climateZone, method: methods[0] || '', methods, crops } : null,
      createdAt: new Date().toISOString(),
    };

    try {
      const profile = await api.getProfileForAccount(accountId);
      if (currentAccount.current !== accountId || profile.user_id !== accountId) throw new Error('Kontot har ändrats. Öppna introduktionen på nytt.');
      const currentPreferences = profile?.preferences && typeof profile.preferences === 'object' && !Array.isArray(profile.preferences)
        ? profile.preferences as Record<string, unknown>
        : {};
      await api.updateProfileForAccount({
        ...(climateZone !== null ? { climate_zone: climateZone } : {}),
        ...onboardingLocationPatch(selectedLocation),
        onboarding_completed: true,
        preferences: {
          ...currentPreferences,
          garden_categories: selectedCategories,
          onboarding_plan: plan,
          starter_plan: starterPlan,
          growing_methods: plantOnly ? [] : methods,
          preferred_crops: plantOnly ? [] : crops,
          experience_level: experience,
          last_active_at: new Date().toISOString(),
          last_activity: 'onboarding_completed',
        },
      }, accountId);
      if (currentAccount.current !== accountId) return;
      clearPublicPlan();
      await onComplete();
      void trackEvent('onboarding_completed', { categories: selectedCategories, methods, crops, climate_zone: climateZone, experience, imported_from: importedPlan?.type });
      plausibleEvent('Onboarding Completed', { imported_plan: Boolean(importedPlan), plan_type: importedPlan?.type ?? 'manual' });

    } catch (error: any) {
      if (currentAccount.current !== accountId) return;
      toast({ title: 'Kunde inte spara dina val', description: error?.message || 'Försök igen.', variant: 'destructive' });
      savingLock.current = false;
      setSaving(false);
    }
  };

  const stepCount = plantOnly ? 3 : 5;
  const stepNumber = plantOnly && step === 4 ? 3 : step + 1;
  const progressPercent = (stepNumber / stepCount) * 100;
  const experienceLabel = EXPERIENCE_LEVELS.find(level => level.id === experience)?.title;

  return (
    <div className="min-h-[calc(100vh-6rem)] flex items-center justify-center bg-gradient-to-br from-background via-primary/5 to-accent/10 p-2 sm:p-4 rounded-3xl">
      <div className="w-full max-w-3xl">
        <div className="mb-5 px-1">
          <div className="flex items-center justify-between mb-2"><span className="text-xs font-medium text-muted-foreground">Din personliga start · steg {stepNumber} av {stepCount}</span><span className="text-xs text-primary font-medium">{Math.round(progressPercent)} %</span></div>
          <Progress aria-label={`Introduktion: steg ${stepNumber} av ${stepCount}`} value={progressPercent} className="h-1.5" />
        </div>

        <div className="bg-card border border-border rounded-3xl shadow-xl p-5 sm:p-8 overflow-hidden">
          <OnboardingFrame onSkip={() => void skip()} busy={saving} status={subscriptionDescription(user)}><AnimatePresence mode="wait">
            <motion.div key={step} initial={{ opacity: 0, x: 28 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -28 }} transition={{ duration: 0.22 }} aria-busy={saving}>
              <fieldset disabled={saving} className="min-w-0">
              {step === 0 && <div className="text-center space-y-6 py-4 sm:py-8"><div className="w-16 h-16 rounded-3xl bg-primary/10 text-primary flex items-center justify-center mx-auto"><Leaf className="h-8 w-8" /></div><div className="space-y-3"><p className="text-xs uppercase tracking-[0.2em] text-primary font-semibold">Välkommen till din odling</p><h1 className="font-serif text-3xl sm:text-5xl">Låt appen börja med en plan – inte en tom skärm</h1><p className="text-muted-foreground max-w-xl mx-auto leading-relaxed">På ungefär en minut anpassar vi verktyg, såtider och nästa steg efter vad du odlar och var i Sverige du bor.</p></div><Button size="lg" className="gap-2 h-12 px-7" onClick={() => setStep(1)}>Anpassa min dagbok <ArrowRight className="h-4 w-4" /></Button></div>}

              {step === 1 && <div className="space-y-6"><div><p className="text-xs uppercase tracking-[0.18em] text-primary font-semibold mb-2">Vad vill du hålla koll på?</p><h1 className="font-serif text-3xl mb-2">Välj dina odlingsområden</h1><p className="text-sm text-muted-foreground">Vi visar färre, mer relevanta funktioner. Du kan ändra detta senare.</p></div><div className="grid sm:grid-cols-2 gap-3">{GARDEN_CATEGORIES.map(category => <button key={category.id} type="button" aria-pressed={selectedCategories.includes(category.id)} onClick={() => toggleCategory(category.id)} className={`text-left rounded-2xl border p-4 transition-all ${selectedCategories.includes(category.id) ? 'border-primary bg-primary/8 shadow-sm' : 'border-border hover:border-primary/30'}`}><div className="flex gap-3"><span className="text-2xl">{category.emoji}</span><div className="flex-1"><div className="flex items-center justify-between gap-2"><p className="font-medium">{category.label}</p>{selectedCategories.includes(category.id) && <Check className="h-4 w-4 text-primary" />}</div><p className="text-xs text-muted-foreground mt-1">{category.description}</p></div></div></button>)}</div><div className="flex justify-end"><Button className="gap-2" disabled={!selectedCategories.length} onClick={() => setStep(plantOnly ? 4 : 2)}>Nästa <ArrowRight className="h-4 w-4" /></Button></div></div>}

              {step === 2 && <div className="space-y-6"><div><p className="text-xs uppercase tracking-[0.18em] text-primary font-semibold mb-2">Din säsong</p><h1 className="font-serif text-3xl mb-2">Hur och vad odlar du?</h1><p className="text-sm text-muted-foreground">Välj det som stämmer bäst just nu.</p></div><div><p className="text-sm font-medium mb-2">Odlingssätt</p><div className="grid grid-cols-2 sm:grid-cols-3 gap-2">{GROWING_METHODS.map(method => <ToggleButton key={method} active={methods.includes(method)} onClick={() => toggleArray(method, setMethods)}>{method}</ToggleButton>)}</div></div><div><p className="text-sm font-medium mb-2">Några grödor du vill odla</p><div className="grid grid-cols-2 sm:grid-cols-5 gap-2">{POPULAR_CROPS.map(crop => <ToggleButton key={crop} active={crops.includes(crop)} onClick={() => toggleArray(crop, setCrops)}>{crop}</ToggleButton>)}</div></div><div className="flex items-center justify-between"><Button variant="ghost" onClick={() => setStep(1)}>Tillbaka</Button><Button className="gap-2" disabled={!methods.length} onClick={() => setStep(3)}>Nästa <ArrowRight className="h-4 w-4" /></Button></div></div>}

              {step === 3 && <div className="space-y-6"><div><p className="text-xs uppercase tracking-[0.18em] text-primary font-semibold mb-2">Lokala råd</p><h1 className="font-serif text-3xl mb-2">Vilken odlingszon ligger närmast?</h1><p className="text-sm text-muted-foreground">Välj odlingszon för såtider och utplantering. Exemplen är ungefärliga. Orten för lokalt väder är ett separat, frivilligt val.</p></div><OnboardingLocationPicker key={user?.id} value={selectedLocation} onChange={chooseLocation} disabled={saving} /><div className="grid sm:grid-cols-2 gap-2 max-h-[48vh] overflow-y-auto pr-1" role="group" aria-label="Välj odlingszon separat">{ZONE_CITIES.map(({ zone, cities }) => <button key={zone} type="button" aria-pressed={climateZone === zone} onClick={() => setClimateZone(zone)} className={`text-left p-3.5 rounded-2xl border transition-all ${climateZone === zone ? 'border-primary bg-primary/8 shadow-sm' : 'border-border hover:border-primary/30'}`}><div className="flex items-center justify-between"><span className="font-medium text-sm flex items-center gap-2"><MapPin className="h-4 w-4 text-primary" /> Zon {zone}</span>{climateZone === zone && <span className="text-[10px] bg-primary text-primary-foreground px-2 py-0.5 rounded-full">Vald</span>}</div><p className="text-xs text-muted-foreground mt-1 ml-6">{cities.join(', ')}</p></button>)}</div><div className="flex items-center justify-between"><Button variant="ghost" onClick={() => setStep(2)}>Tillbaka</Button><Button className="gap-2" disabled={climateZone === null} onClick={() => setStep(4)}>Nästa <ArrowRight className="h-4 w-4" /></Button></div></div>}

              {step === 4 && <div className="space-y-6"><div>{importedPlan && <div className="inline-flex items-center gap-2 rounded-full bg-primary/10 text-primary border border-primary/20 px-3 py-1 text-xs font-medium mb-4"><Check className="h-3.5 w-3.5" /> Din {importedPlan.type === 'sakalender' ? 'såkalender' : 'plan'} är hämtad</div>}<p className="text-xs uppercase tracking-[0.18em] text-primary font-semibold mb-2">Nivå och sammanfattning</p><h1 className="font-serif text-3xl mb-2">{importedPlan ? 'Spara planen i din odlingsdagbok' : 'Hur mycket guidning passar dig?'}</h1><p className="text-sm text-muted-foreground">{importedPlan ? 'Du har en sparad plan från ett publikt verktyg. Kontrollera valen nedan innan du sparar din odlingsprofil.' : 'Det påverkar hur detaljerade rekommendationerna blir.'}</p></div><OnboardingLocationPicker key={user?.id} value={selectedLocation} onChange={chooseLocation} disabled={saving} /><div className="grid gap-3">{EXPERIENCE_LEVELS.map(level => <button key={level.id} type="button" aria-pressed={experience === level.id} onClick={() => setExperience(level.id)} className={`text-left rounded-2xl border p-4 transition-all ${experience === level.id ? 'border-primary bg-primary/8' : 'border-border hover:border-primary/30'}`}><div className="flex items-center justify-between gap-3"><div><p className="font-medium">{level.title}</p><p className="text-xs text-muted-foreground mt-1">{level.text}</p></div>{experience === level.id && <Check className="h-4 w-4 text-primary shrink-0" />}</div></button>)}</div><div className="rounded-2xl bg-primary/10 border border-primary/20 p-4 flex gap-3"><Sparkles className="h-5 w-5 text-primary shrink-0 mt-0.5" /><div><p className="text-sm font-medium">Dina val</p><p className="text-sm text-muted-foreground mt-1">{plantOnly ? `Krukväxter och nivån “${experienceLabel}”.` : `${selectedCategories.length} odlingsområde${selectedCategories.length === 1 ? '' : 'n'}, zon ${climateZone}, ${crops.length} önskade grödor och nivån “${experienceLabel}”.`}</p><p className="text-sm text-muted-foreground mt-2">{!plantOnly && methods.length ? `Odlingssätt: ${methods.join(', ')}. ` : ''}{!plantOnly && crops.length ? `Grödor: ${crops.join(', ')}. ` : ''}{starterPlan?.steps.length ? 'Vi sparar också nästa steg med datum för dina grödor. Planen är ett förslag, inte en utförd sådd.' : 'En aktiv odling skapas när du lägger till en växt eller loggar en sådd.'}</p>{starterPlan?.steps[0] && <div className="mt-3 border-t border-primary/20 pt-3"><p className="text-xs font-medium">Första steget i din sparade plan</p><p className="mt-1 text-sm font-medium">{starterPlan.steps[0].title} · {new Intl.DateTimeFormat('sv-SE', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(starterPlan.steps[0].date + 'T12:00:00'))}</p><p className="mt-1 text-xs text-muted-foreground">Ungefärlig tid för zon {climateZone}. Kontrollera fröpåsen och förhållandena där du odlar. Du väljer själv om du vill ha en påminnelse.</p></div>}</div></div><div className="grid gap-3 sm:grid-cols-2"><Button variant="outline" className="h-auto min-h-11 whitespace-normal" disabled={saving} onClick={() => setStep(plantOnly ? 1 : 2)}>Justera planen</Button><Button className="h-auto min-h-11 whitespace-normal gap-2" onClick={finish} disabled={saving}>{saving ? 'Sparar din plan…' : importedPlan ? 'Spara och öppna min dagbok' : 'Öppna min Odlingsdagbok'} {!saving && <ArrowRight className="h-4 w-4" />}</Button></div></div>}
              </fieldset>
            </motion.div>
          </AnimatePresence>
          </OnboardingFrame>
        </div>
      </div>
    </div>
  );
}
