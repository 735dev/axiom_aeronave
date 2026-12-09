import { describe, expect, it } from 'vitest';
import { firstExpiredPassport, passportExpiresBeforeTrip, tripDay } from './passportExpiry';

describe('vencimiento del pasaporte', () => {
  it('toma el último día del viaje', () => {
    expect(tripDay(['2026-08-19', '2026-08-20', ''])).toBe('2026-08-20');
    expect(tripDay([undefined, 'no'])).toBeNull();
  });

  it('el pasaporte tiene que seguir vigente ese día', () => {
    expect(passportExpiresBeforeTrip('2026-08-18', '2026-08-19', '2026-12-09')).toBe(true);
    expect(passportExpiresBeforeTrip('2026-08-19', '2026-08-19', '2026-12-09')).toBe(false);
    expect(passportExpiresBeforeTrip('2026-12-01', null, '2026-12-09')).toBe(true);
    expect(passportExpiresBeforeTrip('', '2026-08-19', '2026-12-09')).toBe(false);
  });

  it('nombra a la primera persona con el pasaporte vencido', () => {
    const found = firstExpiredPassport(
      [
        { full_name: 'Ana', passport_expires_on: '2026-08-20' },
        { full_name: 'Luis', passport_expires_on: '2026-08-18' },
      ],
      ['2026-08-19', '2026-08-20'],
      '2026-12-09',
    );
    expect(found?.person.full_name).toBe('Luis');
    expect(found?.expires).toBe('18/08/2026');
    expect(found?.trip).toBe('20/08/2026');
  });
});
