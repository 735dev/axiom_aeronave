import { describe, expect, it } from 'vitest';
import { noticeGrew } from '@/features/notifications/noticeSound';
import { ageGroup, ageOn, hiddenByPassengerMode, listOwnsPeople } from './passengerMode';

describe('modo de personas', () => {
  it('esconde las cantidades cuando la operación usa la lista', () => {
    expect(hiddenByPassengerMode('passengers_adults', { passenger_mode: 'people' })).toBe(true);
    expect(hiddenByPassengerMode('boarding', { passenger_mode: 'people' })).toBe(true);
    expect(hiddenByPassengerMode('origin', { passenger_mode: 'people' })).toBe(false);
    expect(hiddenByPassengerMode('passengers_adults', { passenger_mode: 'counts' })).toBe(false);
    expect(hiddenByPassengerMode('passengers_adults', {})).toBe(false);
    expect(hiddenByPassengerMode('passengers_adults', {}, 1)).toBe(true);
    expect(hiddenByPassengerMode('passengers_adults', { passenger_mode: 'counts' }, 1)).toBe(false);
    expect(listOwnsPeople(undefined, 1)).toBe(true);
    expect(listOwnsPeople('counts', 1)).toBe(false);
  });

  it('clasifica con la fecha del vuelo', () => {
    expect(ageOn('2008-12-12', '2026-12-11')).toBe(17);
    expect(ageOn('2008-12-11', '2026-12-11')).toBe(18);
    expect(ageGroup('2010-01-01', '2026-12-11')).toBe('minor');
    expect(ageGroup('1990-05-01', '2026-12-11')).toBe('adult');
    expect(ageGroup('1966-12-11', '2026-12-11')).toBe('senior');
  });

  it('suena solo cuando llegan avisos nuevos', () => {
    expect(noticeGrew(null, 3)).toBe(false);
    expect(noticeGrew(1, 1)).toBe(false);
    expect(noticeGrew(1, 2)).toBe(true);
  });
});
