/** A planning mark is not money. It stays open until that expense has a receipt. */

export interface ExpenseChild {
  type_code: string;
  status_code: string;
  attachments: number;
  payload: Record<string, unknown>;
}

export interface ExpenseGap {
  concept: string;
  name: string;
  role: string;
  /** The line exists and still has no receipt. */
  needsProof: boolean;
}

const MARKS: Array<{
  flag: string;
  concept: string;
  name: string;
  role: string;
  liters?: boolean;
}> = [
  { flag: 'dosa_noted', concept: 'dosa', name: 'DOSA', role: 'Administración' },
  {
    flag: 'departure_fee_noted',
    concept: 'departure_tax',
    name: 'Tasa de salida',
    role: 'Administración',
  },
  {
    flag: 'planned_fuel',
    concept: 'fuel',
    name: 'Combustible',
    role: 'Apoyo en tierra',
    liters: true,
  },
  {
    flag: 'international_expenses',
    concept: 'international',
    name: 'Gastos internacionales',
    role: 'Administración',
  },
];

function marked(value: unknown, liters: boolean | undefined): boolean {
  if (liters) {
    const amount = typeof value === 'number' ? value : Number(String(value ?? '').trim());
    return Number.isFinite(amount) && amount > 0;
  }
  return value === true || value === 'true' || value === 1 || value === '1';
}

export function expenseGaps(
  payload: Record<string, unknown>,
  children: ExpenseChild[],
): ExpenseGap[] {
  const expenses = children.filter(
    (child) => child.type_code === 'expense' && child.status_code !== 'rejected',
  );
  return MARKS.flatMap((mark) => {
    if (!marked(payload[mark.flag], mark.liters)) return [];
    const lines = expenses.filter((child) => child.payload.concept === mark.concept);
    if (lines.some((line) => line.attachments > 0 || line.payload.source === 'fixed')) return [];
    return [
      {
        concept: mark.concept,
        name: mark.name,
        role: mark.role,
        needsProof: lines.length > 0,
      },
    ];
  });
}
