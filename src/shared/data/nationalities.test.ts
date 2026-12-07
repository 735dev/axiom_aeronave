import { describe, expect, it } from 'vitest';
import { nationalityByValue, nationalityLabel, searchNationalities } from './nationalities';

describe('nationalities', () => {
  it('reconoce el nombre y el código viejo', () => {
    expect(nationalityByValue('VE')?.name).toBe('Venezuela');
    expect(nationalityByValue('perú')?.code).toBe('PE');
    expect(nationalityLabel('CO')).toBe('Colombia');
    expect(nationalityLabel('Marte')).toBe('Marte');
  });

  it('busca sin acentos', () => {
    expect(searchNationalities('peru').map((item) => item.code)).toEqual(['PE']);
    expect(searchNationalities('estados').map((item) => item.name)).toContain('Estados Unidos');
    expect(searchNationalities('zzz')).toEqual([]);
  });
});
