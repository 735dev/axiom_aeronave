export type ForecastState = 'known' | 'missing_price' | 'prepaid' | 'by_invoice' | 'registered';

export interface ForecastLine {
  concept: 'towing' | 'catering' | 'dosa' | 'fuel';
  quantity: number | null;
  unit: string | null;
  unit_price: number | null;
  amount_base: number | null;
  /** Cuántos gastos de esto ya están registrados en el vuelo. */
  registered: number;
  state: ForecastState;
  /** Último precio pagado por lo mismo. Orienta; no suma. */
  reference: { amount_base: number; day: string | null } | null;
}

export interface ExpenseForecast {
  lines: ForecastLine[];
  legs: string[];
  /** Último precio de remolque, aunque este vuelo aún no diga cuántos lleva. */
  tow_reference?: { amount_base: number; day: string | null } | null;
  total_base: number;
  missing: string[];
}
