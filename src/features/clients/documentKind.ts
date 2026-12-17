/** V: cédula venezolana. E: cédula de extranjero y pasaporte. P: solo pasaporte. */

export type DocKind = 'V' | 'E' | 'P';

export function readDocument(document: string, isForeign: boolean): { kind: DocKind; number: string } {
  const raw = document.trim().toUpperCase();
  const cedula = raw.startsWith('CE') ? raw.slice(2) : raw;
  const prefixed = cedula.match(/^([VE])(.*)$/);
  const prefix = prefixed?.[1];
  const rest = prefixed?.[2] ?? '';
  if (prefix === 'V' || prefix === 'E') {
    return { kind: prefix, number: rest.replace(/\D/g, '') };
  }
  const digits = cedula.replace(/\D/g, '');
  if (!digits && isForeign) return { kind: 'P', number: '' };
  return { kind: isForeign ? 'E' : 'V', number: digits };
}

/** Venezuelan cédula number, without the V or E: six to nine digits. */
const CEDULA_NUMBER = /^\d{6,9}$/;
/** Passport from any country: letters and digits, no national shape. */
const PASSPORT_NUMBER = /^[A-Z0-9]{6,12}$/;

/** True when a typed cédula is present and is not 6 to 9 digits. Empty is allowed. */
export function cedulaShapeIssue(value: string | null | undefined): boolean {
  const raw = (value ?? '').trim().toUpperCase();
  if (!raw || raw === 'V' || raw === 'E') return false;
  const body = raw.replace(/^(?:CE|[VE])/, '').replace(/[\s.-]/g, '');
  return !CEDULA_NUMBER.test(body);
}

/** True when a typed passport is present and is not 6 to 12 letters or digits. */
export function passportShapeIssue(value: string | null | undefined): boolean {
  const raw = (value ?? '').trim();
  if (!raw) return false;
  return !PASSPORT_NUMBER.test(raw.toUpperCase().replace(/[\s-]/g, ''));
}

export function writeDocument(kind: DocKind, number: string): string {
  if (kind === 'P') return '';
  // Keep the letter when the number is still empty. An empty string is read
  // back as "solo pasaporte" for a foreigner, so E could never be chosen first.
  const digits = number.replace(/\D/g, '');
  return `${kind}${digits}`;
}
