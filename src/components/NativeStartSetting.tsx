import { useState } from 'react';
import { getStartAccount, saveStartAccount } from '@/lib/nativeStartPage';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';

export default function NativeStartSetting({ accountId }: { accountId: string }) {
  const [enabled, setEnabled] = useState(() => getStartAccount() === accountId);
  const [error, setError] = useState(false);
  function change(enabled: boolean) {
    try {
      saveStartAccount(accountId, enabled);
      setEnabled(enabled);
      setError(false);
    } catch {
      setError(true);
    }
  }
  return <div className="space-y-2 rounded-xl border border-border p-4">
    <div className="flex items-center justify-between gap-4">
      <Label htmlFor="native-start-overview">Öppna min översikt vid appstart</Label>
      <Switch id="native-start-overview" checked={enabled} onCheckedChange={change} aria-describedby="native-start-help" />
    </div>
    <p id="native-start-help" className="text-sm text-muted-foreground">Gäller ditt konto på den här telefonen. Utan internet öppnas fältdagboken.</p>
    {error && <p role="alert" className="text-sm text-destructive">Telefonen kunde inte spara ditt val. Försök igen.</p>}
  </div>;
}
