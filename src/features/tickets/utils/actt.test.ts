import { describe, expect, it } from 'vitest';
import { acttFromMinutes, confirmationFromRoute, operatedMinutes, routeWithLegacyActualClocks } from './actt';

describe('ACTT', () => {
  it('turns 120 minutes into 2.0 from the route clocks', () => {
    const minutes = operatedMinutes({ departure_time: '08:00', destination_time: '10:00' });
    expect(minutes).toBe(120);
    expect(acttFromMinutes(120)).toBe('2.0');
  });

  it('falls back to legacy actual clocks', () => {
    expect(operatedMinutes({ actual_departure: '08:00', actual_arrival: '10:00' })).toBe(120);
  });

  it('prefers confirmed actual clocks over the planned route', () => {
    expect(
      operatedMinutes({
        departure_time: '09:00',
        destination_time: '10:00',
        actual_departure: '08:00',
        actual_arrival: '11:00',
      }),
    ).toBe(180);
  });

  it('adds outbound and return flight times without the wait at the destination', () => {
    const route = {
      service_condition: ['round_trip'],
      date: '2026-12-22',
      departure_time: '09:00',
      destination_date: '2026-12-22',
      destination_time: '09:30',
      return_date: '2026-12-22',
      return_time: '13:00',
      return_arrival_date: '2026-12-22',
      return_arrival_time: '13:30',
    };
    expect(operatedMinutes(route)).toBe(60);
    expect(acttFromMinutes(60)).toBe('1.0');
    expect(
      operatedMinutes({ ...route, return_date: '2026-12-25', return_arrival_date: '2026-12-25' }),
    ).toBe(60);
    expect(operatedMinutes({ ...route, actual_departure: '08:55', actual_arrival: '13:35' })).toBe(
      70,
    );
    expect(operatedMinutes({ ...route, return_time: '' })).toBeNull();
  });

  it('sums a round trip when a leg crosses midnight', () => {
    expect(
      operatedMinutes({
        date: '2026-12-22',
        departure_time: '23:30',
        destination_date: '2026-12-23',
        destination_time: '00:30',
        return_date: '2026-12-24',
        return_time: '23:45',
        return_arrival_date: '2026-12-25',
        return_arrival_time: '00:15',
      }),
    ).toBe(90);
  });

  it('suma Maiquetía a Anaco y Anaco a Los Roques, sin la espera en Anaco', () => {
    const route = { date: '2026-12-21', departure_time: '09:00', destination_time: '11:00',
      stops: 'SVAN 2026-12-21 09:30 @departureDate=2026-12-21 @departureTime=10:30' };
    expect(operatedMinutes(route)).toBe(60);
    expect(operatedMinutes({ ...route, stops: 'SVAN 09:30' })).toBeNull();
  });

  it('incorpora el vuelo adicional después de la vuelta', () => {
    expect(operatedMinutes({ date: '2026-12-21', departure_time: '09:00', destination_time: '09:30',
      return_time: '13:00', return_arrival_time: '13:30',
      stops: 'SVBC 15:00 @after_return @startTime=14:30' })).toBe(90);
  });

  it('confirma cada fecha y hora del vuelo y obtiene el cambio de día de la ruta', () => {
    const route = {
      date: '2026-12-21', departure_time: '23:00', destination_date: '2026-12-22', destination_time: '00:00',
      service_condition: ['round_trip'], return_date: '2026-12-22', return_time: '22:00',
      return_arrival_date: '2026-12-22', return_arrival_time: '23:00',
    };
    expect(confirmationFromRoute(route)).toEqual({ actual_departure: '23:00', actual_arrival: '23:00', arrival_next_day: true });
    expect(operatedMinutes(route)).toBe(120);
    expect(confirmationFromRoute({ ...route, return_arrival_date: '' })).toBeNull();
    expect(confirmationFromRoute({ ...route, stops: 'SVAN 2026-12-21 23:30' })).toBeNull();
  });

  it('conserva las horas reales previamente registradas junto con las fechas de ruta', () => {
    const legacy = { date: '2026-12-21', departure_time: '20:00', destination_date: '2026-12-21', destination_time: '21:00',
      actual_departure: '23:00', actual_arrival: '01:00', arrival_next_day: true };
    expect(routeWithLegacyActualClocks(legacy)).toMatchObject({ departure_time: '23:00', destination_date: '2026-12-22', destination_time: '01:00' });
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
        date: '2026-12-20',
        departure_time: '22:00',
        destination_date: '2026-12-21',
        destination_time: '01:10',
      }),
    ).toBe(190);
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
