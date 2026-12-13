import { describe, expect, it } from 'vitest';
import { leadingMeasure, parseAircraftSheet, serializeAircraftSheet } from '@/features/catalogs/utils/aircraftSheet';
import {
  aircraftConditionLabel,
  airportOptionLabel,
  filterAircraftByRegime,
  orderAirportsByReach,
  fboServicesBesideName,
  isWhenFieldVisible,
  servicesOfFbo,
  buildBoarding,
  formatStops,
  orderStops,
  parseStops,
  routeOrderIssue,
  reconcileServiceCondition,
  visibleConditionOptions,
  resolveOperationScope,
  takeBoarding,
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

  it('abre los servicios cuando ya hay un FBO elegido', () => {
    expect(isWhenFieldVisible('when:fbo_name', { fbo_name: '' })).toBe(false);
    expect(isWhenFieldVisible('when:fbo_name', { fbo_name: 'false' })).toBe(false);
    expect(isWhenFieldVisible('when:fbo_name', { fbo_name: 'caracas_flight_service' })).toBe(true);
  });
});

describe('servicios del FBO', () => {
  const fields = [
    { key: 'fbo_name', sort_order: 33, step_code: undefined },
    {
      key: 'fbo_services',
      sort_order: 48,
      step_code: 'planning',
      depends_on: 'when:fbo_processed',
    },
  ];

  it('los saca del paso y los deja junto al nombre', () => {
    const next = fboServicesBesideName(fields);
    const services = next.find((field) => field.key === 'fbo_services');
    expect(next[0]).toEqual(fields[0]);
    expect(services?.step_code).toBeUndefined();
    expect(services?.depends_on).toBe('when:fbo_name');
    expect(services?.sort_order).toBe(33.2);
  });

  it('suma los servicios de ese FBO a los del formulario', () => {
    const fallback = [{ value: 'flight_plan', label: 'Plan de vuelo' }];
    const catalog = [
      { value: 'cfs__handling', label: 'Handling', extra: 'caracas_flight_service' },
      { value: 'otro__hielo', label: 'Hielo', extra: 'otro' },
    ];
    expect(servicesOfFbo(fallback, catalog, 'caracas_flight_service', [])).toEqual([
      { value: 'flight_plan', label: 'Plan de vuelo' },
      { value: 'cfs__handling', label: 'Handling' },
    ]);
    expect(servicesOfFbo(fallback, catalog, 'sin_servicios', [])).toEqual(fallback);
    expect(servicesOfFbo(fallback, catalog, 'caracas_flight_service', ['viejo'])).toEqual([
      { value: 'flight_plan', label: 'Plan de vuelo' },
      { value: 'cfs__handling', label: 'Handling' },
      { value: 'viejo', label: 'viejo' },
    ]);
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

describe('secuencia de la ruta', () => {
  const flight = {
    date: '2026-12-20',
    departure_time: '08:00',
    destination: 'PZO',
    destination_date: '2026-12-20',
    destination_time: '10:00',
  };

  it('ordena las escalas por la hora en que se hacen', () => {
    expect(
      orderStops([
        { airport: 'SVMG', date: '2026-12-20', time: '12:00' },
        { airport: 'SVBC', date: '2026-12-20', time: '09:00' },
        { airport: '', date: '', time: '' },
      ]).map((row) => row.airport),
    ).toEqual(['SVBC', 'SVMG', '']);
  });

  it('exige llegada después de la salida', () => {
    expect(routeOrderIssue({ ...flight, destination_date: '', destination_time: '' }, { requireDestination: true })?.key).toBe(
      'tickets.route.needDestination',
    );
    expect(routeOrderIssue({ ...flight, destination_time: '07:00' })?.key).toBe('tickets.route.before');
    expect(routeOrderIssue({ ...flight, destination_time: '08:00' })?.key).toBe('tickets.route.clash');
  });

  it('la escala va entre la salida y la llegada', () => {
    expect(
      routeOrderIssue({
        ...flight,
        stops: 'SVBC 2026-12-20 09:00',
      }),
    ).toBeNull();
    expect(
      routeOrderIssue({
        ...flight,
        stops: 'SVBC',
      })?.key,
    ).toBe('tickets.route.needStop');
    expect(
      routeOrderIssue({
        ...flight,
        stops: 'SVBC 2026-12-20 11:00',
      })?.key,
    ).toBe('tickets.route.before');
  });

  it('el retorno queda después del destino', () => {
    expect(routeOrderIssue({ ...flight, return_date: '2026-12-21', return_time: '09:00' })).toBeNull();
    expect(routeOrderIssue({ ...flight, return_date: '2026-12-20', return_time: '09:00' })?.key).toBe(
      'tickets.route.before',
    );
  });
});

describe('escalas', () => {
  it('lee y guarda cada parada como código y hora', () => {
    expect(parseStops('SVMI 09:04\n\nSVMC 2026-12-02 11:30')).toEqual([
      { airport: 'SVMI', date: '', time: '09:04' },
      { airport: 'SVMC', date: '2026-12-02', time: '11:30' },
    ]);
    expect(parseStops('')).toEqual([]);
    expect(formatStops([
      { airport: 'SVMI', date: '2026-12-01', time: '09:04' },
      { airport: '', date: '', time: '10:00' },
      { airport: 'SVMC', date: '', time: '' },
    ])).toBe('SVMI 2026-12-01 09:04\nSVMC');
  });
});

describe('condición del servicio', () => {
  it('ida y vuelta, solo dejar y solo buscar se excluyen', () => {
    expect(reconcileServiceCondition(['pick_up', 'overnight'], 'round_trip', true)).toEqual([
      'overnight',
      'round_trip',
    ]);
    expect(reconcileServiceCondition(['round_trip', 'stopover'], 'drop_off', true)).toEqual([
      'stopover',
      'drop_off',
    ]);
    expect(reconcileServiceCondition(['drop_off', 'stopover'], 'pick_up', true)).toEqual([
      'stopover',
      'pick_up',
    ]);
  });

  it('escala y pernocta se suman al modo elegido', () => {
    expect(reconcileServiceCondition(['round_trip'], 'stopover', true)).toEqual([
      'round_trip',
      'stopover',
    ]);
    expect(reconcileServiceCondition(['round_trip', 'stopover'], 'overnight', true)).toEqual([
      'round_trip',
      'stopover',
      'overnight',
    ]);
  });

  it('desmarcar no toca el resto', () => {
    expect(reconcileServiceCondition(['round_trip', 'stopover'], 'round_trip', false)).toEqual(['stopover']);
  });

  it('con ida y vuelta no se ofrecen solo dejar ni solo buscar', () => {
    const options = [
      { value: 'round_trip' },
      { value: 'drop_off' },
      { value: 'pick_up' },
      { value: 'stopover' },
      { value: 'overnight' },
    ];
    expect(visibleConditionOptions(options, ['round_trip']).map((item) => item.value)).toEqual([
      'round_trip',
      'stopover',
      'overnight',
    ]);
    expect(visibleConditionOptions(options, []).map((item) => item.value)).toEqual([
      'round_trip',
      'drop_off',
      'pick_up',
      'stopover',
      'overnight',
    ]);
  });
});

describe('embarque por tramo', () => {
  it('el origen se queda la primera línea y cada parada la siguiente', () => {
    const split = takeBoarding('SVMI', [{ airport: 'SVMC' }, { airport: 'SVMI' }], 'SVMI 2 0 1\nSVMC 1 0 0\nSVMI 0 1 0');
    expect(split.originPeople).toEqual({ adults: '2', minors: '0', seniors: '1' });
    expect(split.stopPeople).toEqual([
      { adults: '1', minors: '0', seniors: '0' },
      { adults: '0', minors: '1', seniors: '0' },
    ]);
    expect(buildBoarding('SVMI', split.originPeople, [
      { airport: 'SVMC', adults: '1', minors: '0', seniors: '0' },
      { airport: 'SVMI', adults: '0', minors: '1', seniors: '0' },
    ])).toBe('SVMI 2 0 1\nSVMC 1 0 0\nSVMI 0 1 0');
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
