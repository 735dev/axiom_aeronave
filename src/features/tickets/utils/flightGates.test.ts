import { describe, expect, it } from 'vitest';
import { isWhenFieldVisible, withGatesFromFlight, withoutFboOnlyFields } from './operationRules';

const GROUND = [
  { key: 'tow_count' },
  { key: 'catering_amount', depends_on: 'when:catering' },
  { key: 'fbo_operator', depends_on: 'when:fbo_processed' },
  { key: 'fuel_requested' },
  { key: 'fuel_quantity', depends_on: 'when:fuel_requested' },
];
/** Los valores del formulario del paso no traen las casillas del vuelo. */
const shown = (flight: Record<string, unknown>, form: Record<string, unknown> = {}) =>
  withGatesFromFlight(withoutFboOnlyFields(GROUND, flight.fbo_processed), flight)
    .filter((field) => isWhenFieldVisible(field.depends_on, form))
    .map((field) => field.key);

describe('campos de un paso que dependen de una casilla del vuelo', () => {
  it('el monto del catering sale cuando el vuelo lleva catering', () => {
    expect(shown({ catering: true })).toContain('catering_amount');
    expect(shown({})).not.toContain('catering_amount');
  });

  it('con FBO sale su operador y no el catering, que llega en su factura', () => {
    const keys = shown({ catering: true, fbo_processed: true });
    expect(keys).toContain('fbo_operator');
    expect(keys).not.toContain('catering_amount');
    expect(shown({ fbo_processed: false })).not.toContain('fbo_operator');
  });

  it('una casilla del propio paso se sigue leyendo del formulario', () => {
    expect(shown({ fuel_requested: true })).not.toContain('fuel_quantity');
    expect(shown({}, { fuel_requested: true })).toContain('fuel_quantity');
  });
});
