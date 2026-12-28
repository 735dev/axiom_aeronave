import { describe, expect, it } from 'vitest';
import { aircraftWeightLabel, leadingMeasure, parseAircraftSheet, serializeAircraftSheet } from '@/features/catalogs/utils/aircraftSheet';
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
  laterRouteMoment,
  routeEarliestClock,
  routeFallsBefore,
  retainUnlistedValues,
  routeOrderIssue,
  servicesForRegime,
  returnAirportEligible,
  returnArrivalAirport,
  caracasDayKey,
  isPastOperationDay,
  isUncontrolledAirport,
  withoutFboOnlyFields,
  liveAnimalsPermitIssue,
  inacAttachmentIssue,
  reportArrivalIssue,
  perDiemNeedsInvoice,
  towNeedsInvoice,
  allowsMixedLoad,
  exclusiveServiceSelection,
  reconcileServiceCondition,
  reconcileServiceType,
  visibleConditionOptions,
  visibleServiceOptions,
  resolveOperationScope,
  takeBoarding,
  occupiesFullRow,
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
    expect(isWhenFieldVisible('when:preflight_findings', { preflight_findings: [] })).toBe(false);
    expect(isWhenFieldVisible('when:preflight_findings', { preflight_findings: ['engine'] })).toBe(true);
  });

  it('apila el checkbox y lo que abre, cada uno en su fila', () => {
    const fields = [
      { key: 'catering', width: 'half' },
      { key: 'catering_detail', width: 'full', depends_on: 'when:catering' },
      { key: 'dangerous_goods', width: 'half' },
      { key: 'adults', width: 'half' },
      { key: 'minors', width: 'half' },
    ];
    const catering = fields[0];
    const detail = fields[1];
    const goods = fields[2];
    const adults = fields[3];
    if (!catering || !detail || !goods || !adults) throw new Error('missing field');
    expect(occupiesFullRow(catering, fields)).toBe(true);
    expect(occupiesFullRow(detail, fields)).toBe(true);
    expect(occupiesFullRow(goods, fields)).toBe(false);
    expect(occupiesFullRow(adults, fields)).toBe(false);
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

  it('permite completar los aeropuertos de vuelta antes de exigirlos al guardar', () => {
    const draft = { service_condition: ['round_trip'], regime: 'rav_135' };
    expect(routeOrderIssue(draft)).toBeNull();
    expect(routeOrderIssue({ ...draft, return_origin: 'SVBC' })).toBeNull();
    expect(routeOrderIssue(draft, { requireReturn: true })?.key).toBe('tickets.route.needReturnAirport');
    expect(routeOrderIssue({ ...draft, return_origin: 'SVBC', return_destination: 'SVBC' })?.key).toBe('tickets.route.sameReturn');
  });

  it('en planificación bloquea horas anteriores a la hora de Caracas, incluso sin hora de salida', () => {
    const planningNow = new Date('2026-12-20T13:30:00Z');
    expect(routeOrderIssue(flight, { planningNow })?.key).toBe('tickets.route.pastTime');
    expect(routeOrderIssue({ ...flight, departure_time: '09:30' }, { planningNow })).toBeNull();
    expect(routeOrderIssue({ ...flight, departure_time: '', destination_time: '09:29' }, { planningNow })?.key).toBe('tickets.route.pastTime');
    expect(routeOrderIssue({ ...flight, date: '2026-12-21', destination_date: '2026-12-21' }, { planningNow })).toBeNull();
    expect(routeOrderIssue(flight)).toBeNull();
  });

  it('ordena las escalas por la hora en que se hacen', () => {
    expect(
      orderStops([
        { airport: 'SVMG', date: '2026-12-20', time: '12:00' },
        { airport: 'SVBC', date: '2026-12-20', time: '09:00' },
        { airport: '', date: '', time: '' },
      ]).map((row) => row.airport),
    ).toEqual(['SVBC', 'SVMG', '']);
  });

  it('ubica las paradas antes y después de cada destino en el orden seleccionado', () => {
    const stops = [
      { airport: 'SVBC', date: '2026-12-20', time: '09:00' },
      { airport: 'SVSA', date: '2026-12-20', time: '11:00', position: 'after_destination' as const },
      { airport: 'SVMI', date: '2026-12-20', time: '13:00', position: 'return' as const },
      { airport: 'SVMC', date: '2026-12-20', time: '15:00', position: 'after_return' as const },
    ];
    const route = {
      ...flight, service_condition: ['round_trip', 'stopover'],
      return_date: '2026-12-20', return_time: '12:00',
      return_arrival_date: '2026-12-20', return_arrival_time: '14:00',
      return_destination: 'SVCS', stops: formatStops(stops),
    };
    expect(parseStops(route.stops)).toEqual(stops);
    expect(routeOrderIssue(route, { requireReturn: true })).toBeNull();
    expect(routeOrderIssue({ ...route, stops: route.stops.replace('15:00', '13:00') })?.key).toBe('tickets.route.before');
    expect(routeOrderIssue({ ...route, stops: route.stops.replace('11:00', '09:30') })?.key).toBe('tickets.route.before');
    expect(orderStops([...stops].reverse())).toEqual(stops);
  });

  it('valida la llegada y la salida de una escala y sus aeropuertos adyacentes', () => {
    const stop = { airport: 'SVBC', date: '2026-12-20', time: '08:30',
      departureDate: '2026-12-20', departureTime: '09:00' };
    const route = { ...flight, origin: 'SVMI', stops: formatStops([stop]) };
    expect(parseStops(route.stops)).toEqual([stop]);
    expect(routeOrderIssue(route)).toBeNull();
    expect(routeOrderIssue({ ...route, stops: formatStops([{ ...stop, airport: 'SVMI' }]) })?.key).toBe('tickets.route.sameAirport');
    expect(routeOrderIssue({ ...route, stops: formatStops([{ ...stop, airport: 'PZO' }]) })?.key).toBe('tickets.route.sameAirport');
    expect(routeOrderIssue({ ...route, stops: formatStops([{ ...stop, departureTime: '08:15' }]) })?.key).toBe('tickets.route.before');
    expect(routeOrderIssue({ ...route, destination_time: '08:55' })?.key).toBe('tickets.route.before');
  });

  it('conserva la llegada de la vuelta si el esquema del tipo todavía no la lista', () => {
    const raw = {
      return_date: '2026-12-18',
      return_time: '09:00',
      return_arrival_date: '2026-12-18',
      return_arrival_time: '10:00',
    };
    const parsed = { return_date: '2026-12-18', return_time: '09:00' };
    const keys = new Set(['return_arrival_date', 'return_arrival_time', 'return_date']);
    expect(retainUnlistedValues(parsed, raw, keys)).toEqual(raw);
    expect(retainUnlistedValues(raw, { ...raw, return_arrival_time: '11:00' }, keys).return_arrival_time).toBe(
      '10:00',
    );
  });

  it('exige llegada después de la salida cuando hay horas', () => {
    expect(routeOrderIssue({ ...flight, destination_date: '', destination_time: '' })).toBeNull();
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
      }),
    ).toBeNull();
    expect(
      routeOrderIssue({
        ...flight,
        stops: 'SVBC 2026-12-20 11:00',
      })?.key,
    ).toBe('tickets.route.before');
  });

  it('el piso de la vuelta es el momento más tardío de la ida', () => {
    const origin = { day: '2026-12-26', clock: '08:00' };
    const earlyArrival = { day: '2026-12-12', clock: '18:00' };
    const floor = laterRouteMoment(origin, earlyArrival);
    expect(floor).toEqual(origin);
    expect(routeFallsBefore('2026-12-12', '18:00', floor)).toBe(true);
    expect(routeFallsBefore('2026-12-26', '08:00', floor)).toBe(true);
    expect(routeFallsBefore('2026-12-26', '08:01', floor)).toBe(false);
    expect(routeFallsBefore('2026-12-27', '07:00', floor)).toBe(false);
    expect(routeEarliestClock('2026-12-26', floor)).toBe('08:00');
    expect(routeEarliestClock('2026-12-27', floor)).toBe('');
  });

  it('el retorno queda después del destino', () => {
    expect(routeOrderIssue({ ...flight, return_date: '2026-12-21', return_time: '09:00' })).toBeNull();
    expect(routeOrderIssue({ ...flight, return_date: '2026-12-20', return_time: '09:00' })?.key).toBe(
      'tickets.route.before',
    );
  });

  it('en RAV 91 el retorno debe tener aeropuertos consecutivos distintos', () => {
    const back = {
      ...flight,
      regime: 'rav_91',
      return_date: '2026-12-21',
      return_time: '09:00',
      return_arrival_date: '2026-12-21',
      return_arrival_time: '11:00',
      return_airport: 'PZO',
    };
    expect(routeOrderIssue(back, { requireReturn: true })?.key).toBe('tickets.route.sameReturn');
    expect(routeOrderIssue({ ...back, stops: 'SVBC @return' }, { requireReturn: true })).toBeNull();
    expect(routeOrderIssue({ ...back, return_airport: 'SVMI' }, { requireReturn: true })).toBeNull();
    expect(routeOrderIssue({ ...back, return_airport: '' }, { requireReturn: true })?.key).toBe(
      'tickets.route.needReturnAirport',
    );
  });

  it('recupera el aeropuerto de vuelta guardado antes de clasificar el régimen RAV 91', () => {
    const back = {
      ...flight,
      regime: 'rav_91',
      service_condition: ['round_trip'],
      return_destination: 'SVCS',
      return_airport: '',
      return_date: '2026-12-21',
      return_time: '09:00',
      return_arrival_date: '2026-12-21',
      return_arrival_time: '11:00',
    };
    expect(returnArrivalAirport(back)).toBe('SVCS');
    expect(routeOrderIssue(back, { requireReturn: true })).toBeNull();
    expect(returnArrivalAirport({ ...back, return_airport: 'SVMI' })).toBe('SVMI');
  });

  it('la vuelta sale del destino y llega a otro aeropuerto', () => {
    const back = {
      ...flight,
      return_date: '2026-12-21',
      return_time: '09:00',
      return_arrival_date: '2026-12-21',
      return_arrival_time: '11:00',
      return_destination: 'SVMI',
    };
    expect(routeOrderIssue(back, { requireReturn: true })).toBeNull();
    expect(routeOrderIssue({ ...back, return_destination: 'PZO' }, { requireReturn: true })?.key).toBe(
      'tickets.route.sameReturn',
    );
    expect(
      routeOrderIssue(
        { ...back, return_origin: 'SVBC', return_destination: 'PZO' },
        { requireReturn: true },
      ),
    ).toBeNull();
    expect(
      routeOrderIssue(
        { ...back, return_origin: 'SVBC', return_destination: 'SVBC' },
        { requireReturn: true },
      )?.key,
    ).toBe('tickets.route.sameReturn');
    // Vaciar la fecha limpia la hora en el formulario; sin horario el tramo no se valida aún.
    expect(
      routeOrderIssue({ ...back, return_date: '', return_time: '' }, { requireReturn: true }),
    ).toBeNull();
    expect(routeOrderIssue({ ...back, return_arrival_time: '08:00' }, { requireReturn: true })?.key).toBe(
      'tickets.route.before',
    );
    expect(
      routeOrderIssue(
        { ...back, return_arrival_date: '', return_arrival_time: '' },
        { requireReturn: true },
      ),
    ).toBeNull();
  });

  it('la pernocta es un día en el destino, no antes de llegar', () => {
    expect(
      routeOrderIssue({ ...flight, overnight_date: '2026-12-20' }, { requireOvernight: true }),
    ).toBeNull();
    expect(
      routeOrderIssue({ ...flight, overnight_date: '2026-12-19' }, { requireOvernight: true })?.key,
    ).toBe('tickets.route.before');
    expect(routeOrderIssue(flight, { requireOvernight: true })?.key).toBe('tickets.route.needOvernight');
    expect(
      routeOrderIssue(
        { ...flight, overnight_date: '2026-12-22', return_date: '2026-12-21', return_time: '09:00' },
        { requireOvernight: true },
      )?.key,
    ).toBe('tickets.route.before');
  });

  it('respeta las horas de llegada, pernocta y vuelta, incluso en el mismo día', () => {
    const stay = {
      ...flight,
      overnight_from: '2026-12-20',
      overnight_from_time: '10:00',
      overnight_until: '2026-12-21',
      overnight_until_time: '09:00',
      return_date: '2026-12-21',
      return_time: '09:00',
    };
    expect(routeOrderIssue(stay)).toBeNull();
    expect(routeOrderIssue({ ...stay, overnight_from_time: '09:59' })?.key).toBe('tickets.route.before');
    expect(routeOrderIssue({ ...stay, return_date: '2026-12-20', return_time: '23:59' })?.key).toBe('tickets.route.before');
    expect(routeOrderIssue({ ...stay, return_time: '08:59' })?.key).toBe('tickets.route.before');
    expect(routeOrderIssue({ ...stay, overnight_until: '2026-12-20', overnight_until_time: '09:59' })?.key).toBe('tickets.route.overnightOrder');
  });

  it('sin fechas ni horas solo exige origen y destino en el formulario', () => {
    expect(
      routeOrderIssue({
        origin: 'SVMI',
        destination: 'SVRS',
        return_destination: 'SVMI',
      }, { requireReturn: true }),
    ).toBeNull();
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

describe('pantalla del vuelo', () => {
  const services = [
    { value: 'passengers' },
    { value: 'baggage' },
    { value: 'cargo' },
    { value: 'mail' },
    { value: 'live_animals' },
    { value: 'ambulance' },
  ];

  it('RAV 91 deja personas, cosas, carga y animales vivos', () => {
    expect(servicesForRegime(services, 'rav_91').map((item) => item.value)).toEqual([
      'passengers',
      'baggage',
      'cargo',
      'live_animals',
    ]);
    expect(servicesForRegime(services, 'rav_135').map((item) => item.value)).toEqual([
      'passengers',
      'baggage',
      'cargo',
      'mail',
      'live_animals',
      'ambulance',
    ]);
    expect(returnAirportEligible('rav_91', ['round_trip'])).toBe(true);
    expect(returnAirportEligible('rav_91', ['drop_off'])).toBe(false);
    expect(returnAirportEligible('rav_135', ['round_trip'])).toBe(false);
  });

  it('la fecha de la operación no queda en el pasado, y hoy sí', () => {
    expect(isPastOperationDay('2026-12-15', '2026-12-16')).toBe(true);
    expect(isPastOperationDay('2026-12-16', '2026-12-16')).toBe(false);
    expect(isPastOperationDay('2026-12-17', '2026-12-16')).toBe(false);
    expect(caracasDayKey(new Date('2026-12-16T03:30:00Z'))).toBe('2026-12-15');
    expect(isUncontrolledAirport('uncontrolled')).toBe(true);
    expect(isUncontrolledAirport('controlled')).toBe(false);
  });

  it('sin FBO se ven suministros y la factura de costos; los remolques no llevan factura', () => {
    const fields = [{ key: 'ground_supplies' }, { key: 'cost_invoice' }, { key: 'tow_count' }];
    expect(withoutFboOnlyFields(fields, false).map((field) => field.key)).toEqual([
      'ground_supplies',
      'cost_invoice',
      'tow_count',
    ]);
    expect(withoutFboOnlyFields(fields, true).map((field) => field.key)).toEqual(['tow_count']);
    expect(towNeedsInvoice()).toBe(false);
  });

  it('animales vivos exigen un permiso archivado y el INAC un adjunto', () => {
    expect(liveAnimalsPermitIssue(['live_animals'], 1)).toBeNull();
    expect(liveAnimalsPermitIssue(['live_animals'], 0)).toBe('tickets.liveAnimals.exact');
    expect(liveAnimalsPermitIssue(['live_animals'], 2)).toBe('tickets.liveAnimals.exact');
    expect(liveAnimalsPermitIssue(['cargo'], 0)).toBeNull();
    expect(inacAttachmentIssue(0)).toBe('tickets.inac.needAttachment');
    expect(inacAttachmentIssue(1)).toBeNull();
  });

  it('al planear la llegada puede faltar; al cerrar el reporte no', () => {
    expect(reportArrivalIssue(false, '')).toBeNull();
    expect(reportArrivalIssue(true, '')).toBe('tickets.route.needActualArrival');
    expect(reportArrivalIssue(true, '18:40')).toBeNull();
    expect(perDiemNeedsInvoice(0)).toBe(false);
    expect(perDiemNeedsInvoice('')).toBe(false);
    expect(perDiemNeedsInvoice(12)).toBe(true);
  });
});

describe('tipo de servicio', () => {
  const options = [
    { value: 'passengers' },
    { value: 'cargo' },
    { value: 'mail' },
    { value: 'cargo_mail' },
    { value: 'on_demand' },
  ];

  it('marcar personas quita la carga, y marcar carga quita las personas', () => {
    expect(reconcileServiceType(['passengers', 'mail'], 'cargo', true)).toEqual(['mail', 'cargo']);
    expect(reconcileServiceType(['cargo', 'on_demand'], 'passengers', true)).toEqual([
      'on_demand',
      'passengers',
    ]);
    expect(reconcileServiceType(['passengers'], 'cargo_mail', true)).toEqual(['cargo_mail']);
    expect(reconcileServiceType(['passengers', 'mail'], 'mail', false)).toEqual(['passengers']);
  });

  it('con personas no se ofrece carga, y con carga no se ofrecen personas', () => {
    expect(visibleServiceOptions(options, ['passengers']).map((item) => item.value)).toEqual([
      'passengers',
      'mail',
      'on_demand',
    ]);
    expect(visibleServiceOptions(options, ['cargo']).map((item) => item.value)).toEqual([
      'cargo',
      'mail',
      'cargo_mail',
      'on_demand',
    ]);
    expect(visibleServiceOptions(options, []).map((item) => item.value)).toEqual([
      'passengers',
      'cargo',
      'mail',
      'cargo_mail',
      'on_demand',
    ]);
  });

  it('RAV 91 deja personas y carga juntas, salvo mercancía peligrosa', () => {
    expect(allowsMixedLoad('rav_91', false)).toBe(true);
    expect(allowsMixedLoad('rav_91', true)).toBe(false);
    expect(allowsMixedLoad('rav_135', false)).toBe(false);
    expect(allowsMixedLoad(undefined, false)).toBe(false);
    expect(reconcileServiceType(['passengers'], 'cargo', true, true)).toEqual(['passengers', 'cargo']);
    expect(exclusiveServiceSelection(['passengers', 'cargo'], true)).toEqual(['passengers', 'cargo']);
    expect(visibleServiceOptions(options, ['passengers'], true)).toEqual(options);
  });

  it('un valor que ya trae las dos se queda con las personas', () => {
    expect(exclusiveServiceSelection(['passengers', 'cargo', 'mail'])).toEqual(['passengers', 'mail']);
    expect(exclusiveServiceSelection(['cargo', 'on_demand'])).toEqual(['cargo', 'on_demand']);
    const kept = exclusiveServiceSelection(['passengers', 'cargo', 'mail']);
    expect(visibleServiceOptions(options, kept).map((item) => item.value)).toEqual([
      'passengers',
      'mail',
      'on_demand',
    ]);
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
  it('muestra la unidad del peso registrada en la ficha', () => {
    expect(aircraftWeightLabel('14100')).toBe('14100 lb');
    expect(aircraftWeightLabel('14100 lb (6395 kg)')).toBe('14100 lb (6395 kg)');
    expect(aircraftWeightLabel('6395 kg')).toBe('6395 kg');
    expect(aircraftWeightLabel('')).toBe('');
  });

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
