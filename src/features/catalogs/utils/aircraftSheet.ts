/** Ficha operativa de una matrícula. Vive en `aircraft_sheets.extra`, no en `aircrafts.extra`. */
export interface AircraftSheetData {
  regime: string;
  serial: string;
  year: string;
  pax: string;
  mtow: string;
  cargo: string;
  status: string;
  expected_return: string;
  endurance: string;
  night_nav: string;
  captain: string;
  copilot: string;
  certification: string;
}

export const EMPTY_AIRCRAFT_SHEET: AircraftSheetData = {
  regime: '',
  serial: '',
  year: '',
  pax: '',
  mtow: '',
  cargo: '',
  status: '',
  expected_return: '',
  endurance: '',
  night_nav: '',
  captain: '',
  copilot: '',
  certification: '',
};

/** Primer número de un texto como `510 lb (232 kg)` o `8 + 1 en el compartimento`. */
export function leadingMeasure(value: string): string {
  const match = /^\d+(?:[.,]\d+)?/.exec(value.trim());
  return match ? match[0].replace(',', '.') : '';
}

/** Las medidas numéricas de la ficha se ingresan en libras. Conserva los textos con unidades. */
export function aircraftWeightLabel(value: string): string {
  const weight = value.trim();
  return /^\d+(?:[.,]\d+)?$/.test(weight) ? `${weight} lb` : weight;
}

function asText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

/** JSON de la ficha. Un extra vacío o ilegible no inventa serie ni régimen. */
export function parseAircraftSheet(extra: string | undefined | null): AircraftSheetData {
  if (!extra) return { ...EMPTY_AIRCRAFT_SHEET };
  try {
    const raw = JSON.parse(extra) as Record<string, unknown>;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...EMPTY_AIRCRAFT_SHEET };
    return {
      regime: asText(raw.regime),
      serial: asText(raw.serial),
      year: asText(raw.year),
      pax: asText(raw.pax),
      mtow: asText(raw.mtow),
      cargo: asText(raw.cargo),
      status: asText(raw.status),
      expected_return: asText(raw.expected_return),
      endurance: asText(raw.endurance),
      night_nav: asText(raw.night_nav),
      captain: asText(raw.captain),
      copilot: asText(raw.copilot),
      certification: asText(raw.certification),
    };
  } catch {
    return { ...EMPTY_AIRCRAFT_SHEET };
  }
}

export function serializeAircraftSheet(sheet: AircraftSheetData): string {
  const maintenance = sheet.status === 'maintenance';
  return JSON.stringify({
    regime: sheet.regime.trim(),
    serial: sheet.serial.trim(),
    year: sheet.year.trim(),
    pax: sheet.pax.trim(),
    mtow: sheet.mtow.trim(),
    cargo: sheet.cargo.trim(),
    status: sheet.status.trim(),
    expected_return: maintenance ? sheet.expected_return.trim() : '',
    endurance: sheet.endurance.trim(),
    night_nav: sheet.night_nav.trim(),
    captain: sheet.captain.trim(),
    copilot: sheet.copilot.trim(),
    certification: sheet.certification.trim(),
  });
}

export function sheetRegime(extra: string | undefined | null): string {
  return parseAircraftSheet(extra).regime.trim();
}

export function sheetStatus(extra: string | undefined | null): string {
  return parseAircraftSheet(extra).status.trim();
}

/** Tripulación fija guardada en la ficha. Vacío si el extra no la trae. */
export function sheetPeople(extra: string | undefined | null): { captain: string; copilot: string } {
  const sheet = parseAircraftSheet(extra);
  return { captain: sheet.captain.trim(), copilot: sheet.copilot.trim() };
}
