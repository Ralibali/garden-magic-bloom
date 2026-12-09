import QueryErrorState from '@/components/QueryErrorState';
import { Skeleton } from '@/components/ui/skeleton';
import { gardenExpansionEnabled } from '@/lib/gardenFeatures';
import LinkedApps from '@/components/LinkedApps';
import GardenSharing from '@/components/garden/GardenSharing';
import { subscriptionLabel, subscriptionDescription } from '@/lib/subscriptionStatus';
import { downloadAccountData } from '@/lib/accountExport';
import { hasAiConsent, setAiConsent } from '@/lib/aiConsent';
import { isNativeApp } from '@/lib/native';
import NativeStartSetting from '@/components/NativeStartSetting';
import React, { useState, useEffect, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Settings as SettingsIcon, Download, FileSpreadsheet, FileText, Leaf, Trash2, AlertTriangle } from 'lucide-react';
import DataImporter from '@/components/DataImporter';
import NotificationsSettings from '@/components/NotificationsSettings';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { toast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { downloadCSV, downloadPDF } from '@/lib/exportUtils';
import { GARDEN_CATEGORIES, GardenCategory } from '@/lib/gardenModules';
import { supabase } from '@/integrations/supabase/client';
import { useNavigate } from 'react-router-dom';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';

const SettingsContent = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const [displayName, setDisplayName] = useState('');
  const [climateZone, setClimateZone] = useState('3');
  const [selectedCategories, setSelectedCategories] = useState<GardenCategory[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [aiAllowed, setAiAllowed] = useState(() => hasAiConsent(user?.id));
  useEffect(() => {
    const refresh = () => setAiAllowed(hasAiConsent(user?.id));
    refresh();
    window.addEventListener('storage', refresh);
    window.addEventListener('ai-consent-change', refresh);
    return () => { window.removeEventListener('storage', refresh); window.removeEventListener('ai-consent-change', refresh); };
  }, [user?.id]);

  const profileQuery = useQuery({ queryKey: ['profile', user?.id], queryFn: () => api.getProfileForAccount(user!.id), enabled: !!user?.id });
  const profile = profileQuery.data;

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name || '');
      setClimateZone(String((profile as any).climate_zone || 3));
      setSelectedCategories((profile.preferences as any)?.garden_categories || []);
    }
  }, [profile]);

  const toggleCategory = (cat: GardenCategory) => {
    setSelectedCategories(prev =>
      prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat]
    );
  };

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!user?.id || !profile || profileQuery.isError) throw new Error('Hämta profilen innan du sparar.');
      return api.saveProfileSettingsForAccount({
        display_name: displayName, climate_zone: parseInt(climateZone), garden_categories: selectedCategories,
      }, user.id);
    },
    onSuccess: () => {
      if (!active.current) return;
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      toast({ title: 'Inställningar sparade! ✅' });
    },
    onError: () => { if (active.current) toast({ title: 'Inställningarna kunde inte sparas', description: 'Dina ändringar finns kvar i formuläret. Försök igen.', variant: 'destructive' }); },
  });

  const [exporting, setExporting] = useState(false);

  const handleAccountExport = async () => {
    setExporting(true);
    try {
      const result = await downloadAccountData();
      toast({ title: 'Personuppgifter hämtade', description: result.unavailable.length ? 'Vissa interna uppgifter behöver begäras via vår kontaktadress. Se filens information.' : 'Se filens information om registerutdrag från andra system.' });
    } catch (error) { toast({ title: 'Exportfel', description: error instanceof Error ? error.message : 'Försök igen.', variant: 'destructive' }); }
    finally { setExporting(false); }
  };

  const handleExportCSV = async () => {
    setExporting(true);
    try {
      const { beds, sowings, harvests } = await api.exportUserData();
      if (beds.length) await downloadCSV(beds.map((b: any) => ({ Namn: b.name, Beskrivning: b.description || '', Säsongsanteckningar: b.season_notes || '', Skapad: b.created_at?.split('T')[0] })), 'baddar');
      if (sowings.length) await downloadCSV(sowings.map((s: any) => ({ Sort: s.variety, Frömärke: s.seed_brand || '', Typ: s.type, Sådatum: s.sow_date, Status: s.status, Bädd: s.beds?.name || '', Anteckningar: s.notes || '' })), 'sadder');
      if (harvests.length) await downloadCSV(harvests.map((h: any) => ({ Sort: h.variety, Datum: h.harvest_date, 'Vikt (g)': h.weight_grams, Bädd: h.beds?.name || '', Anteckningar: h.notes || '' })), 'skordar');
      toast({ title: 'Data exporterad som CSV! 📊' });
    } catch (e: any) {
      toast({ title: 'Exportfel', description: e.message, variant: 'destructive' });
    }
    setExporting(false);
  };

  const handleExportPDF = async () => {
    setExporting(true);
    try {
      const { beds, sowings, harvests } = await api.exportUserData();
      const allRows = [
        ...sowings.map((s: any) => ['Sådd', s.variety, s.sow_date, s.beds?.name || '–', s.seed_brand || '–', s.status]),
        ...harvests.map((h: any) => ['Skörd', h.variety, h.harvest_date, h.beds?.name || '–', `${h.weight_grams}g`, '–']),
      ];
      await downloadPDF('Odlingsdagboken – Export', ['Typ', 'Sort', 'Datum', 'Bädd', 'Detalj', 'Status'], allRows, 'odlingsdata');
      toast({ title: isNativeApp() ? 'PDF klar att spara eller dela' : 'PDF öppnad för utskrift! 🖨️' });
    } catch (e: any) {
      toast({ title: 'Exportfel', description: e.message, variant: 'destructive' });
    }
    setExporting(false);
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) throw new Error('Inte inloggad');
      if (isNativeApp()) {
        await (await import('@/lib/nativePush')).disableNativePush();
        await (await import('@/lib/nativeExport')).clearNativeExports();
      }

      const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/delete-account`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        },
      });

      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || 'Kunde inte radera kontot');
      }

      try { if (user?.id) setAiConsent(user.id, false); } catch { /* Server deletion succeeded; always finish signing out. */ }
      queryClient.clear();
      await supabase.auth.signOut({ scope: 'local' });
      toast({ title: 'Konto raderat', description: 'Kontots uppgifter har raderats. Fältdagboken på enheten är separat.' });
      navigate('/', { replace: true });
    } catch (e: any) {
      toast({ title: 'Fel', description: e.message, variant: 'destructive' });
    } finally {
      setDeleting(false);
    }
  };

  if (profileQuery.isPending) return <section aria-busy="true"><h1 className="page-title">Inställningar</h1><p role="status" className="my-4 text-sm text-muted-foreground">Hämtar din profil…</p><Skeleton className="h-72 rounded-2xl" /></section>;
  if (profileQuery.isError || !profile) return <QueryErrorState title="Inställningarna kunde inte hämtas" onRetry={() => void profileQuery.refetch()} retrying={profileQuery.isFetching} />;

  return (
    <div className="space-y-6"><LinkedApps />{gardenExpansionEnabled && <GardenSharing />}
      <Card><CardHeader><CardTitle>AI och dina uppgifter</CardTitle></CardHeader><CardContent className="space-y-3"><p className="text-sm text-muted-foreground">{aiAllowed ? 'Du har valt att dela odlingsuppgifter och valda bilder med Gemini via Lovable när du använder AI.' : 'Du har inte godkänt AI-delning på den här enheten.'}</p>{aiAllowed && <Button variant="outline" onClick={() => { if (user?.id) { setAiConsent(user.id, false); setAiAllowed(false); } }}>Återkalla AI-samtycke</Button>}</CardContent></Card>
      <h1 className="text-2xl font-bold flex items-center gap-2"><SettingsIcon className="h-6 w-6" /> Inställningar</h1>

      {isNativeApp() && user?.id && <NativeStartSetting key={user.id} accountId={user.id} />}
      <Card>
        <CardHeader><CardTitle>Profil</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div><label htmlFor="settings-name" className="text-sm font-medium">Namn</label><Input id="settings-name" value={displayName} onChange={e => setDisplayName(e.target.value)} /></div>
          <div><label htmlFor="settings-email" className="text-sm font-medium">E-post</label><Input id="settings-email" value={user?.email || ''} disabled /></div>
          <div>
            <label htmlFor="settings-zone" className="text-sm font-medium">Klimatzon</label>
            <Select value={climateZone} onValueChange={setClimateZone}>
              <SelectTrigger id="settings-zone"><SelectValue /></SelectTrigger>
              <SelectContent>{[1,2,3,4,5,6,7,8].map(z => <SelectItem key={z} value={String(z)}>Zon {z}</SelectItem>)}</SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground mt-1">Zon 1–3 = Syd, Zon 4–5 = Mitt, Zon 6–8 = Nord</p>
          </div>
          <div className="space-y-2"><h2 className="text-sm font-medium">Abonnemang</h2><p className="font-medium">{subscriptionLabel(user)}</p><p className="text-sm text-muted-foreground">{subscriptionDescription(user)}</p>{!isNativeApp() && <Button variant="outline" onClick={() => navigate('/app/premium')}>{user?.can_manage_subscription ? 'Hantera abonnemang' : 'Visa abonnemang och Plus'}</Button>}</div>
          <Button onClick={() => updateMutation.mutate()} disabled={updateMutation.isPending}>{updateMutation.isPending ? 'Sparar...' : 'Spara inställningar'}</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Leaf className="h-5 w-5" /> Min odlingsprofil</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">Välj vilka typer av odling du sysslar med. Menyn anpassas efter ditt val så att du bara ser relevanta funktioner.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {GARDEN_CATEGORIES.map(cat => {
              const isSelected = selectedCategories.includes(cat.id);
              return (
                <button
                  key={cat.id}
                  aria-pressed={isSelected}
                  onClick={() => toggleCategory(cat.id)}
                  className={`text-left p-4 rounded-xl border-2 transition-all duration-200 ${
                    isSelected
                      ? 'border-primary bg-primary/5 shadow-sm'
                      : 'border-border hover:border-primary/30 bg-card'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{cat.emoji}</span>
                    <div>
                      <p className={`font-medium text-sm ${isSelected ? 'text-primary' : 'text-foreground'}`}>{cat.label}</p>
                      <p className="text-xs text-muted-foreground">{cat.description}</p>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          {selectedCategories.length === 0 && (
            <p className="text-xs text-muted-foreground italic">Inget valt = alla funktioner visas</p>
          )}
          <Button onClick={() => updateMutation.mutate()} disabled={updateMutation.isPending}>
            {updateMutation.isPending ? 'Sparar...' : 'Spara inställningar'}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Download className="h-5 w-5" /> Exportera data</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">Ladda ner all din odlingsdata – bäddar, sådder och skördar – för att spara offline.</p>
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" onClick={handleAccountExport} disabled={exporting}>Hämta mina personuppgifter (JSON)</Button>
            <Button variant="outline" onClick={handleExportCSV} disabled={exporting}>
              <FileSpreadsheet className="h-4 w-4 mr-2" /> Exportera CSV
            </Button>
            <Button variant="outline" onClick={handleExportPDF} disabled={exporting}>
              <FileText className="h-4 w-4 mr-2" /> Exportera PDF
            </Button>
          </div>
        </CardContent>
      </Card>

      <NotificationsSettings />

      <DataImporter />

      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <Trash2 className="h-5 w-5" /> Radera konto
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Detta raderar permanent ditt konto och all din data – bäddar, sådder, skördar, krukväxter, foton och inställningar. Åtgärden går inte att ångra.
          </p>
          <p className="text-sm text-muted-foreground">
            💡 Tips: Exportera din data först om du vill spara en kopia.
          </p>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive" className="gap-2">
                <Trash2 className="h-4 w-4" /> Radera mitt konto
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle className="flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 text-destructive" /> Är du säker?
                </AlertDialogTitle>
                <AlertDialogDescription>
                  All din data raderas permanent och kan inte återställas. Ditt konto, alla bäddar, sådder, skördar, krukväxter, foton och inställningar tas bort. Har du Odling + Höns Plus avslutas kombopaketet och Plus-tillgången i båda apparna.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Avbryt</AlertDialogCancel>
                <AlertDialogAction
                  onClick={handleDeleteAccount}
                  disabled={deleting}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  {deleting ? 'Raderar...' : 'Ja, radera allt'}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </CardContent>
      </Card>
    </div>
  );
};

export default function SettingsPage() {
  const { user } = useAuth();
  return <SettingsContent key={user?.id} />;
}
