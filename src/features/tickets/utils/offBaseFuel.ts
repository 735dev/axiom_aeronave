import { Attachment, Decision } from '../types/ticket.types';

export const OFF_BASE_FUEL_ENTRIES = 'off_base_fuel_entries';
export const OFF_BASE_FUEL_RECEIPT = 'soporte_combustible_foraneo';

/** The planning quantity alone is not proof that ground support refueled. */
export function confirmedGroundFuel(
  payload: Record<string, unknown>,
  decisions: readonly Pick<Decision, 'step_code' | 'decision'>[],
): number | null {
  const quantity = payload.fuel_quantity;
  const liters = typeof quantity === 'number' || typeof quantity === 'string' ? Number(quantity) : 0;
  return payload.fuel_requested === true && Number.isFinite(liters) && liters > 0 &&
    decisions.some((item) => item.step_code === 'ground' && item.decision === 'done')
    ? liters : null;
}

export interface OffBaseFuelEntry {
  file_id: string;
  liters: string;
}

export function fuelReceipts(files: readonly Attachment[]) {
  return files.filter((file) => file.document_type === OFF_BASE_FUEL_RECEIPT);
}

export function offBaseFuelEntries(raw: unknown, receipts: readonly Attachment[], legacy: unknown): OffBaseFuelEntry[] {
  let saved: OffBaseFuelEntry[] = [];
  if (typeof raw === 'string' && raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) saved = parsed;
    } catch { /* Older records have only the total. */ }
  }
  return receipts.map((file) => {
    const entry = saved.find((item) => item?.file_id === file.id);
    const liters = entry?.liters ?? (!raw && receipts.length === 1 ? legacy : '');
    return { file_id: file.id, liters: liters == null ? '' : String(liters) };
  });
}

export function validFuelEntries(entries: OffBaseFuelEntry[]): boolean {
  return entries.length > 0 && entries.every((entry) => Number.isFinite(Number(entry.liters)) && Number(entry.liters) > 0);
}

/** Validación de los registros almacenados, incluidos los de una sola carga anterior. */
export function offBaseFuelTotal(payload: Record<string, unknown>, files: readonly Attachment[]): number | null {
  const receipts = fuelReceipts(files);
  const raw = payload[OFF_BASE_FUEL_ENTRIES];
  if (!raw && receipts.length !== 1) return null;
  if (raw) {
    try {
      const entries: unknown = JSON.parse(String(raw));
      if (!Array.isArray(entries) || entries.length !== receipts.length || new Set(entries.map((entry) => entry?.file_id)).size !== receipts.length) return null;
    } catch { return null; }
  }
  const entries = offBaseFuelEntries(raw, receipts, payload.off_base_fuel_liters);
  return validFuelEntries(entries) ? entries.reduce((sum, entry) => sum + Number(entry.liters), 0) : null;
}
