import type { ClosingExpenseRow, Passenger, Ticket } from '../types/ticket.types';
import {
  acttFromMinutes,
  operatedMinutes,
  routeWithLegacyActualClocks,
  type FlightClocks,
} from './actt';
import { confirmedGroundFuel } from './offBaseFuel';
import {
  carriesPeople,
  conditionList,
  hasRoundTrip,
  operationHeadcount,
  parseStops,
  returnArrivalAirport,
  stopPosition,
  type StopPosition,
} from './operationRules';

type Payload = Record<string, unknown>;

export interface FlightLeg {
  date: string;
  from: string;
  to: string;
  minutes: number | null;
}

/** Lo que piden los formatos de papel de Transvalor. Un dato que el sistema no tiene queda vacío. */
export interface FlightFormat {
  date: string;
  legs: FlightLeg[];
  flightTime: string;
  people: number | null;
  passengerNames: string[];
  carriesPeople: boolean;
  conditions: string[];
  fbo: boolean | null;
  towCount: string;
  towLines: string[];
  fuelLiters: number | null;
  reported: boolean | null;
  available: boolean | null;
  ataCode: string;
  failure: string;
  corrective: string;
}

function textOf(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

function yesNo(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

/** `2026-12-02` -> `02/12/2026`. */
export function paperDate(value: unknown): string {
  const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})/.exec(textOf(value)) ?? [];
  return year ? `${day}/${month}/${year}` : '';
}

/** Horas en décimas con coma, como las escribe la tripulación: 84 minutos son 1,4. */
export function paperHours(minutes: number | null): string {
  return minutes == null ? '' : acttFromMinutes(minutes).replace('.', ',');
}

function minutesBetween(
  startDay: string,
  startClock: string,
  endDay: string,
  endClock: string,
): number | null {
  if (!startClock || !endClock) return null;
  const start = Date.parse(`${startDay}T${startClock.slice(0, 5)}:00Z`);
  const end = Date.parse(`${endDay || startDay}T${endClock.slice(0, 5)}:00Z`);
  return Number.isFinite(start) && end > start ? (end - start) / 60_000 : null;
}

interface Moment {
  airport: string;
  day: string;
  clock: string;
}

/** Cada despegue con su aterrizaje, en orden, incluidas las escalas y la vuelta. */
export function flightLegs(raw: Payload): FlightLeg[] {
  const payload = routeWithLegacyActualClocks(raw);
  const stops = parseStops(payload.stops).filter((stop) => stop.airport);
  const legs: FlightLeg[] = [];
  const fly = (from: Moment, to: Moment) => {
    if (!from.airport || !to.airport) return;
    const minutes = minutesBetween(from.day, from.clock, to.day, to.clock);
    legs.push({ date: from.day, from: from.airport, to: to.airport, minutes });
  };
  const through = (start: Moment, position: StopPosition, end?: Moment): Moment => {
    let at = start;
    for (const stop of stops.filter((row) => stopPosition(row) === position)) {
      const day = stop.date || at.day;
      const landing = { airport: stop.airport, day, clock: stop.time };
      fly(at, landing);
      at = {
        airport: stop.airport,
        day: stop.departureDate || day,
        clock: stop.departureTime || '',
      };
    }
    if (!end) return at;
    fly(at, end);
    return end;
  };
  const chainStart = (position: StopPosition, from: Moment): Moment => {
    const first = stops.find((row) => stopPosition(row) === position);
    return { ...from, day: first?.startDate || from.day, clock: first?.startTime || '' };
  };

  const day = textOf(payload.date);
  const destination = {
    airport: textOf(payload.destination),
    day: textOf(payload.destination_date) || day,
    clock: textOf(payload.destination_time),
  };
  const origin = {
    airport: textOf(payload.origin),
    day,
    clock: textOf(payload.departure_time),
  };
  through(origin, 'outbound', destination);
  const moved = through(chainStart('after_destination', destination), 'after_destination');
  if (hasRoundTrip(payload.service_condition) || textOf(payload.return_date)) {
    const returnDay = textOf(payload.return_date) || destination.day;
    const home = {
      airport: returnArrivalAirport(payload) || origin.airport,
      day: textOf(payload.return_arrival_date) || returnDay,
      clock: textOf(payload.return_arrival_time),
    };
    const start = {
      airport: textOf(payload.return_origin) || moved.airport,
      day: returnDay,
      clock: textOf(payload.return_time),
    };
    through(start, 'return', home);
    through(chainStart('after_return', home), 'after_return');
  }
  return legs;
}

/** Junta el vuelo y sus reportes técnicos en los casilleros del papel. */
export function flightFormat(
  operation: Ticket,
  children: readonly Ticket[],
  passengers: readonly Passenger[] = [],
): FlightFormat {
  const reports = children.filter((child) => child.type_code === 'technical_report');
  const flown = reports.find((report) => report.payload.actual_arrival)?.payload;
  const payload: Payload = {
    ...operation.payload,
    actual_departure: operation.payload.actual_departure || flown?.actual_departure,
    actual_arrival: operation.payload.actual_arrival || flown?.actual_arrival,
    arrival_next_day: operation.payload.arrival_next_day || flown?.arrival_next_day,
  };
  const findings = reports.filter((report) => report.payload.has_finding === true);
  const joined = (key: string) =>
    findings
      .map((report) => textOf(report.payload[key]))
      .filter(Boolean)
      .join(' · ');
  const towLines = textOf(payload.tow_lines)
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const day = textOf(payload.date) || textOf(operation.accounting_date);
  const legs = flightLegs({ ...payload, date: day });
  const minutes = operatedMinutes(payload as FlightClocks);
  const only = legs.length === 1 ? legs[0] : undefined;
  if (only && only.minutes == null) only.minutes = minutes;
  const availability = textOf(payload.aircraft_availability);
  return {
    date: paperDate(day),
    legs,
    flightTime: paperHours(minutes),
    people: operationHeadcount(payload),
    passengerNames: passengers
      .filter((person) => person.traveled !== false)
      .map((person) => person.full_name),
    carriesPeople: carriesPeople(payload.service_type),
    conditions: conditionList(payload.service_condition),
    fbo: yesNo(payload.fbo_processed),
    towCount: textOf(payload.tow_count) || (towLines.length ? String(towLines.length) : ''),
    towLines,
    fuelLiters: confirmedGroundFuel(payload, operation.decisions),
    reported: findings.length > 0 ? true : yesNo(payload.aircraft_reported),
    available: availability ? availability === 'available' : null,
    ataCode: textOf(payload.ata_failure_code) || joined('ata_failure_code'),
    failure: textOf(payload.failure_description) || joined('description'),
    corrective: joined('corrective_action'),
  };
}

export interface ExpenseLine {
  code: string;
  concept: string;
  amount: number;
  currency: string;
  card: boolean;
}

export interface MoneyTotal {
  currency: string;
  amount: number;
}

export interface ExpenseSheet {
  rows: ExpenseLine[];
  /** Lo pagado sin tarjeta. Los bolívares primero; nunca se suman monedas distintas. */
  totals: MoneyTotal[];
  /** Lo pagado con tarjeta de crédito: las columnas «TDC» del papel. */
  cardTotals: MoneyTotal[];
}

function totalsOf(rows: readonly ExpenseLine[]): MoneyTotal[] {
  const cents = new Map<string, number>();
  for (const row of rows) {
    cents.set(row.currency, (cents.get(row.currency) ?? 0) + Math.round(row.amount * 100));
  }
  return [...cents]
    .map(([currency, amount]) => ({ currency, amount: amount / 100 }))
    .sort((a, b) => Number(b.currency === 'VES') - Number(a.currency === 'VES'));
}

/** El medio de pago vive en el ticket del gasto; el resumen del cierre no lo trae. */
export function expenseSheet(
  expenses: readonly ClosingExpenseRow[],
  children: readonly Ticket[],
): ExpenseSheet {
  const byCard = new Set(
    children.filter((child) => child.payload.payment_method === 'card').map((child) => child.id),
  );
  const rows = expenses
    .filter((row) => row.counts)
    .map(({ ticket_id, code, concept, amount, currency }) => ({
      code,
      concept,
      amount,
      currency,
      card: byCard.has(ticket_id),
    }));
  return {
    rows,
    totals: totalsOf(rows.filter((row) => !row.card)),
    cardTotals: totalsOf(rows.filter((row) => row.card)),
  };
}
