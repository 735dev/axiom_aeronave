import { Decision, FieldDef, StepDef } from '../types/ticket.types';
import { confirmedGroundFuel } from './offBaseFuel';

/** The tail already names this person, or the request already chose this regulation. */
export function alreadyKnown(
  field: { key: string; catalog?: string | null },
  typeCode?: string | null,
): boolean {
  if (
    field.key === 'governing_rav' ||
    field.catalog === 'users:pilot' ||
    field.catalog === 'users:copilot'
  ) {
    return true;
  }
  // The technical report is the failure record. The operation must not ask it again.
  return (
    typeCode === 'operation' &&
    (field.key === 'ata_failure_code' || field.key === 'failure_description' || field.key === 'aircraft_reported')
  );
}

/** A child asks this again even though the parent flight already has the field. */
const HELD_BY_PARENT = new Set(['actual_departure', 'actual_arrival', 'arrival_next_day', 'operated_minutes', 'actt', 'scope']);

/**
 * Hide a child question the parent flight already owns.
 * Alcance stays visible until the operation has calculated it, because the permit requires it.
 */
export function heldByParent(
  field: { key: string },
  parentKeys: ReadonlySet<string> | undefined,
  parentPayload?: Record<string, unknown> | null,
): boolean {
  if (
    !parentKeys ||
    parentKeys.size === 0 ||
    !HELD_BY_PARENT.has(field.key) ||
    !parentKeys.has(field.key)
  ) {
    return false;
  }
  if (field.key !== 'scope') return true;
  const scope = parentPayload?.scope;
  return typeof scope === 'string' && scope.trim() !== '';
}

/**
 * Agrupa los campos por el paso que el tipo les asigna. Un campo sin paso,
 * o con un paso que el tipo ya no tiene, sigue en el formulario general.
 * La tripulación fija, la regulación y la falla del reporte no se vuelven a pedir en el paso.
 */
export function groupStepFields(
  fields: FieldDef[],
  steps: Pick<StepDef, 'code'>[],
  typeCode?: string | null,
): Map<string, FieldDef[]> {
  const codes = new Set(steps.map((step) => step.code));
  const grouped = new Map<string, FieldDef[]>();

  for (const field of [...fields].sort((a, b) => a.sort_order - b.sort_order)) {
    if (alreadyKnown(field, typeCode)) continue;
    const code = field.step_code?.trim();
    if (!code || !codes.has(code)) continue;
    const own = grouped.get(code) ?? [];
    own.push(field);
    grouped.set(code, own);
  }

  return grouped;
}

/**
 * El siguiente paso espera a que se registre el anterior, sea de quien sea.
 * El reporte técnico se llena así: un paso abierto, el resto cerrado.
 */
export function blockedByEarlierStep(
  step: Pick<StepDef, 'code' | 'sort_order'>,
  steps: Pick<StepDef, 'code' | 'sort_order'>[],
  decided: ReadonlySet<string>,
): boolean {
  return steps.some(
    (earlier) =>
      earlier.code !== step.code &&
      earlier.sort_order < step.sort_order &&
      !decided.has(earlier.code),
  );
}

/**
 * Un paso posterior del mismo rol espera a que se registre el anterior de ese rol.
 * El paso de otro rol no cuenta: quien puede actuar por todos abre el primero
 * pendiente de cada rol sin esperar a los demás.
 */
export function blockedByEarlierRoleStep(
  step: Pick<StepDef, 'code' | 'role_id' | 'sort_order'>,
  steps: Pick<StepDef, 'code' | 'role_id' | 'sort_order'>[],
  decided: ReadonlySet<string>,
  canAct: (candidate: Pick<StepDef, 'code' | 'role_id' | 'sort_order'>) => boolean,
): boolean {
  const roleId = step.role_id ?? null;
  return steps.some(
    (earlier) =>
      earlier.code !== step.code &&
      (earlier.role_id ?? null) === roleId &&
      earlier.sort_order < step.sort_order &&
      canAct(earlier) &&
      !decided.has(earlier.code),
  );
}

export interface StepViewer {
  role_id?: string | null;
  role_code?: string | null;
  location?: string | null;
  /** Ausente o verdadero: el rol coordina y ve el flujo completo. */
  sees_full_ticket?: boolean;
  /** tickets.decide_any: puede aceptar el paso de otro rol, así que lo ve. */
  canActForOthers?: boolean;
}

/** Un rol que no ve todo el ticket solo recibe los pasos de su rol. */
const FBO_STEPS = new Set(['avsec', 'sign_avsec']);

/** AVSEC entra solo cuando la salida va por un FBO. */
export function applicableSteps<T extends { code: string }>(
  steps: T[],
  payload: { fbo_processed?: unknown; fbo_name?: unknown } | null | undefined,
): T[] {
  if (payload?.fbo_processed === true && payload.fbo_name) return steps;
  return steps.filter((step) => !FBO_STEPS.has(step.code));
}

/** Capitán y copiloto registran los mismos pasos operativos. La firma es personal. */
export const FLIGHT_CREW = new Set(['pilot', 'copilot']);

export function sharesOperationalStep(
  roleCode: string | null | undefined,
  stepRoleCode: string | null | undefined,
  signature = false,
): boolean {
  if (signature || !roleCode || !stepRoleCode || roleCode === stepRoleCode) return false;
  return FLIGHT_CREW.has(roleCode) && FLIGHT_CREW.has(stepRoleCode);
}

/**
 * La tripulación solo escribe lo suyo: un campo de un paso de su rol (o del otro asiento),
 * o un campo suelto que nombra un permiso que tiene. El servidor aplica la misma regla.
 */
export function crewOwnsField(
  field: { step_code?: string | null; edit_permission?: string | null },
  steps: ReadonlyArray<{ code: string; role_id?: string | null; role_code?: string | null }>,
  viewer: { role_id?: string | null; role_code?: string | null },
  holds: (permission: string) => boolean,
): boolean {
  const stepCode = field.step_code?.trim();
  if (stepCode) {
    const step = steps.find((item) => item.code === stepCode);
    return Boolean(
      step &&
        ((step.role_id && step.role_id === viewer.role_id) ||
          sharesOperationalStep(viewer.role_code, step.role_code)),
    );
  }
  return Boolean(field.edit_permission && holds(field.edit_permission));
}

export function visibleSteps<
  T extends {
    code: string;
    role_id?: string | null;
    role_code?: string | null;
    requires_signature?: boolean;
  },
>(steps: T[], viewer: StepViewer): T[] {
  if (viewer.sees_full_ticket !== false || viewer.canActForOthers) return steps;
  return steps.filter(
    (step) =>
      !step.role_id ||
      step.role_id === viewer.role_id ||
      sharesOperationalStep(viewer.role_code, step.role_code, Boolean(step.requires_signature)),
  );
}

const PLANNING = 'planning';

/** La ruta del alta. En Planificación se vuelve a mostrar con el mismo editor. */
export const PLANNING_ROUTE_KEYS = [
  'origin',
  'date',
  'departure_time',
  'destination',
  'destination_date',
  'destination_time',
  'return_date',
  'return_time',
  'return_arrival_date',
  'return_arrival_time',
  'return_origin',
  'return_destination',
  'overnight_date',
  'overnight_from',
  'overnight_from_time',
  'overnight_until',
  'overnight_until_time',
  'exclusive_hold',
  'stops',
  'boarding',
  'return_airport',
  'leg_alternates',
] as const;

const PLANNING_ROUTE = new Set<string>(PLANNING_ROUTE_KEYS);

/** La condición abre escalas, vuelta y pernocta dentro del mismo editor del alta. */
const PLANNING_LEAD = ['service_condition'] as const;

/**
 * Planificación muestra la ruta del alta además de sus propias marcas.
 * La condición va primero: sin ella el editor no abre las escalas.
 */
export function fieldsForPlanning<T extends { key: string }>(all: readonly T[], own: readonly T[]): T[] {
  const hasLegAlternates = [...all, ...own].some((field) => field.key === 'leg_alternates');
  const kept = own.filter((field) => field.key !== 'alternate' || !hasLegAlternates);
  const seen = new Set(kept.map((field) => field.key));
  const leadKeys = new Set<string>(PLANNING_LEAD);
  const lead = all.filter((field) => leadKeys.has(field.key) && !seen.has(field.key));
  const route = all.filter((field) => (PLANNING_ROUTE.has(field.key) || field.key === 'off_base') && !seen.has(field.key));
  return [...lead, ...route, ...kept];
}

const OFF_BASE_FIELDS = new Set([
  'off_base', 'off_base_fuel_liters', 'off_base_fuel_entries',
  'off_base_fuel_file', 'off_base_fuel_slip', 'off_base_catering',
]);

/** A confirmed base fueling covers preflight. Existing initial off-base records can still be completed. */
export function fieldsForPreflight<T extends { key: string }>(
  own: readonly T[],
  payload: Record<string, unknown>,
  decisions: readonly Pick<Decision, 'step_code' | 'decision'>[],
): T[] {
  const baseConfirmed = confirmedGroundFuel(payload, decisions) !== null;
  const initialOffBase = payload.off_base === true && !decisions.some((item) => item.step_code === 'preflight' && item.decision === 'done');
  return own.filter((field) => !baseConfirmed || initialOffBase || !OFF_BASE_FIELDS.has(field.key));
}

/** Legacy “real time” / free-text route fields — the route editor replaces them. */
const REQUIREMENTS_HIDDEN = new Set([
  'flight_time',
  'route_note',
  'aircraft_reported',
  'actual_departure',
  'actual_arrival',
  'arrival_next_day',
  'operated_minutes',
  'actt',
]);

/**
 * Requisitos ajusta la misma ruta de planificación (horas y tramos como se volaron).
 * Minutos operados y ACTT se calculan solos. La bitácora queda en auditoría.
 */
export function fieldsForRequirements<T extends { key: string }>(
  all: readonly T[],
  own: readonly T[],
): T[] {
  const kept = own.filter((field) => !REQUIREMENTS_HIDDEN.has(field.key));
  const seen = new Set(kept.map((field) => field.key));
  const route = all.filter((field) => (PLANNING_ROUTE.has(field.key) || field.key === 'service_condition' || ['off_base', 'off_base_fuel_liters', 'off_base_fuel_entries', 'off_base_fuel_file', 'off_base_catering'].includes(field.key)) && !seen.has(field.key));
  return [...route, ...kept];
}

const REPORT_FLIGHT_FIELDS = new Set(['actual_departure', 'actual_arrival', 'arrival_next_day', 'operated_minutes', 'actt']);

/** A technical report records findings. Flight times and ACTT belong to the operation. */
export function crewReportFields<T extends { key: string }>(fields: readonly T[]): T[] {
  return fields.filter((field) => !REPORT_FLIGHT_FIELDS.has(field.key));
}

export interface FlowView<T> {
  steps: T[];
  /** Paso visible en solo lectura. Una lista vacía muestra todos sus campos. */
  quiet: ReadonlyMap<string, readonly string[]>;
}

/**
 * Planificación y Apoyo en tierra no se quitan.
 * Capitán y copiloto registran Planificación.
 * Apoyo en tierra ve la ruta y el combustible previsto, en solo lectura.
 */
export function flowStepsForViewer<
  T extends {
    code: string;
    role_id?: string | null;
    role_code?: string | null;
    requires_signature?: boolean;
  },
>(steps: T[], viewer: StepViewer, payload: { fbo_processed?: unknown; fbo_name?: unknown } | null | undefined, decisions: readonly Pick<Decision, 'step_code' | 'decision'>[] = []): FlowView<T> {
  const hasPreflightFindings = Array.isArray((payload as Record<string, unknown> | null)?.preflight_findings) && ((payload as Record<string, unknown>).preflight_findings as unknown[]).length > 0;
  const data = payload as Record<string, unknown> | null | undefined;
  const legacyCompletedFlight = !Array.isArray(data?.preflight_findings) && !decisions.some((decision) => decision.step_code === 'preflight') && Boolean(
    data?.actual_departure || data?.actual_arrival || decisions.some((decision) => decision.step_code === 'requirements' && decision.decision === 'done'),
  );
  const applicable = applicableSteps(steps, payload).filter((step) => (step.code !== 'preflight_clearance' || hasPreflightFindings) && (step.code !== 'preflight' || !legacyCompletedFlight));
  const visible = visibleSteps(applicable, viewer);
  const seen = new Set(visible.map((step) => step.code));
  const quiet = new Map<string, readonly string[]>();
  const planning = applicable.find((step) => step.code === PLANNING);
  if (planning && !viewer.canActForOthers && viewer.role_code === 'ground') {
    if (!seen.has(PLANNING)) visible.push(planning);
    quiet.set(PLANNING, ['planned_fuel', 'fbo_services']);
  }
  const addQuiet = (code: string, keys: string[]) => {
    const step = applicable.find((item) => item.code === code);
    if (!step || seen.has(code)) return;
    visible.push(step);
    seen.add(code);
    quiet.set(code, keys);
  };
  if (!viewer.canActForOthers && viewer.role_code === 'maintenance') {
    addQuiet('report', ['has_finding', 'system', 'ata_chapter', 'ata_failure_code', 'description', 'observations']);
    if (hasPreflightFindings) addQuiet('preflight', ['crew_inspection', 'preflight_findings', 'preflight_detail', 'preflight_ata_chapter']);
  }
  if (!viewer.canActForOthers && FLIGHT_CREW.has(viewer.role_code ?? '') && hasPreflightFindings) {
    addQuiet('preflight_clearance', ['preflight_maintenance_note', 'preflight_airworthy']);
  }
  const order = new Map(applicable.map((step, index) => [step.code, index]));
  visible.sort((a, b) => (order.get(a.code) ?? 0) - (order.get(b.code) ?? 0));
  return { steps: visible, quiet };
}

/** Campos del reporte que este rol llena. El paso de otro rol no se muestra. */
export function ownStepFields<T extends { step_code?: string | null }>(
  fields: T[],
  steps: Array<{ code: string; role_id?: string | null }>,
  viewer: StepViewer,
  payload?: { fbo_processed?: unknown; fbo_name?: unknown } | null,
): T[] {
  const codes = new Set(
    applicableSteps(visibleSteps(steps, viewer), payload).map((step) => step.code),
  );
  return fields.filter((field) => {
    const code = field.step_code?.trim();
    return Boolean(code && codes.has(code));
  });
}

export function stepOwnedKeys(
  fields: FieldDef[],
  steps: Pick<StepDef, 'code'>[],
  typeCode?: string | null,
): Set<string> {
  const keys = new Set<string>();
  for (const own of groupStepFields(fields, steps, typeCode).values()) {
    for (const field of own) keys.add(field.key);
  }
  return keys;
}

/**
 * Roles que pueden cambiar el estado cuando el tipo reparte campos en pasos.
 * Null: no hay reparto, o ningún campo de paso restringe la edición, así que
 * quien puede editar el ticket también mueve el estado.
 */
export function statusRoleIds(
  fields: FieldDef[],
  steps: Pick<StepDef, 'code' | 'role_id'>[],
  typeCode?: string | null,
): Set<string> | null {
  const grouped = groupStepFields(fields, steps, typeCode);
  if (grouped.size === 0) return null;
  const roles = new Set<string>();
  for (const [code, own] of grouped) {
    if (!own.some((field) => field.edit_permission)) continue;
    const roleId = steps.find((step) => step.code === code)?.role_id;
    if (roleId) roles.add(roleId);
  }
  return roles.size > 0 ? roles : null;
}

/** Texto ya guardado. Un checkbox sin marcar no aporta nada que mostrar. */
export function formatStepValue(field: FieldDef, value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  if (field.type === 'checkbox') return value === true ? 'yes' : null;
  if (field.type === 'checkbox_group' && Array.isArray(value)) {
    return value.length > 0 ? value.map((item) => field.options?.find((option) => option.value === String(item))?.label ?? String(item)).join(', ') : null;
  }
  if (field.type === 'select') {
    const match = field.options?.find((option) => option.value === String(value));
    return match?.label ?? String(value);
  }
  return String(value);
}
