import { profileAccess, type AccessType, type AccessSummary } from '@/lib/subscriptionStatus';
import { sendAnalyticsEvent } from '@/lib/ga4Runtime';
import { useQueryClient } from '@tanstack/react-query';
import { authWebOrigin, isNativeApp } from '@/lib/native';
import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { captchaOptions } from '@/lib/authCaptcha';
import type { Session, User as SupabaseUser } from '@supabase/supabase-js';
import { markLeadConverted, trackEvent } from '@/lib/analytics';
import { plausibleEvent, track, trackOnce } from '@/lib/plausible';

interface UserProfile {
  id: string;
  email: string;
  name?: string;
  is_premium?: boolean;
  subscription_status?: string;
  subscription_end?: string | null;
  access_type?: AccessType;
  trial_end?: string | null;
  can_manage_subscription?: boolean | null;
  [key: string]: any;
}


export interface RegisterExtras {
  referralCode?: string;
  /** Cloudflare Turnstile token, only when CAPTCHA is on. */
  captchaToken?: string | null;
}
interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  login: (email: string, password: string, captchaToken?: string | null) => Promise<void>;
  register: (email: string, password: string, name: string, extras?: RegisterExtras) => Promise<any>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<UserProfile>;
  isAuthenticated: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function trackBrowserEvent(eventName: string, params: Record<string, unknown> = {}) {
  if (isNativeApp()) return;
  sendAnalyticsEvent(eventName, { props: params });
}

function authFailureReason(message?: string) {
  const value = (message || '').toLowerCase();
  if (value.includes('already registered')) return 'already_registered';
  if (value.includes('rate') || value.includes('too many')) return 'rate_limited';
  if (value.includes('password')) return 'password';
  if (value.includes('email')) return 'email';
  return 'unknown';
}

function toBasicProfile(supaUser: SupabaseUser): UserProfile {
  return {
    id: supaUser.id,
    email: supaUser.email ?? '',
    name: supaUser.user_metadata?.name ?? '',
    is_premium: false,
    subscription_status: 'free',
  };
}

async function buildProfile(supaUser: SupabaseUser, requireVerifiedAccess = false): Promise<UserProfile> {
  let checked: AccessSummary | null = null;
  try {
    const { data, error } = await supabase.functions.invoke('check-subscription');
    // Legacy responses cannot distinguish a grant from a paid subscription.
    if (!error && typeof data?.subscribed === 'boolean' && data?.access_type) checked = data;
  } catch {}
  if (requireVerifiedAccess && !checked) throw new Error('Abonnemanget kunde inte kontrolleras. Försök igen.');

  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name, subscription_status, premium_expires_at, created_at')
    .eq('user_id', supaUser.id)
    .maybeSingle();
  const fallback = profileAccess(profile);
  const access: AccessSummary = checked ?? {
    ...fallback,
    access_type: fallback.subscribed ? 'unknown' : 'free',
    can_manage_subscription: null,
  };
  return {
    id: supaUser.id,
    email: supaUser.email ?? '',
    name: profile?.display_name ?? supaUser.user_metadata?.name ?? '',
    is_premium: access.subscribed,
    subscription_status: access.subscribed ? 'premium' : 'free',
    subscription_end: access.subscription_end,
    access_type: access.access_type,
    trial_end: access.trial_end,
    can_manage_subscription: access.can_manage_subscription,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const activeUserId = useRef<string | null>(null);
  const profileVersion = useRef(0);

  const refreshProfile = useCallback(async () => {
    const accountId = activeUserId.current;
    const version = ++profileVersion.current;
    const { data: { user: supaUser }, error } = await supabase.auth.getUser();
    if (error || !accountId || supaUser?.id !== accountId || activeUserId.current !== accountId) throw new Error('Logga in igen för att hämta ditt abonnemang.');
    const profile = await buildProfile(supaUser, true);
    if (activeUserId.current !== accountId || version !== profileVersion.current) throw new Error('Kontot har ändrats.');
    setUser(profile);
    return profile;
  }, []);

  useEffect(() => {
    let isMounted = true;
    let authEventObserved = false;

    const applySession = (session: Session | null, hydrateProfile: boolean) => {
      const supaUser = session?.user ?? null;
      if (activeUserId.current !== (supaUser?.id ?? null)) queryClient.clear();
      activeUserId.current = supaUser?.id ?? null;
      if (!supaUser) {
        profileVersion.current += 1;
        if (isMounted) setUser(null);
        return;
      }

      if (isMounted) {
        setUser(current => current?.id === supaUser.id
          ? { ...current, email: supaUser.email ?? current.email }
          : toBasicProfile(supaUser));
      }
      if (supaUser.email) void markLeadConverted(supaUser.email, supaUser.id);

      if (hydrateProfile) {
        const version = ++profileVersion.current;
        void new Promise<void>(resolve => setTimeout(resolve, 0)).then(() => buildProfile(supaUser))
          .then((profile) => {
            if (isMounted && activeUserId.current === supaUser.id && profileVersion.current === version) setUser(profile);
          })
          .catch(() => {});
      }
    };

    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (!isMounted || authEventObserved) return;
        applySession(session, true);
        setLoading(false);
      })
      .catch(() => {
        if (!isMounted || authEventObserved) return;
        setUser(null);
        setLoading(false);
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return;

      authEventObserved = true;

      if (event === 'SIGNED_OUT') {
        queryClient.clear();
        activeUserId.current = null;
        profileVersion.current += 1;
        setUser(null);
        setLoading(false);
        return;
      }

      const shouldHydrateProfile = event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'USER_UPDATED';
      applySession(session, shouldHydrateProfile);
      setLoading(false);
    });

    return () => {
      isMounted = false;
      activeUserId.current = null;
      profileVersion.current += 1;
      subscription.unsubscribe();
    };
  }, [queryClient]);

  const login = async (email: string, password: string, captchaToken?: string | null) => {
    plausibleEvent('Login Started', { method: 'email' });
    void trackEvent('login_started', { email: email.toLowerCase() }).catch(() => undefined);

    const { data, error } = await supabase.auth.signInWithPassword(
      captchaToken ? { email, password, options: { captchaToken } } : { email, password },
    );
    if (error) {
      plausibleEvent('Login Error', { reason: authFailureReason(error.message) });
      throw new Error(error.message);
    }

    if (data.user) {
      activeUserId.current = data.user.id;
      setUser(toBasicProfile(data.user));
      if (data.user.email) void markLeadConverted(data.user.email, data.user.id);
      const version = ++profileVersion.current;
      void buildProfile(data.user).then(profile => { if (activeUserId.current === profile.id && profileVersion.current === version) setUser(profile); }).catch(() => undefined);
      // SIGNED_IN also fires on session recovery and tab focus. Count only this
      // explicit password login after Supabase has returned a valid session.
      if (data.session) {
        void trackEvent('login_completed', { method: 'email' }).catch(() => undefined);
        plausibleEvent('Login Completed', { method: 'email' });
        trackBrowserEvent('login', { method: 'email' });
      }
    }
  };

  const register = async (email: string, password: string, name: string, extras: RegisterExtras = {}) => {
    plausibleEvent('Signup Started', { method: 'email' });
    void trackEvent('register_started', { email: email.toLowerCase() }).catch(() => undefined);

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        // The database records the referral from this and pays it when the address is confirmed.
        data: extras.referralCode ? { name, referral_code: extras.referralCode } : { name },
        emailRedirectTo: `${authWebOrigin()}/auth/confirm`,
        ...captchaOptions(extras.captchaToken),
      },
    });

    if (error) {
      plausibleEvent('Signup Error', { reason: authFailureReason(error.message) });
      throw new Error(error.message);
    }

    // Supabase deliberately obscures whether an existing confirmed user exists.
    // In that case it can return a user with an empty identities array and no error.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      plausibleEvent('Signup Error', { reason: 'already_registered' });
      throw new Error('already registered');
    }

    if (data.user?.email) {
      void markLeadConverted(data.user.email, data.user.id);
      void trackEvent('register_completed', {
        email: data.user.email,
        requires_email_confirmation: !data.session,
      }).catch(() => undefined);
      plausibleEvent('Signup Created', {
        method: 'email',
        confirmation_required: !data.session,
      });
      track('Signup Completed', { method: 'email', confirmation_required: !data.session });
      if (data.user.id) {
        trackOnce('Trial Started', { plan: 'free' }, `trial:${data.user.id}`);
      }
      trackBrowserEvent('sign_up', { method: 'email' });
    }

    return data;
  };

  const logout = async () => {
    if (isNativeApp()) {
      await (await import('@/lib/nativePush')).disableNativePush();
      await (await import('@/lib/nativeExport')).clearNativeExports();
    }
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
    activeUserId.current = null;
    setUser(null);
    sessionStorage.removeItem('_sid');
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout, refreshProfile, isAuthenticated: !!user }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
