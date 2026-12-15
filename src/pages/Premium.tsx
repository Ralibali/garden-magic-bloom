import { subscriptionLabel, subscriptionDescription } from '@/lib/subscriptionStatus';
import { isNativeApp } from '@/lib/native';
import React, { useEffect, useState, useRef } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { BarChart3, Check, Crown, LayoutGrid, Loader2, Sparkles, Sprout, TrendingUp } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { toast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { Link, useSearchParams } from 'react-router-dom';
import { trackEvent } from '@/lib/analytics';
import { track, trackOnce } from '@/lib/plausible';
import { PremiumCheckoutError, startPremiumCheckout } from '@/lib/premiumCheckout';

const YEARLY_PRICE_ID = 'price_1T99UJHzffTezY826uLS56sV';

const features = [
  { icon: LayoutGrid, title: 'Obegränsade bäddar', text: 'Bygg upp hela odlingen utan gratisversionens gräns på tre bäddar.' },
  { icon: Sprout, title: 'Obegränsad sålogg', text: 'Fortsätt logga efter gratisversionens första tio sådder.' },
  { icon: Sparkles, title: 'Mer hjälp av Gro', text: 'Få fler personliga svar om sådd, växtproblem och planering utifrån din odling.' },
  { icon: BarChart3, title: 'Statistik och trender', text: 'Jämför säsonger, se skörd per månad och hitta vilka sorter som ger bäst resultat.' },
  { icon: TrendingUp, title: 'Skördens uppskattade värde', text: 'Se hur mycket årets skörd ungefär motsvarar i butiksvärde.' },
];

function PremiumContent() {
  const { user, refreshProfile } = useAuth();
  const activeAccount = useRef(user?.id);
  useEffect(() => { activeAccount.current = user?.id; return () => { activeAccount.current = undefined; }; }, [user?.id]);
  const [searchParams, setSearchParams] = useSearchParams();
  const [verification, setVerification] = useState<'idle' | 'checking' | 'pending' | 'error' | 'confirmed'>('idle');
  const [verifyAttempt, setVerifyAttempt] = useState(0);
  const operation = useRef(0);
  const [loading, setLoading] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);
  const [withdrawalConsent, setWithdrawalConsent] = useState(false);
  const isPremium = user?.subscription_status === 'premium';
  const ownsBilling = user?.can_manage_subscription === true;
  const canOrder = !isPremium || user?.access_type === 'trial';
  // Innan abonnemanget är kontrollerat vet vi inte om kortet ska visa beställning
  // eller kundportal. Visa då inget av dem, så att rutan inte byter innehåll.
  const accessKnown = user?.access_type != null;
  const canStartOrder = accessKnown && canOrder && !ownsBilling;
  const consentBox = useRef<HTMLInputElement>(null);
  const [rechecking, setRechecking] = useState(false);
  const checkoutReturn = searchParams.get('success') === 'true';

  useEffect(() => {
    if (!checkoutReturn || !user?.id) return;
    const version = ++operation.current;
    let active = true;
    setVerification('checking');
    void refreshProfile().then(profile => {
      if (!active || version !== operation.current) return;
      // A signup trial or an admin grant does not confirm a checkout payment.
      if (profile.can_manage_subscription && ['stripe', 'stripe_trial'].includes(profile.access_type || '')) {
        setVerification('confirmed');
        void trackEvent('subscription_activated', { plan: 'yearly', price_sek: 99 });
        trackOnce('Premium Purchased', { plan: 'plus', billing_interval: 'yearly' }, `purchase:${profile.id}:yearly`);
        toast({ title: 'Välkommen till Plus! 🌱', description: 'Din uppgradering är aktiv.' });
        setSearchParams(previous => { const next = new URLSearchParams(previous); next.delete('success'); return next; }, { replace: true });
      } else setVerification('pending');
    }).catch(() => { if (active && version === operation.current) setVerification('error'); });
    return () => { active = false; };
  }, [checkoutReturn, user?.id, refreshProfile, verifyAttempt, setSearchParams]);

  const checkout = async () => {
    const accountId = user?.id;
    if (!accountId || isNativeApp() || !canOrder || checkoutReturn || loading) return;
    if (!withdrawalConsent) {
      toast({ title: 'Bekräfta ditt val', description: 'Godkänn att tjänsten startar direkt innan du fortsätter till betalning.', variant: 'destructive' });
      return;
    }
    setLoading(true);
    const consentAt = new Date().toISOString();
    void trackEvent('checkout_started', { plan: 'yearly', price_sek: 99, withdrawal_consent_at: consentAt });
    track('Premium Checkout Started', { plan: 'plus', billing_interval: 'yearly' });
    try {
      localStorage.setItem('plus-withdrawal-consent', JSON.stringify({ at: consentAt, price_sek: 99, plan: 'yearly-99' }));
    } catch {}
    try {
      const data = await startPremiumCheckout(YEARLY_PRICE_ID);
      if (activeAccount.current !== accountId) return;
      if (!data?.url) throw new Error('Ingen betalningslänk returnerades.');
      window.location.href = data.url;
    } catch (error: unknown) {
      if (activeAccount.current !== accountId) return;
      const message = error instanceof Error ? error.message : 'Betalningen kunde inte startas. Försök igen.';
      const metadata = error instanceof PremiumCheckoutError ? { status: error.status, code: error.code } : {};
      void trackEvent('checkout_failed', { message, ...metadata });
      toast({ title: 'Kunde inte starta betalningen', description: message, variant: 'destructive' });
      setLoading(false);
    }
  };

  const recheckAccess = async () => {
    setRechecking(true);
    try { await refreshProfile(); }
    catch (error) { toast({ title: 'Abonnemanget kunde inte kontrolleras', description: error instanceof Error ? error.message : 'Försök igen.', variant: 'destructive' }); }
    finally { setRechecking(false); }
  };

  const continueToPayment = () => {
    if (withdrawalConsent) { void checkout(); return; }
    consentBox.current?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    consentBox.current?.focus({ preventScroll: true });
    toast({ title: 'Bekräfta ditt val', description: 'Kryssa i rutan i kortet ovan innan du fortsätter till betalning.' });
  };

  const openPortal = async () => {
    const accountId = user?.id;
    if (!accountId || isNativeApp() || portalLoading || !ownsBilling) return;
    setPortalLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke('customer-portal');
      if (activeAccount.current !== accountId) return;
      if (error) throw error;
      if (!data?.url) throw new Error('Kundportalen kunde inte öppnas.');
      window.location.href = data.url;
    } catch (error: any) {
      if (activeAccount.current !== accountId) return;
      toast({ title: 'Kunde inte öppna abonnemanget', description: error?.message || 'Försök igen.', variant: 'destructive' });
      setPortalLoading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-10 animate-fade-in">
      {checkoutReturn && <section role={verification === 'error' ? 'alert' : 'status'} className="rounded-[14px] border border-primary/20 bg-primary/5 p-5 space-y-3">
        <h2 className="font-serif text-xl">{verification === 'checking' ? 'Kontrollerar ditt abonnemang…' : verification === 'error' ? 'Abonnemanget kunde inte kontrolleras' : 'Vi väntar på betalningsbekräftelsen'}</h2>
        <p className="text-sm text-muted-foreground">{verification === 'checking' ? 'Vi hämtar din aktuella tillgång till Plus.' : 'Det kan ta en liten stund innan en genomförd betalning syns. Kontrollera status igen innan du försöker beställa på nytt.'}</p>
        <Button variant="outline" disabled={verification === 'checking'} onClick={() => setVerifyAttempt(value => value + 1)}>{verification === 'checking' ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Kontrollerar…</> : 'Kontrollera igen'}</Button>
      </section>}
      {verification === 'confirmed' && !checkoutReturn && <p role="status" className="rounded-xl bg-primary/10 p-4 text-sm">Din Plus-tillgång är uppdaterad. Du kan fortsätta till din odling.</p>}
      <section className="rounded-2xl border bg-card p-5 space-y-2" aria-label="Ditt abonnemang"><h2 className="font-semibold">{subscriptionLabel(user)}</h2><p className="text-sm text-muted-foreground">{subscriptionDescription(user)}</p></section>
      <section className="relative overflow-hidden rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/12 via-card to-accent/10 p-6 sm:p-10">
        <div className="relative grid lg:grid-cols-[1.3fr_.7fr] gap-8 items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-primary/12 text-primary px-3 py-1 text-xs font-semibold mb-4"><Sparkles className="h-3.5 w-3.5" /> Odlingsdagboken Plus</div>
            <h1 className="font-serif text-4xl sm:text-5xl leading-tight mb-4">{canOrder ? 'Lär dig mer av varje bädd och varje säsong' : 'Plus är en del av din odling'}</h1>
            <p className="text-muted-foreground text-lg max-w-2xl">Plus tar bort gränsen på tre bäddar och tio sådder och låser upp mer Gro och full statistik.</p>
            {canOrder && <div className="flex flex-wrap gap-x-5 gap-y-2 mt-5 text-sm text-muted-foreground">
              <span className="flex items-center gap-1.5"><Check className="h-4 w-4 text-primary" /> 14 dagar gratis, sen 99 kr/år</span>
              <span className="flex items-center gap-1.5"><Check className="h-4 w-4 text-primary" /> Förnyas automatiskt – avsluta när du vill</span>
              <span className="flex items-center gap-1.5"><Check className="h-4 w-4 text-primary" /> Inget kort krävs för att skapa konto</span>
            </div>}
          </div>
          <Card className="border-2 border-primary shadow-xl">
            <CardContent className="p-6 text-center">
              <Crown className="h-8 w-8 text-primary mx-auto mb-3" />
              <p className="font-serif text-xl">{canOrder ? "Plus årsvis" : subscriptionLabel(user)}</p>
              {canOrder && <><div className="my-4">
                <span className="text-5xl font-bold">99</span>
                <span className="text-muted-foreground"> kr/år</span>
              </div>
              <p className="text-xs text-muted-foreground mb-4">Motsvarar cirka 8 kr per månad. Priset inkluderar moms.</p></>}
              {!accessKnown ? (
                <div className="mt-4 space-y-3" role="status">
                  <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Hämtar ditt abonnemang…</p>
                  <Button variant="ghost" size="sm" onClick={() => void recheckAccess()} disabled={rechecking}>Kontrollera igen</Button>
                </div>
              ) : ownsBilling ? (
                <Button variant="outline" className="w-full h-11" onClick={openPortal} disabled={portalLoading}>
                  {portalLoading && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Hantera abonnemang
                </Button>
              ) : !canOrder ? (
                <div className="mt-4 space-y-4">
                  <p className="text-sm text-muted-foreground">{subscriptionDescription(user)}</p>
                  <Button asChild variant="outline" className="w-full min-h-11"><Link to={user?.access_type === 'bundle' ? '/app/settings' : '/app'}>{user?.access_type === 'bundle' ? 'Hantera Odling + Höns' : 'Till min odling'}</Link></Button>
                </div>
              ) : checkoutReturn ? <p className="mt-4 text-sm text-muted-foreground">Kontrollera betalningsstatus ovan för att fortsätta.</p> : (
                <>
                  <label className="flex items-start gap-2 text-left text-[11px] text-muted-foreground leading-relaxed mb-4 cursor-pointer">
                    <input
                      ref={consentBox}
                      type="checkbox"
                      checked={withdrawalConsent}
                      onChange={(event) => setWithdrawalConsent(event.target.checked)}
                      className="mt-0.5 shrink-0"
                    />
                    <span>
                      Jag begär att Plus-tjänsten aktiveras direkt och godkänner att ångerrätten enligt distansavtalslagen upphör i den utsträckning tjänsten fullgörs under 14-dagarsperioden. Jag har läst <a href="/terms" target="_blank" rel="noreferrer" className="text-primary hover:underline">villkoren</a> och accepterar att prenumerationen förnyas med 99 kr/år tills jag säger upp den.
                    </span>
                  </label>
                  <Button className="w-full h-11" onClick={checkout} disabled={loading || !withdrawalConsent}>
                    {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Crown className="h-4 w-4 mr-2" />}
                    Beställ med betalningsskyldighet
                  </Button>
                  <p className="mt-2 text-[10.5px] text-muted-foreground">Ingen debitering under de första 14 dagarna. Därefter 99 kr/år tills du avslutar.</p>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </section>

      <section>
        <div className="text-center max-w-2xl mx-auto mb-6">
          <h2 className="font-serif text-3xl mb-2">Det här är upplåst i Plus</h2>
          <p className="text-sm text-muted-foreground">Samma erbjudande här som på den publika prissidan.</p>
        </div>
        <div className="grid sm:grid-cols-2 gap-4">
          {features.map(({ icon: Icon, title, text }) => (
            <Card key={title} className="hover:shadow-md transition-shadow">
              <CardContent className="p-5 flex gap-4">
                <div className="w-11 h-11 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0"><Icon className="h-5 w-5" /></div>
                <div>
                  <h3 className="font-medium mb-1">{title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{text}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {canStartOrder && !checkoutReturn && (
        <section className="rounded-3xl bg-primary text-primary-foreground p-6 sm:p-9 text-center">
          <h2 className="font-serif text-3xl mb-3">Testa hela upplevelsen i 14 dagar</h2>
          <p className="text-primary-foreground/80 max-w-xl mx-auto mb-3">Börja med din egen odling och avgör sedan om historiken, Gro och statistiken ger dig tillräckligt värde.</p>
          <p className="text-primary-foreground/70 text-xs max-w-xl mx-auto mb-5">Efter 14 dagar debiteras 99 kr/år via Stripe. Du kan avsluta när som helst från kundportalen. Bekräfta samtycket i kortet ovan innan du fortsätter till betalning.</p>
          <Button variant="secondary" size="lg" onClick={continueToPayment} disabled={loading}>
            {loading && <Loader2 className="h-4 w-4 animate-spin mr-2" />}Fortsätt till betalning
          </Button>
        </section>
      )}
    </div>
  );
}

export default function Premium() {
  const { user } = useAuth();
  return <PremiumContent key={user?.id} />;
}
