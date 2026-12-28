import { ReactNode, useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/shared/utils/cn';

interface Props {
  title: ReactNode;
  children: ReactNode;
  enabled?: boolean;
  className?: string;
}

/** Oculta información complementaria y mantiene su contenido disponible al imprimir. */
export function Disclosure({ title, children, enabled = true, className }: Props) {
  const [open, setOpen] = useState(false);
  const contentId = useId();

  if (!enabled) return <>{children}</>;

  return (
    <div className={cn('rounded-lg border border-border bg-card', className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={contentId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium hover:bg-muted/40 print:hidden"
      >
        <span>{title}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      <p className="hidden print:block print:font-medium">{title}</p>
      <div id={contentId} className={cn('space-y-3 px-4 pb-4 print:block print:p-0', !open && 'hidden')}>
        {children}
      </div>
    </div>
  );
}
