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
  matchingYears,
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
  /** Nombre del control cuando el título visible está fuera de este componente. */
  ariaLabel?: string;
  /** Una fecha de nacimiento: abre en los años, con buscador, en vez del mes de hoy. */
  yearFirst?: boolean;
  className?: string;
  disabled?: boolean;
  /** Calendar days (`YYYY-MM-DD`) that already have a flight. They stay selectable. */
  busyDays?: ReadonlySet<string>;
  /** Clock hours, 0–23, that meet an occupied window on the related day. */
  busyHours?: ReadonlySet<number>;
  /** `YYYY-MM-DD`. Days before this are hidden and cannot be chosen. */
  earliest?: string;
  /** `HH:MM`. Times at or before this stay disabled. */
  earliestTime?: string;
}

function displayValue(kind: DateTimeKind, value: string, locale: string): string | null {
  if (kind === 'date') {
    const date = parseIsoDate(value);
    return date
      ? new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(
          date,
        )
      : null;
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

export function DateTimeField({
  kind,
  value,
  onChange,
  label,
  labelClassName,
  ariaLabel,
  yearFirst,
  className,
  disabled,
  busyDays,
  busyHours,
  earliest,
  earliestTime,
}: Props) {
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
  const floorDay = earliest && parseIsoDate(earliest) ? earliest : '';
  const tooEarly = kind === 'date' && floorDay !== '' && value.trim() !== '' && value < floorDay;
  const todayKey = formatIsoDate(new Date());
  const todayBlocked = floorDay !== '' && todayKey < floorDay;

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
    const observer = panelRef.current ? new ResizeObserver(place) : null;
    if (panelRef.current && observer) observer.observe(panelRef.current);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      observer?.disconnect();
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
        aria-label={ariaLabel ?? label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
        className={cn(
          'flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-input bg-secondary px-3.5 text-left text-sm',
          'focus-visible:border-ring focus-visible:bg-background',
          'disabled:cursor-not-allowed disabled:opacity-50',
          tooEarly && 'border-destructive',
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
              <DayPanel
                locale={locale}
                value={value}
                yearFirst={yearFirst}
                busyDays={busyDays}
                earliest={floorDay}
                onPick={(date) => {
                  const key = formatIsoDate(date);
                  if (floorDay && key < floorDay) return;
                  commit(key);
                }}
              />
            )}
            {kind === 'year' && <YearPanel value={value} onPick={(year) => commit(String(year))} />}
            {kind === 'month' && (
              <MonthPanel
                locale={locale}
                value={value}
                onPick={(year, month) => commit(formatMonth(year, month))}
              />
            )}
            {kind === 'time' && (
              <TimePanel
                value={value}
                busyHours={busyHours}
                earliestTime={earliestTime}
                onPick={(hour, minute) => commit(formatTime(hour, minute))}
              />
            )}
            <div className="mt-2 flex justify-between gap-2 border-t border-border pt-2">
              {kind === 'date' && !todayBlocked && (
                <TextButton onClick={() => commit(todayKey)}>
                  {t('common.today')}
                </TextButton>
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
    <button
      type="button"
      onClick={onClick}
      className={cn('text-xs font-medium text-muted-foreground hover:text-foreground', className)}
    >
      {children}
    </button>
  );
}

function Nav({
  label,
  onPrev,
  onNext,
  onLabel,
  prevDisabled,
  nextDisabled,
}: {
  label: string;
  onPrev: () => void;
  onNext: () => void;
  onLabel?: () => void;
  prevDisabled?: boolean;
  nextDisabled?: boolean;
}) {
  const t = useT();
  return (
    <div className="mb-2 flex items-center justify-between gap-2">
      <IconButton label={t('common.prev')} onClick={onPrev} disabled={prevDisabled}>
        <ChevronLeft className="h-4 w-4" />
      </IconButton>
      {onLabel ? (
        <button
          type="button"
          onClick={onLabel}
          className="min-h-11 rounded-md px-2 text-sm font-semibold hover:bg-secondary"
        >
          {label}
        </button>
      ) : (
        <p className="text-sm font-semibold">{label}</p>
      )}
      <IconButton label={t('common.next')} onClick={onNext} disabled={nextDisabled}>
        <ChevronRight className="h-4 w-4" />
      </IconButton>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground disabled:pointer-events-none disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function cellClass(selected: boolean, muted = false, busy = false) {
  return cn(
    'h-8 rounded-md text-xs',
    selected
      ? 'bg-primary font-semibold text-primary-foreground'
      : busy
        ? 'bg-destructive/15 text-destructive ring-1 ring-destructive/40'
        : 'hover:bg-secondary',
    muted && !selected && !busy && 'text-muted-foreground',
  );
}

function DayPanel({
  locale,
  value,
  onPick,
  yearFirst,
  busyDays,
  earliest,
}: {
  locale: string;
  value: string;
  onPick: (date: Date) => void;
  yearFirst?: boolean;
  busyDays?: ReadonlySet<string>;
  earliest?: string;
}) {
  const t = useT();
  const occupied = t('common.occupied');
  const selected = parseIsoDate(value);
  const floor = earliest ? parseIsoDate(earliest) : null;
  const selectedVisible =
    selected && (!earliest || formatIsoDate(selected) >= earliest) ? selected : null;
  const initial = selectedVisible ?? floor ?? new Date();
  const [cursor, setCursor] = useState({
    year: initial.getFullYear(),
    monthIndex: initial.getMonth(),
  });
  const [step, setStep] = useState<'day' | 'year' | 'month'>(
    yearFirst && !selected ? 'year' : 'day',
  );
  const thisYear = new Date().getFullYear();
  const minYear = floor ? floor.getFullYear() : 1900;
  const maxYear = yearFirst ? thisYear : thisYear + 20;
  const monthIsPast = (year: number, monthIndex: number) => {
    if (!earliest) return false;
    return formatIsoDate(new Date(year, monthIndex + 1, 0)) < earliest;
  };
  const cells = monthGrid(cursor.year, cursor.monthIndex);
  const rawTitle = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(
    new Date(cursor.year, cursor.monthIndex, 1),
  );
  const title = rawTitle.charAt(0).toUpperCase() + rawTitle.slice(1);
  const shift = (delta: number) => {
    const next = new Date(cursor.year, cursor.monthIndex + delta, 1);
    const year = next.getFullYear();
    if (year < minYear || year > maxYear) return;
    setCursor({ year, monthIndex: next.getMonth() });
  };
  const previousMonth = new Date(cursor.year, cursor.monthIndex - 1, 1);
  const atFirstMonth =
    monthIsPast(previousMonth.getFullYear(), previousMonth.getMonth()) ||
    cursor.year < minYear ||
    (cursor.year === minYear && cursor.monthIndex === 0);
  const atLastMonth =
    cursor.year > maxYear || (cursor.year === maxYear && cursor.monthIndex === 11);
  if (step === 'year') {
    return (
      <YearChooser
        selected={cursor.year}
        min={minYear}
        max={maxYear}
        onPick={(year) => {
          setCursor((current) => ({ ...current, year }));
          setStep('month');
        }}
      />
    );
  }
  if (step === 'month') {
    return (
      <div>
        <Nav
          label={String(cursor.year)}
          onLabel={() => setStep('year')}
          prevDisabled={cursor.year <= minYear}
          nextDisabled={cursor.year >= maxYear}
          onPrev={() =>
            setCursor((current) => ({ ...current, year: Math.max(minYear, current.year - 1) }))
          }
          onNext={() =>
            setCursor((current) => ({
              ...current,
              year: Math.min(maxYear, current.year + 1),
            }))
          }
        />
        <div className="grid grid-cols-3 gap-1">
          {monthLabels(locale).map((label, monthIndex) =>
            monthIsPast(cursor.year, monthIndex) ? (
              <span key={label} className="h-11" />
            ) : (
              <button
                key={label}
                type="button"
                onClick={() => {
                  setCursor((current) => ({ ...current, monthIndex }));
                  setStep('day');
                }}
                className={cn(
                  cellClass(
                    Boolean(selectedVisible) &&
                      selectedVisible?.getFullYear() === cursor.year &&
                      selectedVisible.getMonth() === monthIndex,
                  ),
                  'h-11 capitalize',
                )}
              >
                {label}
              </button>
            ),
          )}
        </div>
      </div>
    );
  }
  return (
    <div>
      <Nav
        label={title}
        onLabel={() => setStep('year')}
        onPrev={() => shift(-1)}
        onNext={() => shift(1)}
        prevDisabled={atFirstMonth}
        nextDisabled={atLastMonth}
      />
      <div className="grid grid-cols-7 gap-1 text-center">
        {weekdayLabels(locale).map((label, index) => (
          <span key={`${index}-${label}`} className="text-[10px] uppercase text-muted-foreground">
            {label}
          </span>
        ))}
        {cells.map(({ date, inMonth }) => {
          const key = formatIsoDate(date);
          const isSelected = selectedVisible ? sameDay(date, selectedVisible) : false;
          const busy = busyDays?.has(key) ?? false;
          if (earliest && key < earliest) return <span key={key} className="h-8" />;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onPick(date)}
              title={busy ? occupied : undefined}
              aria-label={busy ? `${date.getDate()}, ${occupied}` : undefined}
              className={cellClass(isSelected, !inMonth, busy)}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function YearChooser({
  selected,
  min,
  max,
  onPick,
}: {
  selected: number | null;
  min: number;
  max: number;
  onPick: (year: number) => void;
}) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const fallback = Math.min(max, Math.max(min, new Date().getFullYear()));
  const initial = selected != null && selected >= min && selected <= max ? selected : fallback;
  const [anchor, setAnchor] = useState(initial);
  const digits = query.replace(/\D/g, '').slice(0, 4);
  const page = yearPage(anchor, min, max);
  const years = digits ? matchingYears(min, max, digits) : page;
  const pageStart = page[0];
  const pageEnd = page[page.length - 1];
  const prevPage = yearPage(anchor - 10, min, max);
  const nextPage = yearPage(anchor + 10, min, max);
  const canPrev = prevPage.length > 0 && prevPage[0] !== pageStart;
  const canNext = nextPage.length > 0 && nextPage[nextPage.length - 1] !== pageEnd;
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) inputRef.current?.focus();
  }, []);
  return (
    <div>
      <input
        ref={inputRef}
        value={digits}
        inputMode="numeric"
        maxLength={4}
        aria-label={t('common.pickYear')}
        placeholder={t('common.pickYear')}
        className="mb-2 h-11 w-full rounded-md border border-input bg-secondary px-3 text-sm focus-visible:border-ring focus-visible:bg-background focus-visible:outline-none"
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          const only = years.length === 1 ? years[0] : undefined;
          if (event.key === 'Enter' && only !== undefined) {
            event.preventDefault();
            onPick(only);
          }
        }}
      />
      {!digits && pageStart !== undefined && pageEnd !== undefined && (
        <Nav
          label={pageStart === pageEnd ? String(pageStart) : `${pageStart} – ${pageEnd}`}
          onPrev={() => setAnchor((current) => current - 10)}
          onNext={() => setAnchor((current) => current + 10)}
          prevDisabled={!canPrev}
          nextDisabled={!canNext}
        />
      )}
      <div
        className={cn(
          'grid grid-cols-3 gap-1',
          digits && 'max-h-52 overflow-y-auto overscroll-contain',
        )}
      >
        {years.length === 0 && (
          <p className="col-span-3 px-1 py-2 text-sm text-muted-foreground">
            {t('common.yearEmpty')}
          </p>
        )}
        {years.map((year) => (
          <button
            key={year}
            type="button"
            onClick={() => onPick(year)}
            className={cn(cellClass(year === selected), 'h-11 text-sm')}
          >
            {year}
          </button>
        ))}
      </div>
    </div>
  );
}

function YearPanel({ value, onPick }: { value: string; onPick: (year: number) => void }) {
  return (
    <YearChooser
      selected={parseYear(value)}
      min={1900}
      max={new Date().getFullYear() + 1}
      onPick={onPick}
    />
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
      <Nav
        label={String(year)}
        onPrev={() => setYear((current) => current - 1)}
        onNext={() => setYear((current) => current + 1)}
      />
      <div className="grid grid-cols-3 gap-1">
        {monthLabels(locale).map((label, monthIndex) => (
          <button
            key={label}
            type="button"
            onClick={() => onPick(year, monthIndex)}
            className={cn(
              cellClass(parsed?.year === year && parsed.monthIndex === monthIndex),
              'capitalize',
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function clockMinutes(value: string | undefined): number | null {
  const parsed = value ? parseTime(value) : null;
  if (!parsed) return null;
  return parsed.hour * 60 + parsed.minute;
}

function TimePanel({
  value,
  onPick,
  busyHours,
  earliestTime,
}: {
  value: string;
  onPick: (hour: number, minute: number) => void;
  busyHours?: ReadonlySet<number>;
  earliestTime?: string;
}) {
  const t = useT();
  const occupied = t('common.occupied');
  const parsed = parseTime(value);
  const [hour, setHour] = useState(parsed?.hour ?? 8);
  const minute = parsed?.minute ?? 0;
  const floor = clockMinutes(earliestTime);
  const blockedAt = (nextHour: number, nextMinute: number) =>
    floor !== null && nextHour * 60 + nextMinute <= floor;
  return (
    <div className="space-y-2">
      <p className="text-center text-sm font-semibold">{formatTime(hour, minute)}</p>
      <p className="text-[10px] uppercase text-muted-foreground">{t('common.hour')}</p>
      <div className="grid grid-cols-6 gap-1">
        {Array.from({ length: 24 }, (_, index) => {
          const busy = busyHours?.has(index) ?? false;
          const blocked = floor !== null && (index + 1) * 60 - 1 <= floor;
          return (
            <button
              key={index}
              type="button"
              disabled={blocked}
              title={busy ? occupied : undefined}
              aria-label={busy ? `${String(index).padStart(2, '0')}, ${occupied}` : undefined}
              onClick={() => setHour(index)}
              className={cn(
                cellClass(index === hour, false, busy),
                blocked && 'cursor-not-allowed opacity-30 hover:bg-transparent',
              )}
            >
              {String(index).padStart(2, '0')}
            </button>
          );
        })}
      </div>
      <p className="text-[10px] uppercase text-muted-foreground">{t('common.minute')}</p>
      <div className="grid max-h-28 grid-cols-6 gap-1 overflow-y-auto">
        {Array.from({ length: 60 }, (_, index) => {
          const blocked = blockedAt(hour, index);
          return (
            <button
              key={index}
              type="button"
              disabled={blocked}
              onClick={() => onPick(hour, index)}
              className={cn(
                cellClass(parsed?.hour === hour && index === minute),
                blocked && 'cursor-not-allowed opacity-30 hover:bg-transparent',
              )}
            >
              {String(index).padStart(2, '0')}
            </button>
          );
        })}
      </div>
    </div>
  );
}
