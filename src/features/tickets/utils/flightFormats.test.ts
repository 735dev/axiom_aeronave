import { describe, expect, it } from 'vitest';
import type { ClosingExpenseRow, Ticket } from '../types/ticket.types';
import { expenseSheet, flightFormat, flightLegs, paperDate, paperHours } from './flightFormats';
import { formatStops } from './operationRules';

const ROUND_TRIP = {
  aircraft: 'YV3143',
  service_type: ['passengers'],
  service_condition: ['round_trip'],
  date: '2026-12-02',
  departure_time: '08:00',
  origin: 'SVPM',
  destination: 'SVJC',
  destination_date: '2026-12-02',
  destination_time: '09:24',
  return_date: '2026-12-02',
  return_time: '15:00',
  return_arrival_date: '2026-12-02',
  return_arrival_time: '16:24',
};

function ticket(payload: Record<string, unknown>, extra: Partial<Ticket> = {}): Ticket {
  return { type_code: 'operation', payload, decisions: [], ...extra } as Ticket;
}

function expense(code: string, amount: number, currency: string, counts = true): ClosingExpenseRow {
  return { ticket_id: code, code, concept: code, amount, currency, counts } as ClosingExpenseRow;
}

describe('flightLegs', () => {
  it('escribe la ida y la vuelta como el reporte de egresos del cliente', () => {
    const legs = flightLegs(ROUND_TRIP);
    expect(legs.map((leg) => [leg.from, leg.to, paperHours(leg.minutes)])).toEqual([
      ['SVPM', 'SVJC', '1,4'],
      ['SVJC', 'SVPM', '1,4'],
    ]);
  });

  it('separa las escalas y no inventa el tiempo de un tramo sin horas', () => {
    const legs = flightLegs({
      ...ROUND_TRIP,
      service_condition: ['drop_off', 'stopover'],
      return_date: '',
      return_time: '',
      return_arrival_date: '',
      return_arrival_time: '',
      stops: formatStops([{ airport: 'SVBC', date: '2026-12-02', time: '08:30' }]),
    });
    expect(legs.map((leg) => [leg.from, leg.to, leg.minutes])).toEqual([
      ['SVPM', 'SVBC', 30],
      ['SVBC', 'SVJC', null],
    ]);
  });
});

describe('flightFormat', () => {
  it('deja en blanco lo que nadie registró', () => {
    const data = flightFormat(ticket({ date: '2026-12-02' }), []);
    expect(data).toMatchObject({ fbo: null, reported: null, available: null, fuelLiters: null });
    expect([data.flightTime, data.towCount, data.failure]).toEqual(['', '', '']);
  });

  it('usa la fecha del expediente y el tiempo volado cuando la ruta no los trae', () => {
    const data = flightFormat(
      ticket(
        { origin: 'SVMI', destination: 'PZO', actual_departure: '08:00', actual_arrival: '09:30' },
        { accounting_date: '2026-12-28' },
      ),
      [],
    );
    expect([data.date, data.flightTime]).toEqual(['28/12/2026', '1,5']);
    expect(data.legs).toEqual([{ date: '2026-12-28', from: 'SVMI', to: 'PZO', minutes: 90 }]);
  });

  it('toma la falla y la medida del reporte técnico', () => {
    const report = ticket(
      {
        has_finding: true,
        ata_failure_code: '32-40',
        description: 'Freno',
        corrective_action: 'Cambio',
      },
      { type_code: 'technical_report' },
    );
    const data = flightFormat(ticket({ ...ROUND_TRIP, aircraft_availability: 'unavailable' }), [
      report,
    ]);
    expect(data).toMatchObject({
      reported: true,
      available: false,
      ataCode: '32-40',
      failure: 'Freno',
      corrective: 'Cambio',
    });
  });

  it('solo lista a quienes viajaron y cuenta los remolques escritos', () => {
    const data = flightFormat(
      ticket({ ...ROUND_TRIP, tow_lines: '02/12, César, hangar\n\n02/12, César, plataforma' }),
      [],
      [
        { id: '1', full_name: 'Gloria', document: '1', traveled: true },
        { id: '2', full_name: 'Sulay', document: '2', traveled: false },
      ],
    );
    expect(data.passengerNames).toEqual(['Gloria']);
    expect(data.towCount).toBe('2');
  });
});

describe('expenseSheet', () => {
  it('no suma monedas distintas ni gastos rechazados', () => {
    const sheet = expenseSheet(
      [
        expense('hotel', 60585.2, 'VES'),
        expense('combustible', 800, 'USD'),
        expense('dosa', 39600.78, 'VES'),
        expense('rechazado', 999, 'VES', false),
      ],
      [],
    );
    expect(sheet.rows).toHaveLength(3);
    expect(sheet.totals).toEqual([
      { currency: 'VES', amount: 100185.98 },
      { currency: 'USD', amount: 800 },
    ]);
  });
});

it('separa lo pagado con tarjeta de crédito', () => {
  const paid = ticket({ payment_method: 'card' }, { id: 'hotel', type_code: 'expense' });
  const cash = ticket({ payment_method: 'cash' }, { id: 'dosa', type_code: 'expense' });
  const sheet = expenseSheet(
    [expense('hotel', 120, 'USD'), expense('dosa', 500, 'VES')],
    [paid, cash],
  );
  expect(sheet.rows.map((row) => row.card)).toEqual([true, false]);
  expect(sheet.totals).toEqual([{ currency: 'VES', amount: 500 }]);
  expect(sheet.cardTotals).toEqual([{ currency: 'USD', amount: 120 }]);
});

it('escribe la fecha como en el papel', () => {
  expect(paperDate('2026-12-02')).toBe('02/12/2026');
  expect(paperDate('')).toBe('');
});
