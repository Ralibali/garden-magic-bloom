import { isNativeApp } from '@/lib/native';
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';

const BUILD_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;
let keyRequest: Promise<string | null> | undefined;

/** Nyckeln från bygget, annars från servern. null betyder att notiser inte är igång. */
export function getPushKey(): Promise<string | null> {
  if (BUILD_KEY) return Promise.resolve(BUILD_KEY);
  keyRequest ??= supabase.functions.invoke('push-config', { method: 'GET' })
    .then(({ data, error }) => {
      if (error) keyRequest = undefined;
      return typeof data?.publicKey === 'string' && data.publicKey ? data.publicKey : null;
    })
    .catch(() => { keyRequest = undefined; return null; });
  return keyRequest;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

export function usePushNotifications() {
  const [permission, setPermission] = useState<NotificationPermission>(
    typeof Notification !== 'undefined' ? Notification.permission : 'default',
  );
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [available, setAvailable] = useState<boolean | null>(null);

  const supported = !isNativeApp() && typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window;

  const refresh = useCallback(async () => {
    if (!supported) return;
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      setIsSubscribed(!!sub);
      setPermission(Notification.permission);
    } catch {}
  }, [supported]);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    if (!supported) return;
    let current = true;
    void getPushKey().then(key => { if (current) setAvailable(Boolean(key)); });
    return () => { current = false; };
  }, [supported]);

  const subscribe = useCallback(async () => {
    if (!supported) throw new Error('Notiser stöds inte i denna webbläsare.');
    setLoading(true);
    try {
      const key = await getPushKey();
      if (!key) throw new Error('Notiser är inte igång ännu.');
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== 'granted') throw new Error('Du måste tillåta notiser.');
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(key) as BufferSource,
        });
      }
      const json = sub.toJSON();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Inte inloggad.');
      const { error } = await supabase.from('push_subscriptions').upsert({
        user_id: user.id,
        endpoint: sub.endpoint,
        p256dh: json.keys?.p256dh || '',
        auth: json.keys?.auth || '',
      }, { onConflict: 'endpoint' });
      if (error) throw error;
      setIsSubscribed(true);
    } finally { setLoading(false); }
  }, [supported]);

  const unsubscribe = useCallback(async () => {
    if (!supported) return;
    setLoading(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await supabase.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
        await sub.unsubscribe();
      }
      setIsSubscribed(false);
    } finally { setLoading(false); }
  }, [supported]);

  return { supported, available, permission, isSubscribed, subscribe, unsubscribe, loading, refresh };
}
