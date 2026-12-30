import { FieldDef } from '../types/ticket.types';
import {
  parseStops,
  returnArrivalAirport,
  stopPosition,
  type StopPosition,
} from './operationRules';

const LEG_FIELD = 'leg';

const code = (value: unknown): string =>
  typeof value === 'string' ? value.trim().toUpperCase() : '';

/** Cada despegue y aterrizaje como `ORIGEN-DESTINO`, igual que los calcula el servidor. */
export function routeLegs(payload: Record<string, unknown> | undefined): string[] {
  if (!payload) return [];
  const stops = parseStops(payload.stops).filter((stop) => stop.airport);
  const group = (position: StopPosition) =>
    stops.filter((stop) => stopPosition(stop) === position).map((stop) => code(stop.airport));
  const destination = code(payload.destination);
  const onward = group('after_destination');
  const segments = [[code(payload.origin), ...group('outbound'), destination, ...onward]];
  const backTo = code(returnArrivalAirport(payload));
  if (backTo) {
    const departs = code(payload.return_origin) || onward.at(-1) || destination;
    segments.push([departs, ...group('return'), backTo, ...group('after_return')]);
  }
  return segments.flatMap((points) =>
    points.slice(1).flatMap((end, index) => {
      const start = points[index];
      return start && end && start !== end ? [`${start}-${end}`] : [];
    }),
  );
}

export const legLabel = (leg: string): string => leg.replace('-', ' → ');

/** El tramo se elige de la ruta del vuelo. Sin ruta no hay nada que elegir y no se pide. */
export function withLegOptions(
  fields: FieldDef[],
  flight: Record<string, unknown> | undefined,
  current?: unknown,
): FieldDef[] {
  const legs = [...new Set(routeLegs(flight))];
  // Un tramo guardado antes de cambiar la ruta se sigue viendo.
  if (typeof current === 'string' && current && !legs.includes(current)) legs.push(current);
  return fields.flatMap((field) => {
    if (field.key !== LEG_FIELD) return [field];
    if (legs.length === 0) return [];
    const options = legs.map((leg) => ({ value: leg, label: legLabel(leg) }));
    return [{ ...field, type: 'select' as const, options }];
  });
}
