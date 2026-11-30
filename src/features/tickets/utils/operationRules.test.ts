import { describe, expect, it } from 'vitest';
import { leadingMeasure, parseAircraftSheet, serializeAircraftSheet } from '@/features/catalogs/utils/aircraftSheet';
import {
  aircraftConditionLabel,
  airportOptionLabel,
  filterAircraftByRegime,
  orderAirportsByReach,
  isWhenFieldVisible,
  formatStops,
  parseStops,
  resolveOperationScope,
  whenGateKey,
} from './operationRules';

const AIRPORTS = [
  { value: 'CCS', extra: 'domestic' },
  { value: 'PZO', extra: 'domestic' },
  { value: 'MDPC', extra: 'international' },
  { value: 'CCSX', extra: 'domestic' },
];

const SHEETS = [
  { value: 'YV2323', extra: '{"regime":"rav_91","status":"operational"}' },
  { value: 'YV2528', extra: '{"regime":"rav_135","status":"maintenance"}' },
  { value: 'YV2822', extra: '{"regime":"","status":""}' },
  { value: 'YV9999', extra: 'no-json' },
];

const TAILS = ['YV2323', 'YV2528', 'YV2822', 'YV9999', 'YV0000'].map((value) => ({ value }));

describe('when:', () => {
  it('no trata when: como filtro de catálogo', () => {
    expect(whenGateKey('when:clearance')).toBe('clearance');
    expect(whenGateKey('aircraft_brand')).toBeNull();
    expect(whenGateKey('when:')).toBeNull();
  });

  it('oculta el campo hasta que el checkbox hermano es verdadero', () => {
    expect(isWhenFieldVisible('when:clearance', { clearance: false })).toBe(false);
    expect(isWhenFieldVisible('when:clearance', { clearance: true })).toBe(true);
    expect(isWhenFieldVisible('aircraft_brand', {})).toBe(true);
  });
});

describe('filterAircraftByRegime', () => {
  it('sin régimen muestra todas las matrículas', () => {
    expect(filterAircraftByRegime(TAILS, '', SHEETS)).toEqual(TAILS);
    expect(filterAircraftByRegime(TAILS, undefined, SHEETS)).toEqual(TAILS);
  });

  it('deja el régimen pedido, la ficha vacía, la ilegible y la que no existe', () => {
    expect(filterAircraftByRegime(TAILS, 'rav_135', SHEETS).map((item) => item.value)).toEqual([
      'YV2528',
      'YV2822',
      'YV9999',
      'YV0000',
    ]);
  });
});

describe('resolveOperationScope', () => {
  it('no pisa el alcance si todavía no hay aeropuerto', () => {
    expect(resolveOperationScope({ stops: 'nota suelta', airports: AIRPORTS })).toBeNull();
    expect(resolveOperationScope({ origin: '', destination: '', airports: AIRPORTS })).toBeNull();
  });

  it('marca internacional si algún aeropuerto elegido o una escala lo es', () => {
    expect(resolveOperationScope({ origin: 'CCS', destination: 'PZO', airports: AIRPORTS })).toBe('domestic');
    expect(resolveOperationScope({ alternate: 'MDPC', airports: AIRPORTS })).toBe('international');
    expect(
      resolveOperationScope({
        origin: 'CCS',
        stops: 'nota\nMDPC pernocta',
        airports: AIRPORTS,
      }),
    ).toBe('international');
  });

  it('solo cuenta el aeropuerto con el que empieza la línea', () => {
    expect(resolveOperationScope({ stops: 'escala MDPC', airports: AIRPORTS })).toBeNull();
    expect(resolveOperationScope({ stops: 'CCSX salida', airports: AIRPORTS })).toBe('domestic');
  });
});

describe('escalas', () => {
  it('lee y guarda cada parada como código y hora', () => {
    expect(parseStops('SVMI 09:04\n\nSVMC 11:30')).toEqual([
      { airport: 'SVMI', time: '09:04' },
      { airport: 'SVMC', time: '11:30' },
    ]);
    expect(parseStops('')).toEqual([]);
    expect(formatStops([
      { airport: 'SVMI', time: '09:04' },
      { airport: '', time: '10:00' },
      { airport: 'SVMC', time: '' },
    ])).toBe('SVMI 09:04\nSVMC');
  });
});

describe('orderAirportsByReach', () => {
  it('pone los nacionales antes que los internacionales', () => {
    const ordered = orderAirportsByReach([
      { value: 'MDPC', label: 'Punta Cana', extra: 'international' },
      { value: 'PZO', label: 'Puerto Ordaz', extra: 'domestic' },
      { value: 'SVMI', label: 'Maiquetía', extra: 'domestic' },
    ]);
    expect(ordered.map((item) => item.value)).toEqual(['SVMI', 'PZO', 'MDPC']);
  });
});

describe('airportOptionLabel', () => {
  it('agrega el alcance conocido', () => {
    expect(airportOptionLabel('Maiquetía', 'domestic')).toBe('Maiquetía · Nacional');
    expect(airportOptionLabel('Punta Cana', 'international')).toBe('Punta Cana · Internacional');
    expect(airportOptionLabel('Otro', undefined)).toBe('Otro');
  });
});

describe('aircraft sheet', () => {
  it('toma el número de un peso o de una capacidad escrita', () => {
    expect(leadingMeasure('510 lb (232 kg)')).toBe('510');
    expect(leadingMeasure('14100 lb (6395 kg)')).toBe('14100');
    expect(leadingMeasure('8 + 1 en el compartimento de carga')).toBe('8');
    expect(leadingMeasure('')).toBe('');
  });

  it('no inventa serie si el extra falta o no es JSON', () => {
    expect(parseAircraftSheet(undefined).serial).toBe('');
    expect(parseAircraftSheet('x').regime).toBe('');
  });

  it('guarda el regreso previsto solo en mantenimiento', () => {
    const json = serializeAircraftSheet({
      regime: 'rav_91',
      serial: 'SN1',
      year: '2001',
      pax: '8',
      mtow: '5700',
      cargo: '200',
      status: 'operational',
      expected_return: '2026-12-01',
      endurance: '',
      night_nav: '',
      captain: '',
      copilot: '',
      certification: '',
    });
    expect(JSON.parse(json)).toMatchObject({ serial: 'SN1', status: 'operational', expected_return: '' });
  });

  it('avisa solo si la condición no es operativa ni vacía', () => {
    const statuses = [{ value: 'maintenance', label: 'Mantenimiento' }];
    expect(aircraftConditionLabel('', statuses)).toBeNull();
    expect(aircraftConditionLabel('operational', statuses)).toBeNull();
    expect(aircraftConditionLabel('maintenance', statuses)).toBe('Mantenimiento');
    expect(aircraftConditionLabel('grounded', statuses)).toBe('grounded');
  });
});
