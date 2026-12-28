import { useState } from 'react';
import { Bell } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { toast } from '@/hooks/use-toast';

const KEY = 'garden-notify-asked';
const PAUSE = 60 * 86_400_000;

function recentlyAsked() {
  try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < PAUSE; } catch { return false; }
}

/** Frågar om notiser när användaren nyss har sparat något. Ett nej gäller i 60 dagar. */
export default function NotifyPrompt() {
  const push = usePushNotifications();
  const [hidden, setHidden] = useState(recentlyAsked);
  if (hidden || !push.supported || !push.available || push.isSubscribed || push.permission === 'denied') return null;
  const close = () => {
    try { localStorage.setItem(KEY, String(Date.now())); } catch { /* Frågan kan komma igen om lagring är avstängd. */ }
    setHidden(true);
  };
  const turnOn = async () => {
    try {
      await push.subscribe();
      toast({ title: 'Notiser är på', description: 'Du får besked när frost väntas och när något behöver göras.' });
    } catch (error) {
      toast({ title: 'Notiser kunde inte slås på', description: error instanceof Error ? error.message : 'Försök igen i Inställningar.', variant: 'destructive' });
    }
    close();
  };
  return <section className="rounded-2xl border border-border/70 bg-card p-4" aria-labelledby="notify-heading">
    <h2 id="notify-heading" className="flex items-center gap-2 font-serif text-lg font-semibold"><Bell className="h-[18px] w-[18px] text-primary" aria-hidden="true" />Vill du få en varning före frost?</h2>
    <p className="mt-1 text-sm text-muted-foreground">Vi hör av oss kvällen innan det blir kallt och när en uppgift är dags. Du stänger av det i Inställningar.</p>
    <div className="mt-3 flex flex-wrap gap-2">
      <Button className="min-h-11" disabled={push.loading} onClick={() => void turnOn()}>Ja, varna mig</Button>
      <Button variant="ghost" className="min-h-11" onClick={close}>Inte nu</Button>
    </div>
  </section>;
}
