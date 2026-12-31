import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ForecastPanel } from './ForecastPanel';
import { ForecastLine } from '../types/forecast.types';

vi.mock('@/shared/hooks/useT', () => ({
  useT: () => (key: string, args?: Record<string, unknown>) =>
    args ? `${key} ${Object.values(args).join(' ')}` : key,
}));

const DOSA: ForecastLine = {
  concept: 'dosa',
  quantity: 2,
  unit: 'legs',
  unit_price: null,
  amount_base: null,
  registered: 1,
  state: 'missing_price',
  reference: { amount_base: 140, day: '2026-12-30' },
};
const html = (line: ForecastLine) =>
  renderToStaticMarkup(
    createElement(ForecastPanel, {
      forecast: { lines: [line], legs: [], total_base: 0, missing: [] },
    }),
  );

describe('gastos previstos', () => {
  it('dice cuántas DOSA van y la fecha del último pago sin correrse un día', () => {
    expect(html(DOSA)).toContain('partialLegs 1 2');
    expect(html(DOSA)).toContain('30/12/2026');
  });

  it('una DOSA completa no sigue pidiendo el monto', () => {
    const done = html({ ...DOSA, registered: 2, state: 'registered' });
    expect(done).toContain('state.registered');
    expect(done).not.toContain('missing_price');
    expect(done).not.toContain('partialLegs');
  });

  it('el precio de otro remolque no se presenta como un pago', () => {
    const tow = html({ ...DOSA, concept: 'towing', registered: 0 });
    expect(tow).toContain('lastTow 140,00');
    expect(tow).not.toContain('30/12/2026');
  });
});
