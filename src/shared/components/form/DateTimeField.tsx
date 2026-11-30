import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { useAppSelector } from '@/shared/store/hooks';
import { useT } from '@/shared/hooks/useT';
import { Label } from '@/shared/components/ui/label';
import { cn } from '@/shared/utils/cn';
import {
  DateTimeKind,
  formatIsoDate,
  formatMonth,
  formatTime,
  monthGrid,
  monthLabels,
  parseIsoDate,
  parseMonth,
  parseTime,
  parseYear,
  sameDay,
  weekdayLabels,
  yearPage,
  DATE_TIME_POPOVER_ATTR,
} from './dateTime';

interface Props {
  kind: DateTimeKind;
  value: string;
  onChange: (value: string) => void;
  label?: string;
  labelClassName?: string;
  className?: string;
  disabled?: boolean;
}

function displayValue(kind: DateTimeKind, value: string, locale: string): string | null {
  if (kind === 'date') {
    const date = parseIsoDate(value);
    return date ? new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(date) : null;
  }
  if (kind === 'year') {
    const year = parseYear(value);
    return year === null ? null : String(year);
  }
  if (kind === 'month') {
    const month = parseMonth(value);
    if (!month) return null;
    return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(
      new Date(month.year, month.monthIndex, 1),
    );
  }
  const time = parseTime(value);
  return time ? formatTime(time.hour, time.minute) : null;
}

function placeholderKey(kind: DateTimeKind): string {
  if (kind === 'year') return 'common.pickYear';
  if (kind === 'time') return 'common.pickTime';
  if (kind === 'month') return 'common.pickMonth';
  return 'common.pickDate';
}

export function DateTimeField({ kind, value, onChange, label, labelClassName, className, disabled }: Props) {
  const t = useT();
  const lang = useAppSelector((state) => state.lang.current);
  const locale = lang === 'en' ? 'en' : 'es';
  const fieldId = useId();
  const anchorRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState({ top: 0, left: 0 });
  const shown = displayValue(kind, value, locale) ?? (value.trim() || t(placeholderKey(kind)));
  const empty = !value.trim();

  useLayoutEffect(() => {
    if (!open || !anchorRef.current) return;
    const place = () => {
      const anchor = anchorRef.current;
      const panel = panelRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const width = Math.max(panel?.offsetWidth ?? 292, 292);
      const height = panel?.offsetHeight ?? 320;
      let left = rect.left;
      if (left + width > window.innerWidth - 8) left = window.innerWidth - width - 8;
      if (left < 8) left = 8;
      let top = rect.bottom + 6;
      if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 6);
      setBox({ top, left });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, value]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const commit = (next: string) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <div>
      {label && (
        <Label htmlFor={fieldId} className={cn('mb-1.5 block', labelClassName)}>
          {label}
        </Label>
      )}
      <button
        id={fieldId}
        ref={anchorRef}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={cn(
          'flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-input bg-secondary px-3.5 text-left text-sm',
          'focus-visible:border-ring focus-visible:bg-background',
          'disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
      >
        <span className={cn('truncate', empty && 'text-muted-foreground')}>{shown}</span>
        {kind === 'time' ? (
          <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
        ) : (
          <Calendar className="h-4 w-4 shrink-0 text-muted-foreground" />
        )}
      </button>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            {...{ [DATE_TIME_POPOVER_ATTR]: '' }}
            style={{ top: box.top, left: box.left, zIndex: 1000, pointerEvents: 'auto' }}
            className="fixed z-[80] w-[292px] rounded-lg border border-border bg-card p-3 shadow-2xl shadow-black/40"
          >
            {kind === 'date' && (
              <DayPanel locale={locale} value={value} onPick={(date) => commit(formatIsoDate(date))} />
            )}
            {kind === 'year' && (
              <YearPanel value={value} onPick={(year) => commit(String(year))} />
            )}
            {kind === 'month' && (
              <MonthPanel locale={locale} value={value} onPick={(year, month) => commit(formatMonth(year, month))} />
            )}
            {kind === 'time' && (
              <TimePanel value={value} onPick={(hour, minute) => commit(formatTime(hour, minute))} />
            )}
            <div className="mt-2 flex justify-between gap-2 border-t border-border pt-2">
              {kind === 'date' && (
                <TextButton onClick={() => commit(formatIsoDate(new Date()))}>{t('common.today')}</TextButton>
              )}
              <TextButton className="ml-auto" onClick={() => commit('')}>
                {t('common.clearValue')}
              </TextButton>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

function TextButton({
  children,
  onClick,
  className,
}: {
  children: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button type="button" onClick={onClick} className={cn('text-xs font-medium text-muted-foreground hover:text-foreground', className)}>
      {children}
    </button>
  );
}

function Nav({ label, onPrev, onNext }: { label: string; onPrev: () => void; onNext: () => void }) {
  const t = useT();
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <IconButton label={t('common.prev')} onClick={onPrev}>
        <ChevronLeft className="h-4 w-4" />
      </IconButton>
      <p className="text-sm font-semibold">{label}</p>
      <IconButton label={t('common.next')} onClick={onNext}>
        <ChevronRight className="h-4 w-4" />
      </IconButton>
    </div>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
    >
      {children}
    </button>
  );
}

function cellClass(selected: boolean, muted = false) {
  return cn(
    'h-8 rounded-md text-xs',
    selected ? 'bg-primary font-semibold text-primary-foreground' : 'hover:bg-secondary',
    muted && !selected && 'text-muted-foreground',
  );
}

function DayPanel({ locale, value, onPick }: { locale: string; value: string; onPick: (date: Date) => void }) {
  const selected = parseIsoDate(value);
  const initial = selected ?? new Date();
  const [cursor, setCursor] = useState({ year: initial.getFullYear(), monthIndex: initial.getMonth() });
  const cells = monthGrid(cursor.year, cursor.monthIndex);
  const rawTitle = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(
    new Date(cursor.year, cursor.monthIndex, 1),
  );
  const title = rawTitle.charAt(0).toUpperCase() + rawTitle.slice(1);
  const shift = (delta: number) => {
    const next = new Date(cursor.year, cursor.monthIndex + delta, 1);
    setCursor({ year: next.getFullYear(), monthIndex: next.getMonth() });
  };
  return (
    <div>
      <Nav label={title} onPrev={() => shift(-1)} onNext={() => shift(1)} />
      <div className="grid grid-cols-7 gap-1 text-center">
        {weekdayLabels(locale).map((label, index) => (
          <span key={`${index}-${label}`} className="text-[10px] uppercase text-muted-foreground">
            {label}
          </span>
        ))}
        {cells.map(({ date, inMonth }) => {
          const key = formatIsoDate(date);
          const isSelected = selected ? sameDay(date, selected) : false;
          return (
            <button key={key} type="button" onClick={() => onPick(date)} className={cellClass(isSelected, !inMonth)}>
              {date.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function YearPanel({ value, onPick }: { value: string; onPick: (year: number) => void }) {
  const selected = parseYear(value);
  const [anchor, setAnchor] = useState(selected ?? new Date().getFullYear());
  const page = yearPage(anchor);
  const first = page[0] ?? anchor;
  const last = page[11] ?? first;
  return (
    <div>
      <Nav
        label={`${first} – ${last}`}
        onPrev={() => setAnchor(first - 1)}
        onNext={() => setAnchor(last + 1)}
      />
      <div className="grid grid-cols-3 gap-1">
        {page.map((year) => (
          <button key={year} type="button" onClick={() => onPick(year)} className={cellClass(year === selected)}>
            {year}
          </button>
        ))}
      </div>
    </div>
  );
}

function MonthPanel({
  locale,
  value,
  onPick,
}: {
  locale: string;
  value: string;
  onPick: (year: number, monthIndex: number) => void;
}) {
  const parsed = parseMonth(value);
  const [year, setYear] = useState(parsed?.year ?? new Date().getFullYear());
  return (
    <div>
      <Nav label={String(year)} onPrev={() => setYear((current) => current - 1)} onNext={() => setYear((current) => current + 1)} />
      <div className="grid grid-cols-3 gap-1">
        {monthLabels(locale).map((label, monthIndex) => (
          <button
            key={label}
            type="button"
            onClick={() => onPick(year, monthIndex)}
            className={cn(cellClass(parsed?.year === year && parsed.monthIndex === monthIndex), 'capitalize')}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function TimePanel({ value, onPick }: { value: string; onPick: (hour: number, minute: number) => void }) {
  const t = useT();
  const parsed = parseTime(value);
  const [hour, setHour] = useState(parsed?.hour ?? 8);
  const minute = parsed?.minute ?? 0;
  return (
    <div className="space-y-2">
      <p className="text-center text-sm font-semibold">{formatTime(hour, minute)}</p>
      <p className="text-[10px] uppercase text-muted-foreground">{t('common.hour')}</p>
      <div className="grid grid-cols-6 gap-1">
        {Array.from({ length: 24 }, (_, index) => (
          <button key={index} type="button" onClick={() => setHour(index)} className={cellClass(index === hour)}>
            {String(index).padStart(2, '0')}
          </button>
        ))}
      </div>
      <p className="text-[10px] uppercase text-muted-foreground">{t('common.minute')}</p>
      <div className="grid max-h-28 grid-cols-6 gap-1 overflow-y-auto">
        {Array.from({ length: 60 }, (_, index) => (
          <button
            key={index}
            type="button"
            onClick={() => onPick(hour, index)}
            className={cellClass(parsed?.hour === hour && index === minute)}
          >
            {String(index).padStart(2, '0')}
          </button>
        ))}
      </div>
    </div>
  );
}
