import { Ticket } from '../types/ticket.types';

type Translate = (key: string) => string;

/**
 * El trabajo abierto de una operación expirada se muestra como expirado: el vuelo
 * no se hizo. Si Gerencia la reprograma, vuelve a verse su estado propio.
 */
export function shownStatus(
  ticket: Pick<Ticket, 'status_name' | 'status_color' | 'status_is_final' | 'parent_status_code'>,
  t: Translate,
): { name: string; color: Ticket['status_color']; hint?: string } {
  if (ticket.parent_status_code === 'expired' && !ticket.status_is_final) {
    return { name: t('tickets.expired.status'), color: 'danger', hint: t('tickets.expired.parentHint') };
  }
  if (ticket.parent_status_code === 'flight_blocked' && !ticket.status_is_final) {
    return { name: t('tickets.flightBlocked'), color: 'danger', hint: t('tickets.flightBlockedHint') };
  }
  return { name: ticket.status_name, color: ticket.status_color };
}
