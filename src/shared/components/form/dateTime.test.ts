import { describe, expect, it } from 'vitest';
import {
  caracasNowParts,
  formatIsoDate,
  matchingYears,
  monthGrid,
  parseIsoDate,
  parseTime,
  parseYear,
  snapMinuteDown,
  yearPage,
} from './dateTime';

describe('dateTime', () => {
  it('builds November 2026 from the Monday of the previous week', () => {
    const cells = monthGrid(2026, 10);
    const lead = cells[0];
    const firstOfMonth = cells[6];
    expect(lead && formatIsoDate(lead.date)).toBe('2026-10-26');
    expect(lead?.inMonth).toBe(false);
    expect(firstOfMonth && formatIsoDate(firstOfMonth.date)).toBe('2026-11-01');
    expect(firstOfMonth?.inMonth).toBe(true);
    expect(cells).toHaveLength(42);
  });

  it('rejects a day that does not exist', () => {
    expect(parseIsoDate('2026-02-31')).toBeNull();
    expect(parseIsoDate('1987')).toBeNull();
  });

  it('pages years so 1987 sits in 1980–1991', () => {
    const page = yearPage(1987);
    expect(page[0]).toBe(1980);
    expect(page[11]).toBe(1991);
    expect(page).toContain(1987);
  });

  it('clips the year page so a birth date cannot land in 2046–3035', () => {
    const birth = yearPage(2026, 1900, 2026);
    expect(birth[0]).toBe(2020);
    expect(birth[birth.length - 1]).toBe(2026);
    expect(birth).not.toContain(2046);
    const schedule = yearPage(2026, 1900, 2046);
    expect(schedule).toContain(2020);
    expect(schedule).not.toContain(2046);
    expect(yearPage(1987, 1900, 2026)).toEqual([
      1980, 1981, 1982, 1983, 1984, 1985, 1986, 1987, 1988, 1989, 1990, 1991,
    ]);
  });

  it('filters years by the digits typed, newest first', () => {
    expect(matchingYears(1900, 2026, '1987')).toEqual([1987]);
    expect(matchingYears(1900, 2026, '198')).toEqual([
      1989, 1988, 1987, 1986, 1985, 1984, 1983, 1982, 1981, 1980,
    ]);
    expect(matchingYears(1900, 2026, '')[0]).toBe(2026);
    expect(matchingYears(1900, 2026, '18')).toEqual([]);
  });

  it('reads a four-digit year and a clock time', () => {
    expect(parseYear('1987')).toBe(1987);
    expect(parseYear('87')).toBeNull();
    expect(parseTime('08:05:00')).toEqual({ hour: 8, minute: 5 });
    expect(parseTime('24:00')).toBeNull();
  });

  it('snaps minutes down to the step used in crew clocks', () => {
    expect(snapMinuteDown(7, 5)).toBe(5);
    expect(snapMinuteDown(0, 5)).toBe(0);
    expect(snapMinuteDown(59, 5)).toBe(55);
  });

  it('reads Caracas civil day and clock parts', () => {
    const parts = caracasNowParts(new Date('2026-12-16T03:30:00Z'));
    expect(parts.day).toBe('2026-12-15');
    expect(parts.hour).toBe(23);
    expect(parts.minute).toBe(30);
  });
});
