import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CircleAlert, Plus, Trash2 } from 'lucide-react';
import { Controller, useFormContext, useFormState, useWatch } from 'react-hook-form';
import {
  airportOptionLabel,
  conditionList,
  caracasDayKey,
  formatStops,
  isPastOperationDay,
  isUncontrolledAirport,
  orderAirportsByReach,
  laterRouteMoment,
  orderStops,
  parseStops,
  returnAirportEligible,
  routeEarliestClock,
  routeFallsBefore,
  routeOrderIssue,
  type RouteMoment,
  type StopRow,
} from '../utils/operationRules';
import { fetchCatalogOptions } from '@/features/catalogs/api/optionsCache';
import { useCatalogOptions } from '@/features/catalogs/hooks/useCatalog';
import { useAuth } from '@/shared/hooks/useAuth';
import type { Passenger } from '../types/ticket.types';
import {
  assignPersonAt,
  retargetStopSlots,
  ridesOutbound,
  ridesReturn,
  routePoints,
  setRide,
  showsItinerary,
  stampPointCodes,
} from '../utils/passengerMode';
import { AirportPeople } from './AirportPeople';
import { useBooking } from './BookingWatch';
import { useRouteDraft } from './routeDraft';
import {
  busyDays,
  busyHours,
  describeClashes,
  formatBusyDate,
  freeDayCodes,
} from '../utils/occupation';
import { useAppSelector } from '@/shared/store/hooks';
import { DateTimeField } from '@/shared/components/form/DateTimeField';
import { Button } from '@/shared/components/ui/button';
import { Select } from '@/shared/components/ui/select';
import { useT } from '@/shared/hooks/useT';
import { cn } from '@/shared/utils/cn';

function FieldSlot({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 content-end gap-1">
      <span className="text-xs leading-tight text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function momentOf(day: unknown, clock: unknown): RouteMoment {
  return {
    day: typeof day === 'string' ? day : '',
    clock: typeof clock === 'string' ? clock : '',
  };
}

function clockAfter(day: string, clock: string, floor: RouteMoment): string {
  const earliest = routeEarliestClock(day, floor);
  if (earliest && clock && clock <= earliest) return '';
  return clock;
}

/**
 * The flight in order: origin (date, time), destination (date, time),
 * and stops only when the condition includes a scale.
 * Who flies is the passenger list, not a count of adults, minors and seniors.
 */
export function RouteEditor({
  readOnly,
  comfortable,
  people = [],
  onPeopleChange,
  hideAlternates,
  lockOvernight,
}: {
  readOnly?: boolean;
  comfortable?: boolean;
  people?: readonly Passenger[];
  onPeopleChange?: (people: Passenger[]) => void;
  /** Planificación no pide un aeródromo de alternativa. */
  hideAlternates?: boolean;
  /** La pernocta la fijó quien abrió el vuelo. Aquí solo se lee. */
  lockOvernight?: boolean;
}) {
  const t = useT();
  const earliestDay = caracasDayKey(new Date());
  const { user } = useAuth();
  const locale = useAppSelector((state) => (state.lang.current === 'en' ? 'en' : 'es'));
  const { control, getValues, setValue } = useFormContext();
  const { errors } = useFormState({
    control,
    name: ['origin', 'destination', 'date', 'departure_time'],
  });
  const airports = orderAirportsByReach(
    useCatalogOptions('airports').map((option) => ({
      ...option,
      label: airportOptionLabel(option.label, option.extra),
    })),
  );
  const [stops, setStops] = useState<StopRow[]>([]);
  const [alternates, setAlternates] = useState<StopRow[]>([]);
  const [airportControl, setAirportControl] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [runwayByCode, setRunwayByCode] = useState<ReadonlyMap<string, number>>(() => new Map());
  const { setStops: publishStops } = useRouteDraft();
  const written = useRef<string | null>(null);
  const alternatesWritten = useRef<string | null>(null);
  const condition = useWatch({ name: 'service_condition' });
  const regime = useWatch({ name: 'regime' });
  const origin = useWatch({ name: 'origin' });
  const departureDate = useWatch({ name: 'date' });
  const departureClock = useWatch({ name: 'departure_time' });
  const destination = useWatch({ name: 'destination' });
  const destinationDate = useWatch({ name: 'destination_date' });
  const destinationClock = useWatch({ name: 'destination_time' });
  const returnDate = useWatch({ name: 'return_date' });
  const returnClock = useWatch({ name: 'return_time' });
  const returnArrivalDate = useWatch({ name: 'return_arrival_date' });
  const returnArrivalClock = useWatch({ name: 'return_arrival_time' });
  const returnOrigin = useWatch({ name: 'return_origin' });
  const returnDestination = useWatch({ name: 'return_destination' });
  const returnAirport = useWatch({ name: 'return_airport' });
  const overnightDate = useWatch({ name: 'overnight_date' });
  const overnightFrom = useWatch({ name: 'overnight_from' });
  const overnightFromTime = useWatch({ name: 'overnight_from_time' });
  const overnightUntil = useWatch({ name: 'overnight_until' });
  const overnightUntilTime = useWatch({ name: 'overnight_until_time' });
  const exclusiveHold = useWatch({ name: 'exclusive_hold' });
  const modes = conditionList(condition);
  const showReturn = modes.includes('round_trip');
  const privateReturn = returnAirportEligible(regime, condition);
  const alternatesReadOnly = Boolean(readOnly) || user?.role_code !== 'pilot';
  const overnightLocked = Boolean(readOnly || lockOvernight);
  const showOvernight = modes.includes('overnight');
  const wasReturn = useRef<boolean | null>(null);
  const wasOvernight = useRef<boolean | null>(null);
  const wasPrivateReturn = useRef<boolean | null>(null);
  const stopover = Array.isArray(condition) && condition.includes('stopover');
  const showStops = stopover || stops.some((row) => row.airport.trim());
  const originMoment = momentOf(departureDate, departureClock);
  const stopFloors = stops.map((_, index) =>
    stops.slice(0, index).reduce((floor, row) => laterRouteMoment(floor, momentOf(row.date, row.time)), originMoment),
  );
  const destinationFloor = stops.reduce(
    (floor, row) => laterRouteMoment(floor, momentOf(row.date, row.time)),
    originMoment,
  );
  const returnFloor = laterRouteMoment(destinationFloor, momentOf(destinationDate, destinationClock));
  const overnightFloor = laterRouteMoment(destinationFloor, momentOf(destinationDate, ''));
  const overnightUntilFloor = laterRouteMoment(overnightFloor, momentOf(overnightFrom, overnightFromTime));
  const boundFloor = (floor: RouteMoment): RouteMoment =>
    !floor.day || floor.day < earliestDay ? { day: earliestDay, clock: '' } : floor;
  const destinationBound = boundFloor(destinationFloor);
  const returnBound = boundFloor(returnFloor);
  const arrivalBound = boundFloor(laterRouteMoment(returnFloor, momentOf(returnDate, returnClock)));
  const overnightBound = boundFloor(overnightFloor);
  const overnightUntilBound = boundFloor(overnightUntilFloor);
  const alternateBound = boundFloor(originMoment);

  function readDrafts() {
    setStops(parseStops(getValues('stops')));
    setAlternates(parseStops(getValues('leg_alternates')));
  }

  useEffect(() => {
    let alive = true;
    void fetchCatalogOptions('airports').then((items) => {
      if (!alive || !items) return;
      setAirportControl(new Map(items.map((item) => [item.code, item.control ?? ''])));
      setRunwayByCode(
        new Map(
          items.flatMap((item) =>
            typeof item.runway_length_m === 'number' ? [[item.code, item.runway_length_m] as const] : [],
          ),
        ),
      );
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (wasReturn.current === true && !showReturn) {
      setValue('return_date', '');
      setValue('return_time', '');
      setValue('return_arrival_date', '');
      setValue('return_arrival_time', '');
      setValue('return_origin', '');
      setValue('return_destination', '');
      setValue('return_airport', '');
    }
    wasReturn.current = showReturn;
  }, [showReturn, setValue]);

  useEffect(() => {
    if (wasPrivateReturn.current === true && !privateReturn) {
      setValue('return_airport', '', { shouldDirty: true, shouldValidate: true });
    }
    wasPrivateReturn.current = privateReturn;
  }, [privateReturn, setValue]);

  useEffect(() => {
    if (wasOvernight.current === true && !showOvernight) {
      setValue('overnight_date', '');
      setValue('overnight_from', '');
      setValue('overnight_from_time', '');
      setValue('overnight_until', '');
      setValue('overnight_until_time', '');
      setValue('exclusive_hold', false);
    }
    wasOvernight.current = showOvernight;
  }, [showOvernight, setValue]);

  useEffect(() => {
    const there =
      (typeof returnOrigin === 'string' && returnOrigin.trim()) ||
      (typeof destination === 'string' ? destination : '');
    const back = typeof returnDestination === 'string' ? returnDestination : '';
    if (there && back && there === back) {
      setValue('return_destination', '', { shouldDirty: true, shouldValidate: true });
    }
  }, [destination, returnOrigin, returnDestination, setValue]);

  useEffect(() => {
    const stamp = String(getValues('stops') ?? '');
    const alternateStamp = String(getValues('leg_alternates') ?? '');
    if (written.current === null || stamp !== written.current || alternateStamp !== alternatesWritten.current) {
      readDrafts();
      written.current = stamp;
      alternatesWritten.current = alternateStamp;
    }
    // Mount only: later edits come from the controls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    publishStops(stops);
    return () => publishStops(null);
  }, [stops, publishStops]);

  function routeAt(patch?: { origin?: string; destination?: string; rows?: StopRow[] }) {
    return routePoints(
      {
        service_condition: condition,
        origin: patch?.origin ?? (typeof origin === 'string' ? origin : ''),
        destination: patch?.destination ?? (typeof destination === 'string' ? destination : ''),
        stops: '',
      },
      patch?.rows ?? stops,
    );
  }

  function publishPeople(next: Passenger[]) {
    if (!onPeopleChange) return;
    if (next.length === people.length && next.every((person, index) => person === people[index])) return;
    onPeopleChange(next);
  }

  function togglePerson(pointId: string, personId: string, on: boolean) {
    publishPeople(
      people.map((person) => {
        if (person.id !== personId) return person;
        const base = on && person.leg === 'back' ? { ...person, leg: 'both' } : person;
        return assignPersonAt(base, routeAt(), pointId, on);
      }),
    );
  }

  function toggleLeg(which: 'out' | 'back', personId: string, on: boolean) {
    publishPeople(people.map((person) => (person.id === personId ? setRide(person, which, on) : person)));
  }

  function stamp(patch?: { origin?: string; destination?: string; rows?: StopRow[] }) {
    publishPeople(stampPointCodes(people, routeAt(patch)));
  }

  function commitAlternates(nextRows: StopRow[]) {
    const ordered = orderStops(nextRows);
    setAlternates(ordered);
    const text = formatStops(ordered);
    alternatesWritten.current = text;
    setValue('leg_alternates', text, { shouldDirty: true, shouldValidate: true });
  }

  function commit(nextStops: StopRow[]) {
    const ordered = orderStops(nextStops);
    setStops(ordered);
    const stopText = formatStops(ordered);
    written.current = stopText;
    setValue('stops', stopText, { shouldDirty: true, shouldValidate: true });
    const originCode = typeof origin === 'string' ? origin : '';
    const destinationCode = typeof destination === 'string' ? destination : '';
    publishPeople(
      retargetStopSlots(people, stops, nextStops, ordered, originCode, destinationCode),
    );
  }

  const assignOnRoute = Boolean(onPeopleChange) && showsItinerary(
    { service_condition: condition, origin, destination, stops: '' },
    stops,
  );
  const assignLegs = Boolean(onPeopleChange) && showReturn;

  function legList(which: 'out' | 'back') {
    return (
      <AirportPeople
        pointId={which}
        people={people}
        points={peoplePoints}
        readOnly={readOnly}
        legend={t(which === 'out' ? 'passengers.onOutbound' : 'passengers.onReturn')}
        isChecked={(person) => (which === 'out' ? ridesOutbound(person) : ridesReturn(person))}
        onToggle={(personId, on) => toggleLeg(which, personId, on)}
      />
    );
  }
  const peoplePoints = routeAt();

  const controlClass = comfortable ? 'h-11 min-h-11 text-base' : undefined;
  const booking = useBooking();
  const selectedAircraft = useWatch({ name: 'aircraft' });
  const tail = typeof selectedAircraft === 'string' ? selectedAircraft.trim().toUpperCase() : '';
  // The calendar paints a tail only after that registration is chosen.
  const planeWindows = useMemo(
    () =>
      tail
        ? booking.windows.filter(
            (window) => window.kind === 'aircraft' && window.aircraft.trim().toUpperCase() === tail,
          )
        : [],
    [booking.windows, tail],
  );
  const takenDays = useMemo(() => busyDays(planeWindows), [planeWindows]);
  const flightPayload = {
    date: departureDate,
    departure_time: departureClock,
    destination_date: destinationDate,
    destination_time: destinationClock,
    return_date: returnDate,
    return_time: returnClock,
    return_arrival_date: returnArrivalDate,
    return_arrival_time: returnArrivalClock,
    overnight_date: overnightDate,
    overnight_from: overnightFrom,
    overnight_from_time: overnightFromTime,
    overnight_until: overnightUntil,
    overnight_until_time: overnightUntilTime,
    exclusive_hold: exclusiveHold,
  };
  const noticeWindows = useMemo(
    () =>
      booking.windows.filter((window) =>
        window.kind === 'passenger'
          ? true
          : tail !== '' && window.kind === 'aircraft' && window.aircraft.trim().toUpperCase() === tail,
      ),
    [booking.windows, tail],
  );
  const clashes = useMemo(
    () => describeClashes(noticeWindows, flightPayload),
    // The payload object is rebuilt each render; its fields are the real inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      noticeWindows,
      departureDate,
      departureClock,
      destinationDate,
      destinationClock,
      returnDate,
      returnClock,
      returnArrivalDate,
      returnArrivalClock,
      overnightDate,
      overnightFrom,
      overnightFromTime,
      overnightUntil,
      overnightUntilTime,
      exclusiveHold,
    ],
  );
  const dayCodes = useMemo(
    () =>
      tail && typeof departureDate === 'string'
        ? freeDayCodes(planeWindows, departureDate, flightPayload)
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      planeWindows,
      tail,
      departureDate,
      departureClock,
      destinationDate,
      destinationClock,
      returnDate,
      returnClock,
      returnArrivalDate,
      returnArrivalClock,
      overnightDate,
      overnightFrom,
      overnightFromTime,
      overnightUntil,
      overnightUntilTime,
      exclusiveHold,
    ],
  );
  const hoursFor = (iso: unknown) =>
    tail && typeof iso === 'string' && iso ? busyHours(planeWindows, iso) : undefined;

  const routeIssue = routeOrderIssue(
    {
      date: departureDate,
      departure_time: departureClock,
      destination,
      destination_date: destinationDate,
      destination_time: destinationClock,
      return_date: returnDate,
      return_time: returnClock,
      return_arrival_date: returnArrivalDate,
      return_arrival_time: returnArrivalClock,
      return_origin: returnOrigin,
      return_destination: returnDestination,
      return_airport: returnAirport,
      regime,
      overnight_date: overnightDate,
      overnight_from: overnightFrom,
      overnight_until: overnightUntil,
      stops: formatStops(stops),
    },
    { requireReturn: showReturn },
  );

  function airportSelect(
    value: string,
    onChange: (code: string) => void,
    aria: string,
    except?: string,
    locked = false,
  ) {
    const known = airports.some((option) => option.value === value);
    const choices = except ? airports.filter((option) => option.value !== except) : airports;
    return (
      <Select
        aria-label={aria}
        searchable
        searchPlaceholder={t('tickets.route.airportSearch')}
        searchEmpty={t('tickets.route.airportEmpty')}
        disabled={readOnly || locked}
        className={controlClass}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{t('common.selectRequired')}</option>
        {value && !known && <option value={value}>{value}</option>}
        {choices.map((option) => (
          <option key={option.value} value={option.value}>
            {`${option.value} · ${option.label}`}
          </option>
        ))}
      </Select>
    );
  }

  function towerNote(code: string) {
    const trimmed = code.trim();
    if (!trimmed) return null;
    const control = airportControl.get(trimmed);
    const uncontrolled = isUncontrolledAirport(control);
    const tower = uncontrolled
      ? t('tickets.route.uncontrolled')
      : control === 'controlled'
        ? t('tickets.route.controlled')
        : t('tickets.route.controlUnknown');
    const runway = runwayByCode.get(trimmed);
    return (
      <p
        className={cn('mt-1 text-sm', uncontrolled ? 'font-medium' : 'text-muted-foreground')}
        role="status"
        data-testid={uncontrolled ? 'uncontrolled-airport' : 'airport-tower'}
      >
        {tower}
        {typeof runway === 'number' ? ` · ${t('tickets.route.runway', { meters: runway })}` : ''}
      </p>
    );
  }

  function clashFields(clash: (typeof clashes)[number]) {
    return {
      ...clash,
      aircraft: clash.aircraft || t('tickets.busy.otherAircraft'),
      date: formatBusyDate(clash.date, locale),
    };
  }

  const timeNotice =
    typeof errors.departure_time?.message === 'string' ? errors.departure_time.message : '';
  const hoistedNotice = clashes.length === 0 && timeNotice.includes(' ');

  return (
    <div className="grid gap-5 rounded-md border border-border p-3">
      <section className="grid gap-4">
      <p className="label-strip">{t('tickets.route.outbound')}</p>
      <p className="text-sm text-muted-foreground">{t('tickets.route.timesLater')}</p>
      <div>
        <p className={cn('mb-2 font-medium', comfortable ? 'text-base' : 'text-sm')}>
          {t('tickets.route.origin')}
        </p>
        <div className="grid gap-2">
          <div>
            <span className="mb-1 block text-xs text-muted-foreground">
              {t('tickets.route.airport')}
            </span>
            {airportSelect(
              typeof origin === 'string' ? origin : '',
              (code) => {
                setValue('origin', code, { shouldDirty: true, shouldValidate: true });
                stamp({ origin: code });
              },
              t('tickets.route.origin'),
            )}
            {towerNote(typeof origin === 'string' ? origin : '')}
            {assignLegs && legList('out')}
            {assignOnRoute && (
              <AirportPeople
                pointId="origin"
                people={people}
                points={peoplePoints}
                readOnly={readOnly}
                onToggle={(personId, on) => togglePerson('origin', personId, on)}
              />
            )}
          </div>
          <div className="grid grid-cols-2 items-end gap-2">
            <FieldSlot label={t('tickets.route.date')}>
              <Controller
                name="date"
                control={control}
                render={({ field, fieldState }) => (
                  <div>
                    <DateTimeField
                      kind="date"
                      earliest={earliestDay}
                      ariaLabel={t('tickets.route.date')}
                      value={typeof field.value === 'string' ? field.value : ''}
                      disabled={readOnly}
                      className={controlClass}
                      busyDays={takenDays}
                      onChange={field.onChange}
                    />
                    {fieldState.error && (
                      <small className="mt-1 block text-destructive">
                        {t(fieldState.error.message ?? 'errors.invalid')}
                      </small>
                    )}
                    {isPastOperationDay(field.value, caracasDayKey(new Date())) && (
                      <small className="mt-1 block text-destructive">{t('tickets.route.pastDate')}</small>
                    )}
                  </div>
                )}
              />
            </FieldSlot>
            <FieldSlot label={t('tickets.route.time')}>
              <Controller
                name="departure_time"
                control={control}
                render={({ field, fieldState }) => (
                  <div>
                    <DateTimeField
                      kind="time"
                      ariaLabel={t('tickets.route.time')}
                      value={typeof field.value === 'string' ? field.value : ''}
                      disabled={readOnly}
                      className={controlClass}
                      busyHours={hoursFor(departureDate)}
                      onChange={field.onChange}
                    />
                    {fieldState.error && !String(fieldState.error.message ?? '').includes(' ') && (
                      <small className="mt-1 block text-destructive">
                        {t(fieldState.error.message ?? 'errors.invalid')}
                      </small>
                    )}
                  </div>
                )}
              />
            </FieldSlot>
          </div>
          {booking.loading && (
            <p className="text-sm text-muted-foreground">{t('tickets.busy.checking')}</p>
          )}
          {clashes.map((clash) => {
            const fields = clashFields(clash);
            const passenger = clash.kind === 'passenger';
            return (
              <div
                key={`${clash.kind}-${clash.code}`}
                role="alert"
                className="flex items-start gap-2.5 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5"
              >
                <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
                <div className="min-w-0">
                  <p className="text-sm font-medium leading-5 text-destructive">
                    {t(
                      passenger ? 'tickets.busy.passengerTitle' : 'tickets.busy.aircraftTitle',
                      fields,
                    )}
                  </p>
                  <p className="mt-0.5 text-sm leading-5 text-destructive/90">
                    {t(
                      passenger ? 'tickets.busy.passengerBody' : 'tickets.busy.aircraftBody',
                      fields,
                    )}
                  </p>
                </div>
              </div>
            );
          })}
          {hoistedNotice && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2.5"
            >
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
              <p className="min-w-0 text-sm leading-5 text-destructive">{timeNotice}</p>
            </div>
          )}
          {clashes.length === 0 && !hoistedNotice && dayCodes.length > 0 && (
            <p
              className="rounded-md bg-secondary px-3 py-2 text-sm leading-5 text-muted-foreground"
              role="status"
            >
              {t('tickets.busy.day', { codes: dayCodes.join(', ') })}
            </p>
          )}
        </div>
        {errors.origin && (
          <small className="mt-1 block text-destructive">
            {t(String(errors.origin.message ?? 'errors.invalid'))}
          </small>
        )}
      </div>

      <div>
        <p className={cn('mb-2 font-medium', comfortable ? 'text-base' : 'text-sm')}>
          {t('tickets.route.destination')}
        </p>
        <div className="grid gap-2">
          <div>
            <span className="mb-1 block text-xs text-muted-foreground">
              {t('tickets.route.airport')}
            </span>
            <Controller
              name="destination"
              control={control}
              render={({ field }) =>
                airportSelect(
                  typeof field.value === 'string' ? field.value : '',
                  (code) => {
                    field.onChange(code);
                    stamp({ destination: code });
                  },
                  t('tickets.route.destination'),
                )
              }
            />
            {towerNote(typeof destination === 'string' ? destination : '')}
            {assignOnRoute && (
              <AirportPeople
                pointId="destination"
                people={people}
                points={peoplePoints}
                readOnly={readOnly}
                onToggle={(personId, on) => togglePerson('destination', personId, on)}
              />
            )}
          </div>
          <div className="grid grid-cols-2 items-end gap-2">
            <FieldSlot label={t('tickets.route.returnArrivalDate')}>
              <Controller
                name="destination_date"
                control={control}
                render={({ field }) => (
                  <DateTimeField
                    kind="date"
                    earliest={destinationBound.day}
                    ariaLabel={`${t('tickets.route.destination')} · ${t('tickets.route.returnArrivalDate')}`}
                    value={typeof field.value === 'string' ? field.value : ''}
                    disabled={readOnly}
                    className={controlClass}
                    busyDays={takenDays}
                    onChange={(date) => {
                      field.onChange(date);
                      const clock = typeof destinationClock === 'string' ? destinationClock : '';
                      const next = clockAfter(date, clock, destinationBound);
                      if (next !== clock) setValue('destination_time', next, { shouldDirty: true, shouldValidate: true });
                    }}
                  />
                )}
              />
            </FieldSlot>
            <FieldSlot label={t('tickets.route.returnArrivalTime')}>
              <Controller
                name="destination_time"
                control={control}
                render={({ field }) => (
                  <DateTimeField
                    kind="time"
                    ariaLabel={`${t('tickets.route.destination')} · ${t('tickets.route.returnArrivalTime')}`}
                    value={typeof field.value === 'string' ? field.value : ''}
                    disabled={readOnly}
                    className={controlClass}
                    busyHours={hoursFor(destinationDate)}
                    earliestTime={routeEarliestClock(typeof destinationDate === 'string' ? destinationDate : '', destinationBound)}
                    onChange={field.onChange}
                  />
                )}
              />
            </FieldSlot>
          </div>
          <p className="text-xs text-muted-foreground">{t('tickets.route.returnArrivalHint')}</p>
          {routeFallsBefore(
            typeof destinationDate === 'string' ? destinationDate : '',
            typeof destinationClock === 'string' ? destinationClock : '',
            destinationBound,
          ) && <small className="block text-destructive">{t('tickets.route.before')}</small>}
        </div>
        {errors.destination && (
          <small className="mt-1 block text-destructive">
            {t(String(errors.destination.message ?? 'errors.invalid'))}
          </small>
        )}
        {showOvernight && (
          <div className="mt-3 grid gap-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <FieldSlot label={t('tickets.route.overnightFrom')}>
                <Controller
                  name="overnight_from"
                  control={control}
                  render={({ field }) => (
                    <DateTimeField
                      kind="date"
                      earliest={overnightBound.day}
                      ariaLabel={t('tickets.route.overnightFrom')}
                      value={typeof field.value === 'string' ? field.value : ''}
                      disabled={overnightLocked}
                      className={controlClass}
                      onChange={field.onChange}
                    />
                  )}
                />
              </FieldSlot>
              <FieldSlot label={t('tickets.route.time')}>
                <Controller
                  name="overnight_from_time"
                  control={control}
                  render={({ field }) => (
                    <DateTimeField
                      kind="time"
                      ariaLabel={t('tickets.route.overnightFromTime')}
                      value={typeof field.value === 'string' ? field.value : ''}
                      disabled={overnightLocked}
                      className={controlClass}
                      onChange={field.onChange}
                    />
                  )}
                />
              </FieldSlot>
              <FieldSlot label={t('tickets.route.overnightUntil')}>
                <Controller
                  name="overnight_until"
                  control={control}
                  render={({ field }) => (
                    <DateTimeField
                      kind="date"
                      earliest={overnightUntilBound.day}
                      ariaLabel={t('tickets.route.overnightUntil')}
                      value={typeof field.value === 'string' ? field.value : ''}
                      disabled={overnightLocked}
                      className={controlClass}
                      onChange={field.onChange}
                    />
                  )}
                />
              </FieldSlot>
              <FieldSlot label={t('tickets.route.time')}>
                <Controller
                  name="overnight_until_time"
                  control={control}
                  render={({ field }) => (
                    <DateTimeField
                      kind="time"
                      ariaLabel={t('tickets.route.overnightUntilTime')}
                      value={typeof field.value === 'string' ? field.value : ''}
                      disabled={overnightLocked}
                      className={controlClass}
                      earliestTime={routeEarliestClock(
                        typeof overnightUntil === 'string' ? overnightUntil : '',
                        overnightUntilBound,
                      )}
                      onChange={field.onChange}
                    />
                  )}
                />
              </FieldSlot>
            </div>
            <Controller
              name="exclusive_hold"
              control={control}
              render={({ field }) => (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={field.value === true}
                    disabled={overnightLocked}
                    onChange={(event) => field.onChange(event.target.checked)}
                  />
                  {t('tickets.route.exclusive')}
                </label>
              )}
            />
            <p className="text-xs text-muted-foreground">{t('tickets.route.overnightHint')}</p>
          </div>
        )}
      </div>
      </section>

      {showStops && (
        <div>
          <p className={cn('mb-2 font-medium', comfortable ? 'text-base' : 'text-sm')}>
            {t('tickets.route.stops')}
          </p>
          <div className="grid gap-2">
            {stops.map((row, index) => (
              <div key={index} className="grid gap-2">
                {airportSelect(
                  row.airport,
                  (code) => {
                    const next = stops.slice();
                    next[index] = { ...row, airport: code };
                    commit(next);
                  },
                  t('tickets.stops.airport'),
                )}
                {towerNote(row.airport)}
                {assignOnRoute && (
                  <AirportPeople
                    pointId={`stop:${index}`}
                    people={people}
                    points={peoplePoints}
                    readOnly={readOnly}
                    onToggle={(personId, on) => togglePerson(`stop:${index}`, personId, on)}
                  />
                )}
                <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                  <FieldSlot label={t('tickets.route.stopDate')}>
                    <DateTimeField
                      kind="date"
                      earliest={boundFloor(stopFloors[index] ?? originMoment).day}
                      ariaLabel={t('tickets.route.stopDate')}
                      value={row.date}
                      disabled={readOnly}
                      className={controlClass}
                      busyDays={takenDays}
                      onChange={(date) => {
                        const floor = boundFloor(stopFloors[index] ?? originMoment);
                        const next = stops.slice();
                        next[index] = { ...row, date, time: clockAfter(date, row.time, floor) };
                        commit(next);
                      }}
                    />
                  </FieldSlot>
                  <FieldSlot label={t('tickets.route.stopTime')}>
                    <DateTimeField
                      kind="time"
                      ariaLabel={t('tickets.route.stopTime')}
                      value={row.time}
                      disabled={readOnly}
                      className={controlClass}
                      busyHours={hoursFor(row.date)}
                      earliestTime={routeEarliestClock(row.date, boundFloor(stopFloors[index] ?? originMoment))}
                      onChange={(time) => {
                        const next = stops.slice();
                        next[index] = { ...row, time };
                        commit(next);
                      }}
                    />
                  </FieldSlot>
                  {!readOnly && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={t('tickets.stops.remove')}
                      onClick={() => commit(stops.filter((_, item) => item !== index))}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </div>
                {routeFallsBefore(row.date, row.time, boundFloor(stopFloors[index] ?? originMoment)) && (
                  <small className="block text-destructive">{t('tickets.route.before')}</small>
                )}
              </div>
            ))}
            {!readOnly && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={cn('w-fit', comfortable && 'h-11 text-base')}
                onClick={() => commit([...stops, { airport: '', date: '', time: '' }])}
              >
                <Plus className="h-4 w-4" />
                {t('tickets.stops.add')}
              </Button>
            )}
          </div>
        </div>
      )}
      {!hideAlternates && (
      <div>
        <p className={cn('mb-2 font-medium', comfortable ? 'text-base' : 'text-sm')}>
          {t('tickets.route.alternates')}
        </p>
        <p className="mb-2 text-xs text-muted-foreground">{t('tickets.route.alternateHint')}</p>
        <div className="grid gap-2">
          {alternates.map((row, index) => (
            <div key={`alt-${index}`} className="grid gap-2">
              {airportSelect(
                row.airport,
                (code) => {
                  const next = alternates.slice();
                  next[index] = { ...row, airport: code };
                  commitAlternates(next);
                },
                t('tickets.route.alternates'),
                undefined,
                alternatesReadOnly,
              )}
              {towerNote(row.airport)}
              <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                <FieldSlot label={t('tickets.route.date')}>
                  <DateTimeField
                    kind="date"
                    earliest={alternateBound.day}
                    ariaLabel={`${t('tickets.route.alternates')} · ${t('tickets.route.date')}`}
                    value={row.date}
                    disabled={alternatesReadOnly}
                    className={controlClass}
                    onChange={(date) => {
                      const next = alternates.slice();
                      next[index] = { ...row, date, time: clockAfter(date, row.time, alternateBound) };
                      commitAlternates(next);
                    }}
                  />
                </FieldSlot>
                <FieldSlot label={t('tickets.route.time')}>
                  <DateTimeField
                    kind="time"
                    earliestTime={routeEarliestClock(row.date, alternateBound)}
                    ariaLabel={`${t('tickets.route.alternates')} · ${t('tickets.route.time')}`}
                    value={row.time}
                    disabled={alternatesReadOnly}
                    className={controlClass}
                    onChange={(time) => {
                      const next = alternates.slice();
                      next[index] = { ...row, time };
                      commitAlternates(next);
                    }}
                  />
                </FieldSlot>
                {!alternatesReadOnly && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={t('tickets.stops.remove')}
                    onClick={() => commitAlternates(alternates.filter((_, item) => item !== index))}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                )}
              </div>
            </div>
          ))}
          {!alternatesReadOnly && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className={cn('w-fit', comfortable && 'h-11 text-base')}
              onClick={() => commitAlternates([...alternates, { airport: '', date: '', time: '' }])}
            >
              <Plus className="h-4 w-4" />
              {t('tickets.stops.add')}
            </Button>
          )}
        </div>
      </div>
      )}
      {showReturn && (
        <section className="grid gap-3 border-t border-border pt-4">
          <p className="label-strip">{t('tickets.route.returnLeg')}</p>
          <div className="grid gap-4">
            <div>
              <p className={cn('mb-2 font-medium', comfortable ? 'text-base' : 'text-sm')}>
                {t('tickets.route.returnOrigin')}
              </p>
              {airportSelect(
                (typeof returnOrigin === 'string' && returnOrigin) ||
                  (typeof destination === 'string' ? destination : ''),
                (code) => setValue('return_origin', code, { shouldDirty: true, shouldValidate: true }),
                t('tickets.route.returnOrigin'),
              )}
              {towerNote(
                (typeof returnOrigin === 'string' && returnOrigin) ||
                  (typeof destination === 'string' ? destination : ''),
              )}
              <p className="mt-1 text-xs text-muted-foreground">{t('tickets.route.returnOriginLocked')}</p>
              <div className="mt-2 grid grid-cols-2 items-end gap-2">
                <FieldSlot label={t('tickets.route.date')}>
                  <Controller
                    name="return_date"
                    control={control}
                    render={({ field }) => (
                      <DateTimeField
                        kind="date"
                        earliest={returnBound.day}
                        ariaLabel={t('tickets.route.returnDate')}
                        value={typeof field.value === 'string' ? field.value : ''}
                        disabled={readOnly}
                        className={controlClass}
                        busyDays={takenDays}
                        onChange={(date) => {
                          field.onChange(date);
                          const clock = typeof returnClock === 'string' ? returnClock : '';
                          const next = clockAfter(date, clock, returnBound);
                          if (next !== clock) setValue('return_time', next, { shouldDirty: true, shouldValidate: true });
                          const arrivalDay = typeof returnArrivalDate === 'string' ? returnArrivalDate : '';
                          const arrivalClock = typeof returnArrivalClock === 'string' ? returnArrivalClock : '';
                          const floor = boundFloor(laterRouteMoment(returnFloor, momentOf(date, next)));
                          const kept = clockAfter(arrivalDay, arrivalClock, floor);
                          if (kept !== arrivalClock) {
                            setValue('return_arrival_time', kept, { shouldDirty: true, shouldValidate: true });
                          }
                        }}
                      />
                    )}
                  />
                </FieldSlot>
                <FieldSlot label={t('tickets.route.time')}>
                  <Controller
                    name="return_time"
                    control={control}
                    render={({ field }) => (
                      <DateTimeField
                        kind="time"
                        ariaLabel={t('tickets.route.return')}
                        value={typeof field.value === 'string' ? field.value : ''}
                        disabled={readOnly}
                        className={controlClass}
                        busyHours={hoursFor(returnDate)}
                        earliestTime={routeEarliestClock(typeof returnDate === 'string' ? returnDate : '', returnBound)}
                        onChange={(clock) => {
                          field.onChange(clock);
                          const day = typeof returnDate === 'string' ? returnDate : '';
                          const arrivalDay = typeof returnArrivalDate === 'string' ? returnArrivalDate : '';
                          const arrivalClock = typeof returnArrivalClock === 'string' ? returnArrivalClock : '';
                          const floor = boundFloor(laterRouteMoment(returnFloor, momentOf(day, clock)));
                          const kept = clockAfter(arrivalDay, arrivalClock, floor);
                          if (kept !== arrivalClock) {
                            setValue('return_arrival_time', kept, { shouldDirty: true, shouldValidate: true });
                          }
                        }}
                      />
                    )}
                  />
                </FieldSlot>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{t('tickets.route.returnDepartureHint')}</p>
              {routeFallsBefore(
                typeof returnDate === 'string' ? returnDate : '',
                typeof returnClock === 'string' ? returnClock : '',
                returnBound,
              ) && <small className="block text-destructive">{t('tickets.route.before')}</small>}
              {assignLegs && legList('back')}
            </div>
            <div>
              <p className={cn('mb-2 font-medium', comfortable ? 'text-base' : 'text-sm')}>
                {privateReturn ? t('tickets.route.returnAirport') : t('tickets.route.returnDestination')}
              </p>
              {privateReturn ? (
                <Controller
                  name="return_airport"
                  control={control}
                  render={({ field }) => (
                    <>
                      {airportSelect(
                        typeof field.value === 'string' ? field.value : '',
                        field.onChange,
                        t('tickets.route.returnAirport'),
                      )}
                      {towerNote(typeof field.value === 'string' ? field.value : '')}
                    </>
                  )}
                />
              ) : (
                <Controller
                  name="return_destination"
                  control={control}
                  render={({ field }) =>
                    airportSelect(
                      typeof field.value === 'string' ? field.value : '',
                      field.onChange,
                      t('tickets.route.returnDestination'),
                      (typeof returnOrigin === 'string' && returnOrigin) ||
                        (typeof destination === 'string' ? destination : ''),
                    )
                  }
                />
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                {privateReturn ? t('tickets.route.returnAirportHint') : t('tickets.route.returnDestinationHint')}
              </p>
              <div className="mt-2 grid grid-cols-2 items-end gap-2">
                <FieldSlot label={t('tickets.route.returnArrivalDate')}>
                  <Controller
                    name="return_arrival_date"
                    control={control}
                    render={({ field }) => (
                      <DateTimeField
                        kind="date"
                        earliest={arrivalBound.day}
                        ariaLabel={t('tickets.route.returnArrivalDate')}
                        value={typeof field.value === 'string' ? field.value : ''}
                        disabled={readOnly}
                        className={controlClass}
                        busyDays={takenDays}
                        onChange={(date) => {
                          field.onChange(date);
                          const clock = typeof returnArrivalClock === 'string' ? returnArrivalClock : '';
                          const next = clockAfter(date, clock, arrivalBound);
                          if (next !== clock) setValue('return_arrival_time', next, { shouldDirty: true, shouldValidate: true });
                        }}
                      />
                    )}
                  />
                </FieldSlot>
                <FieldSlot label={t('tickets.route.returnArrivalTime')}>
                  <Controller
                    name="return_arrival_time"
                    control={control}
                    render={({ field }) => (
                      <DateTimeField
                        kind="time"
                        ariaLabel={t('tickets.route.returnArrivalTime')}
                        value={typeof field.value === 'string' ? field.value : ''}
                        disabled={readOnly}
                        className={controlClass}
                        busyHours={hoursFor(returnArrivalDate)}
                        earliestTime={routeEarliestClock(typeof returnArrivalDate === 'string' ? returnArrivalDate : '', arrivalBound)}
                        onChange={field.onChange}
                      />
                    )}
                  />
                </FieldSlot>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{t('tickets.route.returnArrivalHint')}</p>
              {routeFallsBefore(
                typeof returnArrivalDate === 'string' ? returnArrivalDate : '',
                typeof returnArrivalClock === 'string' ? returnArrivalClock : '',
                arrivalBound,
              ) && <small className="block text-destructive">{t('tickets.route.before')}</small>}
            </div>
          </div>
        </section>
      )}
      {routeIssue && (
        <p className="text-xs text-destructive" role="alert">
          {t(routeIssue.key, { n: routeIssue.n ?? 1 })}
        </p>
      )}
    </div>
  );
}
