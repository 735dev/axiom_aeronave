import { apiAxios } from '@/shared/api/api';
import { handleErrorAxios, handleMessageAxios, isSuccessfully, qs } from '@/shared/api/handlers';
import { ApiResult, Paginated } from '@/shared/api/types';
import { ImportResult } from '@/shared/utils/importRows';
import { invalidateCatalogOptions } from './optionsCache';
import { CatalogDefinition, CatalogItem, CatalogKey } from '../types/catalog.types';

export interface CatalogItemsQuery {
  catalog: CatalogKey;
  q?: string;
  is_active?: boolean;
  page?: number;
  limit?: number;
}

export interface CatalogItemPayload {
  catalog: CatalogKey;
  code?: string;
  name: string;
  extra?: string;
  control?: string;
  runway_length_m?: number | null;
}

export interface UserOption {
  value: string;
  label: string;
}

/** Personas activas de un rol (capitanes, por ejemplo): solo el nombre sale del servidor. */
export async function getUserOptions(role: string): Promise<ApiResult<UserOption[]>> {
  try {
    const res = await apiAxios.get({ url: `/user-options/?${qs({ role })}` });
    if (isSuccessfully(res.status)) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function getCatalogs(): Promise<ApiResult<CatalogDefinition[]>> {
  try {
    const res = await apiAxios.get({ url: '/catalogs/' });
    if (isSuccessfully(res.status)) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function getCatalogItems(
  params: CatalogItemsQuery,
): Promise<ApiResult<Paginated<CatalogItem>>> {
  try {
    const res = await apiAxios.get({ url: `/catalog-items/?${qs({ ...params })}` });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'links')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export interface DailyRateSync extends CatalogItem {
  created: boolean;
}

/** Official dollar and euro quotes for today. Creates the day, or replaces it. */
export async function syncDailyRate(): Promise<ApiResult<DailyRateSync>> {
  try {
    const res = await apiAxios.post({ url: '/exchange-rate/sync/' });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'id')) {
      invalidateCatalogOptions();
      return { ok: true, data: body };
    }
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function createCatalogItem(input: CatalogItemPayload): Promise<ApiResult<CatalogItem>> {
  try {
    const res = await apiAxios.post({ url: '/catalog-items/', data: { ...input } as never });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'id')) {
      invalidateCatalogOptions();
      return { ok: true, data: body };
    }
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function updateCatalogItem(
  id: string,
  input: Partial<CatalogItemPayload> & { is_active?: boolean },
): Promise<ApiResult<CatalogItem>> {
  try {
    const res = await apiAxios.patch({ url: `/catalog-items/${id}/`, data: { ...input } as never });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'id')) {
      invalidateCatalogOptions();
      return { ok: true, data: body };
    }
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function deleteCatalogItem(id: string): Promise<ApiResult<{ deleted: true }>> {
  try {
    const res = await apiAxios.delete({ url: `/catalog-items/${id}/` });
    if (res.status === 204) {
      invalidateCatalogOptions();
      return { ok: true, data: { deleted: true } };
    }
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

/** `dryRun` valida sin escribir. Importar cambia las listas de los formularios: se invalida la caché. */
export async function importCatalogItems(
  catalog: CatalogKey,
  rows: Record<string, string>[],
  dryRun: boolean,
): Promise<ApiResult<ImportResult>> {
  try {
    const res = await apiAxios.post({
      url: '/catalog-items/import/',
      data: { catalog, rows, dry_run: dryRun } as never,
    });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'errors')) {
      if (!dryRun) invalidateCatalogOptions();
      return { ok: true, data: body };
    }
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}
