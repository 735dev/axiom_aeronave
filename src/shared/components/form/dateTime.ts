/** Valores que ya guarda el sistema: fecha `AAAA-MM-DD`, año `AAAA`, hora `HH:MM`, mes `AAAA-MM`. */

export const DATE_TIME_POPOVER_ATTR = 'data-datetime-popover';

export function isDateTimePopoverTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest(`[${DATE_TIME_POPOVER_ATTR}]`));
}

export type DateTimeKind = 'date' | 'year' | 'time' | 'month';

export function parseIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
}

export function formatIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function parseYear(value: string): number | null {
  const match = /^(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  return year >= 1900 && year <= 2200 ? year : null;
}

export function parseMonth(value: string): { year: number; monthIndex: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  if (monthIndex < 0 || monthIndex > 11) return null;
  return { year, monthIndex };
}

export function formatMonth(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
}

export function parseTime(value: string): { hour: number; minute: number } | null {
  const match = /^(\d{2}):(\d{2})/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

export function formatTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** Reloj civil en America/Caracas. */
export function caracasNowParts(now: Date = new Date()): {
  day: string;
  hour: number;
  minute: number;
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Caracas',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return {
    day: `${read('year')}-${read('month')}-${read('day')}`,
    hour: Number(read('hour')),
    minute: Number(read('minute')),
  };
}

/** Baja al múltiplo de `step` (5 → 08:07 pasa a 08:05). */
export function snapMinuteDown(minute: number, step: number): number {
  const size = Math.max(1, Math.min(30, Math.floor(step)));
  const safe = Math.min(59, Math.max(0, Math.floor(minute)));
  return Math.floor(safe / size) * size;
}

/** Cuadrícula de 6 semanas que empieza en lunes. `monthIndex` es 0–11. */
export function monthGrid(year: number, monthIndex: number): { date: Date; inMonth: boolean }[] {
  const first = new Date(year, monthIndex, 1);
  const offset = (first.getDay() + 6) % 7;
  const start = new Date(year, monthIndex, 1 - offset);
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
    return { date, inMonth: date.getMonth() === monthIndex };
  });
}

/** Twelve years from the decade that contains `anchor` (1987 → 1980–1991), clipped to min/max. */
export function yearPage(anchor: number, min = Number.NEGATIVE_INFINITY, max = Number.POSITIVE_INFINITY): number[] {
  const start = Math.floor(anchor / 10) * 10;
  return Array.from({ length: 12 }, (_, index) => start + index).filter((year) => year >= min && year <= max);
}

/** Años de `max` a `min`. Con texto, solo los que empiezan por esos dígitos (198 → 1989…1980). */
export function matchingYears(min: number, max: number, query: string): number[] {
  const digits = query.replace(/\D/g, '').slice(0, 4);
  const years: number[] = [];
  for (let year = max; year >= min; year -= 1) {
    if (!digits || String(year).startsWith(digits)) years.push(year);
  }
  return years;
}

export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function weekdayLabels(locale: string): string[] {
  return Array.from({ length: 7 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { weekday: 'narrow' }).format(new Date(2024, 0, 1 + index)),
  );
}

export function monthLabels(locale: string): string[] {
  return Array.from({ length: 12 }, (_, index) =>
    new Intl.DateTimeFormat(locale, { month: 'short' }).format(new Date(2024, index, 1)),
  );
}
