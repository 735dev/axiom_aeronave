import { ApiResult } from '@/shared/api/types';
import { Ticket } from '../types/ticket.types';
import { AttachmentInput, CreateTicketPayload, createTicket, updateTicket, uploadAttachment } from './ticketsApi';

/**
 * Crea el registro y le cuelga sus soportes, como una sola acción del usuario.
 *
 * Cada paso lleva una clave derivada de la de la acción (`<clave>:a0`, `:a1`…).
 * Si se corta a mitad de camino, repetir la secuencia completa es seguro: el
 * servidor devuelve el registro ya creado y los soportes ya subidos, y solo
 * ejecuta lo que faltó. Por eso la cola puede reintentar sin guardar progreso.
 */
export async function createWithAttachments(
  input: CreateTicketPayload,
  files: AttachmentInput[],
  key: string,
): Promise<ApiResult<Ticket>> {
  // The server requires the archived permit before enabling the INAC flag.
  const stagedInac = input.type_code === 'operation' && input.payload?.inac_permit === true &&
    files.some((file) => file.field_key === 'inac_permit_file');
  const initial = stagedInac ? { ...input, payload: { ...input.payload, inac_permit: false } } : input;
  let result = await createTicket(initial, key);
  if (!result.ok) return result;

  for (const [index, file] of files.entries()) {
    result = await uploadAttachment(result.data.id, file, `${key}:a${index}`);
    if (!result.ok) return result;
  }
  if (stagedInac) result = await updateTicket(result.data.id, { payload: { inac_permit: true } });
  return result;
}
