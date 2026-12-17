import {
  Children,
  forwardRef,
  isValidElement,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/shared/utils/cn';

export type SelectProps = React.SelectHTMLAttributes<HTMLSelectElement> & {
  /** Muestra un campo para filtrar las opciones por nombre o código. */
  searchable?: boolean;
  searchPlaceholder?: string;
  searchEmpty?: string;
};

function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

interface Choice {
  value: string;
  label: string;
  disabled: boolean;
}

function nodeText(node: ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(nodeText).join('');
  if (isValidElement(node)) return nodeText((node.props as { children?: ReactNode }).children);
  return '';
}

/** Reads `<option>` children so callers keep the native select markup. */
function choicesFrom(children: ReactNode): Choice[] {
  const choices: Choice[] = [];
  const visit = (node: ReactNode) => {
    if (!isValidElement(node)) return;
    const props = node.props as { value?: string | number; disabled?: boolean; children?: ReactNode };
    if (node.type === 'option') {
      choices.push({
        value: props.value == null ? '' : String(props.value),
        label: nodeText(props.children),
        disabled: Boolean(props.disabled),
      });
      return;
    }
    if (node.type === 'optgroup') Children.forEach(props.children, visit);
  };
  Children.forEach(children, visit);
  return choices;
}

/**
 * In-page list, not a native popup. Chrome on Linux hides the native popup when
 * an ancestor is `position: fixed` or has `overflow` / `transform` — every dialog.
 */
export const Select = forwardRef<HTMLButtonElement, SelectProps>(
  (
    {
      className,
      children,
      value,
      defaultValue,
      disabled,
      name,
      id,
      onChange,
      onBlur,
      'aria-label': ariaLabel,
      searchable,
      searchPlaceholder,
      searchEmpty,
    },
    ref,
  ) => {
    const choices = choicesFrom(children);
    const controlled = value != null ? String(value) : undefined;
    const [uncontrolled, setUncontrolled] = useState(defaultValue == null ? '' : String(defaultValue));
    const current = controlled ?? uncontrolled;
    const [open, setOpen] = useState(false);
    const [openUp, setOpenUp] = useState(false);
    const [query, setQuery] = useState('');
    const rootRef = useRef<HTMLDivElement>(null);
    const buttonRef = useRef<HTMLButtonElement>(null);
    const searchRef = useRef<HTMLInputElement>(null);
    const selected = choices.find((choice) => choice.value === current);
    const shown = selected?.label || '';
    const needle = fold(query.trim());
    const visible = needle
      ? choices.filter(
          (choice) =>
            choice.value !== '' &&
            (fold(choice.label).includes(needle) || fold(choice.value).includes(needle)),
        )
      : choices;

    useEffect(() => {
      if (!open) return;
      const onPointer = (event: MouseEvent) => {
        if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
      };
      const onKey = (event: KeyboardEvent) => {
        if (event.key === 'Escape') setOpen(false);
      };
      document.addEventListener('mousedown', onPointer);
      document.addEventListener('keydown', onKey);
      if (searchable) searchRef.current?.focus();
      return () => {
        document.removeEventListener('mousedown', onPointer);
        document.removeEventListener('keydown', onKey);
      };
    }, [open, searchable]);

    const setRefs = (node: HTMLButtonElement | null) => {
      (buttonRef as { current: HTMLButtonElement | null }).current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) (ref as { current: HTMLButtonElement | null }).current = node;
    };

    const pick = (next: string) => {
      setUncontrolled(next);
      setQuery('');
      setOpen(false);
      onChange?.({ target: { value: next, name } } as ChangeEvent<HTMLSelectElement>);
    };

    const toggle = () => {
      if (disabled) return;
      const rect = buttonRef.current?.getBoundingClientRect();
      if (rect) {
        const roomBelow = window.innerHeight - rect.bottom;
        setOpenUp(roomBelow < (searchable ? 320 : 220) && rect.top > roomBelow);
      }
      setQuery('');
      setOpen((was) => !was);
    };

    return (
      <div ref={rootRef} className="relative">
        {name ? <input type="hidden" name={name} value={current} /> : null}
        <button
          ref={setRefs}
          id={id}
          type="button"
          disabled={disabled}
          aria-label={ariaLabel}
          aria-haspopup="listbox"
          aria-expanded={open}
          className={cn(
            'flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-input bg-secondary px-3.5 text-left text-sm',
            'focus-visible:border-ring focus-visible:bg-background focus-visible:outline-none',
            'disabled:cursor-not-allowed disabled:opacity-60',
            className,
          )}
          onClick={toggle}
          onBlur={(event) => onBlur?.(event as unknown as React.FocusEvent<HTMLSelectElement>)}
        >
          <span className="truncate">{shown}</span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
        {open && (
          <div
            className={cn(
              'absolute z-30 w-full rounded-lg border border-border bg-card shadow-lg',
              openUp ? 'bottom-full mb-1' : 'top-full mt-1',
            )}
          >
            {searchable && (
              <div className="border-b border-border p-2">
                <input
                  ref={searchRef}
                  value={query}
                  aria-label={searchPlaceholder}
                  placeholder={searchPlaceholder}
                  className="h-11 w-full rounded-md border border-input bg-secondary px-3 text-sm focus-visible:border-ring focus-visible:bg-background focus-visible:outline-none"
                  onChange={(event) => setQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      const hit = visible.find((choice) => choice.value !== '' && !choice.disabled);
                      if (!hit) return;
                      event.preventDefault();
                      pick(hit.value);
                    }
                  }}
                />
              </div>
            )}
          <ul
            role="listbox"
            className="max-h-60 overflow-y-auto py-1"
          >
            {searchable && needle && visible.length === 0 && (
              <li className="px-3.5 py-2 text-sm text-muted-foreground">{searchEmpty}</li>
            )}
            {visible.map((choice) => {
              const active = choice.value === current;
              return (
                <li key={`${choice.value}:${choice.label}`} role="option" aria-selected={active}>
                  <button
                    type="button"
                    disabled={choice.disabled}
                    className={cn(
                      'w-full px-3.5 py-2 text-left text-sm hover:bg-secondary disabled:opacity-40',
                      active && 'bg-secondary',
                    )}
                    onMouseDown={(event) => {
                      // Keep focus on the trigger, and do not let the surrounding
                      // <label> treat this press as a click on the trigger.
                      event.preventDefault();
                      event.stopPropagation();
                    }}
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      pick(choice.value);
                    }}
                  >
                    {choice.label}
                  </button>
                </li>
              );
            })}
          </ul>
          </div>
        )}
      </div>
    );
  },
);
Select.displayName = 'Select';
