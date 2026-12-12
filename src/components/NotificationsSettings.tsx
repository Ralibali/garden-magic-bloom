import NativePushSettings from './NativePushSettings';
import { isNativeApp } from '@/lib/native';
import React, { useState, useEffect, useRef } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Bell, MapPin, Search, Play, Loader2 } from 'lucide-react';
import { toast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { supabase } from '@/integrations/supabase/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import WeeklyEmailSettings from './WeeklyEmailSettings';
import { gardenLocationLabel, searchGardenLocations, type GardenLocation } from '@/lib/gardenLocationSearch';

export default function NotificationsSettings() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const { data: profile } = useQuery({ queryKey: ['profile', user?.id], queryFn: () => api.getProfileForAccount(user!.id), enabled: !!user?.id });
  const { supported, permission, isSubscribed, subscribe, unsubscribe, loading } = usePushNotifications();

  const [frostEnabled, setFrostEnabled] = useState<boolean>(true);
  const [dailyBriefingEnabled, setDailyBriefingEnabled] = useState<boolean>(true);
  const [weeklyEmailEnabled, setWeeklyEmailEnabled] = useState<boolean>(true);
  const [locationName, setLocationName] = useState('');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<GardenLocation[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchStatus, setSearchStatus] = useState<'idle' | 'empty' | 'error'>('idle');
  const [savingLocation, setSavingLocation] = useState(false);
  const searchRequest = useRef<AbortController | null>(null);
  const searchSequence = useRef(0);
  const locationSave = useRef<symbol | null>(null);
  const currentAccount = useRef(user?.id);
  currentAccount.current = user?.id;
  const mounted = useRef(false);
  const [runningBriefing, setRunningBriefing] = useState(false);
  const preferenceLock = useRef(false);
  const [savingPreference, setSavingPreference] = useState(false);
  const [briefingResult, setBriefingResult] = useState<null | {
    hasSubscription: boolean;
    briefingEnabled: boolean;
    taskCount: number;
    tasks: string[];
    pushSent: boolean;
    pushDelivered: number;
    pushFailed: number;
    nativeQueued?: number;
  }>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    searchSequence.current += 1;
    searchRequest.current?.abort();
    searchRequest.current = null;
    locationSave.current = null;
    setResults([]);
    setSearch('');
    setSearching(false);
    setSearchStatus('idle');
    setSavingLocation(false);
    setLocationName('');
    return () => {
      searchSequence.current += 1;
      searchRequest.current?.abort();
      searchRequest.current = null;
    };
  }, [user?.id]);

  useEffect(() => {
    if (profile) {
      setFrostEnabled((profile as any).frost_alerts_enabled ?? true);
      setDailyBriefingEnabled((profile as any).daily_briefing_enabled ?? true);
      setWeeklyEmailEnabled((profile as any).weekly_email_enabled ?? true);
      setLocationName((profile as any).location_name || '');
    }
  }, [profile]);

  const togglePush = async (next: boolean) => {
    try {
      if (next) await subscribe();
      else await unsubscribe();
      toast({ title: next ? 'Notiser aktiverade' : 'Notiser avaktiverade' });
    } catch (e: any) {
      toast({ title: 'Fel', description: e.message, variant: 'destructive' });
    }
  };

  const savePreference = async (field: 'frost_alerts_enabled' | 'daily_briefing_enabled', next: boolean) => {
    if (!user || preferenceLock.current) return;
    preferenceLock.current = true;
    setSavingPreference(true);
    const setValue = field === 'frost_alerts_enabled' ? setFrostEnabled : setDailyBriefingEnabled;
    const previous = field === 'frost_alerts_enabled' ? frostEnabled : dailyBriefingEnabled;
    setValue(next);
    try {
      const { error } = await supabase.from('profiles').update({ [field]: next }).eq('user_id', user.id);
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ['profile'] });
    } catch {
      setValue(previous);
      toast({ title: 'Inställningen kunde inte sparas', description: 'Kontrollera anslutningen och försök igen.', variant: 'destructive' });
    } finally {
      preferenceLock.current = false;
      setSavingPreference(false);
    }
  };



  const runBriefingNow = async () => {
    setRunningBriefing(true);
    setBriefingResult(null);
    try {
      const { data, error } = await supabase.functions.invoke('run-my-briefing', { body: {} });
      if (error) throw error;
      setBriefingResult(data);
      if (data?.nativeQueued > 0) {
        toast({ title: 'Briefing köad till mobilappen', description: 'Utskicket behandlas inom några minuter.' });
      } else if (data?.nativeAlreadyRequested) {
        toast({ title: 'Briefing redan begärd', description: 'Du har redan begärt en mobilbriefing den här minuten. Kontrollera notiserna eller försök igen om en minut.' });
      } else if (data?.pushSent) {
        toast({ title: 'Briefing skickad', description: 'Kolla dina notiser.' });
      } else if (!data?.hasSubscription) {
        toast({ title: 'Ingen push-prenumeration', description: 'Aktivera push-notiser först.', variant: 'destructive' });
      } else if (data?.taskCount === 0) {
        toast({ title: 'Inga uppgifter idag', description: 'Inget att briefa om just nu.' });
      } else {
        toast({ title: 'Kunde inte leverera push', variant: 'destructive' });
      }
    } catch (e: any) {
      toast({ title: 'Fel', description: e.message, variant: 'destructive' });
    } finally {
      setRunningBriefing(false);
    }
  };

  const cancelLocationSearch = () => {
    searchSequence.current += 1;
    searchRequest.current?.abort();
    searchRequest.current = null;
    setResults([]);
    setSearching(false);
    setSearchStatus('idle');
  };

  const runSearch = async () => {
    if (!user || search.trim().length < 2 || searchRequest.current || locationSave.current) return;
    const accountId = user.id;
    const sequence = ++searchSequence.current;
    const controller = new AbortController();
    searchRequest.current = controller;
    setResults([]);
    setSearching(true);
    setSearchStatus('idle');
    try {
      const matches = await searchGardenLocations(search, controller.signal, accountId);
      if (!mounted.current || sequence !== searchSequence.current || controller.signal.aborted || currentAccount.current !== accountId) return;
      setResults(matches);
      setSearchStatus(matches.length ? 'idle' : 'empty');
    } catch {
      if (!mounted.current || sequence !== searchSequence.current || controller.signal.aborted || currentAccount.current !== accountId) return;
      setSearchStatus('error');
    } finally {
      if (mounted.current && sequence === searchSequence.current && currentAccount.current === accountId) {
        searchRequest.current = null;
        setSearching(false);
      }
    }
  };

  const pickLocation = async (g: GardenLocation) => {
    if (!user || locationSave.current) return;
    const accountId = user.id;
    const operation = Symbol('save location');
    locationSave.current = operation;
    setSavingLocation(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!mounted.current || locationSave.current !== operation) return;
      if (session?.user.id !== accountId || currentAccount.current !== accountId) throw new Error('Account changed');
      const { data, error } = await supabase.from('profiles').update({
        location_lat: g.lat, location_lon: g.lon, location_name: g.name,
      }).eq('user_id', accountId).select('user_id').single();
      if (error || data?.user_id !== accountId) throw new Error('Location save failed');
      if (!mounted.current || currentAccount.current !== accountId || locationSave.current !== operation) return;
      setLocationName(g.name);
      cancelLocationSearch();
      setSearch('');
      await qc.invalidateQueries({ queryKey: ['profile', accountId] });
      await qc.invalidateQueries({ queryKey: ['garden-forecast', accountId] });
      await qc.invalidateQueries({ queryKey: ['rain-history', accountId] });
      if (mounted.current && currentAccount.current === accountId) toast({ title: `Ort satt till ${g.name}` });
    } catch {
      if (mounted.current && currentAccount.current === accountId && locationSave.current === operation) {
        toast({ title: 'Orten kunde inte sparas', description: 'Kontrollera anslutningen och försök igen.', variant: 'destructive' });
      }
    } finally {
      if (mounted.current && currentAccount.current === accountId && locationSave.current === operation) {
        locationSave.current = null;
        setSavingLocation(false);
      }
    }
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Bell className="h-5 w-5" /> Notiser</CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {isNativeApp() && <NativePushSettings />}
          {!supported && !isNativeApp() && (
            <p className="text-sm text-muted-foreground">Webbnotiser stöds inte i denna webbläsare.</p>
          )}
          {supported && (
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Push-notiser</p>
                <p className="text-xs text-muted-foreground">{permission === 'granted' ? 'Notiser är tillåtna' : permission === 'denied' ? 'Notiser är blockerade. Tillåt dem i webbläsarens inställningar för den här sidan.' : 'Du har inte valt om notiser ska tillåtas ännu.'}</p>
              </div>
              <Switch checked={isSubscribed} disabled={loading} onCheckedChange={togglePush} />
            </div>
          )}
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium">❄️ Frostvarningar</p>
              <p className="text-xs text-muted-foreground">Få en pling kvällen innan natten blir kall.</p>
            </div>
            <Switch aria-label="Frostvarningar" checked={frostEnabled} disabled={savingPreference} onCheckedChange={next => void savePreference('frost_alerts_enabled', next)} />
          </div>
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium">🌱 Dagens 3 – morgonbriefing</p>
              <p className="text-xs text-muted-foreground">Dagens viktigaste uppgifter kl 06:45. Skickas bara när något behöver göras.</p>
            </div>
            <Switch aria-label="Dagens morgonbriefing" checked={dailyBriefingEnabled} disabled={savingPreference} onCheckedChange={next => void savePreference('daily_briefing_enabled', next)} />
          </div>
          <div className="rounded-lg border border-border/60 p-3 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium">Kör briefing nu</p>
                <p className="text-xs text-muted-foreground">Testa Dagens 3 direkt — skickar push om du har det på.</p>
              </div>
              <Button size="sm" variant="outline" onClick={runBriefingNow} disabled={runningBriefing} className="gap-1.5">
                {runningBriefing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                {runningBriefing ? 'Kör…' : 'Kör nu'}
              </Button>
            </div>
            {briefingResult && (
              <div className="text-xs space-y-1 pt-2 border-t border-border/40">
                <p><span className="text-muted-foreground">Push-prenumeration:</span> {briefingResult.hasSubscription ? '✅ aktiv' : '❌ saknas'}</p>
                <p><span className="text-muted-foreground">Uppgifter hittade:</span> {briefingResult.taskCount}</p>
                {briefingResult.tasks.length > 0 && (
                  <ul className="pl-4 list-disc space-y-0.5">
                    {briefingResult.tasks.map((t, i) => <li key={i}>{t}</li>)}
                  </ul>
                )}
                <p><span className="text-muted-foreground">Webbpush accepterad:</span> {briefingResult.pushDelivered} / {briefingResult.pushDelivered + briefingResult.pushFailed}</p>
                {(briefingResult.nativeQueued ?? 0) > 0 && <p><span className="text-muted-foreground">Köad till mobil:</span> {briefingResult.nativeQueued}</p>}
              </div>
            )}
          </div>
          <div className="pt-2 border-t border-border/40">
            <p className="text-sm font-medium flex items-center gap-1.5"><MapPin className="h-4 w-4" /> Din ort {locationName && <span className="text-xs text-muted-foreground">(nu: {locationName})</span>}</p>
            <p className="text-xs text-muted-foreground mb-2">Mer exakt än klimatzonen. Lämna tomt så används zonen.</p>
            <div className="flex gap-2">
              <Input aria-label="Sök ort" type="search" value={search} maxLength={80} disabled={savingLocation} onChange={e => { cancelLocationSearch(); setSearch(e.target.value); }} placeholder="t.ex. Linköping" onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void runSearch(); } }} />
              <Button type="button" variant="outline" onClick={() => void runSearch()} disabled={searching || savingLocation || search.trim().length < 2 || !user} className="gap-1"><Search className="h-4 w-4" /> Sök</Button>
            </div>
            {searching && <p role="status" className="mt-2 text-xs text-muted-foreground">Söker efter orter…</p>}
            {searchStatus === 'empty' && <p role="status" className="mt-2 text-xs text-muted-foreground">Ingen ort hittades. Prova ett annat namn.</p>}
            {searchStatus === 'error' && <p role="alert" className="mt-2 text-sm text-destructive">Ortsökningen är inte tillgänglig just nu. Försök igen senare.</p>}
            {results.length > 0 && (
              <ul className="mt-2 border border-border rounded-lg divide-y">
                {results.map((g, i) => (
                  <li key={i}>
                    <button type="button" disabled={savingLocation} onClick={() => void pickLocation(g)} className="w-full text-left px-3 py-2 text-sm hover:bg-muted disabled:opacity-60">
                      {gardenLocationLabel(g)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-xs text-muted-foreground">Ortsdata: <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="underline">Open-Meteo</a> och <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer" className="underline">GeoNames</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" className="underline">CC BY 4.0</a>.</p>
          </div>
        </CardContent>
      </Card>
      <WeeklyEmailSettings enabled={weeklyEmailEnabled} onOptimisticChange={setWeeklyEmailEnabled} />
    </>
  );
}
