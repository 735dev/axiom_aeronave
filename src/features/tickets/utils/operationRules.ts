import { caracasNowParts } from '@/shared/components/form/dateTime';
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
  if (Array.isArray(value)) return value.length > 0;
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

/** Keeps route answers the editor wrote when the type schema does not list them yet. */
export function retainUnlistedValues(
  parsed: Record<string, unknown>,
  raw: Record<string, unknown>,
  keys: ReadonlySet<string>,
): Record<string, unknown> {
  let next: Record<string, unknown> | null = null;
  for (const key of keys) {
    if (raw[key] !== undefined && parsed[key] === undefined) {
      if (!next) next = { ...parsed };
      next[key] = raw[key];
    }
  }
  return next ?? parsed;
}

export function isWhenFieldVisible(
  dependsOn: string | undefined,
  values: Record<string, unknown>,
): boolean {
  const key = whenGateKey(dependsOn);
  if (!key) return true;
  return isTruthyGate(values[key]);
}

/**
 * A checkbox that opens more fields, and each field it opens, takes the whole row.
 * Two of them side by side jump when the extra text appears.
 */
export function occupiesFullRow(
  field: { key: string; depends_on?: string | null; width?: string | null },
  fields: { key: string; depends_on?: string | null }[],
): boolean {
  if (field.width !== 'half') return true;
  if (whenGateKey(field.depends_on ?? undefined)) return true;
  return fields.some((other) => whenGateKey(other.depends_on ?? undefined) === field.key);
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

export const STOP_POSITIONS = ['outbound', 'after_destination', 'return', 'after_return'] as const;
export type StopPosition = (typeof STOP_POSITIONS)[number];

export interface StopRow {
  airport: string;
  date: string;
  time: string;
  position?: StopPosition;
  draftId?: string;
  leg?: string;
  alternateAirport?: string;
  departureDate?: string;
  departureTime?: string;
  startDate?: string;
  startTime?: string;
}

export function stopPosition(row: StopRow): StopPosition {
  return row.position ?? 'outbound';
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
    let position: StopPosition | undefined;
    let leg: string | undefined;
    let alternateAirport: string | undefined;
    const clocks: Pick<StopRow, 'departureDate' | 'departureTime' | 'startDate' | 'startTime'> = {};
    const extra: string[] = [];
    for (const token of rest) {
      const marked = STOP_POSITIONS.find((item) => token === `@${item}`);
      if (marked) position = marked;
      else if (token.startsWith('@leg=')) leg = token.slice(5);
      else if (token.startsWith('@alternateAirport=')) alternateAirport = token.slice(18);
      else if (token.startsWith('@departureDate=')) clocks.departureDate = token.slice(15);
      else if (token.startsWith('@departureTime=')) clocks.departureTime = token.slice(15);
      else if (token.startsWith('@startDate=')) clocks.startDate = token.slice(11);
      else if (token.startsWith('@startTime=')) clocks.startTime = token.slice(11);
      else if (!date && STOP_DATE.test(token)) date = token;
      else if (!time && STOP_TIME.test(token)) time = token;
      else extra.push(token);
    }
    if (!time && extra.length > 0) time = extra.join(' ');
    return [{ airport: airport ?? '', date, time, ...(position && position !== 'outbound' ? { position } : {}), ...clocks, ...(leg ? { leg } : {}), ...(alternateAirport ? { alternateAirport } : {}) }];
  });
}

export function formatStops(rows: StopRow[]): string {
  return rows
    .filter((row) => row.airport.trim())
    .map((row) => [
      row.airport.trim(), row.date.trim(), row.time.trim(),
      stopPosition(row) !== 'outbound' ? `@${row.position}` : '',
      row.leg ? `@leg=${row.leg}` : '',
      row.alternateAirport ? `@alternateAirport=${row.alternateAirport}` : '',
      row.departureDate ? `@departureDate=${row.departureDate}` : '',
      row.departureTime ? `@departureTime=${row.departureTime}` : '',
      row.startDate ? `@startDate=${row.startDate}` : '',
      row.startTime ? `@startTime=${row.startTime}` : '',
    ].filter(Boolean).join(' '))
    .join('\n');
}

const ROUTE_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ROUTE_TIME = /^\d{2}:\d{2}$/;

function routeMinutes(value: string): number | null {
  if (!ROUTE_TIME.test(value)) return null;
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}

export interface RouteMoment {
  day: string;
  clock: string;
}

/** The later of two route points. An empty or invalid day drops out. */
export function laterRouteMoment(left: RouteMoment, right: RouteMoment): RouteMoment {
  const leftDay = ROUTE_DATE.test(left.day) ? left.day : '';
  const rightDay = ROUTE_DATE.test(right.day) ? right.day : '';
  if (!leftDay) return { day: rightDay, clock: rightDay ? right.clock : '' };
  if (!rightDay) return { day: leftDay, clock: left.clock };
  if (leftDay !== rightDay) {
    return leftDay > rightDay
      ? { day: leftDay, clock: left.clock }
      : { day: rightDay, clock: right.clock };
  }
  const leftMinutes = routeMinutes(left.clock);
  const rightMinutes = routeMinutes(right.clock);
  if (leftMinutes === null) return { day: rightDay, clock: rightMinutes === null ? '' : right.clock };
  if (rightMinutes === null) return { day: leftDay, clock: left.clock };
  return leftMinutes >= rightMinutes
    ? { day: leftDay, clock: left.clock }
    : { day: rightDay, clock: right.clock };
}

/** Converts an inclusive boundary to the exclusive minute floor used by route controls. */
export function inclusiveRouteFloor(moment: RouteMoment): RouteMoment {
  const minutes = routeMinutes(moment.clock);
  if (minutes === null || minutes === 0) return { day: moment.day, clock: '' };
  const previous = minutes - 1;
  const hour = String(Math.floor(previous / 60)).padStart(2, '0');
  const minute = String(previous % 60).padStart(2, '0');
  return { day: moment.day, clock: `${hour}:${minute}` };
}

/** True when this point is on an earlier day, or the same day at the same minute or before. */
export function routeFallsBefore(day: string, clock: string, floor: RouteMoment): boolean {
  if (!ROUTE_DATE.test(day) || !ROUTE_DATE.test(floor.day)) return false;
  if (day < floor.day) return true;
  if (day > floor.day) return false;
  const left = routeMinutes(clock);
  const right = routeMinutes(floor.clock);
  if (left === null || right === null) return false;
  return left <= right;
}

/** Clock the next point must pass, only when it falls on the same day as the floor. */
export function routeEarliestClock(day: string, floor: RouteMoment): string {
  if (!ROUTE_DATE.test(day) || day !== floor.day || routeMinutes(floor.clock) === null) return '';
  return floor.clock;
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
  return [...dated.map((item) => item.row), ...rest.map((item) => item.row)]
    .sort((a, b) => STOP_POSITIONS.indexOf(stopPosition(a)) - STOP_POSITIONS.indexOf(stopPosition(b)));
}

export interface RouteIssue {
  key:
    | 'tickets.route.needDestination'
    | 'tickets.route.needStop'
    | 'tickets.route.before'
    | 'tickets.route.clash'
    | 'tickets.route.needReturn'
    | 'tickets.route.needReturnArrival'
    | 'tickets.route.sameReturn'
    | 'tickets.route.sameAirport'
    | 'tickets.route.returnOriginAfterStops'
    | 'tickets.route.needReturnAirport'
    | 'tickets.route.pastTime'
    | 'tickets.route.needOvernight'
    | 'tickets.route.overnightOrder';
  n?: number;
}

interface RoutePoint {
  key: string;
  day: string;
  minutes: number | null;
}

/** Puts a dated point on the route. A clock without a day reuses the ticket day. */
function pushPoint(
  points: RoutePoint[],
  key: string,
  day: string,
  clock: string,
  fallbackDay: string,
): void {
  const minutes = routeMinutes(clock);
  const stamped = ROUTE_DATE.test(day) ? day : minutes !== null && ROUTE_DATE.test(fallbackDay) ? fallbackDay : '';
  if (!stamped && minutes === null) return;
  if (!stamped) return;
  points.push({ key, day: stamped, minutes });
}

/**
 * Origin, then each stop, then destination, then the return.
 * Airports are required on the form. Dates and hours are optional at planning
 * and can be filled later; a missing day falls back to the ticket date.
 * A round trip still needs the return airport. An overnight stay is a date
 * at the destination when it is filled.
 */
export function routeOrderIssue(
  payload: Record<string, unknown>,
  options?: {
    requireDestination?: boolean;
    requireReturn?: boolean;
    requireOvernight?: boolean;
    planningNow?: Date;
  },
): RouteIssue | null {
  const originDay = typeof payload.date === 'string' ? payload.date : '';
  const ticketDay = ROUTE_DATE.test(originDay) ? originDay : '';
  const originMinutes = routeMinutes(typeof payload.departure_time === 'string' ? payload.departure_time : '');
  const points: RoutePoint[] = [];
  if (ticketDay) {
    points.push({ key: 'origin', day: ticketDay, minutes: originMinutes });
  }
  const stops = parseStops(payload.stops);
  const airport = (value: unknown) => typeof value === 'string' ? value.trim().toUpperCase() : '';
  const group = (position: StopPosition) => stops.filter((stop) => stopPosition(stop) === position && stop.airport.trim());
  const outboundStops = group('outbound');
  const extraStops = group('after_destination');
  const inboundStops = group('return');
  const tailStops = group('after_return');
  const destination = airport(payload.destination);
  const departsFrom = airport(payload.return_origin) || airport(extraStops.at(-1)?.airport) || destination;
  const returnPlace = airport(returnArrivalAirport(payload));
  if ((options?.requireReturn || hasRoundTrip(payload.service_condition) || returnPlace || payload.return_time) && extraStops.length &&
      airport(payload.return_origin) && airport(extraStops.at(-1)?.airport) !== departsFrom) {
    return { key: 'tickets.route.returnOriginAfterStops' };
  }
  const repeated = (from: string, rows: StopRow[], to = '') => {
    const codes = [from, ...rows.map((row) => airport(row.airport)), to];
    return codes.some((code, index) => code && index > 0 && code === codes[index - 1]);
  };
  if (repeated(airport(payload.origin), outboundStops, destination) ||
      repeated(destination, extraStops) || repeated(returnPlace, tailStops)) {
    return { key: 'tickets.route.sameAirport' };
  }
  if (repeated(departsFrom, inboundStops, returnPlace)) {
    return { key: inboundStops.length ? 'tickets.route.sameAirport' : 'tickets.route.sameReturn' };
  }
  const pushStops = (position: StopPosition, fallbackDay: string) => {
    let day = fallbackDay;
    group(position).forEach((stop, index) => {
      if (index === 0 && (position === 'after_destination' || position === 'after_return')) {
        pushPoint(points, `start-${position}`, stop.startDate || '', stop.startTime || '', day);
        day = stop.startDate || day;
      }
      pushPoint(points, `stop-${position}-${index}`, stop.date, stop.time, day);
      day = stop.date || day;
      // The return departure is the last repositioning stop's departure at the same airport.
      if (!(position === 'after_destination' && index === extraStops.length - 1 &&
        airport(stop.airport) === departsFrom && (payload.return_date || payload.return_time))) {
        pushPoint(points, `stop-departure-${position}-${index}`, stop.departureDate || '', stop.departureTime || '', day);
        day = stop.departureDate || day;
      }
    });
  };
  pushStops('outbound', ticketDay);
  const destinationDay = typeof payload.destination_date === 'string' ? payload.destination_date : '';
  const destinationClock = typeof payload.destination_time === 'string' ? payload.destination_time : '';
  pushPoint(points, 'destination', destinationDay, destinationClock, ticketDay);
  pushStops('after_destination', destinationDay || ticketDay);
  const returnDay = typeof payload.return_date === 'string' ? payload.return_date : '';
  const returnClock = typeof payload.return_time === 'string' ? payload.return_time : '';
  if (options?.requireReturn && !returnPlace) {
    return { key: 'tickets.route.needReturnAirport' };
  }
  pushPoint(points, 'return', returnDay, returnClock, ticketDay);
  pushStops('return', returnDay || ticketDay);
  const arrivalDay = typeof payload.return_arrival_date === 'string' ? payload.return_arrival_date : '';
  const arrivalClock = typeof payload.return_arrival_time === 'string' ? payload.return_arrival_time : '';
  const returnStamp = ROUTE_DATE.test(returnDay) ? returnDay : returnClock && ticketDay ? ticketDay : '';
  pushPoint(points, 'returnArrival', arrivalDay, arrivalClock, returnStamp || ticketDay);
  pushStops('after_return', arrivalDay || returnStamp || ticketDay);
  const legacy = typeof payload.overnight_date === 'string' ? payload.overnight_date : '';
  const stayFrom = typeof payload.overnight_from === 'string' && payload.overnight_from ? payload.overnight_from : legacy;
  const stayUntil =
    typeof payload.overnight_until === 'string' && payload.overnight_until ? payload.overnight_until : stayFrom;
  if (options?.requireOvernight && (!ROUTE_DATE.test(stayFrom) || !ROUTE_DATE.test(stayUntil))) {
    return { key: 'tickets.route.needOvernight' };
  }
  const stayFromClock = typeof payload.overnight_from_time === 'string' ? payload.overnight_from_time : '';
  const stayUntilClock = typeof payload.overnight_until_time === 'string' ? payload.overnight_until_time : '';
  if (routeFallsBefore(stayUntil, stayUntilClock, { day: stayFrom, clock: stayFromClock })) {
    return { key: 'tickets.route.overnightOrder' };
  }
  const resolvedDestinationDay = ROUTE_DATE.test(destinationDay)
    ? destinationDay
    : destinationClock && ticketDay
      ? ticketDay
      : '';
  if (routeFallsBefore(stayFrom, stayFromClock, inclusiveRouteFloor({ day: resolvedDestinationDay, clock: destinationClock }))) {
    return { key: 'tickets.route.before' };
  }
  const resolvedReturnDay = ROUTE_DATE.test(returnDay) ? returnDay : returnClock && ticketDay ? ticketDay : '';
  const stayEndClock = payload.overnight_until ? stayUntilClock : stayFromClock;
  if (routeFallsBefore(resolvedReturnDay, returnClock, inclusiveRouteFloor({ day: stayUntil, clock: stayEndClock }))) {
    return { key: 'tickets.route.before' };
  }
  if (options?.planningNow) {
    const now = caracasNowParts(options.planningNow);
    const minutes = now.hour * 60 + now.minute;
    if (points.some((point) => point.day === now.day && point.minutes !== null && point.minutes < minutes)) {
      return { key: 'tickets.route.pastTime' };
    }
  }
  let previous: RoutePoint | null = null;
  for (const point of points) {
    if (!point.day) continue;
    if (previous?.day) {
      if (point.day < previous.day) return { key: 'tickets.route.before' };
      if (point.day === previous.day && point.minutes !== null && previous.minutes !== null) {
        if (point.minutes === previous.minutes) return { key: 'tickets.route.clash' };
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

const PEOPLE_SERVICES = new Set(['passengers', 'ambulance', 'combined']);
/** Personas (y pacientes) no comparten el vuelo con carga, salvo lo que permite `allowsMixedLoad`. */
const CARGO_SERVICES = new Set(['cargo', 'cargo_mail']);

/** RAV 91 admite personas y carga juntas mientras no haya mercancía peligrosa. */
export function allowsMixedLoad(regime: unknown, dangerousGoods: unknown): boolean {
  return regime === 'rav_91' && !isTruthyGate(dangerousGoods);
}

function isPeopleService(code: string): boolean {
  return PEOPLE_SERVICES.has(code);
}

function isCargoService(code: string): boolean {
  return CARGO_SERVICES.has(code) || code === 'combined';
}

export function serviceCodes(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string' && item.trim() !== '');
  if (typeof value === 'string' && value.trim()) return [value.trim()];
  return [];
}

export function carriesPeople(value: unknown): boolean {
  return serviceCodes(value).some((code) => PEOPLE_SERVICES.has(code));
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

/**
 * Un valor que ya trae personas y carga se queda con las personas.
 * Carga y correo sale; correo, INAC, valores y animales se quedan.
 */
export function exclusiveServiceSelection(selected: string[], mixed = false): string[] {
  if (mixed) return selected;
  const people = selected.some((code) => isPeopleService(code) && !isCargoService(code));
  const cargo = selected.some((code) => isCargoService(code) && !isPeopleService(code));
  if (!people || !cargo) return selected;
  return selected.filter((code) => !(isCargoService(code) && !isPeopleService(code)));
}

/** RAV 91 se queda en personas, cosas, carga y animales vivos. Lo demás solo entra con RAV 135. */
const RAV_91_SERVICES = new Set(['passengers', 'baggage', 'cargo', 'live_animals']);

export function servicesForRegime<T extends { value: string }>(options: T[], regime: unknown): T[] {
  if (regime === 'rav_135') return options;
  return options.filter((option) => RAV_91_SERVICES.has(option.value));
}

/** `return_airport` solo con aviación privada e ida y vuelta. Puede ser otro aeropuerto. */
export function returnAirportEligible(regime: unknown, condition: unknown): boolean {
  return regime === 'rav_91' && hasRoundTrip(condition);
}

/** Ambos campos existen en tickets históricos. RAV 91 prioriza su campo específico. */
export function returnArrivalAirport(payload: {
  regime?: unknown;
  return_airport?: unknown;
  return_destination?: unknown;
}): string {
  const airport = typeof payload.return_airport === 'string' ? payload.return_airport.trim() : '';
  const destination = typeof payload.return_destination === 'string' ? payload.return_destination.trim() : '';
  return payload.regime === 'rav_91' ? airport || destination : destination || airport;
}

/** Día civil en America/Caracas, `AAAA-MM-DD`. */
export function caracasDayKey(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Caracas',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** La operación no se fecha en el pasado. Hoy sí. `today` es el día de Caracas. */
export function isPastOperationDay(value: unknown, today: string): boolean {
  return typeof value === 'string' && ROUTE_DATE.test(value) && value < today;
}

export function isUncontrolledAirport(control: unknown): boolean {
  return control === 'uncontrolled';
}

/**
 * Un campo del paso puede depender de una casilla del vuelo (catering, FBO) que no está en el
 * formulario del paso. Esa casilla se lee del vuelo: el campo sale siempre o no sale.
 */
export function withGatesFromFlight<T extends { key: string; depends_on?: string }>(
  fields: T[],
  flight: Record<string, unknown>,
): T[] {
  const own = new Set(fields.map((field) => field.key));
  return fields.flatMap((field) => {
    const gate = whenGateKey(field.depends_on);
    if (!gate || own.has(gate)) return [field];
    return isTruthyGate(flight[gate]) ? [{ ...field, depends_on: undefined }] : [];
  });
}

/** Sin FBO, apoyo en tierra ve suministros y la factura de costos. Con FBO, no. */
const GROUND_FBO_HIDDEN = new Set(['ground_supplies', 'cost_invoice', 'ice_catering_checked', 'hydration_snacks', 'catering_amount']);

export function withoutFboOnlyFields<T extends { key: string }>(fields: T[], fboProcessed: unknown): T[] {
  if (!isTruthyGate(fboProcessed)) return fields;
  return fields.filter((field) => !GROUND_FBO_HIDDEN.has(field.key));
}

/** Animales vivos exigen exactamente un permiso ya archivado en el vuelo. */
export function liveAnimalsPermitIssue(
  service: unknown,
  permitFiles: number,
): 'tickets.liveAnimals.exact' | null {
  if (!serviceCodes(service).includes('live_animals')) return null;
  return permitFiles === 1 ? null : 'tickets.liveAnimals.exact';
}

/** El permiso INAC no se registra sin un adjunto. */
export function inacAttachmentIssue(fileCount: number): 'tickets.inac.needAttachment' | null {
  return fileCount > 0 ? null : 'tickets.inac.needAttachment';
}

/** Al planear, la hora real puede faltar. Al cerrar el reporte, la llegada es obligatoria. */
export function reportArrivalIssue(
  closing: boolean,
  arrival: unknown,
): 'tickets.route.needActualArrival' | null {
  if (!closing) return null;
  return typeof arrival === 'string' && /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(arrival) ? null : 'tickets.route.needActualArrival';
}

/** Los viáticos pueden ser cero: entonces no hace falta factura. */
export function perDiemNeedsInvoice(amount: unknown): boolean {
  if (amount === '' || amount === null || amount === undefined) return false;
  const number = typeof amount === 'number' ? amount : Number(String(amount).trim());
  return Number.isFinite(number) && number > 0;
}

/** Los remolques no llevan factura. */
export function towNeedsInvoice(): boolean {
  return false;
}

/** Con personas marcadas no se ofrece carga, y al revés. El resto sigue visible. */
export function visibleServiceOptions<T extends { value: string }>(
  options: T[],
  selected: string[],
  mixed = false,
): T[] {
  if (mixed) return options;
  const people = selected.some(isPeopleService);
  const cargo = selected.some(isCargoService);
  if (!people && !cargo) return options;
  return options.filter((option) => {
    if (people && isCargoService(option.value) && !isPeopleService(option.value)) return false;
    if (cargo && isPeopleService(option.value) && !isCargoService(option.value)) return false;
    return true;
  });
}

/** Marcar personas quita la carga, y marcar carga quita las personas. */
export function reconcileServiceType(
  selected: string[],
  value: string,
  on: boolean,
  mixed = false,
): string[] {
  if (!on) return selected.filter((item) => item !== value);
  if (mixed) return [...selected.filter((item) => item !== value), value];
  const dropPeople = isCargoService(value);
  const dropCargo = isPeopleService(value);
  const rest = selected.filter((item) => {
    if (item === value) return false;
    if (dropPeople && isPeopleService(item)) return false;
    if (dropCargo && isCargoService(item)) return false;
    return true;
  });
  return [...rest, value];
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
