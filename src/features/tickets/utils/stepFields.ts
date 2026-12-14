import { FieldDef, StepDef } from '../types/ticket.types';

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
    (field.key === 'ata_failure_code' || field.key === 'failure_description')
  );
}

/** A child asks this again even though the parent flight already has the field. */
const HELD_BY_PARENT = new Set(['actual_departure', 'scope']);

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
  payload: { fbo_processed?: unknown } | null | undefined,
): T[] {
  if (payload?.fbo_processed === true) return steps;
  return steps.filter((step) => !FBO_STEPS.has(step.code));
}

export function visibleSteps<T extends { code: string; role_id?: string | null }>(
  steps: T[],
  viewer: StepViewer,
): T[] {
  if (viewer.sees_full_ticket !== false || viewer.canActForOthers) return steps;
  return steps.filter((step) => !step.role_id || step.role_id === viewer.role_id);
}

/** Campos del reporte que este rol llena. El paso de otro rol no se muestra. */
export function ownStepFields<T extends { step_code?: string | null }>(
  fields: T[],
  steps: Array<{ code: string; role_id?: string | null }>,
  viewer: StepViewer,
  payload?: { fbo_processed?: unknown } | null,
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
    return value.length > 0 ? value.map(String).join(', ') : null;
  }
  if (field.type === 'select') {
    const match = field.options?.find((option) => option.value === String(value));
    return match?.label ?? String(value);
  }
  return String(value);
}
