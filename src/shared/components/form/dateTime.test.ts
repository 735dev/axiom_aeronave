import { describe, expect, it } from 'vitest';
import { formatIsoDate, monthGrid, parseIsoDate, parseTime, parseYear, yearPage } from './dateTime';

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

  it('reads a four-digit year and a clock time', () => {
    expect(parseYear('1987')).toBe(1987);
    expect(parseYear('87')).toBeNull();
    expect(parseTime('08:05:00')).toEqual({ hour: 8, minute: 5 });
    expect(parseTime('24:00')).toBeNull();
  });
});
