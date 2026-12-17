/** Ticket types whose create permission is not covered by the global `tickets.create`. */
export const EXCLUSIVE_CREATE_TYPES = new Set(['operation']);

export function isExclusiveCreate(code: string): boolean {
  const prefix = 'tickets.create.';
  return code.startsWith(prefix) && EXCLUSIVE_CREATE_TYPES.has(code.slice(prefix.length));
}

export interface PermissionGroup<T extends { code: string; name: string; description?: string }> {
  /** The two-part action, when the catalog has one. */
  base: T | null;
  code: string;
  name: string;
  scopes: T[];
}

/**
 * Module → action → ticket type. A three-part code (`tickets.create.operation`)
 * hangs under its action (`tickets.create`) so each type is visible on its own.
 */
export function groupModulePermissions<
  T extends { code: string; name: string; description?: string },
>(
  items: T[],
): PermissionGroup<T>[] {
  const bases = items.filter((item) => item.code.split('.').length === 2);
  const baseCodes = new Set(bases.map((item) => item.code));
  const scopes = new Map<string, T[]>();
  const loose: T[] = [];

  for (const item of items) {
    if (item.code.split('.').length === 2) continue;
    const parts = item.code.split('.');
    const baseCode = parts.length >= 2 ? `${parts[0]}.${parts[1]}` : item.code;
    if (!baseCodes.has(baseCode)) {
      loose.push(item);
      continue;
    }
    const list = scopes.get(baseCode) ?? [];
    list.push(item);
    scopes.set(baseCode, list);
  }

  const groups: PermissionGroup<T>[] = bases.map((base) => ({
    base,
    code: base.code,
    name: base.name,
    scopes: scopes.get(base.code) ?? [],
  }));
  for (const item of loose) {
    groups.push({ base: item, code: item.code, name: item.name, scopes: [] });
  }
  return groups;
}

/** Label after the verb, e.g. "Crear · Operación aérea" → "Operación aérea". */
export function scopeLabel(name: string): string {
  const tail = name.split('·').pop()?.trim();
  return tail || name;
}
