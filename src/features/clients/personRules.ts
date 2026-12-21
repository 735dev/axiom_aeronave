/** Age and documents for a person. The birthday that turns 18 is already an adult day. */

import { cedulaShapeIssue, passportShapeIssue, readDocument } from './documentKind';

export interface AttachedDocument {
  kind: string;
  number: string;
  label?: string | null;
  /** Stored file name on the person, when the document has an archived file. */
  file_name?: string | null;
  attachment_id?: string | null;
}

export const DOCUMENT_KINDS = ['cedula', 'passport', 'birth_record', 'notarized_permit', 'other'] as const;

export function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const date = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${date}`;
}

export function ageYears(birth: string | undefined, day: string | undefined): number | null {
  if (!birth || !day) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const [year = 0, month = 0, date = 0] = birth.split('-').map(Number);
  const [onYear = 0, onMonth = 0, onDate = 0] = day.split('-').map(Number);
  let years = onYear - year;
  if (onMonth < month || (onMonth === month && onDate < date)) years -= 1;
  return years;
}

export function isMinor(birth: string | undefined, day: string | undefined): boolean {
  const years = ageYears(birth, day);
  return years !== null && years < 18;
}

export function isUnderTen(birth: string | undefined, day: string | undefined): boolean {
  const years = ageYears(birth, day);
  return years !== null && years < 10;
}

export function personFieldProblem(input: {
  nationality?: string;
  birth_date?: string;
  is_foreign?: boolean;
  document?: string;
  passport_number?: string | null;
  birth_record?: string | null;
  travels_with_parents?: boolean | null;
  notarized_permit?: string | null;
  has_disability?: boolean;
  disability_note?: string | null;
}, day: string): boolean {
  const minor = isMinor(input.birth_date, day);
  const underTen = isUnderTen(input.birth_date, day);
  const doc = readDocument(input.document ?? '', Boolean(input.is_foreign));
  const venezuelan = doc.kind === 'V' || isVenezuelan(input.nationality);
  const missingCedula = !underTen && doc.kind !== 'P' && !doc.number;
  const badCedula = !underTen && doc.kind !== 'P' && cedulaShapeIssue(doc.number);
  const missingPassport = doc.kind !== 'V' && !input.passport_number?.trim();
  const badPassport = passportShapeIssue(input.passport_number);
  const missingRecord = (underTen || (minor && venezuelan)) && !input.birth_record?.trim();
  const missingPermit = minor && input.travels_with_parents === false && !input.notarized_permit?.trim();
  const missingDisability = Boolean(input.has_disability) && !input.disability_note?.trim();
  return (
    !input.nationality?.trim() ||
    !input.birth_date ||
    missingCedula ||
    badCedula ||
    missingPassport ||
    badPassport ||
    missingRecord ||
    missingPermit ||
    missingDisability
  );
}

export function isVenezuelan(nationality: string | undefined): boolean {
  const value = (nationality || '').trim().toLowerCase();
  return value === 've' || value === 'ven' || value === 'venezuela';
}

/** Missing birth dates count as adults, so total = adults + minors. */
export function rosterCounts(births: Array<string | undefined>, day: string) {
  const total = births.length;
  const minors = births.filter((birth) => isMinor(birth, day)).length;
  return { total, adults: total - minors, minors };
}

export function mergeDocuments(input: {
  document?: string;
  passport_number?: string | null;
  birth_record?: string | null;
  notarized_permit?: string | null;
  documents?: AttachedDocument[];
}): AttachedDocument[] {
  const found: AttachedDocument[] = [];
  const seen = new Set<string>();
  const add = (
    kind: string,
    number?: string | null,
    label?: string | null,
    fileName?: string | null,
    attachmentId?: string | null,
  ) => {
    const value = (number || '').trim();
    if (!value) return;
    const key = `${kind}:${value.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    const item: AttachedDocument = { kind, number: value };
    if (label?.trim()) item.label = label.trim();
    if (fileName?.trim()) item.file_name = fileName.trim();
    if (attachmentId) item.attachment_id = attachmentId;
    found.push(item);
  };
  for (const item of input.documents ?? []) {
    add(item.kind, item.number, item.label, item.file_name, item.attachment_id);
  }
  add('cedula', input.document);
  add('passport', input.passport_number);
  add('birth_record', input.birth_record);
  add('notarized_permit', input.notarized_permit);
  return found;
}
