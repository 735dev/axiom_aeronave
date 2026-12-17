/** Six minutes are 0.1 ACTT. 120 minutes divided by 6, times 0.1, is 2.0. */

export interface FlightClocks {
  actual_departure?: unknown;
  actual_arrival?: unknown;
  arrival_next_day?: unknown;
}

function clockMinutes(value: unknown): number | null {
  if (typeof value !== 'string' || value.length !== 5 || value[2] !== ':') return null;
  const hours = Number(value.slice(0, 2));
  const minutes = Number(value.slice(3));
  if (!Number.isInteger(hours) || !Number.isInteger(minutes) || hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function operatedMinutes(payload: FlightClocks): number | null {
  const start = clockMinutes(payload.actual_departure);
  const end = clockMinutes(payload.actual_arrival);
  if (start == null || end == null || start === end) return null;
  if (end < start) {
    if (!payload.arrival_next_day) return null;
    return end + 24 * 60 - start;
  }
  return end - start;
}

export function acttFromMinutes(minutes: number): string {
  const tenths = Math.round(minutes / 6);
  return (tenths / 10).toFixed(1);
}
