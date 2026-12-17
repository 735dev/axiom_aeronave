import { useCallback } from 'react';
import { useCan } from '@/shared/hooks/useCan';
import { EXCLUSIVE_CREATE_TYPES } from './permissionGroups';
import { PERMISSIONS } from './permissions';

export type TypeAction = 'view' | 'create' | 'edit';

const GLOBAL: Record<TypeAction, string> = {
  view: PERMISSIONS.ticketsView,
  create: PERMISSIONS.ticketsCreate,
  edit: PERMISSIONS.ticketsEdit,
};

/** Código del permiso derivado de un tipo: tickets.create.<tipo>. */
export function typePermissionCode(action: TypeAction, typeCode: string): string {
  return `${GLOBAL[action]}.${typeCode}`;
}

/**
 * Acceso por tipo de ticket. El permiso global habilita los tipos ordinarios;
 * el permiso derivado habilita solo el suyo. Un tipo de alta exclusiva
 * (la operación) ignora el permiso global: hace falta `tickets.create.<tipo>`.
 * Un tipo nuevo queda gobernado sin tocar código, salvo que se sume a
 * EXCLUSIVE_CREATE_TYPES.
 */
export function useTypeAccess() {
  const { can } = useCan();

  const canForType = useCallback(
    (action: TypeAction, typeCode: string) => {
      const derived = can(typePermissionCode(action, typeCode));
      if (action === 'create' && EXCLUSIVE_CREATE_TYPES.has(typeCode)) return derived;
      return can(GLOBAL[action]) || derived;
    },
    [can],
  );

  return { canForType };
}
