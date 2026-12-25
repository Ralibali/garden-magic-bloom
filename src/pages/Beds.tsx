import LabeledField from '@/components/LabeledField';
import QueryErrorState from '@/components/QueryErrorState';
import { GardenHensCycle } from '../../packages/app-foundation/src/GardenHensCycle';
import { gardenExpansionEnabled } from '@/lib/gardenFeatures';
import GardenPlanner from '@/components/garden/GardenPlanner';
import GardenCareManager from '@/components/garden/GardenCareManager';
import { gardenCareEnabled } from '@/lib/gardenCare';
import { isNativeApp } from '@/lib/native';
import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Plus, LayoutGrid, BookOpen, Save, Loader2, Leaf, Crown, Sparkles } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { toast } from '@/hooks/use-toast';
import { Skeleton } from '@/components/ui/skeleton';
import { StaggerContainer, StaggerItem, FadeIn } from '@/components/animations';
import { FreeLimitBadge } from '@/components/PremiumGate';
import { useAuth } from '@/hooks/useAuth';
import { useLocation, useNavigate } from 'react-router-dom';
import ConfirmDeleteButton from '@/components/ConfirmDeleteButton';
import AppEmptyState from '@/components/AppEmptyState';
import { recordProductActivity } from '@/lib/analytics';
import { isSoilBed, soilBedDraft, type SoilBed } from '@/lib/soilCalculator';

const FREE_BED_LIMIT = 3;
const emptyDraft = { name: '', description: '' };

function individualDraft(plan: SoilBed, number: number) {
  const draft = soilBedDraft({ ...plan, beds: 1 });
  return { ...draft, name: `${draft.name} ${number}` };
}

const Beds = () => {
  const { user } = useAuth();
  const isPremium = user?.subscription_status === 'premium';
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const location = useLocation();
  const draft = location.state?.soilDraft;
  const [plan, setPlan] = useState<SoilBed | null>(() => isSoilBed(location.state?.soilBed) ? location.state.soilBed : null);
  const [open, setOpen] = useState(Boolean(draft || plan));
  const [combined, setCombined] = useState(() => plan ? soilBedDraft(plan) : {
    name: typeof draft?.name === 'string' ? draft.name : '',
    description: typeof draft?.description === 'string' ? draft.description : '',
  });
  const [individual, setIndividual] = useState(() => plan ? individualDraft(plan, 1) : emptyDraft);
  const [separate, setSeparate] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const step = separate ? savedIds.length + 1 : 0;
  const fields = separate ? individual : combined;
  const setFields = separate ? setIndividual : setCombined;
  const [saving, setSaving] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const busy = React.useRef(false);
  const session = React.useRef(0);
  const endSession = React.useCallback(() => { session.current++; }, []);

  React.useEffect(() => {
    if (draft || location.state?.soilBed) navigate(location.pathname, { replace: true, state: null });
  }, [draft, location.state, location.pathname, navigate]);

  const close = React.useCallback(() => {
    endSession();
    setOpen(false);
    setPlan(null);
    setCombined(emptyDraft);
    setIndividual(emptyDraft);
    setSeparate(false);
    setSavedIds([]);
    setUncertain(false);
  }, [endSession]);

  const account = React.useRef(user?.id);
  React.useLayoutEffect(() => {
    if (account.current !== user?.id) close();
    account.current = user?.id;
    return endSession;
  }, [close, endSession, user?.id]);

  const [editingNotes, setEditingNotes] = useState<Record<string, string>>({});
  const [savingNotes, setSavingNotes] = useState<string | null>(null);
  const { data: beds, isLoading, isError, isFetching, refetch } = useQuery({ queryKey: ['beds', user?.id, 'including-shared'], queryFn: api.getBeds, enabled: !!user });
  const { data: seasonSummaries } = useQuery({ queryKey: ['season-summaries'], queryFn: () => api.getSeasonSummaries() });
  const ownBedCount = (beds ?? []).filter(row => row.user_id === user?.id).length;
  const remaining = isPremium ? Infinity : Math.max(0, FREE_BED_LIMIT - ownBedCount);
  const multiple = plan && plan.beds > 1;
  const fits = (plan?.beds ?? 1) - savedIds.length <= remaining;
  const locked = !user || !beds || isFetching || isError || saving || uncertain;
  const canSave = !locked && !!fields.name.trim() && remaining > 0 && (!separate || fits);
  const plusLink = !isNativeApp() ? (
    <Button size="sm" variant="outline" onClick={() => navigate('/app/premium')}><Crown className="h-3 w-3 mr-1" /> Visa Plus</Button>
  ) : undefined;

  const saveBed = async () => {
    if (!canSave || !user || busy.current) return;
    const current = session.current;
    busy.current = true;
    setSaving(true);
    try {
      let receipt: Awaited<ReturnType<typeof api.createBed>> | undefined;
      let limitReached = false;
      try {
        receipt = await api.createBed({ name: fields.name.trim(), description: fields.description.trim() || undefined }, user.id);
      } catch (error) {
        limitReached = error instanceof Error && (error.message === 'BED_LIMIT' || error.message.includes('FREE_BED_LIMIT'));
      }
      if (account.current !== user.id) return;
      // Även ett tappat svar kan innebära att platsen skapades. Läs tillbaka utan att skicka igen.
      void queryClient.invalidateQueries({ queryKey: ['summary-stats'] });
      void queryClient.invalidateQueries({ queryKey: ['beds'], refetchType: 'none' });
      const updated = await refetch();
      if (session.current !== current) return;
      if (limitReached) {
        close();
        toast({
          title: 'Du har nått gratisgränsen',
          description: isNativeApp() ? 'Kontots gratisgräns är nådd.' : 'Gratisversionen innehåller tre odlingsplatser. Plus ger obegränsat antal.',
          variant: 'destructive',
          action: plusLink,
        });
        return;
      }
      const id = receipt?.id;
      const confirmed = (bedId: string) => updated.data?.some(row => row.id === bedId && row.user_id === user.id);
      if (typeof id !== 'string' || !id.trim() || receipt.user_id !== user.id || beds?.some(row => row.id === id)
        || !updated.isSuccess || !confirmed(id) || !savedIds.every(confirmed)) {
        setUncertain(true);
        return;
      }
      void recordProductActivity(beds?.length ? 'bed_created' : 'first_bed_created', { bed_id: id });
      if (step && plan && step < plan.beds) {
        setIndividual(individualDraft(plan, step + 1));
        setSavedIds([...savedIds, id]);
      } else {
        close();
        toast({ title: step ? `Alla ${step} bäddar är sparade!` : 'Odlingsplats skapad! 🌱' });
      }
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };

  const deleteMutation = useMutation({
    mutationFn: api.deleteBed,
    onSuccess: (_, id) => {
      queryClient.invalidateQueries({ queryKey: ['beds'] });
      queryClient.invalidateQueries({ queryKey: ['summary-stats'] });
      void recordProductActivity('bed_deleted', { bed_id: id });
      toast({ title: 'Odlingsplats borttagen' });
    },
    onError: (error: any) => toast({ title: 'Kunde inte ta bort odlingsplatsen', description: error?.message, variant: 'destructive' }),
  });

  const handleSaveNotes = async (bedId: string) => {
    setSavingNotes(bedId);
    try {
      await api.updateBed(bedId, { season_notes: editingNotes[bedId] ?? '' });
      queryClient.invalidateQueries({ queryKey: ['beds'] });
      void recordProductActivity('bed_notes_saved', { bed_id: bedId });
      toast({ title: 'Anteckningar sparade! 📝' });
      setEditingNotes(previous => { const next = { ...previous }; delete next[bedId]; return next; });
    } catch {
      toast({ title: 'Kunde inte spara', variant: 'destructive' });
    } finally {
      setSavingNotes(null);
    }
  };

  const getLatestSummary = (bedId: string) => {
    const summaries = (seasonSummaries || []).filter((summary: any) => summary.bed_id === bedId);
    return summaries.sort((a: any, b: any) => b.year - a.year)[0] || null;
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <FadeIn>
        <section className="premium-panel relative overflow-hidden p-5 sm:p-6">
          <div className="absolute right-0 top-0 h-28 w-28 rounded-full bg-primary/8 blur-3xl" />
          <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div><span className="section-kicker mb-3"><Sparkles className="h-3.5 w-3.5" /> Din odlingskarta</span><h1 className="page-title">Mina odlingsplatser</h1><p className="mt-2 max-w-2xl text-sm text-muted-foreground">Lägg in pallkragar, växthus, friland, balkonglådor eller krukor. Då kan appen koppla varje sådd, skörd och lärdom till rätt plats.</p></div>
            <div className="flex items-center gap-2">
              {!isLoading && !isError && <FreeLimitBadge current={ownBedCount} limit={FREE_BED_LIMIT} label="platser" />}
              <Dialog open={open} onOpenChange={next => next ? setOpen(true) : close()}>
                <DialogTrigger asChild><Button className="gap-2"><Plus className="h-4 w-4" /> Ny plats</Button></DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Lägg till odlingsplats</DialogTitle>
                    <DialogDescription aria-live="polite">
                      {step > 1 ? `Bädd ${step - 1} är sparad. Ge bädd ${step} av ${plan?.beds} ett namn.`
                        : multiple ? `Du har räknat på ${plan.beds} bäddar. Hur vill du spara dem?` : 'Du kan ändra namn och beskrivning innan du sparar.'}
                    </DialogDescription>
                  </DialogHeader>
                  {multiple && step <= 1 && (
                    <fieldset disabled={locked} className="grid gap-2 text-sm">
                      <legend className="sr-only">Spara bäddarna</legend>
                      <label className="flex cursor-pointer items-center gap-3 rounded-xl border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                        <input type="radio" name="bed-mode" className="accent-primary" checked={!separate} onChange={() => setSeparate(false)} />
                        <span><strong>Tillsammans</strong> · en odlingsplats</span>
                      </label>
                      <label className="flex cursor-pointer items-center gap-3 rounded-xl border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:disabled]:opacity-60">
                        <input type="radio" name="bed-mode" className="accent-primary" checked={separate} disabled={!fits} onChange={() => setSeparate(true)} />
                        <span><strong>Var för sig</strong> · en plats per bädd</span>
                      </label>
                    </fieldset>
                  )}
                  {uncertain ? (
                    <p role="alert" className="text-sm">Det gick inte att bekräfta sparandet. Kontrollera dina platser innan du försöker igen.</p>
                  ) : isError ? (
                    <Button variant="outline" onClick={() => void refetch()} disabled={isFetching}>Hämta platserna igen</Button>
                  ) : beds && !saving && !fits && (
                    <div className="space-y-2">
                      <p role="status" className="text-sm text-muted-foreground">
                        {remaining === 0 ? 'Du har redan tre egna platser. Gratisgränsen är nådd.'
                          : step > 1 ? 'De återstående bäddarna ryms inte längre. Redan sparade platser finns kvar.'
                            : `Du har ${remaining} av tre gratisplatser kvar. Du kan spara alla bäddar tillsammans på en plats.`}
                      </p>
                      {plusLink}
                    </div>
                  )}
                  <div className="space-y-4">
                    <LabeledField label="Odlingsplatsens namn">
                      <Input disabled={saving || uncertain} placeholder="Namn, till exempel Växthuset eller Balkonglådan" value={fields.name} onChange={event => setFields({ ...fields, name: event.target.value })} />
                    </LabeledField>
                    <LabeledField label="Beskrivning (valfritt)">
                      <Textarea rows={plan ? 5 : 3} disabled={saving || uncertain} placeholder="Vad odlar du här? Soligt, skuggigt eller skyddat? (valfritt)" value={fields.description} onChange={event => setFields({ ...fields, description: event.target.value })} />
                    </LabeledField>
                    {uncertain ? <Button className="w-full" onClick={close}>Visa mina platser</Button> : (
                      <Button onClick={event => { if (event.detail <= 1) void saveBed(); }} disabled={!canSave} className="w-full">
                        {saving ? 'Sparar…' : step ? `Spara bädd ${step} av ${plan?.beds}` : 'Skapa odlingsplats'}
                      </Button>
                    )}
                    {separate && !uncertain && (
                      <Button variant="ghost" className="w-full" onClick={close}>{saving ? 'Avbryt efter den här bädden' : 'Avbryt'}</Button>
                    )}
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          </div>
        </section>
      </FadeIn>

      <GardenHensCycle action={<Button variant="outline" onClick={()=>navigate('/app/gro',{state:{prompt:'Jag vill planera näring till mina bäddar med kompost eller komposterad hönsgödsel. Fråga vad jag har, vilka grödor jag odlar och hur bäddarna ser ut innan du ger råd.'}})}>Fråga Gro om näring till bäddarna</Button>} />
      {gardenExpansionEnabled && !isLoading && !isError && <GardenPlanner beds={beds ?? []} onCreate={() => setOpen(true)} />}
      {gardenCareEnabled && !isLoading && !isError && <GardenCareManager beds={beds ?? []} />}

      {isError ? <QueryErrorState title="Odlingsplatserna kunde inte hämtas" onRetry={() => void refetch()} retrying={isFetching} /> : isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">{[1, 2, 3].map(item => <Skeleton key={item} className="h-64 rounded-[1.35rem]" />)}</div>
      ) : !beds?.length ? (
        <AppEmptyState icon={LayoutGrid} title="Skapa din första odlingsplats" description="Det kan vara en pallkrage, ett växthus, en balkonglåda, en kruka eller en del av friland. När platsen finns kan sådd, skörd och lärdomar börja hänga ihop." actionLabel="Skapa första platsen" onAction={() => setOpen(true)} secondaryLabel="Se såkalendern" onSecondary={() => navigate('/app/calendar')} />
      ) : (
        <StaggerContainer className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {beds.map((bed: any) => {
            const isOwner=bed.user_id===user?.id;
            const isEditing = isOwner && editingNotes[bed.id] !== undefined;
            const notesValue = isEditing ? editingNotes[bed.id] : (bed.season_notes || '');
            const lastSummary = getLatestSummary(bed.id);
            return <StaggerItem key={bed.id}><Card className="group relative overflow-hidden hover:-translate-y-1 hover:border-primary/20 hover:shadow-[var(--card-shadow-hover)]"><div className="h-1.5 bg-gradient-to-r from-primary via-primary/65 to-accent/70" /><CardHeader className="pb-3 flex flex-row items-start justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[0.13em] text-primary/70 mb-1">Odlingsplats</p><CardTitle className="text-xl">{bed.name}</CardTitle></div>{isOwner && <ConfirmDeleteButton itemName={bed.name} description="Odlingsplatsen tas bort. Kontrollera först om sådder eller skördar är kopplade till den." disabled={deleteMutation.isPending} onConfirm={() => deleteMutation.mutate(bed.id)} />}</CardHeader><CardContent className="space-y-4">{bed.description && <p className="text-sm leading-relaxed text-muted-foreground">{bed.description}</p>}{lastSummary && <div className="rounded-2xl border border-accent/15 bg-accent/5 p-3"><div className="flex items-center gap-1.5 mb-1.5"><Leaf className="h-3.5 w-3.5 text-accent" /><span className="text-[10px] font-bold text-accent uppercase tracking-wide">Förra säsongen · {lastSummary.year}</span></div>{lastSummary.went_well && <p className="text-xs line-clamp-2">✓ {lastSummary.went_well}</p>}{lastSummary.learnings && <p className="text-xs text-muted-foreground line-clamp-2 mt-1">💡 {lastSummary.learnings}</p>}</div>}<div><div className="flex items-center gap-1.5 mb-2"><BookOpen className="h-3.5 w-3.5 text-primary" /><span className="text-xs font-semibold">Säsongsanteckningar</span></div><LabeledField label="Beskrivning (valfritt)"><Textarea readOnly={!isOwner} placeholder="Vad fungerar? Vad vill du ändra?" className="text-xs min-h-[84px] resize-none" value={notesValue} onChange={event => setEditingNotes(previous => ({ ...previous, [bed.id]: event.target.value }))} /></LabeledField>{isEditing && <Button size="sm" className="mt-2 gap-1.5 w-full" onClick={() => handleSaveNotes(bed.id)} disabled={savingNotes === bed.id}>{savingNotes === bed.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />} Spara anteckningar</Button>}</div></CardContent></Card></StaggerItem>;
          })}
        </StaggerContainer>
      )}
    </div>
  );
};

export default Beds;
