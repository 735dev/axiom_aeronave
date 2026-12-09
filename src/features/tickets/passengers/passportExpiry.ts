import { nationalityByValue } from '@/shared/data/nationalities';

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
  nationality?: string | null;
  is_foreign?: boolean;
  passport_expires_on?: string | null;
}

export interface PassportTripIssue<T extends PassportPerson = PassportPerson> {
  person: T;
  kind: 'missing' | 'before';
  expires: string;
  trip: string;
}

/** A Venezuelan travels with the cédula. A foreigner, or any person on an international flight, needs a passport that covers the trip. */
export function passportCoverRequired(person: PassportPerson, international: boolean): boolean {
  if (international || person.is_foreign) return true;
  const nation = (person.nationality ?? '').trim();
  if (!nation) return false;
  const known = nationalityByValue(nation);
  return !known || known.code !== 'VE';
}

/** The passport problem for one person, or null when the cédula is enough or the passport covers the trip. */
export function passportTripIssue<T extends PassportPerson>(
  person: T,
  dates: Array<string | null | undefined>,
  international: boolean,
  today = todayIso(),
): PassportTripIssue<T> | null {
  if (!person.full_name.trim() || !passportCoverRequired(person, international)) return null;
  const trip = tripDay(dates);
  const raw = person.passport_expires_on ?? '';
  if (!ISO_DAY.test(raw)) {
    return { person, kind: 'missing', expires: '', trip: trip ? shownDay(trip) : '' };
  }
  if (!passportExpiresBeforeTrip(raw, trip, today)) return null;
  return { person, kind: 'before', expires: shownDay(raw), trip: shownDay(trip ?? today) };
}

/** First person whose passport is missing or ends before the last trip day. */
export function firstPassportTripIssue<T extends PassportPerson>(
  people: T[],
  dates: Array<string | null | undefined>,
  international: boolean,
  today = todayIso(),
): PassportTripIssue<T> | null {
  for (const person of people) {
    const issue = passportTripIssue(person, dates, international, today);
    if (issue) return issue;
  }
  return null;
}

export function passportTripCopy(issue: PassportTripIssue): {
  key: string;
  vars: Record<string, string>;
} {
  const name = issue.person.full_name.trim();
  if (issue.kind === 'before') {
    return {
      key: 'passengers.passportBeforeTrip',
      vars: { name, expires: issue.expires, trip: issue.trip },
    };
  }
  if (issue.trip) return { key: 'passengers.passportMustCover', vars: { name, trip: issue.trip } };
  return { key: 'passengers.passportDateMissing', vars: { name } };
}

/** First person whose passport ends before the last trip day. */
export function firstExpiredPassport<T extends PassportPerson>(
  people: T[],
  dates: Array<string | null | undefined>,
  today = todayIso(),
  international = false,
): { person: T; expires: string; trip: string } | null {
  const issue = firstPassportTripIssue(people, dates, international, today);
  if (!issue || issue.kind !== 'before') return null;
  return { person: issue.person, expires: issue.expires, trip: issue.trip };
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
