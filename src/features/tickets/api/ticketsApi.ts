import { ExpenseForecast } from '../types/forecast.types';
import { uploadPersonFile } from '@/features/clients/api';
import { isMinor, isUnderTen, mergeDocuments, todayIso } from '@/features/clients/personRules';
import { AuditEvent } from '@/features/audit/types/audit.types';
import { apiAxios } from '@/shared/api/api';
import { IDEMPOTENCY_HEADER, newIdempotencyKey } from '@/shared/offline/idempotency';
import { toAttachmentInput } from '../utils/prepareFile';
import { handleErrorAxios, handleMessageAxios, isSuccessfully, qs } from '@/shared/api/handlers';
import { ApiResult, Paginated } from '@/shared/api/types';
import { env } from '@/shared/config/env';
import { uploadBody } from '@/shared/api/upload';
import {
  Attachment,
  BusinessRule,
  DecisionValue,
  ExpenseTotals,
  TicketActivity,
  Extraction,
  Passenger,
  Relation,
  Ticket,
  TicketType,
} from '../types/ticket.types';

export interface TicketsQuery {
  q?: string;
  status_code?: string;
  type_code?: string;
  parent_id?: string;
  assigned_role_id?: string;
  /** "Mis misiones": lo asignado a quien consulta o, sin responsable puntual, a su rol. */
  mine?: boolean;
  is_root?: boolean;
  open?: boolean;
  aircraft?: string;
  /** Rango de creación, `YYYY-MM-DD`. */
  from?: string;
  to?: string;
  page?: number;
  limit?: number;
}

export interface CreateTicketPayload {
  type_code: string;
  title: string;
  parent_id?: string;
  assigned_role_id?: string;
  assigned_user_id?: string;
  due_at?: string;
  relations?: Relation[];
  payload: Record<string, unknown>;
  client_id?: string | null;
  passengers?: Array<Pick<Passenger, 'full_name' | 'document'> & Partial<Passenger>>;
}

export interface UpdateTicketPayload {
  status_code?: string;
  payload?: Record<string, unknown>;
  assigned_role_id?: string;
  /** `null` lo deja en manos del rol responsable. */
  assigned_user_id?: string | null;
  comment?: string;
  client_id?: string | null;
}

export interface DecisionPayload {
  step_code: string;
  decision: DecisionValue;
  observation?: string;
}

export async function getTickets(params: TicketsQuery): Promise<ApiResult<Paginated<Ticket>>> {
  try {
    const res = await apiAxios.get({ url: `/tickets/?${qs({ ...params })}` });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'links')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function getTicket(id: string): Promise<ApiResult<Ticket>> {
  try {
    const res = await apiAxios.get({ url: `/tickets/${id}/` });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'id')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

/** Lo que se espera gastar en un vuelo, antes de pagarlo. */
export async function getExpenseForecast(id: string): Promise<ApiResult<ExpenseForecast>> {
  try {
    const res = await apiAxios.get({ url: `/tickets/${id}/expense-forecast/` });
    if (isSuccessfully(res.status, res.data, 'lines')) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

/** Historial de un ticket: lo puede leer cualquiera que vea el ticket. */
export async function getTicketHistory(
  id: string,
  page = 1,
  limit = 100,
): Promise<ApiResult<Paginated<AuditEvent>>> {
  try {
    const res = await apiAxios.get({ url: `/tickets/${id}/history/?${qs({ page, limit })}` });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'links')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function createTicket(
  input: CreateTicketPayload,
  idempotencyKey?: string,
): Promise<ApiResult<Ticket>> {
  try {
    const res = await apiAxios.post({
      url: '/tickets/',
      data: { ...input } as never,
      config: idempotencyKey ? { headers: { [IDEMPOTENCY_HEADER]: idempotencyKey } } : undefined,
    });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'id')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function updateTicket(
  id: string,
  input: UpdateTicketPayload,
): Promise<ApiResult<Ticket>> {
  try {
    const res = await apiAxios.patch({ url: `/tickets/${id}/`, data: { ...input } as never });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'id')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export interface Assignee {
  id: string;
  full_name: string;
  role_name: string;
}

/** Personas activas que pueden abrir el ticket. */
export async function getAssignees(ticketId: string): Promise<ApiResult<Assignee[]>> {
  try {
    const res = await apiAxios.get({ url: `/tickets/${ticketId}/assignees/` });
    if (isSuccessfully(res.status)) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function decideStep(id: string, input: DecisionPayload): Promise<ApiResult<Ticket>> {
  try {
    const res = await apiAxios.post({ url: `/tickets/${id}/decisions/`, data: { ...input } as never });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'id')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export interface TicketTypesQuery {
  is_active?: boolean;
  is_root?: boolean;
}

export async function getTicketTypes(
  params: TicketTypesQuery = {},
): Promise<ApiResult<TicketType[]>> {
  try {
    const res = await apiAxios.get({ url: `/ticket-types/?${qs({ ...params })}` });
    if (isSuccessfully(res.status)) {
      const types = res.data as TicketType[];
      return {
        ok: true,
        data: types.map((type) => {
          if (type.code === 'operation') {
            return {
              ...type,
              fields: type.fields.map((field) => {
                if (field.key === 'planned_fuel' && field.label === 'Combustible previsto') {
                  return { ...field, label: 'Combustible previsto (litros)' };
                }
                if (field.key === 'aircraft_availability') {
                  return {
                    ...field,
                    label: 'Disponibilidad operativa de la aeronave',
                    width: 'full',
                    help: 'Registro informativo de mantenimiento para futuras operaciones.',
                    options: field.options?.map((option) => {
                      if (option.value === 'available') return { ...option, label: 'Disponible para nuevas operaciones' };
                      if (option.value === 'unavailable') return { ...option, label: 'No disponible para nuevas operaciones' };
                      return option;
                    }),
                  };
                }
                return field;
              }),
            };
          }
          if (type.code === 'technical_report') {
            return { ...type, fields: type.fields.map((field) => ['system', 'ata_failure_code', 'description', 'photo'].includes(field.key)
              ? { ...field, depends_on: 'when:has_finding' } : field) };
          }
          return type;
        }),
      };
    }
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export interface TicketTypePayload {
  name: string;
  code?: string;
  description?: string;
  is_root: boolean;
  child_type_codes: string[];
  default_role_id?: string;
  blocks_parent_close: boolean;
  relation_kinds: string[];
  fields: unknown[];
  statuses: unknown[];
  steps: unknown[];
}

export async function createTicketType(input: TicketTypePayload): Promise<ApiResult<TicketType>> {
  try {
    const res = await apiAxios.post({ url: '/ticket-types/', data: { ...input } as never });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'id')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function updateTicketType(
  id: string,
  input: Partial<TicketTypePayload> & { is_active?: boolean },
): Promise<ApiResult<TicketType>> {
  try {
    const res = await apiAxios.patch({ url: `/ticket-types/${id}/`, data: { ...input } as never });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'id')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function deleteTicketType(id: string): Promise<ApiResult<{ deleted: true }>> {
  try {
    const res = await apiAxios.delete({ url: `/ticket-types/${id}/` });
    if (res.status === 204) return { ok: true, data: { deleted: true } };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export interface TotalsQuery {
  type_code?: string;
  parent_id?: string;
  status_code?: string;
  aircraft?: string;
  from?: string;
  to?: string;
  is_root?: 'true' | 'false';
}

/**
 * Los totales los calcula el backend con el mismo criterio que la lista.
 * Sumar en el cliente daría un número distinto en cuanto haya paginación.
 */
export type ActivityScope = 'operations' | 'work';

export interface ActivityQuery {
  scope: ActivityScope;
  aircraft?: string;
  from?: string;
  to?: string;
}

/** Conteos del mismo universo que la lista. Operaciones o el trabajo asociado. */
export async function getTicketActivity(params: ActivityQuery): Promise<ApiResult<TicketActivity>> {
  try {
    const res = await apiAxios.get({ url: `/tickets/activity/?${qs({ ...params })}` });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'total')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function getTicketTotals(params: TotalsQuery): Promise<ApiResult<ExpenseTotals>> {
  try {
    const res = await apiAxios.get({ url: `/tickets/totals/?${qs({ ...params })}` });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'base_currency')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export interface AttachmentInput {
  name: string;
  mime: string;
  size: number;
  data_url: string;
  /** Qué campo de archivo del tipo justifica este soporte (define su categoría). */
  field_key?: string;
}

export interface AttachmentLink {
  url: string;
  expires_at: string;
}

/** Pide un enlace de descarga del original. Vence en minutos: no se guarda. */
export async function getAttachmentLink(
  ticketId: string,
  fileId: string,
): Promise<ApiResult<AttachmentLink>> {
  try {
    const res = await apiAxios.get({ url: `/tickets/${ticketId}/attachments/${fileId}/download/` });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'url')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function linkOperationReceipt(ticketId: string, fileId: string): Promise<ApiResult<Ticket>> {
  try {
    const res = await apiAxios.post({
      url: `/tickets/${ticketId}/attachments/from-operation/`,
      data: { file_id: fileId },
    });
    if (isSuccessfully(res.status, res.data, 'id')) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function uploadAttachment(
  ticketId: string,
  file: AttachmentInput,
  idempotencyKey?: string,
): Promise<ApiResult<Ticket>> {
  try {
    const res = await apiAxios.post({
      url: `/tickets/${ticketId}/attachments/`,
      data: uploadBody(file, { field_key: file.field_key }) as never,
      config: idempotencyKey ? { headers: { [IDEMPOTENCY_HEADER]: idempotencyKey } } : undefined,
    });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'id')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

/** Lee un comprobante antes de crear el registro, para proponer el renglón ya cargado. */
export async function readReceipt(
  typeCode: string,
  file: AttachmentInput,
): Promise<ApiResult<Extraction>> {
  try {
    const res = await apiAxios.post({
      url: '/attachments/extract/',
      // El servidor lee los bytes de la imagen; el simulador solo el nombre y el tamaño.
      data: (env.useMocks
        ? { type_code: typeCode, name: file.name, mime: file.mime, size: file.size }
        : uploadBody(file, { type_code: typeCode })) as never,
    });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'status')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function validateAttachment(
  ticketId: string,
  fileId: string,
  fields: { key: string; value: string | number }[],
  confirmed: string[] = [],
): Promise<ApiResult<Ticket>> {
  try {
    const res = await apiAxios.post({
      url: `/tickets/${ticketId}/attachments/${fileId}/validate/`,
      data: { fields, confirmed } as never,
    });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'id')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export interface PendingReview {
  ticket_id: string;
  ticket_code: string;
  ticket_title: string;
  type_name: string;
  parent_code?: string;
  file: Attachment;
}

export async function getPendingReviews(params: {
  ticket_id?: string;
  page?: number;
  limit?: number;
}): Promise<ApiResult<Paginated<PendingReview>>> {
  try {
    const res = await apiAxios.get({ url: `/attachments/pending/?${qs({ ...params })}` });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'links')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function getRules(): Promise<ApiResult<BusinessRule[]>> {
  try {
    const res = await apiAxios.get({ url: '/rules/' });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'length')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function createRule(data: Partial<BusinessRule>): Promise<ApiResult<BusinessRule>> {
  try {
    const res = await apiAxios.post({ url: '/rules/', data: data as never });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'id')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

export async function updateRule(
  id: string,
  data: Partial<BusinessRule>,
): Promise<ApiResult<BusinessRule>> {
  try {
    const res = await apiAxios.patch({ url: `/rules/${id}/`, data: data as never });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'id')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

/** El manifiesto no viaja dentro del ticket: es su propio recurso. */
export async function getPassengers(ticketId: string): Promise<ApiResult<Passenger[]>> {
  try {
    const res = await apiAxios.get({ url: `/tickets/${ticketId}/passengers/` });
    if (isSuccessfully(res.status)) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

/** Cuerpo del manifiesto. El día decide menor, permiso y partida. */
export function passengerWrite(person: Passenger, day?: string) {
  const reference = day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : todayIso();
  const minor = isMinor(person.birth_date, reference);
  const withParents = minor ? person.travels_with_parents !== false : null;
  return {
    full_name: person.full_name,
    document: isUnderTen(person.birth_date, reference) ? '' : person.document.replace(/^[VE]$/i, ''),
    nationality: person.nationality || undefined,
    birth_date: person.birth_date || undefined,
    is_foreign: Boolean(person.is_foreign),
    passport_number: person.passport_number || undefined,
    passport_expires_on: person.passport_expires_on || undefined,
    person_id: person.person_id || undefined,
    passport_file_id: person.passport_file_id || undefined,
    is_minor: minor,
    has_disability: Boolean(person.has_disability),
    needs_wheelchair: Boolean(person.needs_wheelchair),
    has_minor_permit: Boolean(person.has_minor_permit),
    birth_record: person.birth_record || undefined,
    documents: (person.documents ?? []).filter((item) => item.number.trim()),
    travels_with_parents: withParents,
    notarized_permit:
      minor && withParents === false ? person.notarized_permit || undefined : undefined,
    disability_note: person.has_disability ? person.disability_note || undefined : undefined,
    traveled: person.traveled ?? null,
    alights_at: person.alights_at || undefined,
    boards_at: person.boards_at || undefined,
    leg: person.leg || undefined,
  };
}

/** Archive selected documents on the person or directly in this operation's manifest. */
export async function uploadDraftPersonFiles(
  ticketId: string,
  drafts: Passenger[],
  saved: Passenger[],
  day?: string,
): Promise<boolean> {
  let ok = true;
  let ticketFiles: Attachment[] | undefined;
  let manifestChanged = false;
  const next = saved.map((person) => ({ ...person, documents: mergeDocuments(person) }));
  for (const draft of drafts) {
    const bag = draft.pending_files;
    if (!bag) continue;
    const loose = (draft.documents ?? []).filter(
      (item) => !['cedula', 'passport', 'birth_record', 'notarized_permit'].includes(item.kind),
    );
    const jobs = [
      bag.birth ? { kind: 'birth_record', file: bag.birth, number: draft.birth_record } : null,
      bag.permit ? { kind: 'notarized_permit', file: bag.permit, number: draft.notarized_permit } : null,
      bag.cedula ? { kind: 'cedula', file: bag.cedula, number: draft.document } : null,
      bag.passport ? { kind: 'passport', file: bag.passport, number: draft.passport_number } : null,
      ...bag.extras.flatMap((file, index) =>
        file ? [{ kind: loose[index]?.kind || 'other', file, number: loose[index]?.number }] : [],
      ),
    ].filter((item): item is { kind: string; file: File; number: string | undefined } => item !== null);
    if (!jobs.length) continue;
    const person = next.find((row) =>
      row.full_name.trim() === draft.full_name.trim().replace(/\s+/g, ' ') &&
      (row.document || '') === (draft.document || '').trim() &&
      (row.passport_number || '') === (draft.passport_number || '').trim(),
    );
    if (!person) {
      ok = false;
      continue;
    }
    for (const job of jobs) {
      if (person.person_id) {
        const uploaded = await uploadPersonFile(person.person_id, job.kind, job.file);
        if (!uploaded.ok) ok = false;
        continue;
      }
      const document = person.documents.find((doc) => doc.kind === job.kind && (!job.number || doc.number === job.number));
      if (!document) {
        ok = false;
        continue;
      }
      if (!ticketFiles) {
        const current = await getTicket(ticketId);
        if (!current.ok) {
          ok = false;
          continue;
        }
        ticketFiles = current.data.files;
      }
      try {
        const prepared = await toAttachmentInput(job.file);
        const name = `${person.full_name.slice(0, 60)} - ${job.kind} - ${prepared.name.slice(-100)}`;
        const known = new Set(ticketFiles.map((file) => file.id));
        const uploaded = await uploadAttachment(
          ticketId,
          { ...prepared, name, field_key: 'passenger_document' },
          newIdempotencyKey(),
        );
        if (!uploaded.ok) {
          ok = false;
          continue;
        }
        ticketFiles = uploaded.data.files;
        const added = ticketFiles.filter((file) =>
          !known.has(file.id) && file.document_type === 'documento_pasajero',
        ).at(-1);
        if (!added) {
          ok = false;
          continue;
        }
        document.attachment_id = added.id;
        manifestChanged = true;
      } catch {
        ok = false;
      }
    }
  }
  if (manifestChanged) {
    const linked = await savePassengers(ticketId, next, day);
    if (!linked.ok) ok = false;
  }
  return ok;
}

/** Reemplaza el manifiesto completo. El servidor fija id, posición y claves de búsqueda. */
export async function savePassengers(
  ticketId: string,
  passengers: Passenger[],
  day?: string,
): Promise<ApiResult<Passenger[]>> {
  try {
    const res = await apiAxios.put({
      url: `/tickets/${ticketId}/passengers/`,
      data: {
        passengers: passengers.map((person) => passengerWrite(person, day)),
      } as never,
    });
    if (isSuccessfully(res.status)) return { ok: true, data: res.data };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

/** Visto bueno de la dirección sobre un gasto que una regla marcó. */
export async function authorizeTicket(id: string, note?: string): Promise<ApiResult<Ticket>> {
  try {
    const res = await apiAxios.post({ url: `/tickets/${id}/authorize/`, data: { note } });
    const body = res.data;
    if (isSuccessfully(res.status, body, 'id')) return { ok: true, data: body };
    return handleMessageAxios(body);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}
