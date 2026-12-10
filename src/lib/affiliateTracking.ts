import { supabase } from '@/integrations/supabase/client';
import { isNativeApp } from '@/lib/native';
import { hasTelemetryConsent, telemetryPath } from '@/lib/privacyTelemetry';

export async function logAffiliateClick(productId: string, placement: string) {
  try {
    if (isNativeApp() || !hasTelemetryConsent() || !telemetryPath()) return;
    // Product IDs and fixed placement names only; never Gro's answers or user data.
    if (!/^[a-z0-9_-]{1,80}$/i.test(productId) || !['widget', 'recommendations', 'gro-suggestion'].includes(placement)) return;
    await supabase.from('click_events').insert({
      event_name: 'affiliate_click',
      path: `${placement}/${productId}`,
      metadata: { product_id: productId, placement },
    } as any);
  } catch {
    // silent
  }
}
