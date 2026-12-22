import { describe, expect, it } from 'vitest';
import {
  aircraftSpansMs,
  busyDays,
  busyHours,
  busyMinutes,
  freeDayCodes,
  describeClashes,
  documentKey,
  documentKeys,
  formatBusyDate,
  formatBusyRange,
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

  it('blocks only occupied minutes, including a partial final hour', () => {
    const windows = [windowOf(`${day}T09:00:00`, `${day}T16:30:00`)];
    const minutes = busyMinutes(windows, day);
    expect(minutes.size).toBe(450);
    expect(minutes.has(8 * 60 + 59)).toBe(false);
    expect(minutes.has(9 * 60)).toBe(true);
    expect(minutes.has(16 * 60 + 29)).toBe(true);
    expect(minutes.has(16 * 60 + 30)).toBe(false);
    expect(busyMinutes(windows, day, true).has(9 * 60)).toBe(false);
    expect(busyMinutes(windows, day, true).has(9 * 60 + 1)).toBe(true);
    expect(freeDayCodes(windows, day, { date: day })).toEqual([]);
  });

  it('blocks occupied minutes on each day of a midnight-spanning reservation', () => {
    const windows = [windowOf(`${day}T23:45:00`, '2026-12-21T00:15:00')];
    expect(busyMinutes(windows, day).size).toBe(15);
    expect(busyMinutes(windows, '2026-12-21').size).toBe(15);
    expect(busyMinutes(windows, '2026-12-21').has(15)).toBe(false);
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

  it('reports the full reserved range and allows a flight after its end on the same day', () => {
    const windows = [windowOf(`${day}T09:00:00`, `${day}T16:30:00`)];
    const conflict = describeClashes(windows, { date: day, departure_time: '14:38' })[0]!;
    expect(formatBusyRange(conflict, 'es')).toContain('09:00 – 16:30');
    expect(describeClashes(windows, { date: day, departure_time: '16:30' })).toEqual([]);
    expect(describeClashes(windows, { date: day, departure_time: '08:00', destination_date: day, destination_time: '09:00' })).toEqual([]);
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
