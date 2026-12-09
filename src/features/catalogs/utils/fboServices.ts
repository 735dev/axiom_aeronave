import { createCatalogItem, deleteCatalogItem, getCatalogItems, updateCatalogItem } from '../api/catalogsApi';
import { fetchAllPages } from '@/shared/utils/fetchAllPages';

export interface FboServiceDraft {
  key: string;
  id?: string;
  code?: string;
  name: string;
}

export interface StoredFboService {
  id: string;
  code: string;
  name: string;
  extra?: string | null;
}

export type FboServiceChange =
  | { kind: 'create'; code: string; name: string; extra: string }
  | { kind: 'update'; id: string; name: string; extra: string }
  | { kind: 'delete'; id: string };

export type FboServicePlanError = 'short' | 'duplicate';

/** ASCII slug, same idea as the API code generator. */
export function serviceSlug(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** A code unique in the service catalog. It stays put when the name changes. */
export function fboServiceCode(fboCode: string, name: string, taken: ReadonlySet<string>): string {
  const owner = fboCode.trim().slice(0, 40);
  const room = Math.max(1, 60 - owner.length - 2);
  const slug = serviceSlug(name).slice(0, room) || 's';
  let code = `${owner}__${slug}`.slice(0, 60);
  let n = 2;
  while (taken.has(code) && n < 50) {
    const suffix = `_${n}`;
    code = `${owner}__${slug}`.slice(0, 60 - suffix.length) + suffix;
    n += 1;
  }
  return code;
}

export function planFboServices(
  stored: StoredFboService[],
  drafts: FboServiceDraft[],
  removedIds: readonly string[],
  fboCode: string,
): { error: FboServicePlanError | null; changes: FboServiceChange[] } {
  const removed = new Set(removedIds);
  const kept = drafts.filter((row) => !row.id || !removed.has(row.id));
  const named = kept.filter((row) => row.name.trim() !== '');
  if (named.some((row) => row.name.trim().length < 2)) return { error: 'short', changes: [] };
  const seen = new Set<string>();
  for (const row of named) {
    const key = row.name.trim().toLocaleLowerCase('es');
    if (seen.has(key)) return { error: 'duplicate', changes: [] };
    seen.add(key);
  }

  const changes: FboServiceChange[] = [];
  for (const id of removed) {
    if (stored.some((row) => row.id === id)) changes.push({ kind: 'delete', id });
  }
  const taken = new Set(stored.filter((row) => !removed.has(row.id)).map((row) => row.code));
  for (const row of named) {
    const name = row.name.trim();
    if (!row.id) {
      const code = fboServiceCode(fboCode, name, taken);
      taken.add(code);
      changes.push({ kind: 'create', code, name, extra: fboCode });
      continue;
    }
    const current = stored.find((item) => item.id === row.id);
    if (!current) continue;
    if (current.name !== name || (current.extra ?? '') !== fboCode) {
      changes.push({ kind: 'update', id: row.id, name, extra: fboCode });
    }
  }
  return { error: null, changes };
}

export function draftsFromStored(rows: StoredFboService[]): FboServiceDraft[] {
  return rows.map((row) => ({ key: row.id, id: row.id, code: row.code, name: row.name }));
}

export async function loadFboServices(
  fboCode: string,
): Promise<{ ok: true; rows: StoredFboService[] } | { ok: false }> {
  const all = await fetchAllPages(
    (params: { page: number; limit: number }) => getCatalogItems({ ...params, catalog: 'fbo_services' }),
    {},
  );
  if (!all.ok) return { ok: false };
  return {
    ok: true,
    rows: all.data.rows
      .filter((row) => row.extra === fboCode)
      .map((row) => ({ id: row.id, code: row.code, name: row.name, extra: row.extra })),
  };
}

export async function applyFboServiceChanges(changes: FboServiceChange[]): Promise<boolean> {
  for (const change of changes) {
    if (change.kind === 'delete') {
      const res = await deleteCatalogItem(change.id);
      if (!res.ok) return false;
      continue;
    }
    if (change.kind === 'update') {
      const res = await updateCatalogItem(change.id, { name: change.name, extra: change.extra });
      if (!res.ok) return false;
      continue;
    }
    const res = await createCatalogItem({
      catalog: 'fbo_services',
      code: change.code,
      name: change.name,
      extra: change.extra,
    });
    if (!res.ok) return false;
  }
  return true;
}

export async function deleteServicesOfFbo(fboCode: string): Promise<boolean> {
  const loaded = await loadFboServices(fboCode);
  if (!loaded.ok) return false;
  return applyFboServiceChanges(loaded.rows.map((row) => ({ kind: 'delete', id: row.id })));
}
