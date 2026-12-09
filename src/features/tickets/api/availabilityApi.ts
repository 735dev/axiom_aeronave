import { apiAxios } from '@/shared/api/api';
import { handleErrorAxios, handleMessageAxios, isSuccessfully, qs } from '@/shared/api/handlers';
import { ApiResult } from '@/shared/api/types';
import { BusyWindow } from '../utils/occupation';

export async function getAvailability(query: {
  aircraft?: string;
  documents?: string[];
  exclude?: string;
}): Promise<ApiResult<{ windows: BusyWindow[] }>> {
  const params = {
    aircraft: query.aircraft || undefined,
    documents:
      query.documents && query.documents.length > 0 ? query.documents.join(',') : undefined,
    exclude: query.exclude || undefined,
  };
  try {
    const res = await apiAxios.get({ url: `/tickets/availability/?${qs(params)}` });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'windows')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (error) {
    return handleErrorAxios(error as never);
  }
}
