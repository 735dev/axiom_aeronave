import { Attachment, Ticket, TicketType } from '@/features/tickets/types/ticket.types';
import { currentAuditActor } from '../auditDb';
import { adminState, effectivePermissionsFor } from './adminRoutes';

export function canReadTicket(ticket: Ticket): boolean {
  const user = adminState.users.find((item) => item.id === currentAuditActor().id);
  if (!user) return true;
  const held = effectivePermissionsFor(user.id);
  if (!held.includes('tickets.view') && !held.includes(`tickets.view.${ticket.type_code}`)) {
    return false;
  }
  const role = adminState.roles.find((item) => item.id === user.role_id);
  if (role?.sees_full_ticket === false && ['pilot', 'copilot', 'ground'].includes(role.code) && ticket.type_code === 'expense') {
    return ticket.created_by_id === user.id || ticket.assigned_user_id === user.id;
  }
  return true;
}

export function readableFiles(ticket: Ticket): Attachment[] {
  const user = adminState.users.find((item) => item.id === currentAuditActor().id);
  if (!user) return ticket.files;
  const role = adminState.roles.find((item) => item.id === user.role_id);
  const held = effectivePermissionsFor(user.id);
  return ticket.files.filter((file) => {
    if (['documento_pasajero', 'pasaporte'].includes(file.document_type) && !held.includes('passengers.view')) return false;
    if (role?.sees_full_ticket === false && role.code === 'maintenance') {
      if (ticket.type_code === 'operation') return false;
      if (ticket.type_code === 'technical_report') return file.document_type === 'evidencia_tecnica';
    }
    if (role?.sees_full_ticket === false && ticket.type_code === 'operation') {
      if (role.code === 'ground') return ['soporte_combustible', 'factura_suministros', 'adjunto'].includes(file.document_type);
      if (role.code === 'avsec') return ['adjunto', 'evidencia_tecnica'].includes(file.document_type);
    }
    if (role?.sees_full_ticket === false && ['pilot', 'copilot', 'ground'].includes(role.code) && ticket.type_code === 'expense') {
      return file.document_type !== 'pago_gasto';
    }
    return true;
  });
}

/** Igual que el servidor: manda la persona y, si no hay, el rol responsable. */
function assigneeCanView(ticket: Ticket): boolean | null {
  const codes = ['tickets.view', `tickets.view.${ticket.type_code}`];
  if (ticket.assigned_user_id) {
    const person = adminState.users.find((item) => item.id === ticket.assigned_user_id);
    if (!person) return null;
    return person.is_active && effectivePermissionsFor(person.id).some((code) => codes.includes(code));
  }
  const role = adminState.roles.find((item) => item.id === ticket.assigned_role_id);
  if (!role) return null;
  return role.is_active && role.permissions.some((code) => codes.includes(code));
}

export function ticketForViewer(ticket: Ticket, type?: TicketType): Ticket {
  const user = adminState.users.find((item) => item.id === currentAuditActor().id);
  if (!user) return ticket;
  const role = adminState.roles.find((item) => item.id === user.role_id);
  const held = effectivePermissionsFor(user.id);
  const files = readableFiles(ticket);
  const result = { ...ticket, files, attachments: files.length };
  if (!held.includes('closing.view_all')) result.closing = undefined;
  if (role?.sees_full_ticket !== false) {
    result.assignee_can_view = assigneeCanView(ticket);
    return result;
  }
  result.children_count = 0;
  if (role.code === 'maintenance') {
    result.client_id = undefined;
    result.client_name = undefined;
    result.client_code = undefined;
    result.passengers = undefined;
    result.rule_hits = [];
    result.authorization = undefined;
    if (ticket.type_code === 'operation' || ticket.type_code === 'technical_report') {
      const briefing = ticket.type_code === 'operation'
        ? ['aircraft', 'aircraft_brand', 'aircraft_model', 'crew_inspection', 'preflight_findings', 'preflight_detail', 'preflight_ata_chapter', 'aircraft_reported', 'failure_description']
        : ['has_finding', 'system', 'ata_chapter', 'ata_failure_code', 'description', 'observations', 'photo'];
      const own = new Set(type?.steps.filter((step) => step.role_id === role.id).map((step) => step.code));
      const keys = new Set([...briefing, ...(type?.fields.filter((field) => field.step_code && own.has(field.step_code)).map((field) => field.key) ?? [])]);
      result.payload = Object.fromEntries(Object.entries(ticket.payload).filter(([key]) => keys.has(key)));
      result.relations = ticket.relations.filter((relation) => relation.kind !== 'airport');
      if (ticket.type_code === 'operation') result.title = ticket.type_name;
    }
  } else if (['pilot', 'copilot', 'ground'].includes(role.code) && ticket.type_code === 'expense') {
    result.payload = Object.fromEntries(Object.entries(ticket.payload).filter(([key]) => !['payment_method', 'payment_proof'].includes(key)));
  }
  return result;
}
