import { TicketType } from '@/features/tickets/types/ticket.types';
import { adminState } from './adminRoutes';

const itemsOf = (catalog: string) => adminState.catalog.filter((c) => c.catalog === catalog);

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/**
 * Marca, modelo y matrícula tienen que ser coherentes entre sí (igual que el
 * backend): el modelo cuelga de la marca y la aeronave pertenece a su modelo.
 * Los campos se buscan por rol; devuelve los errores por clave de campo.
 */
/** La matrícula escribe marca, modelo y, si la ficha lo trae, el régimen. */
export function alignAircraftLink(
  type: TicketType,
  payload: Record<string, unknown>,
): Record<string, string> | undefined {
  const brandKey = type.fields.find((f) => f.role === 'aircraft_brand')?.key;
  const modelKey = type.fields.find((f) => f.role === 'aircraft_model')?.key;
  const aircraftKey = type.fields.find((f) => f.role === 'aircraft')?.key;
  const regimeKey = type.fields.find((f) => f.catalog === 'flight_regimes')?.key;
  const aircraft = aircraftKey ? text(payload[aircraftKey]) : '';
  if (!aircraftKey || !aircraft) return undefined;
  const tail = itemsOf('aircrafts').find((item) => item.code === aircraft);
  if (!tail) return undefined;
  const modelCode = (tail.extra ?? '').trim();
  const model = modelCode ? itemsOf('aircraft_models').find((item) => item.code === modelCode) : undefined;
  if (modelCode && !model) return { [aircraftKey]: 'La matrícula no tiene un modelo activo.' };
  let regime = '';
  const sheet = itemsOf('aircraft_sheets').find((item) => item.code === aircraft);
  if (sheet?.extra) {
    try {
      const parsed = JSON.parse(sheet.extra) as { regime?: unknown };
      regime = typeof parsed.regime === 'string' ? parsed.regime.trim() : '';
    } catch {
      regime = '';
    }
  }
  const current = regimeKey ? text(payload[regimeKey]) : '';
  if (regimeKey && regime && current && current !== regime) {
    return { [regimeKey]: 'Esta matrícula no está habilitada para ese régimen.' };
  }
  if (brandKey) {
    if (model?.extra) payload[brandKey] = model.extra;
    else delete payload[brandKey];
  }
  if (modelKey) {
    if (model) payload[modelKey] = model.code;
    else delete payload[modelKey];
  }
  if (regimeKey && regime && !current) payload[regimeKey] = regime;
  const governingKey = type.fields.find((field) => field.key === 'governing_rav')?.key;
  const chosen = regimeKey ? text(payload[regimeKey]) : '';
  if (governingKey && chosen) payload[governingKey] = chosen;
  return undefined;
}

export function aircraftIncoherence(
  type: TicketType,
  payload: Record<string, unknown>,
): Record<string, string> | undefined {
  const brandKey = type.fields.find((f) => f.role === 'aircraft_brand')?.key;
  const modelKey = type.fields.find((f) => f.role === 'aircraft_model')?.key;
  const aircraftKey = type.fields.find((f) => f.role === 'aircraft')?.key;
  const brand = brandKey ? text(payload[brandKey]) : '';
  const model = modelKey ? text(payload[modelKey]) : '';
  const aircraft = aircraftKey ? text(payload[aircraftKey]) : '';
  const errors: Record<string, string> = {};

  if (brandKey && brand && !itemsOf('aircraft_brands').some((b) => b.code === brand)) {
    errors[brandKey] = 'La marca no existe en el catálogo.';
  }
  const modelItem = model ? itemsOf('aircraft_models').find((m) => m.code === model) : undefined;
  if (modelKey && model) {
    if (!modelItem) errors[modelKey] = 'El modelo no existe en el catálogo.';
    else if (brand && modelItem.extra !== brand) {
      errors[modelKey] = 'El modelo no corresponde a la marca elegida.';
    }
  }
  if (aircraftKey && aircraft && model) {
    const aircraftItem = itemsOf('aircrafts').find((a) => a.code === aircraft);
    if (aircraftItem && aircraftItem.extra !== model) {
      errors[aircraftKey] = 'La matrícula no corresponde a este modelo.';
    }
  }
  return Object.keys(errors).length > 0 ? errors : undefined;
}
