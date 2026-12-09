import { authErrorMessage } from '@/lib/authError';
import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Seo } from '@/hooks/useSeo';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Lock, Loader2, CheckCircle, Sprout } from 'lucide-react';

export default function ResetPassword() {
  const navigate = useNavigate();
  const { search, hash } = useLocation();
  const callbackFailed = [search.slice(1), hash.slice(1)].some(part => {
    const params = new URLSearchParams(part);
    return ['error', 'error_code', 'error_description'].some(key => params.has(key));
  });

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  const [sessionState, setSessionState] = useState<'checking' | 'ready' | 'expired'>('checking');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (callbackFailed) return;
    let active = true;
    let observedSession = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const loadSession = async (lastAttempt: boolean) => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (!active || observedSession) return;
        if (!error && data.session) {
          setSessionState('ready');
          return;
        }
      } catch { /* A delayed recovery event may still finish sign-in. */ }
      if (!active || observedSession) return;
      if (lastAttempt) setSessionState('expired');
      else retry = setTimeout(() => void loadSession(true), 4000);
    };
    setSessionState('checking');
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT') {
        observedSession = true;
        setSessionState('expired');
      } else if (session && (event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN')) {
        observedSession = true;
        setSessionState('ready');
      }
    });
    void loadSession(false);
    return () => {
      active = false;
      clearTimeout(retry);
      subscription.unsubscribe();
    };
  }, [callbackFailed]);

  useEffect(() => {
    if (!success) return;
    const timer = setTimeout(() => navigate('/app', { replace: true }), 2000);
    return () => clearTimeout(timer);
  }, [navigate, success]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (callbackFailed || sessionState !== 'ready' || loading) return;
    if (password.length < 8) {
      setErrorMessage('Lösenordet måste vara minst 8 tecken.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Lösenorden matchar inte.');
      return;
    }

    setErrorMessage('');
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setSuccess(true);

    } catch (err: any) {
      setErrorMessage(authErrorMessage(err.message, 'Lösenordet kunde inte uppdateras. Försök igen.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-background noise-bg">
      <Seo
        title="Återställ lösenord | Odlingsdagboken"
        description="Ange ditt nya lösenord för Odlingsdagboken."
        path="/reset-password"
        noindex
      />
      <div className="w-full max-w-md">
        <div className="flex items-center gap-3 mb-8 justify-center">
          <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
            <Sprout className="h-6 w-6 text-primary" />
          </div>
          <h1 className="font-serif text-2xl text-foreground">Odlingsdagboken</h1>
        </div>

        <Card>
          <CardContent className="p-6 space-y-5">
            {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
            {success ? (
              <div className="text-center space-y-3 py-4">
                <CheckCircle className="h-12 w-12 text-primary mx-auto" />
                <h2 className="text-lg font-semibold text-foreground">Lösenord uppdaterat!</h2>
                <p className="text-sm text-muted-foreground">Du skickas till din odling…</p>
              </div>
            ) : callbackFailed || sessionState === 'expired' ? (
              <div className="text-center space-y-3 py-4">
                <Lock className="h-12 w-12 text-destructive mx-auto" />
                <h2 role="alert" className="text-lg font-semibold text-foreground">Länken är ogiltig eller har gått ut</h2>
                <p className="text-sm text-muted-foreground">Återställningslänken är inte längre giltig. Begär en ny via inloggningssidan.</p>
                <Button variant="outline" onClick={() => navigate('/login?mode=forgot', { replace: true })} className="mt-2">
                  Begär en ny återställningslänk
                </Button>
              </div>
            ) : sessionState === 'checking' ? (
              <div className="text-center space-y-3 py-4">
                <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto" />
                <p role="status" className="text-sm text-muted-foreground">Verifierar din länk…</p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <h2 className="text-xl font-semibold text-foreground">Nytt lösenord</h2>
                  <p className="text-sm text-muted-foreground mt-1">Ange ditt nya lösenord nedan.</p>
                </div>
                <div>
                  <Label htmlFor="new-password" className="text-muted-foreground">Nytt lösenord</Label>
                  <div className="relative mt-1.5">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="new-password"
                      type="password"
                      placeholder="Minst 8 tecken"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      className="pl-10 h-11"
                      minLength={8}
                      autoComplete="new-password"
                      required
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="confirm-password" className="text-muted-foreground">Bekräfta lösenord</Label>
                  <div className="relative mt-1.5">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="confirm-password"
                      type="password"
                      placeholder="Skriv lösenordet igen"
                      value={confirmPassword}
                      onChange={e => setConfirmPassword(e.target.value)}
                      className="pl-10 h-11"
                      minLength={8}
                      autoComplete="new-password"
                      required
                    />
                  </div>
                </div>
                <Button type="submit" className="w-full h-12" disabled={loading}>
                  {loading && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                  Uppdatera lösenord
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
