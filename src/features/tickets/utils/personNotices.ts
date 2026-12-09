import { FieldDef } from '../types/ticket.types';

/** Conteos del formulario. Cada persona ya marca discapacidad, silla y permiso de menor. */
export const PERSON_NOTICE_KEYS = new Set([
  'person_flags',
  'passengers_disability',
  'passengers_wheelchair',
]);

export function withoutPersonNotices(fields: FieldDef[]): FieldDef[] {
  return fields.filter((field) => !PERSON_NOTICE_KEYS.has(field.key));
}
