import { describe, expect, it } from 'vitest';
import {
  aircraftSpansMs,
  busyDays,
  busyHours,
  describeClashes,
  documentKey,
  documentKeys,
  formatBusyDate,
  occupationMs,
  overlaps,
} from './occupation';

const day = '2026-12-20';

function windowOf(
  start: string,
  end: string,
  extra: { kind?: string; code?: string; name?: string; aircraft?: string } = {},
) {
  return {
    kind: extra.kind ?? 'aircraft',
    code: extra.code ?? 'TK-1',
    aircraft: extra.aircraft ?? 'YV2323',
    name: extra.name ?? null,
    document: null,
    start,
    end,
  };
}

describe('occupation', () => {
  it('treats a missing arrival as one minute and lets a later hour through', () => {
    const early = occupationMs({ date: day, departure_time: '11:15' });
    const later = occupationMs({ date: day, departure_time: '11:45' });
    expect(early).not.toBeNull();
    expect(later).not.toBeNull();
    expect(overlaps(early!, later!)).toBe(false);
    expect(overlaps(early!, early!)).toBe(true);
  });

  it('does not treat an arrival that only touches the next departure as busy', () => {
    const first = occupationMs({
      date: day,
      departure_time: '09:00',
      destination_date: day,
      destination_time: '10:00',
    });
    const next = occupationMs({ date: day, departure_time: '10:00' });
    expect(overlaps(first!, next!)).toBe(false);
    expect(overlaps(first!, occupationMs({ date: day, departure_time: '09:59' })!)).toBe(true);
  });

  it('extends the occupation through a stop after the return', () => {
    const payload = {
      date: day, departure_time: '08:00', destination_date: day, destination_time: '09:00',
      return_date: day, return_time: '11:00', return_arrival_date: day, return_arrival_time: '12:00',
      stops: `SVBC ${day} 13:00 @after_return`,
    };
    expect(occupationMs(payload)?.[1]).toBe(Date.UTC(2026, 11, 20, 13));
    expect(aircraftSpansMs(payload)[0]?.[1]).toBe(Date.UTC(2026, 11, 20, 13));
  });

  it('marks every day the flight touches and only the hours it covers', () => {
    const windows = [
      windowOf(`${day}T22:00:00`, '2026-12-21T01:00:00'),
      windowOf(`${day}T08:00:00`, `${day}T10:00:00`, { code: 'TK-2' }),
    ];
    expect([...busyDays(windows)].sort()).toEqual(['2026-12-20', '2026-12-21']);
    expect([...busyHours(windows, day)].sort((a, b) => a - b)).toEqual([8, 9, 22, 23]);
    expect(busyHours(windows, '2026-12-21')).toEqual(new Set([0]));
  });

  it('prefers the passenger message when the same flight also takes the tail', () => {
    const windows = [
      windowOf(`${day}T09:00:00`, `${day}T10:00:00`),
      windowOf(`${day}T09:00:00`, `${day}T10:00:00`, { kind: 'passenger', name: 'Ana Pérez' }),
    ];
    const clashes = describeClashes(windows, {
      date: day,
      departure_time: '09:30',
      destination_date: day,
      destination_time: '09:40',
    });
    expect(clashes).toHaveLength(1);
    expect(clashes[0]?.kind).toBe('passenger');
    expect(clashes[0]?.name).toBe('Ana Pérez');
  });

  it('writes the occupied day the way the calendar shows it', () => {
    expect(formatBusyDate('2026-12-09', 'es')).toMatch(/9/);
    expect(formatBusyDate('2026-12-09', 'es')).toMatch(/2026/);
    expect(formatBusyDate('2026-12-09', 'es')).not.toContain('2026-12-09');
  });

  it('keeps a document with a digit and drops a short name', () => {
    expect(documentKey('V-12.345.678', null)).toBe('V12345678');
    expect(documentKey('', 'ab 123456')).toBe('AB123456');
    expect(documentKey('Ana', null)).toBeNull();
    expect(
      documentKeys([
        { document: 'V-12' },
        { document: 'V12' },
        { passport_number: 'P123' },
        { document: 'Ana' },
      ]),
    ).toEqual(['V12', 'P123']);
  });
});
