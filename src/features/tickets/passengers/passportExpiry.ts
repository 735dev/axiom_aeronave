const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export function todayIso(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** The last day of the trip. The passport has to be valid through that day. */
export function tripDay(dates: Array<string | null | undefined>): string | null {
  const days = dates.filter((day): day is string => typeof day === 'string' && ISO_DAY.test(day));
  if (days.length === 0) return null;
  return [...days].sort().at(-1) ?? null;
}

export function shownDay(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
}

export interface PassportPerson {
  full_name: string;
  passport_expires_on?: string | null;
}

/** First person whose passport ends before the last trip day. */
export function firstExpiredPassport<T extends PassportPerson>(
  people: T[],
  dates: Array<string | null | undefined>,
  today = todayIso(),
): { person: T; expires: string; trip: string } | null {
  const trip = tripDay(dates);
  const person = people.find((item) =>
    passportExpiresBeforeTrip(item.passport_expires_on, trip, today),
  );
  if (!person?.passport_expires_on) return null;
  return {
    person,
    expires: shownDay(person.passport_expires_on),
    trip: shownDay(trip ?? today),
  };
}

/** The expiry is before the trip, or before today when the trip has no date. */
export function passportExpiresBeforeTrip(
  expires: string | null | undefined,
  trip: string | null,
  today: string,
): boolean {
  if (!expires || !ISO_DAY.test(expires)) return false;
  const limit = trip && ISO_DAY.test(trip) ? trip : today;
  return expires < limit;
}
