import { describe, expect, it } from 'vitest';
import { FieldDef } from '../types/ticket.types';
import { routeLegs, withLegOptions } from './routeLegs';

const ROUND = {
  origin: 'SVMI',
  destination: 'SVMG',
  return_origin: 'SVMG',
  return_destination: 'SVMI',
};
const FIELDS = [
  { key: 'concept', type: 'select' },
  { key: 'leg', type: 'text' },
] as FieldDef[];

describe('tramos del vuelo', () => {
  it('sigue la ruta con sus escalas', () => {
    expect(routeLegs(undefined)).toEqual([]);
    expect(routeLegs({ origin: 'SVMI', destination: 'SVMG' })).toEqual(['SVMI-SVMG']);
    expect(
      routeLegs({ ...ROUND, stops: 'SVBC 2027-01-04 10:00\nSVVA 2027-01-04 15:00 @return' }),
    ).toEqual(['SVMI-SVBC', 'SVBC-SVMG', 'SVMG-SVVA', 'SVVA-SVMI']);
  });

  it('una vuelta desde otro aeropuerto no inventa un tramo', () => {
    expect(routeLegs({ ...ROUND, return_origin: 'SVPR' })).toEqual(['SVMI-SVMG', 'SVPR-SVMI']);
  });

  it('ofrece los tramos y conserva el ya guardado', () => {
    const [, leg] = withLegOptions(FIELDS, ROUND, 'SVMI-SVBC');
    expect(leg?.type).toBe('select');
    expect(leg?.options?.map((option) => option.value)).toEqual([
      'SVMI-SVMG',
      'SVMG-SVMI',
      'SVMI-SVBC',
    ]);
    expect(withLegOptions(FIELDS, undefined).map((field) => field.key)).toEqual(['concept']);
  });
});
