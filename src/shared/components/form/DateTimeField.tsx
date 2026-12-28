import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type TouchEvent, type WheelEvent } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { useAppSelector } from '@/shared/store/hooks';
import { useT } from '@/shared/hooks/useT';
import { Button } from '@/shared/components/ui/button';
import { Label } from '@/shared/components/ui/label';
import { cn } from '@/shared/utils/cn';
import {
  DateTimeKind,
  caracasNowParts,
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
  snapMinuteDown,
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
  /** Occupied minutes since midnight on the related day (0–1439). */
  busyMinutes?: ReadonlySet<number>;
  /** `YYYY-MM-DD`. Days before this are shown in gray and cannot be chosen. */
  earliest?: string;
  /** `HH:MM`. Times at or before this stay disabled. */
  earliestTime?: string;
}

// The panel is portaled outside the open dialog, whose scroll lock would cancel the wheel.
const keepScrollInside = {
  onWheel: (event: WheelEvent) => event.stopPropagation(),
  onTouchMove: (event: TouchEvent) => event.stopPropagation(),
};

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
  busyMinutes,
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
            {...keepScrollInside}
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
                busyMinutes={busyMinutes}
                earliestTime={earliestTime}
                minuteStep={1}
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
  disabled,
}: {
  children: string;
  onClick: () => void;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn('-mx-2 min-h-11 px-2 text-sm font-medium text-muted-foreground hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40', className)}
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
              <span key={label} className="flex h-11 items-center justify-center text-xs capitalize text-muted-foreground/50">
                {label}
              </span>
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
          const past = Boolean(earliest && key < earliest);
          return (
            <button
              key={key}
              type="button"
              disabled={past}
              onClick={() => onPick(date)}
              title={busy ? occupied : undefined}
              aria-label={busy ? `${date.getDate()}, ${occupied}` : undefined}
              className={cn(
                cellClass(isSelected, !inMonth, busy && !past),
                past && 'cursor-not-allowed text-muted-foreground/50 hover:bg-transparent',
              )}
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

function minuteChoices(step: number, current: number): number[] {
  const size = Math.max(1, Math.min(30, Math.floor(step)));
  const base = Array.from({ length: Math.floor(60 / size) }, (_, index) => index * size);
  if (current >= 0 && current <= 59 && !base.includes(current)) {
    return [...base, current].sort((a, b) => a - b);
  }
  return base;
}

const WHEEL_ITEM = 44;
const WHEEL_PAD = 2;
/** Touchpad pixels per row. */
const WHEEL_STEP = 24;
/** A delta this large is one mouse-wheel notch: one row. */
const WHEEL_NOTCH = 50;
/** Pixels a finger may drift and still be a tap. */
const TAP_SLOP = 10;
const HOURS = Array.from({ length: 24 }, (_, index) => index);

function WheelColumn({
  values,
  value,
  onChange,
  ariaLabel,
  disabledValues,
}: {
  values: readonly number[];
  value: number;
  onChange: (next: number) => void;
  ariaLabel: string;
  disabledValues?: ReadonlySet<number>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const moved = useRef(false);
  const skipSync = useRef(false);
  const timer = useRef<number | null>(null);
  const lastEmitted = useRef(value);
  /** Row chosen by tap or wheel. Until the scroll gets there, its position says nothing. */
  const aimed = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || dragging.current || skipSync.current) return;
    const idx = values.indexOf(value);
    if (idx < 0) return;
    const target = idx * WHEEL_ITEM;
    if (Math.abs(el.scrollTop - target) > 1) el.scrollTop = target;
    lastEmitted.current = value;
  }, [value, values]);

  const emit = (next: number) => {
    if (next === lastEmitted.current) return;
    lastEmitted.current = next;
    onChange(next);
  };

  const settle = () => {
    const el = ref.current;
    if (!el || dragging.current) return;
    let idx =
      aimed.current ??
      Math.max(0, Math.min(values.length - 1, Math.round(el.scrollTop / WHEEL_ITEM)));
    let next = values[idx];
    if (next === undefined) return;
    if (disabledValues?.has(next)) {
      const fallback =
        values.slice(0, idx).reverse().find((item) => !disabledValues.has(item)) ??
        values.slice(idx + 1).find((item) => !disabledValues.has(item));
      if (fallback === undefined) return;
      next = fallback;
      idx = values.indexOf(fallback);
    }
    const target = idx * WHEEL_ITEM;
    skipSync.current = true;
    if (Math.abs(el.scrollTop - target) > 1) {
      el.scrollTo({ top: target, behavior: 'smooth' });
    } else {
      aimed.current = null;
    }
    emit(next);
    window.setTimeout(() => {
      skipSync.current = false;
    }, 180);
  };

  // Wheel and touchpad move one row at a time: a slow touchpad swipe would
  // otherwise fall short of half a row and snap back to the same value.
  const wheel = useRef({ acc: 0, idle: 0 });
  const latest = useRef({ values, disabledValues, emit });
  latest.current = { values, disabledValues, emit };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (event: globalThis.WheelEvent) => {
      if (Math.abs(event.deltaY) < Math.abs(event.deltaX)) return;
      event.preventDefault();
      const { values: list, disabledValues: blocked, emit: send } = latest.current;
      const px = event.deltaMode === 1 ? event.deltaY * WHEEL_ITEM : event.deltaMode === 2 ? event.deltaY * 220 : event.deltaY;
      const state = wheel.current;
      window.clearTimeout(state.idle);
      state.idle = window.setTimeout(() => {
        state.acc = 0;
      }, 200);
      let steps: number;
      if (Math.abs(px) >= WHEEL_NOTCH) {
        steps = Math.sign(px);
        state.acc = 0;
      } else {
        state.acc += px;
        steps = Math.trunc(state.acc / WHEEL_STEP);
        state.acc -= steps * WHEEL_STEP;
      }
      if (!steps) return;
      let idx = list.indexOf(lastEmitted.current);
      if (idx < 0) idx = Math.round(el.scrollTop / WHEEL_ITEM);
      const dir = Math.sign(steps);
      let remaining = Math.abs(steps);
      let next = idx;
      for (let i = idx + dir; i >= 0 && i < list.length && remaining > 0; i += dir) {
        const item = list[i];
        if (item === undefined || blocked?.has(item)) continue;
        next = i;
        remaining -= 1;
      }
      const target = list[next];
      if (next === idx || target === undefined) return;
      aimed.current = next;
      skipSync.current = true;
      el.scrollTo({ top: next * WHEEL_ITEM, behavior: 'smooth' });
      send(target);
      window.setTimeout(() => {
        skipSync.current = false;
      }, 180);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  /** Row under the finger when it went down. It wins even if the list moves before it lifts. */
  const pressed = useRef<{ item: number; x: number; y: number } | null>(null);

  const choose = (item: number) => {
    const el = ref.current;
    const idx = values.indexOf(item);
    if (!el || idx < 0 || disabledValues?.has(item)) return;
    if (timer.current) window.clearTimeout(timer.current);
    aimed.current = idx;
    skipSync.current = true;
    el.scrollTo({ top: idx * WHEEL_ITEM, behavior: 'smooth' });
    emit(item);
    window.setTimeout(() => {
      skipSync.current = false;
    }, 180);
  };

  const endDrag = () => {
    dragging.current = false;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(settle, 40);
  };

  return (
    <div className="relative min-w-0 flex-1">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-1 top-1/2 z-10 h-11 -translate-y-1/2 rounded-lg bg-primary/10 ring-1 ring-primary/20"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 z-[5] h-14 bg-gradient-to-b from-card to-transparent"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[5] h-14 bg-gradient-to-t from-card to-transparent"
      />
      <div
        ref={ref}
        role="listbox"
        aria-label={ariaLabel}
        tabIndex={0}
        onPointerDown={() => {
          dragging.current = true;
          moved.current = false;
          aimed.current = null;
        }}
        onPointerUp={(event) => {
          endDrag();
          const tap = pressed.current;
          pressed.current = null;
          if (!tap || moved.current) return;
          if (Math.hypot(event.clientX - tap.x, event.clientY - tap.y) <= TAP_SLOP) choose(tap.item);
        }}
        onPointerCancel={() => {
          pressed.current = null;
          endDrag();
        }}
        onTouchStart={() => {
          dragging.current = true;
          moved.current = false;
          aimed.current = null;
        }}
        onTouchEnd={endDrag}
        onTouchCancel={endDrag}
        onScroll={() => {
          if (dragging.current) return;
          if (timer.current) window.clearTimeout(timer.current);
          timer.current = window.setTimeout(settle, 80);
        }}
        onTouchMove={(event) => {
          moved.current = true;
          // Keep the finger on this wheel; the dialog must not steal the scroll.
          event.stopPropagation();
        }}
        className="h-[220px] touch-pan-y snap-y snap-mandatory overflow-y-auto overscroll-y-contain [-webkit-overflow-scrolling:touch] [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        <div style={{ height: WHEEL_PAD * WHEEL_ITEM }} aria-hidden />
        {values.map((item) => {
          const selected = item === value;
          const blocked = disabledValues?.has(item) ?? false;
          return (
            <div
              key={item}
              role="option"
              aria-selected={selected}
              aria-disabled={blocked || undefined}
              onPointerDown={(event) => {
                pressed.current = { item, x: event.clientX, y: event.clientY };
              }}
              onClick={(event) => {
                // Lector de pantalla o teclado: sin puntero no hubo `pointerup`.
                if (event.detail === 0) choose(item);
              }}
              className={cn(
                'flex w-full snap-center items-center justify-center text-xl tabular-nums tracking-wide select-none',
                selected ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground/70',
                blocked ? 'opacity-40 line-through cursor-not-allowed' : 'cursor-pointer',
              )}
              style={{ height: WHEEL_ITEM }}
            >
              {String(item).padStart(2, '0')}
            </div>
          );
        })}
        <div style={{ height: WHEEL_PAD * WHEEL_ITEM }} aria-hidden />
      </div>
    </div>
  );
}

function TimePanel({
  value,
  onPick,
  busyMinutes,
  checkingAvailability = false,
  earliestTime,
  minuteStep = 1,
}: {
  value: string;
  onPick: (hour: number, minute: number) => void;
  busyMinutes?: ReadonlySet<number>;
  checkingAvailability?: boolean;
  earliestTime?: string;
  /** 1 = every minute (planning); 5 = 00, 05, 10… (crew confirm). */
  minuteStep?: number;
}) {
  const t = useT();
  const fallback = caracasNowParts();
  const [selection, setSelection] = useState(
    () => clockMinutes(value) ?? fallback.hour * 60 + snapMinuteDown(fallback.minute, minuteStep),
  );
  const floor = clockMinutes(earliestTime);
  const blockedAt = (hour: number, minute: number) => {
    const offset = hour * 60 + minute;
    return checkingAvailability || (floor !== null && offset <= floor) || Boolean(busyMinutes?.has(offset));
  };
  // Listas estables: una nueva en cada render devolvería la rueda a su sitio en pleno gesto.
  const minuteNow = selection % 60;
  const minutes = useMemo(() => minuteChoices(minuteStep, minuteNow), [minuteStep, minuteNow]);
  const hours = HOURS;
  const available = hours.flatMap((hour) => minutes.filter((minute) => !blockedAt(hour, minute)).map((minute) => hour * 60 + minute));
  // When the previous time is occupied, start at the next free minute. An entirely
  // occupied day keeps the controls disabled without committing an arbitrary time.
  const selected = available.find((offset) => offset >= selection) ?? available.at(-1) ?? selection;
  const hour = Math.floor(selected / 60);
  const minute = selected % 60;
  const blockedHours = new Set(hours.filter((item) => minutes.every((choice) => blockedAt(item, choice))));
  const blockedMinutes = new Set(minutes.filter((item) => blockedAt(hour, item)));
  const noTime = available.length === 0;

  useEffect(() => {
    const next = clockMinutes(value);
    if (next !== null) setSelection(next);
  }, [value]);

  return (
    <div className="space-y-3" data-testid="time-wheel">
      <p className="text-center text-base font-semibold tabular-nums">{checkingAvailability ? t('tickets.busy.checking') : noTime ? t('common.noAvailableTime') : formatTime(hour, minute)}</p>
      <div className="flex gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-center text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            {t('common.hour')}
          </p>
          <WheelColumn
            values={hours}
            value={hour}
            ariaLabel={t('common.hour')}
            disabledValues={blockedHours}
            onChange={(next) => {
              const nextMinute = !blockedAt(next, minute) ? minute : minutes.find((item) => !blockedAt(next, item));
              if (nextMinute !== undefined) setSelection(next * 60 + nextMinute);
            }}
          />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-center text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
            {t('common.minute')}
          </p>
          <WheelColumn
            values={minutes}
            value={minute}
            ariaLabel={t('common.minute')}
            disabledValues={blockedMinutes}
            onChange={(next) => setSelection(hour * 60 + next)}
          />
        </div>
      </div>
      {Boolean(busyMinutes?.size) && <p className="text-center text-xs text-muted-foreground">{t('common.occupiedTimesDisabled')}</p>}
      <Button
        type="button"
        className="h-11 w-full text-base"
        disabled={noTime || blockedAt(hour, minute)}
        onClick={() => {
          if (!noTime && !blockedAt(hour, minute)) onPick(hour, minute);
        }}
      >
        {t('common.ready')}
      </Button>
    </div>
  );
}

function pairDisplay(date: string, time: string, locale: string): string | null {
  const day = displayValue('date', date, locale);
  const clock = displayValue('time', time, locale);
  if (day && clock) return `${day} · ${clock}`;
  if (day) return day;
  if (clock) return clock;
  return null;
}

/** One control for date + time (two stored values). Used when confirming flown clocks. */
export function DateTimePairField({
  date,
  time,
  onDateChange,
  onTimeChange,
  label,
  labelClassName,
  ariaLabel,
  className,
  disabled,
  busyDays,
  busyMinutesForDay,
  checkingAvailability = false,
  earliest,
  earliestTime,
  preventPast = false,
  minuteStep = 1,
}: {
  date: string;
  time: string;
  onDateChange: (value: string) => void;
  onTimeChange: (value: string) => void;
  label?: string;
  labelClassName?: string;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
  busyDays?: ReadonlySet<string>;
  busyMinutesForDay?: (day: string) => ReadonlySet<number> | undefined;
  checkingAvailability?: boolean;
  earliest?: string;
  /** Exclusive time boundary on the earliest day. */
  earliestTime?: string;
  /** Planning cannot select a minute earlier than the current Caracas minute. */
  preventPast?: boolean;
  /** Planning uses 1; crew confirm-as-flown uses 5. */
  minuteStep?: number;
}) {
  const t = useT();
  const lang = useAppSelector((state) => state.lang.current);
  const locale = lang === 'en' ? 'en' : 'es';
  const fieldId = useId();
  const anchorRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<'date' | 'time'>('time');
  const [box, setBox] = useState({ top: 0, left: 0 });
  const [now, setNow] = useState(() => caracasNowParts());
  const earliestDay = earliest && parseIsoDate(earliest) ? earliest : '';
  const floorDay = preventPast && earliestDay < now.day ? now.day : earliestDay;
  const shown = pairDisplay(date, time, locale) ?? t('common.pickDateTime');
  const empty = !date.trim() && !time.trim();
  const tooEarly = floorDay !== '' && date.trim() !== '' && date < floorDay;
  const todayKey = now.day;
  const todayBlocked = floorDay !== '' && todayKey < floorDay;
  const selectedDay = date.trim() || (todayBlocked ? floorDay : todayKey);
  const busyMinutes = busyMinutesForDay?.(selectedDay);
  const nowMinute = snapMinuteDown(now.minute, minuteStep);
  const nowOffset = now.hour * 60 + nowMinute;
  const routeTimeFloor = (day: string) => day === earliestDay ? clockMinutes(earliestTime) ?? -1 : -1;
  const timeFloor = Math.max(
    routeTimeFloor(selectedDay),
    preventPast && selectedDay === todayKey ? now.hour * 60 + now.minute - 1 : -1,
    selectedDay < floorDay ? 1439 : -1,
  );
  const effectiveEarliestTime = timeFloor >= 0
    ? formatTime(Math.floor(timeFloor / 60), timeFloor % 60)
    : undefined;
  const isPast = (day: string, offset: number, current = caracasNowParts()) =>
    preventPast && (day < current.day || (day === current.day && offset < current.hour * 60 + current.minute));
  const nowBlocked = checkingAvailability || todayBlocked || Boolean(busyMinutesForDay?.(todayKey)?.has(nowOffset)) ||
    nowOffset <= routeTimeFloor(todayKey) || isPast(todayKey, nowOffset, now);

  useEffect(() => {
    if (!open) return;
    function refresh() {
      const current = caracasNowParts();
      setNow((previous) =>
        previous.day === current.day && previous.hour === current.hour && previous.minute === current.minute
          ? previous
          : current,
      );
    }
    refresh();
    const timer = window.setInterval(refresh, 1000);
    return () => window.clearInterval(timer);
  }, [open]);

  const pickDay = (day: string) => {
    if (day < floorDay || (preventPast && day < caracasNowParts().day)) return;
    onDateChange(day);
    const previous = clockMinutes(time);
    if (previous !== null && (previous <= routeTimeFloor(day) || busyMinutesForDay?.(day)?.has(previous) || isPast(day, previous))) onTimeChange('');
    setStage('time');
  };

  useEffect(() => {
    if (!open) return;
    setStage(date.trim() ? 'time' : 'date');
  }, [open, date]);

  useLayoutEffect(() => {
    if (!open || !anchorRef.current) return;
    const place = () => {
      const anchor = anchorRef.current;
      const panel = panelRef.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const width = Math.min(Math.max(panel?.offsetWidth ?? 340, 320), window.innerWidth - 16);
      const height = panel?.offsetHeight ?? 420;
      let left = rect.left;
      if (left + width > window.innerWidth - 8) left = window.innerWidth - width - 8;
      if (left < 8) left = 8;
      let top = rect.bottom + 6;
      if (top + height > window.innerHeight - 8) top = Math.max(8, rect.top - height - 6);
      if (window.innerWidth < 420) {
        left = 8;
        top = Math.max(8, Math.min(top, window.innerHeight - height - 8));
      }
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
  }, [open, date, time, stage]);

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
          'flex h-11 w-full items-center justify-between gap-2 rounded-lg border border-input bg-secondary px-3.5 text-left text-sm',
          'focus-visible:border-ring focus-visible:bg-background',
          'disabled:cursor-not-allowed disabled:opacity-50',
          tooEarly && 'border-destructive',
          className,
        )}
      >
        <span className={cn('truncate', empty && 'text-muted-foreground')}>{shown}</span>
        <span className="flex shrink-0 items-center gap-1 text-muted-foreground">
          <Calendar className="h-4 w-4" />
          <Clock className="h-4 w-4" />
        </span>
      </button>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            {...{ [DATE_TIME_POPOVER_ATTR]: '' }}
            {...keepScrollInside}
            style={{ top: box.top, left: box.left, zIndex: 1000, pointerEvents: 'auto' }}
            className={cn(
              'fixed z-[80] w-[min(100vw-16px,340px)] rounded-lg border border-border bg-card p-3 shadow-2xl shadow-black/40',
              stage === 'date' ? 'max-h-[min(92vh,560px)] overflow-y-auto' : 'overflow-hidden',
            )}
          >
            <div className="mb-3 grid grid-cols-2 gap-1 rounded-lg bg-secondary p-1">
              <button
                type="button"
                onClick={() => setStage('date')}
                className={cn(
                  'h-10 rounded-md text-sm font-medium',
                  stage === 'date' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground',
                )}
              >
                {t('tickets.route.pickDayStep')}
              </button>
              <button
                type="button"
                onClick={() => setStage('time')}
                className={cn(
                  'h-10 rounded-md text-sm font-medium',
                  stage === 'time' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground',
                )}
              >
                {t('tickets.route.pickTimeStep')}
              </button>
            </div>
            {stage === 'date' ? (
              <DayPanel
                locale={locale}
                value={date}
                busyDays={busyDays}
                earliest={floorDay}
                onPick={(picked) => pickDay(formatIsoDate(picked))}
              />
            ) : (
              <TimePanel
                value={time}
                busyMinutes={busyMinutes}
                checkingAvailability={checkingAvailability}
                earliestTime={effectiveEarliestTime}
                minuteStep={minuteStep}
                onPick={(hour, minute) => {
                  const offset = hour * 60 + minute;
                  if (checkingAvailability || busyMinutes?.has(offset) || offset <= timeFloor || isPast(selectedDay, offset)) return;
                  if (!date.trim()) onDateChange(selectedDay);
                  onTimeChange(formatTime(hour, minute));
                  setOpen(false);
                }}
              />
            )}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
              <div className="flex gap-3">
                {stage === 'date' && !todayBlocked && (
                  <TextButton
                    onClick={() => pickDay(caracasNowParts().day)}
                  >
                    {t('common.today')}
                  </TextButton>
                )}
                <TextButton
                  disabled={nowBlocked}
                  onClick={() => {
                    const now = caracasNowParts();
                    const minute = snapMinuteDown(now.minute, minuteStep);
                    if (floorDay && now.day < floorDay) return;
                    if (busyMinutesForDay?.(now.day)?.has(now.hour * 60 + minute)) return;
                    if (isPast(now.day, now.hour * 60 + minute, now)) return;
                    if (now.hour * 60 + minute <= routeTimeFloor(now.day)) return;
                    onDateChange(now.day);
                    onTimeChange(formatTime(now.hour, minute));
                    setOpen(false);
                  }}
                >
                  {t('common.now')}
                </TextButton>
              </div>
              <TextButton
                className="ml-auto"
                onClick={() => {
                  onDateChange('');
                  onTimeChange('');
                  setStage('date');
                  setOpen(false);
                }}
              >
                {t('common.clearValue')}
              </TextButton>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
