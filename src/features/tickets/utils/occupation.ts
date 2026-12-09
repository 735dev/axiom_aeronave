/** Wall-clock occupation. The same rules as the API: a shared endpoint does not overlap. */

export interface BusyWindow {
  kind: string;
  code: string;
  aircraft: string;
  name?: string | null;
  document?: string | null;
  start: string;
  end: string;
}

export interface Clash {
  kind: 'aircraft' | 'passenger';
  code: string;
  aircraft: string;
  name: string;
  date: string;
  time: string;
}

const MIN_DOCUMENT = 3;

export function departureSlot(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  let text = value.trim();
  if (text.length === 4 && text[1] === ':') text = `0${text}`;
  if (text.length !== 5 || text[2] !== ':') return null;
  const hour = text.slice(0, 2);
  const minute = text.slice(3);
  if (!/^\d{2}$/.test(hour) || !/^\d{2}$/.test(minute)) return null;
  if (Number(hour) > 23 || Number(minute) > 59) return null;
  return text;
}

function stampMs(day: unknown, clock: unknown): number | null {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day.trim())) return null;
  const slot = departureSlot(clock);
  if (!slot) return null;
  const text = day.trim();
  const year = Number(text.slice(0, 4));
  const month = Number(text.slice(5, 7));
  const date = Number(text.slice(8, 10));
  const hour = Number(slot.slice(0, 2));
  const minute = Number(slot.slice(3));
  const ms = Date.UTC(year, month - 1, date, hour, minute, 0);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== date
  ) {
    return null;
  }
  return ms;
}

/** Departure through return, otherwise through arrival. Without either, one minute. */
export function occupationMs(payload: Record<string, unknown>): [number, number] | null {
  const start = stampMs(payload.date, payload.departure_time);
  if (start == null) return null;
  let end = stampMs(payload.return_date, payload.return_time);
  if (end == null) end = stampMs(payload.destination_date, payload.destination_time);
  if (end == null || end <= start) end = start + 60_000;
  return [start, end];
}

export function parseWindowStamp(stamp: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(stamp);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (month < 1 || month > 12 || hour > 23 || minute > 59 || second > 59) return null;
  const ms = Date.UTC(year, month - 1, date, hour, minute, second);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== date
  ) {
    return null;
  }
  return ms;
}

export function overlaps(left: [number, number], right: [number, number]): boolean {
  return left[0] < right[1] && right[0] < left[1];
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function isoDay(ms: number): string {
  const day = new Date(ms);
  return `${day.getUTCFullYear()}-${pad(day.getUTCMonth() + 1)}-${pad(day.getUTCDate())}`;
}

function windowPair(window: BusyWindow): [number, number] | null {
  const start = parseWindowStamp(window.start);
  const end = parseWindowStamp(window.end);
  if (start == null || end == null || end <= start) return null;
  return [start, end];
}

export function busyDays(windows: readonly BusyWindow[]): Set<string> {
  const days = new Set<string>();
  for (const window of windows) {
    const pair = windowPair(window);
    if (!pair) continue;
    let cursor = Date.UTC(
      new Date(pair[0]).getUTCFullYear(),
      new Date(pair[0]).getUTCMonth(),
      new Date(pair[0]).getUTCDate(),
    );
    while (cursor < pair[1]) {
      days.add(isoDay(cursor));
      cursor += 86_400_000;
    }
  }
  return days;
}

/** Hours of `isoDay` whose clock hour meets a window. The next hour after an exact end stays free. */
export function busyHours(windows: readonly BusyWindow[], iso: string): Set<number> {
  const hours = new Set<number>();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return hours;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);
  for (let hour = 0; hour < 24; hour += 1) {
    const start = Date.UTC(year, month - 1, date, hour, 0, 0);
    const end = Date.UTC(year, month - 1, date, hour + 1, 0, 0);
    for (const window of windows) {
      const pair = windowPair(window);
      if (pair && overlaps([start, end], pair)) {
        hours.add(hour);
        break;
      }
    }
  }
  return hours;
}

export function formatBusyDate(iso: string, locale: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day)
    return iso;
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' })
    .format(date)
    .replace(/\.$/, '');
}

function whenOf(stamp: string): { date: string; time: string } {
  const [date, clock] = stamp.split('T');
  return { date: date ?? '', time: (clock ?? '').slice(0, 5) };
}

/** One clash per other flight. A person on that flight wins over the tail. */
export function describeClashes(
  windows: readonly BusyWindow[],
  payload: Record<string, unknown>,
): Clash[] {
  const slot = occupationMs(payload);
  if (!slot) return [];
  const byCode = new Map<string, Clash>();
  for (const window of windows) {
    const other = windowPair(window);
    if (!other || !overlaps(slot, other)) continue;
    const when = whenOf(window.start);
    const clash: Clash = {
      kind: window.kind === 'passenger' ? 'passenger' : 'aircraft',
      code: window.code,
      aircraft: window.aircraft,
      name: (window.name || '').trim(),
      date: when.date,
      time: when.time,
    };
    const current = byCode.get(window.code);
    if (!current || (current.kind !== 'passenger' && clash.kind === 'passenger')) {
      byCode.set(window.code, clash);
    }
  }
  return [...byCode.values()];
}

/** Other flights that touch this day while the chosen hour stays free. */
export function freeDayCodes(
  windows: readonly BusyWindow[],
  iso: string,
  payload: Record<string, unknown>,
): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return [];
  const slot = occupationMs(payload);
  const codes: string[] = [];
  const seen = new Set<string>();
  for (const window of windows) {
    if (!busyDays([window]).has(iso) || seen.has(window.code)) continue;
    const other = windowPair(window);
    if (slot && other && overlaps(slot, other)) continue;
    seen.add(window.code);
    codes.push(window.code);
  }
  return codes;
}

export function normalizeDocument(value: string): string {
  return value.replace(/[.\s\-_/]/g, '').toUpperCase();
}

/** Cédula when present, otherwise the passport. Short text without a digit is not a document. */
export function documentKey(document?: string | null, passport?: string | null): string | null {
  const key = normalizeDocument(document || '') || normalizeDocument(passport || '');
  if (key.length < MIN_DOCUMENT || ![...key].some((char) => char >= '0' && char <= '9'))
    return null;
  return key;
}

export function documentKeys(
  people: readonly { document?: string | null; passport_number?: string | null }[],
): string[] {
  const keys: string[] = [];
  const seen = new Set<string>();
  for (const person of people) {
    const key = documentKey(person.document, person.passport_number);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    keys.push(key);
    if (keys.length === 40) break;
  }
  return keys;
}
