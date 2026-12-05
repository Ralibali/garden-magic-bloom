import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { trackEvent } from '@/lib/analytics';
import { navigationForIntent, registerUrlForIntent, saveProductIntent, type ProductIntent } from '@/lib/productIntent';

interface Props {
  crop: string;
  /** Visad text, t.ex. "tomater". */
  label: string;
  zone: number;
  className?: string;
}

/**
 * Från en publik såtidssida rakt in i appens säsongsplanerare med grödan
 * förvald. Utan konto går vägen via registreringen och tillbaka hit.
 */
export default function PlanSeasonCta({ crop, label, zone, className = '' }: Props) {
  const { isAuthenticated } = useAuth();
  const intent: ProductIntent = { kind: 'plan-season', crops: [crop], zone, returnTo: '/app/calendar' };
  const dest = navigationForIntent(intent);
  const params = new URLSearchParams({ crop, zone: String(zone) });
  const href = isAuthenticated ? `${dest.path}?${params}` : registerUrlForIntent(intent);

  const go = () => {
    if (!isAuthenticated) saveProductIntent(intent);
    try { trackEvent('cta_click', { label: 'plan_season', page: 'satider', crop, zone }); } catch { /* noop */ }
  };

  return (
    <div data-cta="plan-season" className={className}>
      <Button asChild className="h-auto min-h-11 max-w-full whitespace-normal">
        <Link to={href} state={isAuthenticated ? dest.state : undefined} onClick={go}>
          Planera {label} i zon {zone} <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
        </Link>
      </Button>
    </div>
  );
}
