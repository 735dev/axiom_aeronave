import { FieldType } from '../types/ticket.types';
import { sheetRegime } from '@/features/catalogs/utils/aircraftSheet';

export interface LabeledOption {
  value: string;
  label: string;
  extra?: string;
}

/** `depends_on` que empieza por `when:` es un checkbox hermano, no un filtro de catálogo. */
export const WHEN_PREFIX = 'when:';

export function whenGateKey(dependsOn: string | undefined): string | null {
  if (!dependsOn?.startsWith(WHEN_PREFIX)) return null;
  const key = dependsOn.slice(WHEN_PREFIX.length).trim();
  return key || null;
}

export function isTruthyGate(value: unknown): boolean {
  return value === true || value === 'true' || value === 1 || value === '1';
}

/** El alcance lo calcula el servidor. Enviarlo choca con el campo de solo lectura. */
export function omitSystemFields(
  fields: { key: string; read_only?: boolean }[],
  values: Record<string, unknown>,
): Record<string, unknown> {
  const locked = new Set(fields.filter((field) => field.read_only || field.key === 'scope').map((field) => field.key));
  if (locked.size === 0) return values;
  return Object.fromEntries(Object.entries(values).filter(([key]) => !locked.has(key)));
}

export function isWhenFieldVisible(
  dependsOn: string | undefined,
  values: Record<string, unknown>,
): boolean {
  const key = whenGateKey(dependsOn);
  if (!key) return true;
  return isTruthyGate(values[key]);
}

export function emptyFor(type: FieldType): unknown {
  if (type === 'checkbox') return false;
  if (type === 'checkbox_group') return [];
  return '';
}

export function isEmptyValue(value: unknown, type: FieldType): boolean {
  if (type === 'checkbox') return value !== true && value !== 'true' && value !== 1 && value !== '1';
  if (type === 'checkbox_group') return !Array.isArray(value) || value.length === 0;
  return value === '' || value === undefined || value === null;
}

/**
 * Matrículas del régimen elegido. Sin régimen, se ven todas.
 * Sin ficha, o con régimen vacío, la matrícula sigue disponible.
 */
export function filterAircraftByRegime<T extends { value: string }>(
  aircrafts: T[],
  regime: unknown,
  sheets: { value: string; extra?: string }[],
): T[] {
  const wanted = typeof regime === 'string' ? regime.trim() : '';
  if (!wanted) return aircrafts;
  const byTail = new Map(sheets.map((sheet) => [sheet.value, sheet.extra]));
  return aircrafts.filter((aircraft) => {
    if (!byTail.has(aircraft.value)) return true;
    const current = sheetRegime(byTail.get(aircraft.value));
    return current === '' || current === wanted;
  });
}

/** Nacionales primero, internacionales después. Ninguna lista se esconde. */
export function orderAirportsByReach<T extends { label: string; extra?: string }>(options: T[]): T[] {
  const rank = (extra: string | undefined) =>
    extra === 'domestic' ? 0 : extra === 'international' ? 2 : 1;
  return [...options].sort(
    (a, b) => rank(a.extra) - rank(b.extra) || a.label.localeCompare(b.label, 'es'),
  );
}

export function airportOptionLabel(name: string, extra: string | undefined): string {
  if (extra === 'international') return `${name} · Internacional`;
  if (extra === 'domestic') return `${name} · Nacional`;
  return name;
}

export interface StopRow {
  airport: string;
  time: string;
}

/** Cada línea guardada es «código OACI» y, si la hay, la hora estimada. */
export function parseStops(value: unknown): StopRow[] {
  if (typeof value !== 'string' || !value.trim()) return [];
  return value.split(/\r?\n/).flatMap((line) => {
    const trimmed = line.trim();
    if (!trimmed) return [];
    const [airport, ...rest] = trimmed.split(/\s+/);
    return [{ airport: airport ?? '', time: rest.join(' ') }];
  });
}

export function formatStops(rows: StopRow[]): string {
  return rows
    .filter((row) => row.airport.trim())
    .map((row) => [row.airport.trim(), row.time.trim()].filter(Boolean).join(' '))
    .join('\n');
}

function codeAtLineStart(line: string, codes: string[]): string | null {
  const trimmed = line.trim().toUpperCase();
  if (!trimmed) return null;
  const hits = codes.filter((code) => {
    if (trimmed === code) return true;
    if (!trimmed.startsWith(code)) return false;
    const next = trimmed[code.length];
    return next === ' ' || next === '\t' || next === '-' || next === '/' || next === ',' || next === ';';
  });
  hits.sort((a, b) => b.length - a.length);
  return hits[0] ?? null;
}

/**
 * Alcance de la operación a partir de los aeropuertos elegidos y de las escalas.
 * `null` si todavía no hay ningún aeropuerto: no hay que pisar el alcance.
 */
export function resolveOperationScope(input: {
  origin?: unknown;
  destination?: unknown;
  alternate?: unknown;
  stops?: unknown;
  airports: { value: string; extra?: string }[];
}): 'domestic' | 'international' | null {
  const byCode = new Map(
    input.airports.map((airport) => [airport.value.trim().toUpperCase(), (airport.extra ?? '').trim()]),
  );
  const chosen: string[] = [];
  for (const value of [input.origin, input.destination, input.alternate]) {
    if (typeof value === 'string' && value.trim()) chosen.push(value.trim().toUpperCase());
  }
  if (typeof input.stops === 'string' && byCode.size > 0) {
    for (const line of input.stops.split(/\r?\n/)) {
      const code = codeAtLineStart(line, [...byCode.keys()]);
      if (code) chosen.push(code);
    }
  }
  if (chosen.length === 0) return null;
  const international = chosen.some((code) => byCode.get(code) === 'international');
  return international ? 'international' : 'domestic';
}

/** Etiqueta de condición cuando la ficha no está operativa. Vacío si no hay que avisar. */
export function aircraftConditionLabel(
  status: string,
  statuses: LabeledOption[],
): string | null {
  const code = status.trim();
  if (!code || code === 'operational') return null;
  return statuses.find((item) => item.value === code)?.label || code;
}
