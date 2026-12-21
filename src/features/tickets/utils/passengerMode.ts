import { conditionList, parseStops, stopPosition, type StopRow } from './operationRules';

/** Las personas del vuelo son la lista. Los conteos por edad ya no se piden. */

export type PassengerLeg = 'out' | 'back' | 'both';

export type AgeGroup = 'minor' | 'adult' | 'senior';

export const COUNT_FIELD_KEYS = [
  'passenger_mode',
  'passengers_adults',
  'passengers_minors',
  'passengers_seniors',
  'boarding',
] as const;

function pushCode(found: string[], code: unknown) {
  if (typeof code !== 'string') return;
  const value = code.trim().toUpperCase();
  if (value && !found.includes(value)) found.push(value);
}

function stopCodes(stops: unknown): string[] {
  const found: string[] = [];
  for (const row of parseStops(stops)) {
    if (stopPosition(row) === 'outbound') pushCode(found, row.airport);
  }
  return found;
}

/** Ida y vuelta: la vuelta puede llevar a todos o a otras personas. */
export function asksWhoReturns(payload: Record<string, unknown>): boolean {
  return conditionList(payload.service_condition).includes('round_trip');
}

/**
 * Escala con más de un lugar para subir. Solo dejar y solo buscar no preguntan:
 * ahí todo el grupo va en el único tramo.
 */
export function asksWhereTheyBoard(payload: Record<string, unknown>): boolean {
  if (!conditionList(payload.service_condition).includes('stopover')) return false;
  return pickupChoices(payload).length > 1;
}

/** Origen y cada parada. El destino final no es un lugar para subir en esa ida. */
export function pickupChoices(payload: Record<string, unknown>): { value: string; label: string }[] {
  const found: string[] = [];
  pushCode(found, payload.origin);
  for (const code of stopCodes(payload.stops)) pushCode(found, code);
  return found.map((value) => ({ value, label: value }));
}

export interface RoutePoint {
  id: string;
  role: 'origin' | 'stop' | 'destination';
  /** Índice de la parada, empezando en 0. */
  index?: number;
  code: string;
}

/**
 * Origen, cada parada y destino, en el orden del vuelo.
 * `draftStops` incluye la parada que todavía no tiene aeropuerto: el formulario
 * la muestra, pero todavía no la guarda en el texto de la ruta.
 */
export function routePoints(
  payload: Record<string, unknown>,
  draftStops?: StopRow[] | null,
): RoutePoint[] {
  const origin = typeof payload.origin === 'string' ? payload.origin.trim().toUpperCase() : '';
  const destination =
    typeof payload.destination === 'string' ? payload.destination.trim().toUpperCase() : '';
  const rows = (draftStops ?? parseStops(payload.stops)).filter((row) => stopPosition(row) === 'outbound');
  const points: RoutePoint[] = [{ id: 'origin', role: 'origin', code: origin }];
  rows.forEach((row, index) => {
    points.push({
      id: `stop:${index}`,
      role: 'stop',
      index,
      code: row.airport.trim().toUpperCase(),
    });
  });
  points.push({ id: 'destination', role: 'destination', code: destination });
  return points;
}

/** La escala ya tiene una parada en pantalla: ahí se reparten las personas. */
export function showsItinerary(
  payload: Record<string, unknown>,
  draftStops?: StopRow[] | null,
): boolean {
  if (!conditionList(payload.service_condition).includes('stopover')) return false;
  const rows = (draftStops ?? parseStops(payload.stops)).filter((row) => stopPosition(row) === 'outbound');
  return rows.length > 0;
}

interface SitePerson {
  boards_at?: string;
  boards_slot?: string;
  alights_at?: string;
  alights_slot?: string;
  leg?: string;
}

/** Sin marca, o con las dos, va en la ida. Solo la vuelta queda fuera. */
export function ridesOutbound(person: { leg?: string }): boolean {
  return person.leg !== 'back';
}

/** Sin marca, o con las dos, va en la vuelta. Solo la ida queda fuera. */
export function ridesReturn(person: { leg?: string }): boolean {
  return person.leg !== 'out';
}

/** Enciende o apaga un tramo. Tiene que quedar al menos en uno. */
export function setRide<T extends { leg?: string }>(person: T, which: 'out' | 'back', on: boolean): T {
  const out = which === 'out' ? on : ridesOutbound(person);
  const back = which === 'back' ? on : ridesReturn(person);
  if (!out && !back) return person;
  const leg: PassengerLeg = out && back ? 'both' : out ? 'out' : 'back';
  if ((person.leg ?? 'both') === leg) return person;
  return { ...person, leg };
}

/** Índices de subida y bajada. Sin marca, sale del origen y sigue hasta el destino. */
export function personEnds(person: SitePerson, points: RoutePoint[]): { boardAt: number; alightAt: number } {
  let boardAt = 0;
  if (person.boards_slot) {
    const slot = points.findIndex(
      (point) => point.id === person.boards_slot && point.role !== 'destination',
    );
    if (slot >= 0) boardAt = slot;
  } else {
    const code = (person.boards_at || '').trim().toUpperCase();
    if (code) {
      const byCode = points.findIndex((point) => point.code === code && point.role !== 'destination');
      if (byCode >= 0) boardAt = byCode;
    }
  }
  let alightAt = Math.max(points.length - 1, 0);
  if (person.alights_slot) {
    const slot = points.findIndex((point, index) => point.id === person.alights_slot && index > boardAt);
    if (slot >= 0) alightAt = slot;
  } else {
    const code = (person.alights_at || '').trim().toUpperCase();
    if (code) {
      const byCode = points.findIndex((point, index) => index > boardAt && point.code === code);
      if (byCode >= 0) alightAt = byCode;
    }
  }
  if (alightAt <= boardAt) alightAt = Math.max(points.length - 1, boardAt);
  return { boardAt, alightAt };
}

/** La persona sube o baja en ese aeropuerto. */
export function personVisits(person: SitePerson, points: RoutePoint[], pointId: string): boolean {
  if (person.leg === 'back') return false;
  const at = points.findIndex((point) => point.id === pointId);
  if (at < 0) return false;
  const { boardAt, alightAt } = personEnds(person, points);
  return at === boardAt || at === alightAt;
}

function applyEnds<T extends SitePerson>(
  person: T,
  points: RoutePoint[],
  boardAt: number,
  alightAt: number,
): T {
  const board = points[boardAt];
  const alight = points[alightAt];
  if (!board || !alight || boardAt >= alightAt) return person;
  const boards_at = board.code || undefined;
  const alights_at = alight.role === 'destination' ? undefined : alight.code || undefined;
  if (
    person.boards_slot === board.id &&
    person.alights_slot === alight.id &&
    (person.boards_at || undefined) === boards_at &&
    (person.alights_at || undefined) === alights_at
  ) {
    return person;
  }
  return {
    ...person,
    boards_slot: board.id,
    alights_slot: alight.id,
    boards_at,
    alights_at,
  };
}

/**
 * Marca o quita a la persona en un aeropuerto de la escala.
 * Marcar una parada intermedia hace que baje ahí. Quitar el origen la sube en la parada siguiente.
 */
export function assignPersonAt<T extends SitePerson>(
  person: T,
  points: RoutePoint[],
  pointId: string,
  on: boolean,
): T {
  if (points.length < 2) return person;
  const at = points.findIndex((point) => point.id === pointId);
  if (at < 0) return person;
  const { boardAt, alightAt } = personEnds(person, points);
  let nextBoard = boardAt;
  let nextAlight = alightAt;
  if (on) {
    if (at === boardAt || at === alightAt) return person;
    if (at < boardAt) nextBoard = at;
    else nextAlight = at;
  } else if (at === boardAt) {
    const moved = points.findIndex((_, index) => index > boardAt && index < alightAt);
    if (moved < 0) return person;
    nextBoard = moved;
  } else if (at === alightAt) {
    let moved = -1;
    for (let index = alightAt - 1; index > boardAt; index -= 1) moved = index;
    if (moved < 0) return person;
    nextAlight = moved;
  } else {
    return person;
  }
  return applyEnds(person, points, nextBoard, nextAlight);
}

/** Copia el código actual del aeropuerto a quien ya tiene un sitio marcado. */
export function stampPointCodes<T extends SitePerson>(people: readonly T[], points: RoutePoint[]): T[] {
  const next = people.map((person) => {
    if (!person.boards_slot && !person.alights_slot) return person;
    const { boardAt, alightAt } = personEnds(person, points);
    return applyEnds(person, points, boardAt, alightAt);
  });
  return next.every((person, index) => person === people[index]) ? (people as T[]) : next;
}

/**
 * La parada cambió de lugar o se quitó. Quien apuntaba a esa fila sigue a la misma
 * fila, o vuelve al origen y al destino si la fila ya no está.
 */
export function retargetStopSlots<T extends SitePerson>(
  people: readonly T[],
  before: readonly StopRow[],
  edited: readonly StopRow[],
  ordered: readonly StopRow[],
  origin: string,
  destination: string,
): T[] {
  if (!people.some((person) => person.boards_slot || person.alights_slot)) return people as T[];
  const oldPoints = routePoints({ origin, destination, stops: '' }, before as StopRow[]);
  const newPoints = routePoints({ origin, destination, stops: '' }, ordered as StopRow[]);
  const editedIndex = before.map((row, index) => {
    const found = edited.indexOf(row);
    if (found >= 0) return found;
    if (before.length === edited.length) return index;
    return -1;
  });
  const mapAt = (at: number): number => {
    const point = oldPoints[at];
    if (!point) return at === 0 ? 0 : Math.max(newPoints.length - 1, 0);
    if (point.role === 'origin') return 0;
    if (point.role === 'destination') return Math.max(newPoints.length - 1, 0);
    const mid = editedIndex[point.index ?? -1];
    const row = mid !== undefined && mid >= 0 ? edited[mid] : undefined;
    const kept = row && stopPosition(row) === 'outbound' ? ordered.indexOf(row) : -1;
    if (kept >= 0) return kept + 1;
    return point.role === 'stop' && at === 0 ? 0 : Math.max(newPoints.length - 1, 0);
  };
  const next = people.map((person) => {
    if (!person.boards_slot && !person.alights_slot) return person;
    const { boardAt, alightAt } = personEnds(person, oldPoints);
    let nextBoard = mapAt(boardAt);
    let nextAlight = mapAt(alightAt);
    if (nextBoard < 0) nextBoard = 0;
    if (nextAlight < 0 || nextAlight >= newPoints.length) nextAlight = Math.max(newPoints.length - 1, 0);
    if (nextBoard >= nextAlight) {
      nextBoard = 0;
      nextAlight = Math.max(newPoints.length - 1, 0);
    }
    return applyEnds(person, newPoints, nextBoard, nextAlight);
  });
  return next.every((person, index) => person === people[index]) ? (people as T[]) : next;
}

export function normalizePassengerRoute<
  T extends { boards_at?: string; boards_slot?: string; leg?: string; alights_at?: string; alights_slot?: string },
>(person: T, route: Record<string, unknown>): T {
  const round = asksWhoReturns(route);
  const leg: PassengerLeg | undefined = !round
    ? undefined
    : person.leg === 'out' || person.leg === 'back' || person.leg === 'both'
      ? person.leg
      : 'both';
  const origin = typeof route.origin === 'string' ? route.origin.trim().toUpperCase() : '';
  const pickups = pickupChoices(route).map((item) => item.value);
  const points = routePoints(route);
  const slotCode = (slot: string | undefined) => points.find((point) => point.id === slot)?.code || '';
  const chosenBoard = (slotCode(person.boards_slot) || person.boards_at || '').trim().toUpperCase();
  const boards =
    asksWhereTheyBoard(route) && leg !== 'back'
      ? pickups.includes(chosenBoard)
        ? chosenBoard
        : origin
      : '';
  const landings = landingChoices(route);
  const landingCodes = landings.map((item) => item.value);
  const slotOff =
    person.alights_slot === 'destination' ? '' : slotCode(person.alights_slot) || person.alights_at || '';
  const chosenOff = slotOff.trim().toUpperCase();
  const alights =
    landings.length > 1 && leg !== 'back' && landingCodes.includes(chosenOff) ? chosenOff : '';
  return {
    ...person,
    leg,
    boards_at: boards || undefined,
    alights_at: alights || undefined,
  };
}

export function landingChoices(
  payload: Record<string, unknown>,
): { value: string; label: string }[] {
  const found = stopCodes(payload.stops);
  pushCode(found, payload.destination);
  return found.map((value) => ({ value, label: value }));
}

/** La lista manda: alguien con nombre, o el modo de lista. */
export function listOwnsPeople(mode: unknown, named: number): boolean {
  return mode === 'people' || named > 0;
}

export function hiddenByPassengerMode(key: string, _values?: Record<string, unknown>, _named = 0): boolean {
  return (COUNT_FIELD_KEYS as readonly string[]).includes(key);
}

/** Años cumplidos el día del vuelo. `null` si alguna fecha no se puede leer. */
export function ageOn(birth: string, day: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birth) || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const born = new Date(`${birth}T00:00:00`);
  const on = new Date(`${day}T00:00:00`);
  if (Number.isNaN(born.getTime()) || Number.isNaN(on.getTime())) return null;
  let years = on.getFullYear() - born.getFullYear();
  const before =
    on.getMonth() < born.getMonth() ||
    (on.getMonth() === born.getMonth() && on.getDate() < born.getDate());
  if (before) years -= 1;
  return years;
}

/** The flight day, or today when the route still has no date. */
export function ageReference(day: string | undefined): string {
  if (day && /^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const date = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${date}`;
}

/** Menor hasta los 17, adulto de 18 a 59, tercera edad desde los 60. */
export function ageGroup(birth: string | undefined, day: string | undefined): AgeGroup {
  if (!birth || !day) return 'adult';
  const years = ageOn(birth, day);
  if (years === null) return 'adult';
  if (years < 18) return 'minor';
  if (years >= 60) return 'senior';
  return 'adult';
}

export interface AgeRoster {
  total: number;
  adults: number;
  minors: number;
  seniors: number;
  /** En la lista, pero sin una fecha de nacimiento que se pueda leer. */
  unknown: number;
}

/** Cuenta la lista con el día del vuelo. Sin fecha no se trata como adulto. */
export function rosterAgeCounts(births: Array<string | undefined>, day: string | undefined): AgeRoster {
  const reference = ageReference(day);
  const counts: AgeRoster = { total: births.length, adults: 0, minors: 0, seniors: 0, unknown: 0 };
  for (const birth of births) {
    if (!birth || !/^\d{4}-\d{2}-\d{2}$/.test(birth)) {
      counts.unknown += 1;
      continue;
    }
    const group = ageGroup(birth, reference);
    if (group === 'minor') counts.minors += 1;
    else if (group === 'senior') counts.seniors += 1;
    else counts.adults += 1;
  }
  return counts;
}

