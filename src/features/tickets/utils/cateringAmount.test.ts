import { describe, expect, it } from 'vitest';
import { isWhenFieldVisible, withCateringFromFlight, withoutFboOnlyFields } from './operationRules';

const STEP = [
  { key: 'tow_count' },
  { key: 'catering_amount', depends_on: 'when:catering' },
];
/** Los valores del formulario del paso: la casilla «catering» del vuelo no está entre ellos. */
const shown = (catering: unknown, fbo: unknown = false) =>
  withCateringFromFlight(withoutFboOnlyFields(STEP, fbo), catering)
    .filter((field) => isWhenFieldVisible(field.depends_on, { tow_count: 3 }))
    .map((field) => field.key);

describe('monto del catering en apoyo en tierra', () => {
  it('sale cuando el vuelo lleva catering', () => {
    expect(shown(true)).toEqual(['tow_count', 'catering_amount']);
  });

  it('no sale sin catering ni cuando lo pone el FBO', () => {
    expect(shown(false)).toEqual(['tow_count']);
    expect(shown(undefined)).toEqual(['tow_count']);
    expect(shown(true, true)).toEqual(['tow_count']);
  });
});
