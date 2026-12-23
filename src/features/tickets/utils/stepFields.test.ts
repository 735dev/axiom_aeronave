import { describe, expect, it } from 'vitest';
import { FieldDef, StepDef } from '../types/ticket.types';
import {
  alreadyKnown,
  blockedByEarlierRoleStep,
  blockedByEarlierStep,
  formatStepValue,
  groupStepFields,
  heldByParent,
  statusRoleIds,
  applicableSteps,
  fieldsForPlanning,
  fieldsForPreflight,
  fieldsForRequirements,
  flowStepsForViewer,
  ownStepFields,
  stepOwnedKeys,
  visibleSteps,
  crewOwnsField,
} from './stepFields';
import { confirmedGroundFuel } from './offBaseFuel';

function field(key: string, extra: Partial<FieldDef> = {}): FieldDef {
  return {
    id: key,
    key,
    label: key,
    type: 'text',
    required: false,
    width: 'full',
    sort_order: 1,
    ...extra,
  };
}

const steps = [
  { code: 'report', role_id: 'pilot' },
  { code: 'diagnosis', role_id: 'maintenance' },
] as Pick<StepDef, 'code' | 'role_id'>[];

describe('groupStepFields', () => {
  it('agrupa cada campo por el paso que el tipo le asigna', () => {
    const fields = [
      field('description', { type: 'textarea', step_code: 'report', sort_order: 2 }),
      field('corrective_action', { type: 'textarea', step_code: 'diagnosis', sort_order: 1 }),
      field('amount', { type: 'money' }),
    ];
    const grouped = groupStepFields(fields, steps);

    expect(grouped.get('report')?.map((item) => item.key)).toEqual(['description']);
    expect(grouped.get('diagnosis')?.map((item) => item.key)).toEqual(['corrective_action']);
    expect(stepOwnedKeys(fields, steps).has('amount')).toBe(false);
  });

  it('ignora un paso que el tipo no tiene y deja vacío el formulario general', () => {
    const fields = [
      field('description', { step_code: 'missing' }),
      field('notes', { step_code: '  ' }),
    ];
    expect(groupStepFields(fields, steps).size).toBe(0);
    expect(stepOwnedKeys(fields, steps).size).toBe(0);
  });

  it('deja fuera la tripulación de la matrícula y la regulación ya elegida', () => {
    const fields = [
      field('captain', { catalog: 'users:pilot', step_code: 'report' }),
      field('copilot', { catalog: 'users:copilot', step_code: 'report' }),
      field('governing_rav', { step_code: 'report' }),
      field('flight_rules', { step_code: 'report' }),
    ];
    expect(fields.filter((item) => alreadyKnown(item)).map((item) => item.key)).toEqual([
      'captain',
      'copilot',
      'governing_rav',
    ]);
    expect(groupStepFields(fields, steps).get('report')?.map((item) => item.key)).toEqual([
      'flight_rules',
    ]);
  });

  it('en la operación no vuelve a pedir la falla que guarda el reporte', () => {
    const fields = [
      field('ata_failure_code', { step_code: 'report' }),
      field('failure_description', { step_code: 'report' }),
      field('aircraft_availability', { step_code: 'report' }),
    ];
    expect(groupStepFields(fields, steps, 'operation').get('report')?.map((item) => item.key)).toEqual([
      'aircraft_availability',
    ]);
    expect(groupStepFields(fields, steps, 'technical_report').get('report')?.map((item) => item.key)).toEqual([
      'ata_failure_code',
      'failure_description',
      'aircraft_availability',
    ]);
  });
});

describe('heldByParent', () => {
  const parent = new Set(['scope', 'actual_departure', 'ata_failure_code']);

  it('el permiso no vuelve a pedir el alcance ya calculado', () => {
    expect(heldByParent(field('scope'), parent, { scope: 'international' })).toBe(true);
    expect(heldByParent(field('scope'), parent, { scope: '' })).toBe(false);
    expect(heldByParent(field('scope'), new Set(), { scope: 'national' })).toBe(false);
  });

  it('el reporte no vuelve a pedir la salida real del vuelo', () => {
    expect(heldByParent(field('actual_departure'), parent, {})).toBe(true);
    expect(heldByParent(field('description'), parent, { failure_description: 'Falla' })).toBe(false);
  });
});

describe('statusRoleIds', () => {
  it('devuelve el rol del paso que tiene un campo con permiso de edición', () => {
    const fields = [
      field('description', { step_code: 'report' }),
      field('corrective_action', { step_code: 'diagnosis', edit_permission: 'tickets.edit.technical_report' }),
    ];
    expect(statusRoleIds(fields, steps)).toEqual(new Set(['maintenance']));
  });

  it('no restringe el estado si ningún campo de paso pide permiso', () => {
    const fields = [field('description', { step_code: 'report' })];
    expect(statusRoleIds(fields, steps)).toBeNull();
    expect(statusRoleIds([field('amount')], steps)).toBeNull();
  });
});

describe('blockedByEarlierStep', () => {
  const flow = [
    { code: 'report', role_id: 'pilot', sort_order: 1 },
    { code: 'diagnosis', role_id: 'maintenance', sort_order: 2 },
    { code: 'verification', role_id: 'maintenance', sort_order: 6 },
  ];

  it('no abre el paso siguiente hasta registrar el anterior, aunque sea de otro rol', () => {
    const diagnosis = flow[1];
    if (!diagnosis) throw new Error('fixture');
    expect(blockedByEarlierStep(diagnosis, flow, new Set())).toBe(true);
    expect(blockedByEarlierStep(diagnosis, flow, new Set(['report']))).toBe(false);
  });
});

describe('blockedByEarlierRoleStep', () => {
  const flow = [
    { code: 'report', role_id: 'pilot', sort_order: 1 },
    { code: 'diagnosis', role_id: 'maintenance', sort_order: 2 },
    { code: 'verification', role_id: 'maintenance', sort_order: 6 },
  ];
  const anyone = () => true;

  it('deja abrir el primer paso de otro rol aunque el anterior siga pendiente', () => {
    const diagnosis = flow[1];
    if (!diagnosis) throw new Error('fixture');
    expect(blockedByEarlierRoleStep(diagnosis, flow, new Set(), anyone)).toBe(false);
  });

  it('espera al paso anterior del mismo rol', () => {
    const verification = flow[2];
    if (!verification) throw new Error('fixture');
    expect(blockedByEarlierRoleStep(verification, flow, new Set(), anyone)).toBe(true);
    expect(blockedByEarlierRoleStep(verification, flow, new Set(['diagnosis']), anyone)).toBe(false);
  });

  it('no cuenta un paso anterior que esta persona no puede registrar', () => {
    const verification = flow[2];
    if (!verification) throw new Error('fixture');
    const onlyPilot = (step: { role_id?: string }) => step.role_id === 'pilot';
    expect(blockedByEarlierRoleStep(verification, flow, new Set(), onlyPilot)).toBe(false);
  });
});

describe('visibleSteps', () => {
  const flow = [
    { code: 'report', role_id: 'pilot' },
    { code: 'diagnosis', role_id: 'maintenance' },
    { code: 'ground', role_id: 'ground' },
    { code: 'open', role_id: undefined },
  ];

  it('deja el flujo completo a quien coordina o puede actuar por otro rol', () => {
    expect(visibleSteps(flow, { role_id: 'pilot', sees_full_ticket: true })).toEqual(flow);
    expect(visibleSteps(flow, { role_id: 'pilot' })).toEqual(flow);
    expect(
      visibleSteps(flow, { role_id: 'pilot', sees_full_ticket: false, canActForOthers: true }),
    ).toEqual(flow);
  });

  it('deja solo los pasos del rol, y uno sin rol', () => {
    expect(
      visibleSteps(flow, { role_id: 'maintenance', role_code: 'maintenance', sees_full_ticket: false }).map(
        (step) => step.code,
      ),
    ).toEqual(['diagnosis', 'open']);
  });

  it('el piloto no ve el apoyo en tierra, ni en Charallave ni en Caracas', () => {
    const away = visibleSteps(flow, {
      role_id: 'pilot',
      role_code: 'pilot',
      location: 'charallave',
      sees_full_ticket: false,
    }).map((step) => step.code);
    const home = visibleSteps(flow, {
      role_id: 'pilot',
      role_code: 'pilot',
      location: 'Caracas',
      sees_full_ticket: false,
    }).map((step) => step.code);
    expect(away).toEqual(['report', 'open']);
    expect(home).toEqual(['report', 'open']);
  });
});

describe('ownStepFields', () => {
  const steps = [
    { code: 'report', role_id: 'pilot' },
    { code: 'diagnosis', role_id: 'maintenance' },
    { code: 'commercial', role_id: 'executive' },
  ];
  const fields = [
    field('has_finding', { step_code: 'report' }),
    field('description', { step_code: 'report' }),
    field('corrective_action', { step_code: 'diagnosis' }),
    field('quotes', { step_code: 'commercial' }),
  ];

  it('deja la falla al piloto y el diagnóstico a mantenimiento', () => {
    expect(
      ownStepFields(fields, steps, { role_id: 'pilot', sees_full_ticket: false }).map(
        (item) => item.key,
      ),
    ).toEqual(['has_finding', 'description']);
    expect(
      ownStepFields(fields, steps, { role_id: 'ground', sees_full_ticket: false }).map(
        (item) => item.key,
      ),
    ).toEqual([]);
    expect(
      ownStepFields(fields, steps, { role_id: 'maintenance', sees_full_ticket: false }).map(
        (item) => item.key,
      ),
    ).toEqual(['corrective_action']);
  });
});

describe('formatStepValue', () => {
  it('omite el checkbox sin marcar y traduce la opción de una lista', () => {
    expect(formatStepValue(field('flag', { type: 'checkbox' }), false)).toBeNull();
    expect(formatStepValue(field('flag', { type: 'checkbox' }), true)).toBe('yes');
    expect(
      formatStepValue(
        field('system', {
          type: 'select',
          options: [{ value: 'engine', label: 'Motor' }],
        }),
        'engine',
      ),
    ).toBe('Motor');
  });
});

describe('flowStepsForViewer', () => {
  const flow = [
    { code: 'planning', role_id: 'pilot-id', role_code: 'pilot' },
    { code: 'ground', role_id: 'ground-id', role_code: 'ground' },
    {
      code: 'sign_captain',
      role_id: 'pilot-id',
      role_code: 'pilot',
      requires_signature: true,
    },
  ];

  it('no quita Planificación ni Apoyo en tierra', () => {
    const seen = flowStepsForViewer(flow, { role_id: 'pilot-id', role_code: 'pilot', sees_full_ticket: false }, {});
    expect(seen.steps.map((step) => step.code)).toEqual(['planning', 'sign_captain']);
    expect(flow.map((step) => step.code)).toContain('ground');
    expect(flow.map((step) => step.code)).toContain('planning');
  });

  it('el copiloto registra Planificación y apoyo en tierra solo la ve', () => {
    const copilot = flowStepsForViewer(
      flow,
      { role_id: 'copilot-id', role_code: 'copilot', sees_full_ticket: false },
      {},
    );
    expect(copilot.steps.map((step) => step.code)).toEqual(['planning']);
    expect(copilot.quiet.has('planning')).toBe(false);
    const ground = flowStepsForViewer(
      flow,
      { role_id: 'ground-id', role_code: 'ground', sees_full_ticket: false },
      {},
    );
    expect(ground.steps.map((step) => step.code)).toEqual(['planning', 'ground']);
    expect(ground.quiet.get('planning')).toEqual(['planned_fuel', 'fbo_services']);
  });
});

describe('fieldsForPlanning', () => {
  it('agrega la ruta del alta al paso, sin repetir una marca propia', () => {
    const all = [
      field('service_condition', { sort_order: 0 }),
      field('origin', { sort_order: 1 }),
      field('stops', { sort_order: 2 }),
      field('leg_alternates', { sort_order: 2 }),
      field('planned_fuel', { sort_order: 3 }),
      field('observations', { sort_order: 4 }),
    ];
    const shown = fieldsForPlanning(all, [
      field('planned_fuel', { sort_order: 3 }),
      field('alternate', { sort_order: 5 }),
    ]);
    expect(shown.map((item) => item.key)).toEqual([
      'service_condition',
      'origin',
      'stops',
      'leg_alternates',
      'planned_fuel',
    ]);
  });
});

describe('abastecimiento de la tripulación', () => {
  const fields = [
    field('off_base'), field('off_base_fuel_liters'), field('off_base_fuel_entries'),
    field('off_base_fuel_file'), field('off_base_catering'), field('crew_inspection'),
  ];
  const payload = { fuel_requested: true, fuel_quantity: 120, off_base: false };
  const confirmed = [{ step_code: 'ground', decision: 'done' }] as const;

  it('solo considera abastecido cuando apoyo en tierra confirma litros positivos', () => {
    expect(confirmedGroundFuel(payload, confirmed)).toBe(120);
    expect(confirmedGroundFuel(payload, [])).toBeNull();
    expect(confirmedGroundFuel({ ...payload, fuel_requested: false }, confirmed)).toBeNull();
    expect(confirmedGroundFuel({ ...payload, fuel_quantity: 0 }, confirmed)).toBeNull();
  });

  it('evita repetir el combustible en prevuelo y conserva la carga adicional en confirmación', () => {
    expect(fieldsForPreflight(fields, payload, confirmed).map((item) => item.key)).toEqual(['crew_inspection']);
    expect(fieldsForPreflight(fields, payload, [])).toEqual(fields);
    expect(fieldsForRequirements(fields, []).map((item) => item.key)).toContain('off_base_fuel_entries');
  });

  it('permite completar los registros iniciales fuera de base sin repetirlos al editar prevuelo después del vuelo', () => {
    const existing = { ...payload, off_base: true };
    expect(fieldsForPreflight(fields, existing, confirmed)).toEqual(fields);
    expect(fieldsForPreflight(fields, existing, [...confirmed, { step_code: 'preflight', decision: 'done' }]).map((item) => item.key)).toEqual(['crew_inspection']);
  });
});

describe('fieldsForRequirements', () => {
  it('muestra la ruta y permite confirmar las horas reales', () => {
    const all = [
      field('origin', { sort_order: 1 }),
      field('departure_time', { sort_order: 2 }),
      field('destination_time', { sort_order: 3 }),
      field('flight_time', { sort_order: 4 }),
      field('actual_departure', { sort_order: 5 }),
      field('route_note', { sort_order: 6 }),
      field('operated_minutes', { sort_order: 7 }),
      field('actt', { sort_order: 8 }),
    ];
    const shown = fieldsForRequirements(all, [
      field('flight_time', { sort_order: 4 }),
      field('actual_departure', { sort_order: 5 }),
      field('route_note', { sort_order: 6 }),
      field('operated_minutes', { sort_order: 7 }),
      field('actt', { sort_order: 8 }),
    ]);
    expect(shown.map((item) => item.key)).toEqual([
      'origin',
      'departure_time',
      'destination_time',
    ]);
  });
});

describe('applicableSteps', () => {
  const flow = [{ code: 'planning' }, { code: 'avsec' }, { code: 'sign_avsec' }];

  it('esconde AVSEC cuando la salida no va por un FBO', () => {
    expect(applicableSteps(flow, {}).map((step) => step.code)).toEqual(['planning']);
    expect(applicableSteps(flow, { fbo_processed: true }).map((step) => step.code)).toEqual(['planning']);
    expect(applicableSteps(flow, { fbo_processed: true, fbo_name: 'caracas_flight_service' }).map((step) => step.code)).toEqual([
      'planning',
      'avsec',
      'sign_avsec',
    ]);
  });
});

describe('crewOwnsField', () => {
  const steps = [
    { code: 'report', role_id: 'r-pilot', role_code: 'pilot' },
    { code: 'diagnosis', role_id: 'r-mx', role_code: 'maintenance' },
  ];
  const pilot = { role_id: 'r-pilot', role_code: 'pilot' };
  const copilot = { role_id: 'r-co', role_code: 'copilot' };
  const holds = (p: string) => p === 'operations.crew';

  it('abre los campos de un paso de su rol y del otro asiento', () => {
    expect(crewOwnsField({ step_code: 'report' }, steps, pilot, holds)).toBe(true);
    expect(crewOwnsField({ step_code: 'report' }, steps, copilot, holds)).toBe(true);
  });

  it('cierra los pasos de otro rol aunque el campo no nombre permiso', () => {
    expect(crewOwnsField({ step_code: 'diagnosis' }, steps, pilot, holds)).toBe(false);
  });

  it('un campo suelto solo si nombra un permiso que tiene', () => {
    expect(crewOwnsField({ edit_permission: 'operations.crew' }, steps, pilot, holds)).toBe(true);
    expect(crewOwnsField({}, steps, pilot, holds)).toBe(false);
    expect(crewOwnsField({ edit_permission: 'operations.request' }, steps, pilot, holds)).toBe(false);
  });
});
