import { FieldDef, FieldOption } from '../types/ticket.types';
import { JASC_CODES } from './jascCodes';

// The older selector was broader than ATA. Only map systems with a clear chapter.
const LEGACY_CHAPTERS: Record<string, string> = {
  electric: '24',
  hydraulic: '29',
  landing_gear: '32',
};

function legacySystemLabel(fields: readonly FieldDef[], payload: Record<string, unknown>): string {
  const system = typeof payload.system === 'string' ? payload.system : '';
  return fields.find((field) => field.key === 'system')?.options?.find((option) => option.value === system)?.label ?? system;
}

/** A detailed reference can be written as 24-30, 24-30-00, or 2430. */
export function chapterFromAtaCode(value: unknown, chapterField: FieldDef): string | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^(?:ATA\s*)?(\d{2})(?:(?:[-.\s]\d{2}){1,2}|\d{2}(?:\d{2})?)(?:\b|$)/i.exec(value.trim());
  const chapter = match?.[1];
  return chapterField.options?.some((option) => option.value === chapter) ? chapter : undefined;
}

export function reportAtaChapter(payload: Record<string, unknown>, chapterField: FieldDef): string | undefined {
  if (typeof payload.ata_chapter === 'string' && payload.ata_chapter.trim()) return payload.ata_chapter;
  const fromCode = chapterFromAtaCode(payload.ata_failure_code, chapterField);
  if (fromCode) return fromCode;
  const legacy = typeof payload.system === 'string' ? LEGACY_CHAPTERS[payload.system] : undefined;
  return chapterField.options?.some((option) => option.value === legacy) ? legacy : undefined;
}

/** Keep the old field in the API definition for existing reports, with one selector in the form. */
export function reportAtaFields(fields: FieldDef[], payload: Record<string, unknown> = {}): FieldDef[] {
  const chapter = fields.find((field) => field.key === 'ata_chapter' && field.step_code === 'report');
  if (!chapter) return fields;
  const legacy = fields.find((field) => field.key === 'system');
  const priorSystem = !reportAtaChapter(payload, chapter) ? legacySystemLabel(fields, payload) : '';
  const combined: FieldDef = {
    ...chapter,
    label: 'Sistema afectado (ATA)',
    depends_on: 'when:has_finding',
    sort_order: Math.min(chapter.sort_order, legacy?.sort_order ?? chapter.sort_order),
    help: priorSystem ? `Sistema registrado anteriormente: ${priorSystem}.` : chapter.help,
  };
  return fields.flatMap((field) => {
    if (field.key === 'system') return [combined];
    if (field.key === chapter.key) return legacy ? [] : [combined];
    if (field.key === 'ata_failure_code' && field.step_code === 'report') {
      return [{ ...field, label: 'Código ATA/JASC detallado (si se conoce)' }];
    }
    return [field];
  });
}

/** Read-only views retain the description of an older report without guessing its chapter. */
export function reportAtaDisplayValue(field: FieldDef, fields: FieldDef[], payload: Record<string, unknown>): unknown {
  if (field.step_code !== 'report') return payload[field.key];
  if (field.key === 'ata_chapter') {
    if (payload.has_finding === false) return undefined;
    return reportAtaChapter(payload, field) ?? legacySystemLabel(fields, payload);
  }
  if (field.key === 'ata_failure_code') {
    const code = JASC_CODES.find((item) => item.code === payload.ata_failure_code);
    if (code) return `${code.code} · ${code.es}`;
  }
  return payload[field.key];
}

/** FAA's fault-reporting code list, restricted to chapters supported by the ticket type. */
export function jascOptions(chapters: FieldOption[], chapter: string, locale: 'es' | 'en'): FieldOption[] {
  const allowed = new Set(chapters.map((option) => option.value));
  return JASC_CODES.filter((item) => allowed.has(item.code.slice(0, 2)) && (!chapter || item.code.startsWith(chapter)))
    .map((item) => ({ value: item.code, label: `${item.code} · ${item[locale]}` }));
}
