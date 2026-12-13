/** Una operación indica las personas por cantidades o por lista, nunca por las dos. */

export type AgeGroup = 'minor' | 'adult' | 'senior';

export const COUNT_FIELD_KEYS = [
  'passengers_adults',
  'passengers_minors',
  'passengers_seniors',
  'boarding',
] as const;

export function landingChoices(
  payload: Record<string, unknown>,
): { value: string; label: string }[] {
  const found: string[] = [];
  const push = (code: string) => {
    const value = code.trim().toUpperCase();
    if (value && !found.includes(value)) found.push(value);
  };
  if (typeof payload.stops === 'string') {
    for (const line of payload.stops.split(/\r?\n/)) {
      const code = line.trim().split(/\s+/)[0];
      if (code) push(code);
    }
  }
  if (typeof payload.destination === 'string') push(payload.destination);
  return found.map((value) => ({ value, label: value }));
}

/** La lista manda: alguien con nombre, o el modo de lista. Cantidades explícitas no. */
export function listOwnsPeople(mode: unknown, named: number): boolean {
  return mode === 'people' || (named > 0 && mode !== 'counts');
}

export function hiddenByPassengerMode(
  key: string,
  values: Record<string, unknown>,
  named = 0,
): boolean {
  return (
    listOwnsPeople(values.passenger_mode, named) &&
    (COUNT_FIELD_KEYS as readonly string[]).includes(key)
  );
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

/** Menor hasta los 17, adulto de 18 a 59, tercera edad desde los 60. */
export function ageGroup(birth: string | undefined, day: string | undefined): AgeGroup {
  if (!birth || !day) return 'adult';
  const years = ageOn(birth, day);
  if (years === null) return 'adult';
  if (years < 18) return 'minor';
  if (years >= 60) return 'senior';
  return 'adult';
}

