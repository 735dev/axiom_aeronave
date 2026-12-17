import { describe, expect, it } from 'vitest';
import { noticeGrew } from '@/features/notifications/noticeSound';
import {
  ageGroup,
  ageOn,
  rosterAgeCounts,
  asksWhereTheyBoard,
  asksWhoReturns,
  ridesOutbound,
  ridesReturn,
  setRide,
  assignPersonAt,
  hiddenByPassengerMode,
  listOwnsPeople,
  normalizePassengerRoute,
  personVisits,
  pickupChoices,
  retargetStopSlots,
  routePoints,
  showsItinerary,
} from './passengerMode';

describe('modo de personas', () => {
  it('esconde las cantidades cuando la operación usa la lista', () => {
    expect(hiddenByPassengerMode('passengers_adults', { passenger_mode: 'people' })).toBe(true);
    expect(hiddenByPassengerMode('passengers_minors', {})).toBe(true);
    expect(hiddenByPassengerMode('passengers_seniors', {})).toBe(true);
    expect(hiddenByPassengerMode('passenger_mode', {})).toBe(true);
    expect(hiddenByPassengerMode('boarding', { passenger_mode: 'people' })).toBe(true);
    expect(hiddenByPassengerMode('origin', { passenger_mode: 'people' })).toBe(false);
    expect(listOwnsPeople(undefined, 1)).toBe(true);
    expect(listOwnsPeople('counts', 1)).toBe(true);
    expect(listOwnsPeople('counts', 0)).toBe(false);
  });

  it('pregunta el aeropuerto solo cuando la escala tiene dónde subir', () => {
    const plain = { service_condition: ['drop_off'], origin: 'SVMP', destination: 'SVMI' };
    const scale = {
      service_condition: ['round_trip', 'stopover'],
      origin: 'SVMP',
      destination: 'SVMI',
      stops: 'SVBC 2026-12-20 09:00',
    };
    expect(asksWhereTheyBoard(plain)).toBe(false);
    expect(asksWhoReturns(plain)).toBe(false);
    expect(asksWhereTheyBoard(scale)).toBe(true);
    expect(asksWhoReturns(scale)).toBe(true);
    expect(pickupChoices(scale).map((item) => item.value)).toEqual(['SVMP', 'SVBC']);
    expect(normalizePassengerRoute({ leg: 'back', boards_at: 'SVMP' }, scale)).toMatchObject({
      leg: 'back',
      boards_at: undefined,
    });
    expect(normalizePassengerRoute({ boards_at: '' }, scale)).toMatchObject({
      leg: 'both',
      boards_at: 'SVMP',
    });
    expect(normalizePassengerRoute({ boards_at: 'SVMI' }, scale)).toMatchObject({
      boards_at: 'SVMP',
    });
    const pending = {
      service_condition: ['stopover'],
      origin: '',
      destination: '',
      stops: '',
    };
    expect(showsItinerary(pending, [{ airport: '', date: '', time: '' }])).toBe(true);
    expect(routePoints(pending, [{ airport: '', date: '', time: '' }]).map((point) => point.id)).toEqual([
      'origin',
      'stop:0',
      'destination',
    ]);
    expect(
      normalizePassengerRoute({ boards_slot: 'stop:0', alights_slot: 'destination' }, scale),
    ).toMatchObject({ boards_at: 'SVBC', alights_at: undefined });
    const points = routePoints(scale);
    const carmen = { id: 'carmen', full_name: 'Carmen', boards_at: undefined };
    expect(personVisits(carmen, points, 'origin')).toBe(true);
    expect(personVisits(carmen, points, 'stop:0')).toBe(false);
    expect(personVisits(carmen, points, 'destination')).toBe(true);
    const drops = assignPersonAt(carmen, points, 'stop:0', true);
    expect(drops).toMatchObject({
      boards_slot: 'origin',
      alights_slot: 'stop:0',
      boards_at: 'SVMP',
      alights_at: 'SVBC',
    });
    expect(personVisits(drops, points, 'destination')).toBe(false);
    const joins = assignPersonAt(carmen, points, 'origin', false);
    expect(joins).toMatchObject({
      boards_slot: 'stop:0',
      alights_slot: 'destination',
      boards_at: 'SVBC',
      alights_at: undefined,
    });
    const first = { airport: 'SVBC', date: '', time: '' };
    const second = { airport: 'SVAN', date: '', time: '' };
    const moved = retargetStopSlots(
      [{ boards_slot: 'stop:1', alights_slot: 'destination', boards_at: 'SVAN' }],
      [first, second],
      [second],
      [second],
      'SVMP',
      'SVMI',
    );
    expect(moved[0]).toMatchObject({ boards_slot: 'stop:0', alights_slot: 'destination', boards_at: 'SVAN' });
  });

  it('en ida y vuelta la persona puede ir solo en la vuelta', () => {
    const carmen = { leg: 'both' as const };
    expect(ridesOutbound(carmen)).toBe(true);
    expect(ridesReturn(carmen)).toBe(true);
    const back = setRide(carmen, 'out', false);
    expect(back.leg).toBe('back');
    expect(ridesOutbound(back)).toBe(false);
    expect(ridesReturn(back)).toBe(true);
    expect(setRide(back, 'back', false)).toBe(back);
    expect(setRide(back, 'out', true).leg).toBe('both');
    expect(personVisits({ ...carmen, leg: 'back' }, routePoints({ origin: 'SVMP', destination: 'SVMI' }), 'origin')).toBe(
      false,
    );
  });

  it('clasifica con la fecha del vuelo', () => {
    expect(ageOn('2008-12-12', '2026-12-11')).toBe(17);
    expect(ageOn('2008-12-11', '2026-12-11')).toBe(18);
    expect(ageGroup('2010-01-01', '2026-12-11')).toBe('minor');
    expect(ageGroup('1990-05-01', '2026-12-11')).toBe('adult');
    expect(ageGroup('1966-12-11', '2026-12-11')).toBe('senior');
  });

  it('suma el total y separa adulto, menor y tercera edad', () => {
    expect(
      rosterAgeCounts(['2010-01-01', '1990-05-01', '1960-01-01', '', undefined], '2026-12-11'),
    ).toEqual({ total: 5, adults: 1, minors: 1, seniors: 1, unknown: 2 });
  });

  it('suena solo cuando llegan avisos nuevos', () => {
    expect(noticeGrew(null, 3)).toBe(false);
    expect(noticeGrew(1, 1)).toBe(false);
    expect(noticeGrew(1, 2)).toBe(true);
  });
});
