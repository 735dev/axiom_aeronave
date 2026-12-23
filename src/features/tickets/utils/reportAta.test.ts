import { describe, expect, it } from 'vitest';
import { JASC_CODES } from './jascCodes';
import type { FieldDef } from '../types/ticket.types';
import { chapterFromAtaCode, jascOptions, reportAtaChapter, reportAtaDisplayValue, reportAtaFields } from './reportAta';

const field = (key: string, label: string, sort_order: number, extra: Partial<FieldDef> = {}): FieldDef => ({
  id: key, key, label, sort_order, type: 'select', width: 'half', required: false, step_code: 'report', ...extra,
});
const system = field('system', 'Sistema afectado', 2, { options: [
  { value: 'electric', label: 'Eléctrico' }, { value: 'engine', label: 'Motor / planta de poder' },
] });
const chapter = field('ata_chapter', 'Capítulo ATA', 3, { options: [
  { value: '24', label: '24 · Energía eléctrica' }, { value: '32', label: '32 · Tren de aterrizaje' },
] });
const detail = field('ata_failure_code', 'Código ATA detallado', 3, { type: 'text' });
const fields = [system, detail, chapter];

describe('sistema afectado ATA', () => {
  it('muestra un único selector de sistema sin quitar el código detallado', () => {
    const visible = reportAtaFields(fields);
    expect(visible.map((item) => item.key)).toEqual(['ata_chapter', 'ata_failure_code']);
    expect(visible.find((item) => item.key === 'ata_chapter')).toMatchObject({ label: 'Sistema afectado (ATA)', sort_order: 2 });
    expect(fields[0]).toBe(system);
  });

  it('reconoce códigos detallados y conserva el capítulo ya registrado', () => {
    expect(chapterFromAtaCode('ATA 24-30-00', chapter)).toBe('24');
    expect(chapterFromAtaCode('3230', chapter)).toBe('32');
    expect(chapterFromAtaCode('24', chapter)).toBeUndefined();
    expect(chapterFromAtaCode('99-10', chapter)).toBeUndefined();
    expect(reportAtaChapter({ ata_chapter: '32', ata_failure_code: '24-30' }, chapter)).toBe('32');
    expect(reportAtaChapter({ ata_failure_code: '24-30', system: 'engine' }, chapter)).toBe('24');
  });

  it('recupera registros anteriores sin inventar el capítulo de un motor', () => {
    expect(reportAtaChapter({ system: 'electric' }, chapter)).toBe('24');
    expect(reportAtaChapter({ system: 'engine' }, chapter)).toBeUndefined();
    expect(reportAtaDisplayValue(chapter, fields, { system: 'engine' })).toBe('Motor / planta de poder');
    expect(reportAtaDisplayValue(chapter, fields, { has_finding: false, system: 'engine' })).toBeUndefined();
    expect(reportAtaFields(fields, { system: 'engine' }).find((item) => item.key === 'ata_chapter')?.help).toContain('Motor / planta de poder');
  });

  it('filtra la tabla FAA JASC por los capítulos disponibles y conserva los códigos originales', () => {
    expect(JASC_CODES).toHaveLength(547);
    expect(new Set(JASC_CODES.map((item) => item.code)).size).toBe(547);
    const electrical = jascOptions(chapter.options!, '24', 'es');
    expect(electrical).toHaveLength(20);
    expect(electrical).toContainEqual({ value: '2430', label: '2430 · Sistema de generación de corriente continua (CC)' });
    expect(electrical.every((item) => item.value.startsWith('24'))).toBe(true);
    expect(jascOptions(chapter.options!, '32', 'en').some((item) => item.value === '3230')).toBe(true);
    expect(jascOptions(chapter.options!, '72', 'es')).toEqual([]);
    expect(reportAtaDisplayValue(detail, fields, { ata_failure_code: '2430' })).toContain('generación de corriente continua');
    expect(reportAtaDisplayValue(detail, fields, { ata_failure_code: '24-30-00' })).toBe('24-30-00');
  });

  it('deja intactos los formularios antiguos que todavía no tienen capítulos ATA', () => {
    expect(reportAtaFields([system, detail])).toEqual([system, detail]);
  });
});
