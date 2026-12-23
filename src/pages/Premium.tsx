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
import { track } from '@/lib/plausible';
import { PremiumCheckoutError, startPremiumCheckout } from '@/lib/premiumCheckout';

const YEARLY_PRICE_ID = 'price_1T99UJHzffTezY826uLS56sV';

const features = [
  { icon: LayoutGrid, title: 'Obegränsade bäddar', text: 'Bygg upp hela odlingen utan gratisversionens gräns på tre bäddar.' },
  { icon: Sprout, title: 'Obegränsad sålogg', text: 'Fortsätt logga efter gratisversionens första tio sådder.' },
  { icon: Sparkles, title: 'Mer hjälp av Gro', text: 'Få fler personliga svar om sådd, växtproblem och planering utifrån din odling.' },
  { icon: BarChart3, title: 'Statistik och trender', text: 'Jämför säsonger, se skörd per månad och hitta vilka sorter som ger bäst resultat.' },
  { icon: TrendingUp, title: 'Skördens uppskattade värde', text: 'Se hur mycket årets skörd ungefär motsvarar i butiksvärde.' },
];

function isHostedCheckout(value: unknown): value is string {
  if (typeof value !== 'string' || !value.startsWith('https://checkout.stripe.com/') || /[\s\\]/.test(value)) return false;
  const url = new URL(value);
  return url.origin === 'https://checkout.stripe.com' && /^\/[\w-]+(?:\/[\w-]+)*\/?$/.test(url.pathname);
}

function checkoutMessage(error: unknown): string {
  if (error instanceof PremiumCheckoutError) {
    if (error.status === 401) return 'Logga in igen och försök skaffa Plus.';
    if (error.status === 403) return 'Bekräfta din e-postadress först.';
    if (error.status === 409) return 'Vi kunde inte bekräfta rätt abonnemang. Mejla info@auroramedia.se för hjälp eller uppsägning.';
    if (error.code === 'PRICE_UNAVAILABLE') return 'Det valda priset är inte tillgängligt.';
    if (error.status === 503 || error.status === 504) {
      return `Betalningstjänsten är tillfälligt otillgänglig (HTTP ${error.status}). Försök igen om en stund.`;
    }
  }
  if (error instanceof Error && error.message === 'Ingen betalningslänk returnerades.') return error.message;
  return 'Betalningen kunde inte startas. Försök igen.';
}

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
  const [renewal, setRenewal] = useState(false);
  const isPremium = user?.subscription_status === 'premium';
  const ownsBilling = user?.can_manage_subscription === true;
  const canOrder = !isPremium || user?.access_type === 'trial';
  const priceSummary = renewal ? '99 kr nu och sedan 99 kr per år' : 'Första beställningen ger 14 dagar gratis, sedan 99 kr per år';
  const checkoutReturn = searchParams.get('success') === 'true';

  useEffect(() => {
    if (!checkoutReturn || !user?.id) return;
    const version = ++operation.current;
    let active = true;
    setVerification('checking');
    void refreshProfile().then(profile => {
      if (!active || version !== operation.current) return;
      // The profile confirms access, not a payment. A return URL can be revisited.
      if (profile.can_manage_subscription && ['stripe', 'stripe_trial'].includes(profile.access_type || '')) {
        setVerification('confirmed');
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
      const data = await startPremiumCheckout(YEARLY_PRICE_ID, renewal);
      if (activeAccount.current !== accountId) return;
      if (!isHostedCheckout(data?.url)) throw new Error('Ingen betalningslänk returnerades.');
      if (data.offer !== (renewal ? 'renew-now-99-v1' : 'plus-trial-v1')) {
        throw new Error('Köpvillkoren kunde inte verifieras.');
      }
      window.location.href = data.url;
    } catch (error: unknown) {
      if (activeAccount.current !== accountId) return;
      if (error instanceof PremiumCheckoutError && error.status === 409 && error.code === 'returning_customer') {
        setRenewal(true);
        setWithdrawalConsent(false);
        setLoading(false);
        return;
      }
      const message = checkoutMessage(error);
      const metadata = error instanceof PremiumCheckoutError ? { status: error.status, code: error.code } : {};
      void trackEvent('checkout_failed', { message, ...metadata });
      toast({ title: 'Kunde inte starta betalningen', description: message, variant: 'destructive' });
      setLoading(false);
    }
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
    } catch {
      if (activeAccount.current !== accountId) return;
      toast({ title: 'Kunde inte öppna abonnemanget', description: 'Mejla info@auroramedia.se för hjälp eller uppsägning.', variant: 'destructive' });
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
      <p className="text-sm">Har du redan ett abonnemang som inte visas här? Mejla <a className="underline" href="mailto:info@auroramedia.se">info@auroramedia.se</a> för hjälp eller uppsägning.</p>
      <section className="relative overflow-hidden rounded-3xl border border-primary/20 bg-gradient-to-br from-primary/12 via-card to-accent/10 p-6 sm:p-10">
        <div className="relative grid lg:grid-cols-[1.3fr_.7fr] gap-8 items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-primary/12 text-primary px-3 py-1 text-xs font-semibold mb-4"><Sparkles className="h-3.5 w-3.5" /> Odlingsdagboken Plus</div>
            <h1 className="font-serif text-4xl sm:text-5xl leading-tight mb-4">{canOrder ? 'Lär dig mer av varje bädd och varje säsong' : 'Plus är en del av din odling'}</h1>
            <p className="text-muted-foreground text-lg max-w-2xl">Plus tar bort gränsen på tre bäddar och tio sådder och låser upp mer Gro och full statistik.</p>
            {canOrder && <div className="flex flex-wrap gap-x-5 gap-y-2 mt-5 text-sm text-muted-foreground">
              <span className="flex items-center gap-1.5"><Check className="h-4 w-4 text-primary" /> {priceSummary}</span>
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
              {ownsBilling ? (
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
                  {renewal && (
                    <p role="alert" className="mb-4 text-left text-sm font-medium">
                      Du har redan haft ett Plus-abonnemang. Om du beställer igen betalar du 99 kr i kassan i dag.
                      Ingen ny provperiod ingår. Du har fortfarande 14 dagars ångerrätt.
                    </p>
                  )}
                  <label id="plus-bestallning" className="scroll-mt-24 flex items-start gap-2 text-left text-sm text-muted-foreground leading-relaxed mb-4 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={withdrawalConsent}
                      onChange={(event) => setWithdrawalConsent(event.target.checked)}
                      className="mt-0.5 shrink-0"
                    />
                    <span>
                      {renewal && 'Jag godkänner att betala 99 kr nu utan ny provperiod. '}
                      Jag vill att Plus startar direkt. Jag har fortfarande 14 dagars ångerrätt. Jag har läst <a href="/terms" target="_blank" rel="noreferrer" className="text-primary hover:underline">villkoren</a> och accepterar att prenumerationen förnyas med 99 kr/år tills jag säger upp den.
                    </span>
                  </label>
                  <Button className="w-full min-h-11 h-auto whitespace-normal" onClick={checkout} disabled={loading || !withdrawalConsent}>
                    {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Crown className="h-4 w-4 mr-2" />}
                    Beställ med betalningsskyldighet
                  </Button>
                  <p className="mt-2 text-sm text-muted-foreground">{renewal ? 'Du betalar 99 kr nu. Därefter förnyas Plus årsvis tills du säger upp.' : 'Första gången du beställer betalar du 0 kr i dag. Efter 14 dagar från beställningen dras 99 kr om du inte sagt upp abonnemanget.'}</p>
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

      {canOrder && !checkoutReturn && (
        <section className="rounded-3xl bg-primary text-primary-foreground p-6 sm:p-9 text-center">
          <h2 className="font-serif text-3xl mb-3">Hantera ditt Plus-abonnemang</h2>
          <p className="text-primary-foreground/80 max-w-xl mx-auto mb-3">{priceSummary}.</p>
          <p className="text-primary-foreground/70 text-xs max-w-xl mx-auto mb-5">Du kan avsluta förnyelsen från kundportalen. Läs villkoren och bekräfta ditt val i kortet ovan.</p>
          <Button asChild variant="secondary" size="lg">
            <a href="#plus-bestallning">Till beställningen</a>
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
