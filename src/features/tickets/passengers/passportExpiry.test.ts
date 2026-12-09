import { describe, expect, it } from 'vitest';
import { firstPassportTripIssue, passportExpiresBeforeTrip, tripDay } from './passportExpiry';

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

  it('una venezolana con cédula no necesita el pasaporte', () => {
    const found = firstPassportTripIssue(
      [
        {
          full_name: 'Luisa Morales',
          nationality: 'Venezuela',
          is_foreign: false,
          passport_expires_on: '2026-12-03',
        },
      ],
      ['2026-12-11'],
      false,
      '2026-12-09',
    );
    expect(found).toBeNull();
  });

  it('avisa antes de crear cuando el extranjero no cubre el viaje', () => {
    const missing = firstPassportTripIssue(
      [{ full_name: 'Ana', nationality: 'Colombia', is_foreign: true, passport_expires_on: '' }],
      ['2026-12-11'],
      false,
      '2026-12-09',
    );
    expect(missing?.kind).toBe('missing');
    expect(missing?.trip).toBe('11/12/2026');

    const found = firstPassportTripIssue(
      [
        { full_name: 'Ana', nationality: 'Venezuela', passport_expires_on: '2026-08-20' },
        { full_name: 'Luis', nationality: 'Colombia', is_foreign: true, passport_expires_on: '2026-08-18' },
      ],
      ['2026-08-19', '2026-08-20'],
      false,
      '2026-12-09',
    );
    expect(found?.person.full_name).toBe('Luis');
    expect(found?.kind).toBe('before');
    expect(found?.expires).toBe('18/08/2026');
    expect(found?.trip).toBe('20/08/2026');
  });

  it('en un vuelo internacional el pasaporte también tiene que cubrir a la venezolana', () => {
    const found = firstPassportTripIssue(
      [
        {
          full_name: 'Luisa Morales',
          nationality: 'Venezuela',
          is_foreign: false,
          passport_expires_on: '2026-12-03',
        },
      ],
      ['2026-12-11'],
      true,
      '2026-12-09',
    );
    expect(found?.kind).toBe('before');
  });
});
