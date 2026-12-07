import type { CalendarEvent } from './api';

export type CalendarView = 'month' | 'week' | 'day' | 'agenda';

/** Altura de una hora en la grilla de día y semana. */
export const HOUR_PX = 52;
const DAY_MINUTES = 24 * 60;
const DEFAULT_MINUTES = 60;

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function addMonths(date: Date, months: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const last = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate();
  next.setDate(Math.min(date.getDate(), last));
  return next;
}

/** `weekStartsOn`: 0 domingo, 1 lunes. */
export function startOfWeek(date: Date, weekStartsOn: 0 | 1): Date {
  const day = startOfDay(date);
  const diff = (day.getDay() - weekStartsOn + 7) % 7;
  return addDays(day, -diff);
}

export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Seis semanas, de lunes a domingo o de domingo a sábado, para pintar el mes completo. */
export function monthGrid(anchor: Date, weekStartsOn: 0 | 1): Date[] {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const start = startOfWeek(first, weekStartsOn);
  return Array.from({ length: 42 }, (_, index) => addDays(start, index));
}

export function visibleRange(
  view: CalendarView,
  anchor: Date,
  weekStartsOn: 0 | 1,
): { start: Date; end: Date } {
  if (view === 'day') {
    const start = startOfDay(anchor);
    return { start, end: addDays(start, 1) };
  }
  if (view === 'week') {
    const start = startOfWeek(anchor, weekStartsOn);
    return { start, end: addDays(start, 7) };
  }
  const days = monthGrid(anchor, weekStartsOn);
  return { start: days[0]!, end: addDays(days[41]!, 1) };
}

export function localDateInput(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function localTimeInput(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function clockLabel(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(
    new Date(iso),
  );
}

/** Actividad que toca ese día, aunque haya empezado el día anterior. */
export function eventsOnDay(events: CalendarEvent[], day: Date): CalendarEvent[] {
  const start = startOfDay(day).getTime();
  const end = addDays(startOfDay(day), 1).getTime();
  return events
    .filter((event) => {
      const begins = new Date(event.starts_at).getTime();
      if (Number.isNaN(begins)) return false;
      const finishes = event.ends_at ? new Date(event.ends_at).getTime() : begins + DEFAULT_MINUTES * 60_000;
      return begins < end && finishes > start;
    })
    .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
}

export interface PlacedEvent {
  event: CalendarEvent;
  top: number;
  height: number;
  column: number;
  columns: number;
}

/**
 * Reparte actividades solapadas en columnas, como la vista de semana.
 * Una actividad sin hora de fin ocupa una hora.
 */
export function placeEvents(events: CalendarEvent[], day: Date): PlacedEvent[] {
  const dayStart = startOfDay(day).getTime();
  const dayEnd = addDays(startOfDay(day), 1).getTime();
  const items = eventsOnDay(events, day).map((event) => {
    const begins = new Date(event.starts_at).getTime();
    const finishes = event.ends_at ? new Date(event.ends_at).getTime() : begins + DEFAULT_MINUTES * 60_000;
    const visibleStart = Math.max(begins, dayStart);
    const visibleEnd = Math.min(Math.max(finishes, begins + 30 * 60_000), dayEnd);
    return {
      event,
      start: (visibleStart - dayStart) / 60_000,
      end: Math.max((visibleEnd - dayStart) / 60_000, (visibleStart - dayStart) / 60_000 + 30),
    };
  });

  const placed: PlacedEvent[] = [];
  let cluster: typeof items = [];
  let clusterEnd = -1;

  function flush() {
    if (cluster.length === 0) return;
    const columnEnds: number[] = [];
    const assigned = cluster.map((item) => {
      let column = columnEnds.findIndex((end) => end <= item.start);
      if (column === -1) {
        column = columnEnds.length;
        columnEnds.push(item.end);
      } else {
        columnEnds[column] = item.end;
      }
      return { item, column };
    });
    const columns = Math.max(columnEnds.length, 1);
    for (const { item, column } of assigned) {
      placed.push({
        event: item.event,
        top: (item.start / DAY_MINUTES) * 24 * HOUR_PX,
        height: Math.max(24, ((item.end - item.start) / DAY_MINUTES) * 24 * HOUR_PX - 2),
        column,
        columns,
      });
    }
    cluster = [];
    clusterEnd = -1;
  }

  for (const item of items) {
    if (cluster.length > 0 && item.start >= clusterEnd) flush();
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.end);
  }
  flush();
  return placed;
}

export function rangeTitle(view: CalendarView, anchor: Date, locale: string, weekStartsOn: 0 | 1): string {
  if (view === 'day') {
    return new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(anchor);
  }
  if (view === 'week') {
    const start = startOfWeek(anchor, weekStartsOn);
    const end = addDays(start, 6);
    const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
    const left = new Intl.DateTimeFormat(locale, {
      day: 'numeric',
      month: sameMonth ? undefined : 'short',
    }).format(start);
    const right = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(end);
    return `${left} – ${right}`;
  }
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' }).format(anchor);
}
