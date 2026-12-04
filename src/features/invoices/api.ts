import { apiAxios } from '@/shared/api/api';
import { handleErrorAxios, handleMessageAxios, isSuccessfully, qs } from '@/shared/api/handlers';
import { ApiResult } from '@/shared/api/types';

export interface InvoiceTicket {
  ticket_id: string;
  code: string;
  title: string;
}

export interface Invoice {
  id: string;
  number: string;
  client_id: string;
  client_name: string;
  note?: string | null;
  tickets: InvoiceTicket[];
  created_at: string;
}

export interface InvoiceCandidate {
  id: string;
  code: string;
  title: string;
}

export async function getInvoiceForTicket(ticketId: string): Promise<ApiResult<Invoice | null>> {
  try {
    const res = await apiAxios.get({ url: `/invoices/for-ticket/${ticketId}/` });
    if (isSuccessfully(res.status, res.data, 'invoice')) {
      return { ok: true, data: (res.data as { invoice: Invoice | null }).invoice };
    }
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function getInvoiceCandidates(clientId: string): Promise<ApiResult<InvoiceCandidate[]>> {
  try {
    const res = await apiAxios.get({ url: `/invoices/candidates/?${qs({ client_id: clientId })}` });
    if (isSuccessfully(res.status, res.data)) return { ok: true, data: res.data as InvoiceCandidate[] };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function createInvoice(ticketIds: string[], note: string): Promise<ApiResult<Invoice>> {
  try {
    const res = await apiAxios.post({
      url: '/invoices/',
      data: { ticket_ids: ticketIds, note: note.trim() || null } as never,
    });
    if (isSuccessfully(res.status, res.data, 'id')) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function addInvoiceTicket(invoiceId: string, ticketId: string): Promise<ApiResult<Invoice>> {
  try {
    const res = await apiAxios.post({
      url: `/invoices/${invoiceId}/tickets/`,
      data: { ticket_id: ticketId } as never,
    });
    if (isSuccessfully(res.status, res.data, 'id')) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function removeInvoiceTicket(invoiceId: string, ticketId: string): Promise<ApiResult<Invoice>> {
  try {
    const res = await apiAxios.delete({ url: `/invoices/${invoiceId}/tickets/${ticketId}/` });
    if (isSuccessfully(res.status, res.data, 'id')) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}
