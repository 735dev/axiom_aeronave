import { describe, expect, it } from 'vitest';
import { fboServiceCode, planFboServices, type StoredFboService } from './fboServices';

const stored: StoredFboService[] = [
  { id: '1', code: 'caracas_flight_service__plan_de_vuelo', name: 'Plan de vuelo', extra: 'caracas_flight_service' },
];

describe('servicios del FBO', () => {
  it('arma un código que no choca con otro del mismo FBO', () => {
    const taken = new Set(['caracas_flight_service__plan_de_vuelo']);
    expect(fboServiceCode('caracas_flight_service', 'Plan de vuelo', taken)).toBe(
      'caracas_flight_service__plan_de_vuelo_2',
    );
  });

  it('crea, renombra y quita sin tocar el que no cambió', () => {
    const plan = planFboServices(
      stored,
      [
        { key: '1', id: '1', name: 'Plan de vuelo' },
        { key: 'new', name: 'Salón VIP' },
      ],
      [],
      'caracas_flight_service',
    );
    expect(plan.error).toBeNull();
    expect(plan.changes).toEqual([
      {
        kind: 'create',
        code: 'caracas_flight_service__salon_vip',
        name: 'Salón VIP',
        extra: 'caracas_flight_service',
      },
    ]);
  });

  it('rechaza un nombre repetido o demasiado corto', () => {
    expect(
      planFboServices(
        stored,
        [
          { key: '1', id: '1', name: 'Rampa' },
          { key: '2', name: 'rampa' },
        ],
        [],
        'caracas_flight_service',
      ).error,
    ).toBe('duplicate');
    expect(
      planFboServices(stored, [{ key: '1', id: '1', name: 'A' }], [], 'caracas_flight_service').error,
    ).toBe('short');
  });

  it('sigue al código nuevo del FBO cuando el servicio no cambió de nombre', () => {
    const plan = planFboServices(
      stored,
      [{ key: '1', id: '1', name: 'Plan de vuelo' }],
      [],
      'otro_fbo',
    );
    expect(plan.changes).toEqual([
      { kind: 'update', id: '1', name: 'Plan de vuelo', extra: 'otro_fbo' },
    ]);
  });
});
