import { cn } from '@/shared/utils/cn';

/** Interruptor chico. La fila que lo envuelve sigue siendo el área de toque. */
export function Switch({
  checked,
  disabled,
  onChange,
  ...props
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'checked' | 'onChange'>) {
  return (
    <span className="relative inline-flex h-5 w-9 shrink-0">
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
        {...props}
      />
      <span
        aria-hidden
        className={cn(
          'pointer-events-none block h-5 w-9 rounded-full border border-input bg-secondary transition-colors',
          'peer-checked:border-primary peer-checked:bg-primary',
          'peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background',
          'peer-disabled:opacity-50',
          'after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-foreground after:transition-transform',
          'peer-checked:after:translate-x-4 peer-checked:after:bg-primary-foreground',
        )}
      />
    </span>
  );
}
