import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface QueryErrorStateProps {
  title: string;
  description?: string;
  onRetry: () => void;
  retrying?: boolean;
  className?: string;
}

/** A failed read is not an empty garden. Keep the next step beside the message. */
export default function QueryErrorState({ title, description = 'Försök hämta uppgifterna igen. Kontrollera anslutningen om det inte fungerar.', onRetry, retrying = false, className }: QueryErrorStateProps) {
  return (
    <section role="alert" className={cn('flex flex-col gap-4 rounded-[14px] border border-destructive/20 bg-destructive/5 p-[18px] sm:flex-row sm:items-start', className)}>
      <AlertCircle className="h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <h2 className="font-serif text-[17px] font-semibold text-destructive">{title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-foreground">{description}</p>
      </div>
      <Button variant="outline" className="min-h-11 shrink-0 gap-2" disabled={retrying} onClick={onRetry}>
        <RefreshCw className={cn('h-4 w-4', retrying && 'animate-spin')} aria-hidden="true" />
        {retrying ? 'Hämtar igen…' : 'Försök igen'}
      </Button>
    </section>
  );
}
