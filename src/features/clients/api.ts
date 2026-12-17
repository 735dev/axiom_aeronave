import { apiAxios } from '@/shared/api/api';
import { handleErrorAxios, handleMessageAxios, isSuccessfully, qs } from '@/shared/api/handlers';
import { ApiResult, Paginated } from '@/shared/api/types';
import { Client, ClientPayload, Person, PersonPayload } from './types';

export interface ClientQuery {
  q?: string;
  kind?: string;
  is_active?: boolean;
  page?: number;
  limit?: number;
}

export interface PersonQuery {
  q?: string;
  client_id?: string;
  is_active?: boolean;
  page?: number;
  limit?: number;
}

export async function getClients(params: ClientQuery): Promise<ApiResult<Paginated<Client>>> {
  try {
    const res = await apiAxios.get({ url: `/clients/?${qs({ ...params })}` });
    if (isSuccessfully(res.status, res.data, 'links')) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function createClient(input: ClientPayload): Promise<ApiResult<Client>> {
  try {
    const res = await apiAxios.post({ url: '/clients/', data: input as never });
    if (isSuccessfully(res.status, res.data, 'id')) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function updateClient(
  id: string,
  input: Partial<ClientPayload>,
): Promise<ApiResult<Client>> {
  try {
    const res = await apiAxios.patch({ url: `/clients/${id}/`, data: input as never });
    if (isSuccessfully(res.status, res.data, 'id')) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function getPersons(params: PersonQuery): Promise<ApiResult<Paginated<Person>>> {
  try {
    const res = await apiAxios.get({ url: `/persons/?${qs({ ...params })}` });
    if (isSuccessfully(res.status, res.data, 'links')) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function createPerson(input: PersonPayload): Promise<ApiResult<Person>> {
  try {
    const res = await apiAxios.post({ url: '/persons/', data: input as never });
    if (isSuccessfully(res.status, res.data, 'id')) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

/** Authenticated bytes of a person's archived document. The new tab cannot send the token. */
export async function fetchPersonFile(id: string, stored: string): Promise<ApiResult<Blob>> {
  try {
    const res = await apiAxios.get({
      url: `/persons/${id}/files/${encodeURIComponent(stored)}/`,
      config: { responseType: 'blob' },
    });
    if (res.status >= 200 && res.status < 300 && res.data instanceof Blob) {
      return { ok: true, data: res.data };
    }
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function uploadPersonFile(
  id: string,
  kind: string,
  file: File,
): Promise<ApiResult<Person>> {
  const body = new FormData();
  body.set('kind', kind);
  body.set('file', file);
  try {
    const res = await apiAxios.post({ url: `/persons/${id}/files/`, data: body });
    if (isSuccessfully(res.status, res.data, 'id')) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function updatePerson(
  id: string,
  input: Partial<PersonPayload>,
): Promise<ApiResult<Person>> {
  try {
    const res = await apiAxios.patch({ url: `/persons/${id}/`, data: input as never });
    if (isSuccessfully(res.status, res.data, 'id')) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}
