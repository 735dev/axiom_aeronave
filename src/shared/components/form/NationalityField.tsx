import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { nationalityByValue, nationalityLabel, searchNationalities } from '@/shared/data/nationalities';
import { useT } from '@/shared/hooks/useT';
import { cn } from '@/shared/utils/cn';

interface Props {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  id?: string;
}

/** Lista de países con buscador. El menú nace en la página: el diálogo recorta el nativo. */
export function NationalityField({ value, onChange, disabled, id }: Props) {
  const t = useT();
  const generatedId = useId();
  const listId = `${id ?? generatedId}-list`;
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // The field sits inside a label. Choosing a country also clicks the trigger
  // and would open the list again. That extra click is ignored.
  const ignoreToggle = useRef(false);
  const [open, setOpen] = useState(false);
  const [openUp, setOpenUp] = useState(false);
  const [query, setQuery] = useState('');
  const selected = nationalityByValue(value);
  const shown = nationalityLabel(value);
  const matches = searchNationalities(query);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = () => {
    if (disabled) return;
    if (ignoreToggle.current) {
      ignoreToggle.current = false;
      setOpen(false);
      return;
    }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (rect) {
      const roomBelow = window.innerHeight - rect.bottom;
      setOpenUp(roomBelow < 280 && rect.top > roomBelow);
    }
    setQuery('');
    setOpen((was) => !was);
  };

  const pick = (name: string) => {
    ignoreToggle.current = true;
    onChange(name);
    setQuery('');
    setOpen(false);
    window.setTimeout(() => {
      ignoreToggle.current = false;
    }, 0);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={t('passengers.nationality')}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        className={cn(
          'flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-input bg-secondary px-3.5 text-left text-sm',
          'focus-visible:border-ring focus-visible:bg-background focus-visible:outline-none',
          'disabled:cursor-not-allowed disabled:opacity-60',
          !shown && 'text-muted-foreground',
        )}
        onClick={toggle}
      >
        <span className="truncate">{shown || t('common.selectRequired')}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>
      {open && (
        <div
          className={cn(
            'absolute z-30 w-full rounded-lg border border-border bg-card shadow-lg',
            openUp ? 'bottom-full mb-1' : 'top-full mt-1',
          )}
        >
          <div className="border-b border-border p-2">
            <input
              ref={searchRef}
              value={query}
              aria-label={t('passengers.nationalitySearch')}
              placeholder={t('passengers.nationalitySearch')}
              className="h-11 w-full rounded-md border border-input bg-secondary px-3 text-sm focus-visible:border-ring focus-visible:bg-background focus-visible:outline-none"
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && matches[0]) {
                  event.preventDefault();
                  pick(matches[0].name);
                }
              }}
            />
          </div>
          <ul id={listId} role="listbox" className="max-h-60 overflow-y-auto py-1">
            {matches.length === 0 && (
              <li className="px-3.5 py-2 text-sm text-muted-foreground">{t('passengers.nationalityEmpty')}</li>
            )}
            {matches.map((item) => {
              const active = selected?.code === item.code;
              return (
                <li key={item.code} role="option" aria-selected={active}>
                  <button
                    type="button"
                    className={cn(
                      'min-h-11 w-full px-3.5 py-2 text-left text-sm hover:bg-secondary',
                      active && 'bg-secondary',
                    )}
                    onMouseDown={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                    }}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      pick(item.name);
                    }}
                  >
                    {item.name}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
