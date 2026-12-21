import { describe, expect, it } from 'vitest';
import { expenseGaps } from './pendingExpenses';

const expense = (concept: string, attachments: number, status = 'registered') => ({
  type_code: 'expense',
  status_code: status,
  attachments,
  payload: { concept },
});

describe('expenseGaps', () => {
  it('pide el gasto cuando la planificación lo marcó y nadie lo subió', () => {
    expect(expenseGaps({ dosa_noted: true }, []).map((gap) => gap.concept)).toEqual(['dosa']);
  });

  it('sigue pidiendo el comprobante si el gasto no tiene archivo', () => {
    const [gap] = expenseGaps({ departure_fee_noted: true }, [expense('departure_tax', 0)]);
    expect(gap).toMatchObject({ concept: 'departure_tax', needsProof: true });
  });

  it('se apaga cuando el gasto tiene comprobante', () => {
    expect(expenseGaps({ dosa_noted: true }, [expense('dosa', 1)])).toEqual([]);
  });

  it('el combustible solo cuenta si hay litros previstos', () => {
    expect(expenseGaps({ planned_fuel: '' }, [])).toEqual([]);
    expect(expenseGaps({ fuel_requested: true, planned_fuel: 800 }, []).map((gap) => gap.name)).toEqual(['Combustible']);
  });

  it('un precio fijo queda registrado sin comprobante', () => {
    expect(
      expenseGaps({ dosa_noted: true }, [
        { ...expense('dosa', 0), payload: { concept: 'dosa', source: 'fixed' } },
      ]),
    ).toEqual([]);
  });

  it('un gasto rechazado no cuenta como evidencia', () => {
    expect(expenseGaps({ dosa_noted: true }, [expense('dosa', 1, 'rejected')])).toHaveLength(1);
  });
});
