import { FieldType } from '../types/ticket.types';
import { sheetRegime } from '@/features/catalogs/utils/aircraftSheet';

export interface LabeledOption {
  value: string;
  label: string;
  extra?: string;
}

/** `depends_on` que empieza por `when:` es un checkbox hermano, no un filtro de catálogo. */
export const WHEN_PREFIX = 'when:';

export function whenGateKey(dependsOn: string | undefined): string | null {
  if (!dependsOn?.startsWith(WHEN_PREFIX)) return null;
  const key = dependsOn.slice(WHEN_PREFIX.length).trim();
  return key || null;
}

export function isTruthyGate(value: unknown): boolean {
  if (value === true || value === 'true' || value === 1 || value === '1') return true;
  if (typeof value !== 'string') return false;
  const text = value.trim();
  return text !== '' && text !== 'false' && text !== '0';
}

/**
 * El grupo vive en planificación, así que al abrir la operación no se ve.
 * Se coloca junto al nombre del FBO y se abre cuando ese nombre ya está elegido.
 */
export function fboServicesBesideName<
  T extends { key: string; depends_on?: string; step_code?: string; sort_order: number },
>(fields: T[]): T[] {
  const anchor = fields.find((field) => field.key === 'fbo_name');
  const sortOrder = anchor ? anchor.sort_order + 0.2 : 31.2;
  return fields.map((field) => {
    if (field.key !== 'fbo_services') return field;
    return { ...field, depends_on: 'when:fbo_name', step_code: undefined, sort_order: sortOrder };
  });
}

/** Opciones del formulario más los servicios cargados en la ficha de ese FBO. */
export function servicesOfFbo(
  fallback: LabeledOption[],
  catalog: LabeledOption[],
  fboCode: unknown,
  selected: readonly string[],
): LabeledOption[] {
  const code = typeof fboCode === 'string' ? fboCode.trim() : '';
  const owned = code ? catalog.filter((row) => (row.extra ?? '') === code) : [];
  const known = new Set(fallback.map((row) => row.value));
  const base = [
    ...fallback,
    ...owned
      .filter((row) => !known.has(row.value))
      .map(({ value, label }) => ({ value, label })),
  ];
  for (const row of base) known.add(row.value);
  const kept = selected
    .filter((value) => !known.has(value))
    .map((value) => ({ value, label: value }));
  return [...base, ...kept];
}

/** El alcance lo calcula el servidor. Enviarlo choca con el campo de solo lectura. */
export function omitSystemFields(
  fields: { key: string; read_only?: boolean }[],
  values: Record<string, unknown>,
): Record<string, unknown> {
  const locked = new Set(fields.filter((field) => field.read_only || field.key === 'scope').map((field) => field.key));
  if (locked.size === 0) return values;
  return Object.fromEntries(Object.entries(values).filter(([key]) => !locked.has(key)));
}

export function isWhenFieldVisible(
  dependsOn: string | undefined,
  values: Record<string, unknown>,
): boolean {
  const key = whenGateKey(dependsOn);
  if (!key) return true;
  return isTruthyGate(values[key]);
}

export function emptyFor(type: FieldType): unknown {
  if (type === 'checkbox') return false;
  if (type === 'checkbox_group') return [];
  return '';
}

export function isEmptyValue(value: unknown, type: FieldType): boolean {
  if (type === 'checkbox') return value !== true && value !== 'true' && value !== 1 && value !== '1';
  if (type === 'checkbox_group') return !Array.isArray(value) || value.length === 0;
  return value === '' || value === undefined || value === null;
}

/**
 * Matrículas del régimen elegido. Sin régimen, se ven todas.
 * Sin ficha, o con régimen vacío, la matrícula sigue disponible.
 */
export function filterAircraftByRegime<T extends { value: string }>(
  aircrafts: T[],
  regime: unknown,
  sheets: { value: string; extra?: string }[],
): T[] {
  const wanted = typeof regime === 'string' ? regime.trim() : '';
  if (!wanted) return aircrafts;
  const byTail = new Map(sheets.map((sheet) => [sheet.value, sheet.extra]));
  return aircrafts.filter((aircraft) => {
    if (!byTail.has(aircraft.value)) return true;
    const current = sheetRegime(byTail.get(aircraft.value));
    return current === '' || current === wanted;
  });
}

/** Nacionales primero, internacionales después. Ninguna lista se esconde. */
export function orderAirportsByReach<T extends { label: string; extra?: string }>(options: T[]): T[] {
  const rank = (extra: string | undefined) =>
    extra === 'domestic' ? 0 : extra === 'international' ? 2 : 1;
  return [...options].sort(
    (a, b) => rank(a.extra) - rank(b.extra) || a.label.localeCompare(b.label, 'es'),
  );
}

export function airportOptionLabel(name: string, extra: string | undefined): string {
  if (extra === 'international') return `${name} · Internacional`;
  if (extra === 'domestic') return `${name} · Nacional`;
  return name;
}

export interface StopRow {
  airport: string;
  date: string;
  time: string;
}

const STOP_DATE = /^\d{4}-\d{2}-\d{2}$/;
const STOP_TIME = /^\d{2}:\d{2}$/;

/** Cada línea es «código OACI», y si están, la fecha (AAAA-MM-DD) y la hora. */
export function parseStops(value: unknown): StopRow[] {
  if (typeof value !== 'string' || !value.trim()) return [];
  return value.split(/\r?\n/).flatMap((line) => {
    const trimmed = line.trim();
    if (!trimmed) return [];
    const [airport, ...rest] = trimmed.split(/\s+/);
    let date = '';
    let time = '';
    const extra: string[] = [];
    for (const token of rest) {
      if (!date && STOP_DATE.test(token)) date = token;
      else if (!time && STOP_TIME.test(token)) time = token;
      else extra.push(token);
    }
    if (!time && extra.length > 0) time = extra.join(' ');
    return [{ airport: airport ?? '', date, time }];
  });
}

export function formatStops(rows: StopRow[]): string {
  return rows
    .filter((row) => row.airport.trim())
    .map((row) => [row.airport.trim(), row.date.trim(), row.time.trim()].filter(Boolean).join(' '))
    .join('\n');
}

const ROUTE_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ROUTE_TIME = /^\d{2}:\d{2}$/;

function routeMinutes(value: string): number | null {
  if (!ROUTE_TIME.test(value)) return null;
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}

/** Minutes from a fixed day, or null when the date is not a real calendar day. */
export function routeStamp(day: string, clock: string): number | null {
  if (!ROUTE_DATE.test(day)) return null;
  const minutes = routeMinutes(clock);
  const stamp = Date.parse(`${day}T${clock && minutes !== null ? clock : '00:00'}:00`);
  if (Number.isNaN(stamp)) return null;
  return stamp + (minutes ?? 0);
}

/** Dated stops first, in the order the aircraft reaches them. A stop without a date stays last. */
export function orderStops(rows: StopRow[]): StopRow[] {
  const ranked = rows.map((row, index) => ({
    row,
    index,
    at: row.date ? routeStamp(row.date, row.time) : null,
  }));
  const dated = ranked.filter((item) => item.row.date && item.at !== null);
  const rest = ranked.filter((item) => !(item.row.date && item.at !== null));
  dated.sort((a, b) => a.at! - b.at! || a.index - b.index);
  return [...dated.map((item) => item.row), ...rest.map((item) => item.row)];
}

export interface RouteIssue {
  key:
    | 'tickets.route.needDestination'
    | 'tickets.route.needStop'
    | 'tickets.route.before'
    | 'tickets.route.clash'
    | 'tickets.route.needReturn';
  n?: number;
}

interface RoutePoint {
  key: string;
  day: string;
  minutes: number | null;
}

function pushPoint(points: RoutePoint[], key: string, day: string, clock: string, both: boolean): RouteIssue | null {
  if (!day && !clock) return null;
  if (!ROUTE_DATE.test(day) || routeMinutes(clock) === null) {
    if (key === 'destination') return { key: 'tickets.route.needDestination' };
    if (key === 'return') return { key: 'tickets.route.needReturn' };
    return { key: 'tickets.route.needStop' };
  }
  if (both && routeMinutes(clock) === null) return { key: 'tickets.route.needDestination' };
  points.push({ key, day, minutes: routeMinutes(clock) });
  return null;
}

/**
 * Origin, then each stop, then destination, then the return.
 * The form requires the arrival when the departure is already set.
 */
export function routeOrderIssue(
  payload: Record<string, unknown>,
  options?: { requireDestination?: boolean },
): RouteIssue | null {
  const originDay = typeof payload.date === 'string' ? payload.date : '';
  if (!ROUTE_DATE.test(originDay)) return null;
  const originMinutes = routeMinutes(typeof payload.departure_time === 'string' ? payload.departure_time : '');
  const points: RoutePoint[] = [{ key: 'origin', day: originDay, minutes: originMinutes }];
  const stops = parseStops(payload.stops);
  stops.forEach((stop, index) => {
    if (!stop.airport.trim()) return;
    if (!ROUTE_DATE.test(stop.date) || routeMinutes(stop.time) === null) {
      points.push({ key: `stop-${index}`, day: '', minutes: null });
    } else {
      points.push({ key: `stop-${index}`, day: stop.date, minutes: routeMinutes(stop.time) });
    }
  });
  const incomplete = points.find((point) => point.key.startsWith('stop-') && !point.day);
  if (incomplete) {
    const n = Number(incomplete.key.slice(5)) + 1;
    return { key: 'tickets.route.needStop', n };
  }
  const destination = typeof payload.destination === 'string' ? payload.destination.trim() : '';
  const destinationDay = typeof payload.destination_date === 'string' ? payload.destination_date : '';
  const destinationClock = typeof payload.destination_time === 'string' ? payload.destination_time : '';
  if (options?.requireDestination && destination && (!ROUTE_DATE.test(destinationDay) || routeMinutes(destinationClock) === null)) {
    return { key: 'tickets.route.needDestination' };
  }
  const destinationIssue = pushPoint(points, 'destination', destinationDay, destinationClock, false);
  if (destinationDay || destinationClock) {
    if (destinationIssue) return destinationIssue;
  }
  const returnDay = typeof payload.return_date === 'string' ? payload.return_date : '';
  const returnClock = typeof payload.return_time === 'string' ? payload.return_time : '';
  if (returnDay || returnClock) {
    const returnIssue = pushPoint(points, 'return', returnDay, returnClock, false);
    if (returnIssue) return returnIssue;
  }
  let previous: RoutePoint | null = null;
  for (const point of points) {
    if (!point.day) continue;
    if (previous?.day) {
      if (point.day < previous.day) return { key: 'tickets.route.before' };
      if (point.day === previous.day) {
        if (point.minutes === null || previous.minutes === null || point.minutes === previous.minutes) {
          return { key: 'tickets.route.clash' };
        }
        if (point.minutes < previous.minutes) return { key: 'tickets.route.before' };
      }
    }
    previous = point;
  }
  return null;
}

const TRIP_MODES = new Set(['round_trip', 'drop_off', 'pick_up']);

/** A stored condition may be the checkbox list or the older single value. */
export function conditionList(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  if (typeof value === 'string' && value.trim()) return [value.trim()];
  return [];
}

export function hasRoundTrip(value: unknown): boolean {
  return conditionList(value).includes('round_trip');
}

/**
 * Ida y vuelta, solo dejar and solo buscar are one choice.
 * The chosen one stays; the other two leave the list. Escala and pernocta stay.
 */
export function visibleConditionOptions<T extends { value: string }>(
  options: T[],
  selected: string[],
): T[] {
  const trip = selected.find((item) => TRIP_MODES.has(item));
  if (!trip) return options;
  return options.filter((option) => !TRIP_MODES.has(option.value) || option.value === trip);
}

/** Turning one trip mode on clears the other two. Escala and pernocta stay. */
export function reconcileServiceCondition(selected: string[], value: string, on: boolean): string[] {
  if (!on) return selected.filter((item) => item !== value);
  const rest = selected.filter((item) => item !== value && !(TRIP_MODES.has(value) && TRIP_MODES.has(item)));
  return [...rest, value];
}

export interface BoardingRow {
  airport: string;
  adults: string;
  minors: string;
  seniors: string;
}

export interface LegPeople {
  adults: string;
  minors: string;
  seniors: string;
}

const EMPTY_PEOPLE: LegPeople = { adults: '', minors: '', seniors: '' };

function peopleOf(row: BoardingRow | undefined): LegPeople {
  if (!row) return { ...EMPTY_PEOPLE };
  return { adults: row.adults, minors: row.minors, seniors: row.seniors };
}

/**
 * Split boarding lines: the first line for the origin is the departure,
 * and each stop takes the next line for its airport.
 */
export function takeBoarding(
  origin: string,
  stops: { airport: string }[],
  boarding: unknown,
): { originPeople: LegPeople; stopPeople: LegPeople[] } {
  const lines = parseBoarding(boarding);
  const used = new Set<number>();
  const originCode = origin.trim();
  const originIndex = originCode ? lines.findIndex((line) => line.airport === originCode) : -1;
  if (originIndex >= 0) used.add(originIndex);
  const stopPeople = stops.map((stop) => {
    const code = stop.airport.trim();
    if (!code) return { ...EMPTY_PEOPLE };
    const index = lines.findIndex((line, item) => !used.has(item) && line.airport === code);
    if (index < 0) return { ...EMPTY_PEOPLE };
    used.add(index);
    return peopleOf(lines[index]);
  });
  return {
    originPeople: originIndex >= 0 ? peopleOf(lines[originIndex]) : { ...EMPTY_PEOPLE },
    stopPeople,
  };
}

function boardingLine(airport: string, people: LegPeople): BoardingRow | null {
  const code = airport.trim();
  if (!code) return null;
  const written = [people.adults, people.minors, people.seniors].some((value) => value.trim() !== '');
  if (!written) return null;
  return { airport: code, adults: people.adults, minors: people.minors, seniors: people.seniors };
}

/** Boarding text: origin first, then each stop that has people. */
export function buildBoarding(
  origin: string,
  originPeople: LegPeople,
  stops: { airport: string; adults: string; minors: string; seniors: string }[],
): string {
  const rows: BoardingRow[] = [];
  const originLine = boardingLine(origin, originPeople);
  if (originLine) rows.push(originLine);
  for (const stop of stops) {
    const stopLine = boardingLine(stop.airport, stop);
    if (stopLine) rows.push(stopLine);
  }
  return formatBoarding(rows);
}

function boardingCount(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '0';
  return /^\d+$/.test(trimmed) ? String(Number(trimmed)) : '0';
}

/** Cada línea es el aeropuerto y cuántos adultos, menores y de tercera edad se suben ahí. */
export function parseBoarding(value: unknown): BoardingRow[] {
  if (typeof value !== 'string' || !value.trim()) return [];
  return value.split(/\r?\n/).flatMap((line) => {
    const parts = line.trim().split(/\s+/);
    const airport = parts[0] ?? '';
    if (!airport) return [];
    return [{
      airport,
      adults: parts[1] ?? '',
      minors: parts[2] ?? '',
      seniors: parts[3] ?? '',
    }];
  });
}

export function formatBoarding(rows: BoardingRow[]): string {
  return rows
    .filter((row) => row.airport.trim())
    .map((row) =>
      [row.airport.trim(), boardingCount(row.adults), boardingCount(row.minors), boardingCount(row.seniors)].join(' '),
    )
    .join('\n');
}

/** Suma de los grupos escritos. `null` si ninguno trae un número. */
export function headcountTotal(...values: unknown[]): number | null {
  let total = 0;
  let seen = false;
  for (const value of values) {
    if (value === '' || value === null || value === undefined || typeof value === 'boolean') continue;
    const number = typeof value === 'number' ? value : Number(String(value).trim());
    if (!Number.isInteger(number) || number < 0) continue;
    seen = true;
    total += number;
  }
  return seen ? total : null;
}

/** Personas elegidas en la operación: la suma de edades, o el total ya guardado. */
export function operationHeadcount(payload: Record<string, unknown> | undefined | null): number | null {
  if (!payload) return null;
  return (
    headcountTotal(payload.passengers_adults, payload.passengers_minors, payload.passengers_seniors) ??
    headcountTotal(payload.passengers)
  );
}

export function boardingTotal(value: unknown): number | null {
  const rows = parseBoarding(value);
  if (rows.length === 0) return null;
  return headcountTotal(...rows.flatMap((row) => [row.adults, row.minors, row.seniors]));
}

function codeAtLineStart(line: string, codes: string[]): string | null {
  const trimmed = line.trim().toUpperCase();
  if (!trimmed) return null;
  const hits = codes.filter((code) => {
    if (trimmed === code) return true;
    if (!trimmed.startsWith(code)) return false;
    const next = trimmed[code.length];
    return next === ' ' || next === '\t' || next === '-' || next === '/' || next === ',' || next === ';';
  });
  hits.sort((a, b) => b.length - a.length);
  return hits[0] ?? null;
}

/**
 * Alcance de la operación a partir de los aeropuertos elegidos y de las escalas.
 * `null` si todavía no hay ningún aeropuerto: no hay que pisar el alcance.
 */
export function resolveOperationScope(input: {
  origin?: unknown;
  destination?: unknown;
  alternate?: unknown;
  stops?: unknown;
  airports: { value: string; extra?: string }[];
}): 'domestic' | 'international' | null {
  const byCode = new Map(
    input.airports.map((airport) => [airport.value.trim().toUpperCase(), (airport.extra ?? '').trim()]),
  );
  const chosen: string[] = [];
  for (const value of [input.origin, input.destination, input.alternate]) {
    if (typeof value === 'string' && value.trim()) chosen.push(value.trim().toUpperCase());
  }
  if (typeof input.stops === 'string' && byCode.size > 0) {
    for (const line of input.stops.split(/\r?\n/)) {
      const code = codeAtLineStart(line, [...byCode.keys()]);
      if (code) chosen.push(code);
    }
  }
  if (chosen.length === 0) return null;
  const international = chosen.some((code) => byCode.get(code) === 'international');
  return international ? 'international' : 'domestic';
}

/** Etiqueta de condición cuando la ficha no está operativa. Vacío si no hay que avisar. */
export function aircraftConditionLabel(
  status: string,
  statuses: LabeledOption[],
): string | null {
  const code = status.trim();
  if (!code || code === 'operational') return null;
  return statuses.find((item) => item.value === code)?.label || code;
}
