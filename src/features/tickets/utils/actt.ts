/** Six minutes are 0.1 ACTT. 120 minutes divided by 6, times 0.1, is 2.0.
 * Actual clocks take precedence after confirmation. The route clocks provide the estimate.
 */

import { parseStops, stopPosition, type StopRow } from './operationRules';

export interface FlightClocks {
  date?: unknown;
  departure_time?: unknown;
  destination_date?: unknown;
  destination_time?: unknown;
  service_condition?: unknown;
  return_date?: unknown;
  return_time?: unknown;
  return_arrival_date?: unknown;
  return_arrival_time?: unknown;
  actual_departure?: unknown;
  actual_arrival?: unknown;
  arrival_next_day?: unknown;
  stops?: unknown;
}

function clockMinutes(value: unknown): number | null {
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)) return null;
  const hours = Number(value.slice(0, 2));
  const minutes = Number(value.slice(3));
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours > 23 || minutes > 59)
    return null;
  return hours * 60 + minutes;
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function departureClock(payload: FlightClocks): number | null {
  return clockMinutes(payload.actual_departure) ?? clockMinutes(payload.departure_time);
}

function blockMinutes(
  start: number | null,
  end: number | null,
  departureDay: string,
  arrivalDay: string,
  nextDay = false,
): number | null {
  if (start == null || end == null) return null;
  const days =
    departureDay && arrivalDay
      ? (Date.parse(arrivalDay) - Date.parse(departureDay)) / 86_400_000
      : 0;
  if (!Number.isFinite(days) || days < 0) return null;
  let minutes = days * 24 * 60 + end - start;
  if (days === 0 && minutes < 0 && nextDay) minutes += 24 * 60;
  return minutes > 0 ? minutes : null;
}

type FlightPoint = { day: string; clock: number | null };

/** Each takeoff/landing pair counts. A missing stop clock leaves the total unconfirmed. */
function flyThrough(
  start: FlightPoint,
  stops: StopRow[],
  end: FlightPoint | null,
  finalActual: number | null = null,
  nextDay = false,
): number | null {
  let previous = start;
  let total = 0;
  for (const [index, stop] of stops.entries()) {
    const finalStop = !end && index === stops.length - 1;
    const arrivalDay = stop.date || previous.day;
    const minutes = blockMinutes(
      previous.clock,
      finalStop && finalActual != null ? finalActual : clockMinutes(stop.time),
      previous.day,
      arrivalDay,
      finalStop && nextDay,
    );
    if (minutes == null) return null;
    total += minutes;
    if (finalStop) return total;
    previous = { day: stop.departureDate || arrivalDay, clock: clockMinutes(stop.departureTime) };
  }
  if (!end) return total;
  const minutes = blockMinutes(
    previous.clock,
    end.clock,
    previous.day,
    end.day || previous.day,
    nextDay,
  );
  return minutes == null ? null : total + minutes;
}

export function operatedMinutes(payload: FlightClocks): number | null {
  const actualArrival = clockMinutes(payload.actual_arrival);
  const outboundDay = textOf(payload.date);
  const destinationDay = textOf(payload.destination_date) || outboundDay;
  const returnDay = textOf(payload.return_date) || outboundDay;
  const returnArrivalDay = textOf(payload.return_arrival_date) || returnDay;
  const condition = payload.service_condition;
  const roundTrip =
    (Array.isArray(condition) ? condition.includes('round_trip') : condition === 'round_trip') ||
    Boolean(
      textOf(payload.return_date) ||
      textOf(payload.return_time) ||
      textOf(payload.return_arrival_date) ||
      textOf(payload.return_arrival_time),
    );
  const nextDay = Boolean(payload.arrival_next_day);
  const stops = parseStops(payload.stops);
  const outbound = stops.filter((row) => stopPosition(row) === 'outbound');
  const reposition = stops.filter((row) => stopPosition(row) === 'after_destination');
  const inbound = stops.filter((row) => stopPosition(row) === 'return');
  const continuation = stops.filter((row) => stopPosition(row) === 'after_return');
  const destinationIsFinal = !roundTrip && !reposition.length;
  const returnIsFinal = roundTrip && !continuation.length;
  const blocks = [
    flyThrough(
      { day: outboundDay, clock: departureClock(payload) },
      outbound,
      {
        day: destinationDay,
        clock: destinationIsFinal
          ? (actualArrival ?? clockMinutes(payload.destination_time))
          : clockMinutes(payload.destination_time),
      },
      null,
      destinationIsFinal && nextDay,
    ),
  ];
  if (reposition.length) {
    const first = reposition[0]!;
    blocks.push(
      flyThrough(
        { day: first.startDate || destinationDay, clock: clockMinutes(first.startTime) },
        reposition,
        null,
        !roundTrip ? actualArrival : null,
        !roundTrip && nextDay,
      ),
    );
  }
  if (roundTrip) {
    blocks.push(
      flyThrough(
        { day: returnDay, clock: clockMinutes(payload.return_time) },
        inbound,
        {
          day: returnArrivalDay,
          clock: returnIsFinal
            ? (actualArrival ?? clockMinutes(payload.return_arrival_time))
            : clockMinutes(payload.return_arrival_time),
        },
        null,
        returnIsFinal && nextDay,
      ),
    );
  }
  if (continuation.length) {
    const first = continuation[0]!;
    blocks.push(
      flyThrough(
        { day: first.startDate || returnArrivalDay, clock: clockMinutes(first.startTime) },
        continuation,
        null,
        actualArrival,
        nextDay,
      ),
    );
  }
  return blocks.reduce<number | null>(
    (total, minutes) => (total == null || minutes == null ? null : total + minutes),
    0,
  );
}

export function acttFromMinutes(minutes: number): string {
  const tenths = Math.round(minutes / 6);
  return (tenths / 10).toFixed(1);
}
