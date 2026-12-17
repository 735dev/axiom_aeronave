import { describe, expect, it } from 'vitest';
import { acttFromMinutes, operatedMinutes } from './actt';

describe('ACTT', () => {
  it('turns 120 minutes into 2.0', () => {
    const minutes = operatedMinutes({ actual_departure: '08:00', actual_arrival: '10:00' });
    expect(minutes).toBe(120);
    expect(acttFromMinutes(120)).toBe('2.0');
  });

  it('keeps one tenth for every six minutes', () => {
    expect(acttFromMinutes(6)).toBe('0.1');
    expect(acttFromMinutes(90)).toBe('1.5');
    expect(acttFromMinutes(3)).toBe('0.1');
    expect(acttFromMinutes(2)).toBe('0.0');
    expect(acttFromMinutes(190)).toBe('3.2');
  });

  it('counts a block that lands the next day', () => {
    expect(
      operatedMinutes({
        actual_departure: '22:00',
        actual_arrival: '01:10',
        arrival_next_day: true,
      }),
    ).toBe(190);
    expect(operatedMinutes({ actual_departure: '22:00', actual_arrival: '01:10' })).toBeNull();
  });
});
