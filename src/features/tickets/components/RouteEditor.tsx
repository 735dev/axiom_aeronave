import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CircleAlert, Plus, Trash2 } from 'lucide-react';
import { Controller, useFormContext, useFormState, useWatch } from 'react-hook-form';
import {
  airportOptionLabel,
  conditionList,
  caracasDayKey,
  formatStops,
  isPastOperationDay,
  inclusiveRouteFloor,
  orderAirportsByReach,
  laterRouteMoment,
  orderStops,
  parseStops,
  stopPosition,
  STOP_POSITIONS,
  type StopPosition,
  returnAirportEligible,
  returnArrivalAirport,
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
  busyMinutes,
  describeClashes,
  formatBusyRange,
  freeDayCodes,
} from '../utils/occupation';
import { useAppSelector } from '@/shared/store/hooks';
import { DateTimePairField } from '@/shared/components/form/DateTimeField';
import { Button } from '@/shared/components/ui/button';
import { Select } from '@/shared/components/ui/select';
import { Switch } from '@/shared/components/ui/switch';
import { useT } from '@/shared/hooks/useT';
import { cn } from '@/shared/utils/cn';

function FieldSlot({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 grid-cols-1 content-end gap-1">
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
  lockAirports,
  actualRoute,
}: {
  readOnly?: boolean;
  comfortable?: boolean;
  people?: readonly Passenger[];
  onPeopleChange?: (people: Passenger[]) => void;
  /** Los alternos se registran en la planificación del piloto. */
  hideAlternates?: boolean;
  /** La pernocta la fijó quien abrió el vuelo. Aquí solo se lee. */
  lockOvernight?: boolean;
  /**
   * Vuelo de la tripulación: aeropuertos fijos como en planificación.
   * Solo se confirman o corrigen fechas y horas.
   */
  lockAirports?: boolean;
  actualRoute?: boolean;
}) {
  const airportsFixed = Boolean(lockAirports);
  const t = useT();
  const earliestDay = actualRoute ? undefined : caracasDayKey(new Date());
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
  const stopsRef = useRef<StopRow[]>([]);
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
  const returnArrivalCode = returnArrivalAirport({
    regime,
    return_airport: returnAirport,
    return_destination: returnDestination,
  });
  const alternatesReadOnly = Boolean(readOnly) || !['pilot', 'copilot'].includes(user?.role_code ?? '');
  const overnightLocked = Boolean(readOnly || lockOvernight);
  const showOvernight = modes.includes('overnight');
  const wasReturn = useRef<boolean | null>(null);
  const wasOvernight = useRef<boolean | null>(null);
  const wasPrivateReturn = useRef<boolean | null>(null);
  const stopover = modes.includes('stopover');
  const showStops = stopover || stops.some((row) => row.airport.trim());
  const groupRows = (position: StopPosition) => stops.filter((row) => stopPosition(row) === position);
  const airportCode = (value: unknown) => typeof value === 'string' ? value : '';
  const originCode = airportCode(origin);
  const destinationCode = airportCode(destination);
  const returnOriginCode = airportCode(returnOrigin) || groupRows('after_destination').at(-1)?.airport || destinationCode;
  const firstAirport = (position: StopPosition) => groupRows(position)[0]?.airport || '';
  const lastAirport = (position: StopPosition) => groupRows(position).at(-1)?.airport || '';
  const originMoment = momentOf(departureDate, departureClock);
  const stopArrivalMoment = (row: StopRow, floor: RouteMoment) => momentOf(row.date || floor.day, row.time);
  const stopDepartureMoment = (row: StopRow, floor: RouteMoment) => momentOf(row.departureDate || row.date || floor.day, row.departureTime);
  const lastStopMoment = (position: StopPosition, start: RouteMoment, rows = stops) =>
    rows.filter((row) => stopPosition(row) === position).reduce((floor, row) => {
      const arrival = laterRouteMoment(floor, stopArrivalMoment(row, floor));
      // The final repositioning airport can also be the departure point of the return leg.
      if (position === 'after_destination' && showReturn && row === groupRows(position).at(-1) && row.airport === returnOriginCode) return arrival;
      return laterRouteMoment(arrival, stopDepartureMoment(row, arrival));
    }, start);
  const destinationFloor = lastStopMoment('outbound', originMoment);
  const afterDestinationFloor = laterRouteMoment(destinationFloor, momentOf(destinationDate, destinationClock));
  const extraStart = groupRows('after_destination')[0];
  const extraFloor = laterRouteMoment(afterDestinationFloor, momentOf(extraStart?.startDate || afterDestinationFloor.day, extraStart?.startTime));
  const stayEnd = momentOf(overnightUntil || overnightFrom || overnightDate, overnightUntil ? overnightUntilTime : overnightFromTime);
  const returnFloor = laterRouteMoment(
    lastStopMoment('after_destination', extraFloor),
    showOvernight ? inclusiveRouteFloor(stayEnd) : momentOf('', ''),
  );
  const duringReturnFloor = laterRouteMoment(returnFloor, momentOf(returnDate, returnClock));
  const returnArrivalFloor = lastStopMoment('return', duringReturnFloor);
  const afterReturnFloor = laterRouteMoment(returnArrivalFloor, momentOf(returnArrivalDate, returnArrivalClock));
  const tailStart = groupRows('after_return')[0];
  const tailFloor = laterRouteMoment(afterReturnFloor, momentOf(tailStart?.startDate || afterReturnFloor.day, tailStart?.startTime));
  const groupFloors: Record<StopPosition, RouteMoment> = {
    outbound: originMoment,
    after_destination: extraFloor,
    return: duringReturnFloor,
    after_return: tailFloor,
  };
  const stopFloors = stops.map((row, index) =>
    lastStopMoment(stopPosition(row), groupFloors[stopPosition(row)], stops.slice(0, index)),
  );
  const overnightFloor = laterRouteMoment(destinationFloor, inclusiveRouteFloor(momentOf(destinationDate, destinationClock)));
  const overnightUntilFloor = laterRouteMoment(overnightFloor, momentOf(overnightFrom, overnightFromTime));
  const boundFloor = (floor: RouteMoment): RouteMoment =>
    earliestDay && (!floor.day || floor.day < earliestDay) ? { day: earliestDay, clock: '' } : floor;
  const destinationBound = boundFloor(destinationFloor);
  const returnBound = boundFloor(returnFloor);
  const arrivalBound = boundFloor(returnArrivalFloor);
  const overnightBound = boundFloor(overnightFloor);
  const overnightUntilBound = boundFloor(overnightUntilFloor);

  function readDrafts() {
    const rows = parseStops(getValues('stops')).map((row) => ({ ...row, draftId: crypto.randomUUID() }));
    stopsRef.current = rows;
    setStops(rows);
    const saved = parseStops(getValues('leg_alternates'));
    const legacy = getValues('alternate');
    if (!saved.length && typeof legacy === 'string' && legacy) saved.push({ airport: legacy, date: '', time: '', leg: 'destination' });
    setAlternates(saved.map((row, index) => !row.leg && index === 0 ? { ...row, leg: 'destination' } : row));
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
      if (stops.some((row) => stopPosition(row) === 'return' || stopPosition(row) === 'after_return')) {
        commit(stops.map((row) => stopPosition(row) === 'return' || stopPosition(row) === 'after_return'
          ? { ...row, position: 'after_destination' } : row));
      }
    }
    wasReturn.current = showReturn;
  }, [showReturn, stops, setValue]);

  useEffect(() => {
    if (wasPrivateReturn.current === true && !privateReturn) {
      if (showReturn && typeof returnAirport === 'string' && returnAirport.trim()) {
        setValue('return_destination', returnAirport, { shouldDirty: true, shouldValidate: true });
      }
      setValue('return_airport', '', { shouldDirty: true, shouldValidate: true });
    }
    wasPrivateReturn.current = privateReturn;
  }, [privateReturn, showReturn, returnAirport, setValue]);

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
    for (const position of ['after_destination', 'after_return'] as const) {
      const firstIndex = ordered.findIndex((row) => stopPosition(row) === position);
      if (firstIndex < 0) continue;
      const anchorIndex = ordered.findIndex((row) => stopPosition(row) === position && Boolean(row.startDate || row.startTime));
      if (anchorIndex >= 0 && anchorIndex !== firstIndex) {
        const anchor = ordered[anchorIndex]!;
        ordered[firstIndex] = { ...ordered[firstIndex]!, startDate: anchor.startDate, startTime: anchor.startTime };
        ordered[anchorIndex] = { ...anchor, startDate: '', startTime: '' };
      }
    }
    const lastExtra = ordered.filter((row) => stopPosition(row) === 'after_destination').at(-1);
    if (showReturn && lastExtra && lastExtra.airport && (!returnOrigin || returnOrigin === lastExtra.airport) && (lastExtra.departureDate || lastExtra.departureTime)) {
      ordered[ordered.indexOf(lastExtra)] = { ...lastExtra, departureDate: '', departureTime: '' };
    }
    stopsRef.current = ordered;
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

  function updateStop(row: StopRow, patch: Partial<StopRow>) {
    const next = stopsRef.current.slice();
    const index = next.findIndex((item) => item.draftId === row.draftId);
    const current = next[index];
    if (!current) return;
    next[index] = { ...current, ...patch };
    if (next[index].airport === next[index].alternateAirport) next[index].alternateAirport = '';
    commit(next);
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
    stops: formatStops(stops),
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
      stops,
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
      stops,
    ],
  );
  const minutesFor = (iso: string, arrival = false) =>
    tail && iso ? busyMinutes(planeWindows, iso, arrival) : undefined;

  const routeIssue = routeOrderIssue(
    {
      date: departureDate,
      departure_time: departureClock,
      origin,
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
      service_condition: condition,
      overnight_date: overnightDate,
      overnight_from: overnightFrom,
      overnight_from_time: overnightFromTime,
      overnight_until: overnightUntil,
      overnight_until_time: overnightUntilTime,
      stops: formatStops(stops),
    },
    { planningNow: actualRoute || readOnly ? undefined : new Date() },
  );

  function airportSelect(
    value: string,
    onChange: (code: string) => void,
    aria: string,
    except?: string | string[],
    locked = false,
  ) {
    const known = airports.some((option) => option.value === value);
    const excluded = new Set(Array.isArray(except) ? except : except ? [except] : []);
    const choices = airports;
    return (
      <Select
        aria-label={aria}
        searchable={!airportsFixed && !locked}
        searchPlaceholder={t('tickets.route.airportSearch')}
        searchEmpty={t('tickets.route.airportEmpty')}
        disabled={readOnly || locked || airportsFixed}
        className={controlClass}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{t('common.selectRequired')}</option>
        {value && !known && <option value={value}>{value}</option>}
        {choices.map((option) => (
          <option key={option.value} value={option.value} disabled={excluded.has(option.value)}>
            {`${option.value} · ${option.label}`}
          </option>
        ))}
      </Select>
    );
  }

  function towerNote(code: string) {
    const trimmed = code.trim();
    if (!trimmed) return null;
    const tower = airportControl.get(trimmed) === 'controlled'
      ? t('tickets.route.controlled')
      : '';
    const runway = runwayByCode.get(trimmed);
    const details = [
      tower,
      typeof runway === 'number' ? t('tickets.route.runway', { meters: runway }) : '',
    ].filter(Boolean).join(' · ');
    if (!details) return null;
    return (
      <p className="mt-1 text-sm text-muted-foreground" role="status" data-testid="airport-tower">
        {details}
      </p>
    );
  }

  /** Fecha y hora en un solo control (rueda). Tripulación: minutos de 5; planificación: exactos. */
  function clockPair(opts: {
    dateName: string;
    timeName: string;
    dateLabel: string;
    timeLabel: string;
    earliest?: string;
    busyDays?: ReadonlySet<string>;
    arrival?: boolean;
    earliestTime?: string;
    disabled?: boolean;
    onDateChange?: (date: string, setTime: (time: string) => void) => void;
    onTimeChange?: (time: string) => void;
    dateExtra?: (value: unknown) => ReactNode;
    timeErrorFilter?: (message: string) => boolean;
  }) {
    const disabled = Boolean(opts.disabled || readOnly);
    const minuteStep = airportsFixed ? 5 : 1;
    const actualKey = ['departure_time', 'return_time'].includes(opts.timeName) ? 'tickets.route.actualDepartureDateTime'
      : ['destination_time', 'return_arrival_time'].includes(opts.timeName) ? 'tickets.route.actualArrivalDateTime' : 'tickets.route.dateTime';
    const label = t(actualRoute ? actualKey : 'tickets.route.dateTime');
    return (
      <FieldSlot label={label}>
        <Controller
          name={opts.dateName}
          control={control}
          render={({ field: dateField, fieldState: dateState }) => (
            <Controller
              name={opts.timeName}
              control={control}
              render={({ field: timeField, fieldState: timeState }) => {
                const setTime = (time: string) => timeField.onChange(time);
                return (
                  <div>
                    <DateTimePairField
                      ariaLabel={label}
                      date={typeof dateField.value === 'string' ? dateField.value : ''}
                      time={typeof timeField.value === 'string' ? timeField.value : ''}
                      disabled={disabled}
                      className={controlClass}
                      earliest={opts.earliest}
                      busyDays={opts.busyDays}
                      busyMinutesForDay={(day) => minutesFor(day, opts.arrival)}
                      checkingAvailability={booking.loading}
                      preventPast={!actualRoute}
                      earliestTime={opts.earliestTime}
                      minuteStep={minuteStep}
                      onDateChange={(date) => {
                        if (opts.onDateChange) {
                          opts.onDateChange(date, setTime);
                          dateField.onChange(date);
                          return;
                        }
                        dateField.onChange(date);
                        if (!date) setTime('');
                      }}
                      onTimeChange={(time) => {
                        setTime(time);
                        opts.onTimeChange?.(time);
                      }}
                    />
                    {dateState.error && (
                      <small className="mt-1 block text-destructive">
                        {t(dateState.error.message ?? 'errors.invalid')}
                      </small>
                    )}
                    {timeState.error &&
                      (!opts.timeErrorFilter ||
                        opts.timeErrorFilter(String(timeState.error.message ?? ''))) && (
                        <small className="mt-1 block text-destructive">
                          {t(timeState.error.message ?? 'errors.invalid')}
                        </small>
                      )}
                    {opts.dateExtra?.(dateField.value)}
                  </div>
                );
              }}
            />
          )}
        />
      </FieldSlot>
    );
  }

  function clashFields(clash: (typeof clashes)[number]) {
    return {
      ...clash,
      aircraft: clash.aircraft || t('tickets.busy.otherAircraft'),
      range: formatBusyRange(clash, locale),
    };
  }

  function renderAlternate(leg: string, airport: string) {
    if (hideAlternates || !airport) return null;
    const current = alternates.find((row) => row.leg === leg);
    if (alternatesReadOnly && !current?.airport) return null;
    return (
      <div className="mt-2 min-w-0 rounded-md border border-border/70 bg-muted/25 p-2">
        <FieldSlot label={`${t('tickets.route.alternateFor')} ${airport}`}>
          {airportSelect(current?.airport || '', (code) => {
            if (leg === 'destination' && getValues('alternate') !== undefined) setValue('alternate', code, { shouldDirty: true, shouldValidate: true });
            commitAlternates([...alternates.filter((row) => row.leg !== leg), ...(code ? [{ airport: code, date: '', time: '', leg }] : [])]);
          }, `${t('tickets.route.alternateFor')} ${airport}`, airport, alternatesReadOnly)}
        </FieldSlot>
        {towerNote(current?.airport || '')}
      </div>
    );
  }

  function renderStops(position: StopPosition) {
    const editable = !readOnly && !airportsFixed;
    const group = stops.flatMap((row, index) => stopPosition(row) === position ? [{ row, index }] : []);
    if (!showStops || (!editable && group.length === 0)) return null;
    const label = t(`tickets.route.stopPositions.${position}`);
    const startAirport = position === 'outbound' ? originCode : position === 'after_destination' ? destinationCode : position === 'return' ? returnOriginCode : returnArrivalCode;
    const endAirport = position === 'outbound' ? destinationCode : position === 'return' ? returnArrivalCode : '';
    const first = group[0];
    const anchorFloor = position === 'after_destination' ? afterDestinationFloor : afterReturnFloor;
    const hasExtraStart = position === 'after_destination' || position === 'after_return';
    const positionOptions = STOP_POSITIONS.filter((item) => showReturn || item === 'outbound' || item === 'after_destination');
    return (
      <div className="relative grid min-w-0 grid-cols-1 gap-2" data-testid={`route-stops-${position}`}>
        {hasExtraStart && first && (
          <div className="rounded-md border border-border p-3">
            <FieldSlot label={t('tickets.stops.startFrom', { airport: startAirport || label })}>
              <DateTimePairField
                ariaLabel={t('tickets.stops.startFrom', { airport: startAirport || label })}
                date={first.row.startDate || ''}
                time={first.row.startTime || ''}
                disabled={readOnly}
                className={controlClass}
                earliest={boundFloor(anchorFloor).day}
                busyDays={takenDays}
                busyMinutesForDay={minutesFor}
                checkingAvailability={booking.loading}
                preventPast={!actualRoute}
                earliestTime={boundFloor(anchorFloor).clock}
                onDateChange={(date) => updateStop(first.row, { startDate: date, startTime: date ? clockAfter(date, first.row.startTime || '', anchorFloor) : '' })}
                onTimeChange={(time) => updateStop(first.row, { startTime: time })}
              />
            </FieldSlot>
          </div>
        )}
        {group.map(({ row, index }, groupIndex) => {
          const floor = boundFloor(stopFloors[index] ?? groupFloors[position]);
          const previousAirport = group[groupIndex - 1]?.row.airport || startAirport;
          const nextAirport = group[groupIndex + 1]?.row.airport || endAirport;
          const sharesReturnDeparture = position === 'after_destination' && groupIndex === group.length - 1 && showReturn && row.airport === returnOriginCode;
          const departureFloor = sharesReturnDeparture ? returnBound : boundFloor(laterRouteMoment(floor, stopArrivalMoment(row, floor)));
          return (
          <div key={row.draftId ?? index} className="grid min-w-0 grid-cols-1 gap-3 rounded-lg border border-border border-l-2 border-l-primary/60 bg-secondary/25 p-3">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-foreground">
                {t('tickets.stops.numbered', { n: index + 1 })}
              </p>
              {editable && (
                <div className="flex min-w-0 items-center gap-1.5">
                  <Select
                    aria-label={t('tickets.route.stopPosition')}
                    value=""
                    className={cn('h-8 min-h-8 w-36 border-transparent bg-transparent px-2 text-xs', comfortable && 'h-10 min-h-10')}
                    onChange={(event) => {
                      if (!event.target.value) return;
                      const next = stops.slice();
                      next[index] = { ...row, position: event.target.value as StopPosition, startDate: '', startTime: '' };
                      commit(next);
                    }}
                  >
                    <option value="">{t('tickets.stops.move')}</option>
                    {positionOptions.filter((item) => item !== position).map((item) => (
                      <option key={item} value={item}>{t(`tickets.route.stopPositions.${item}`)}</option>
                    ))}
                  </Select>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={t('tickets.stops.remove')}
                    onClick={() => commit(stops.filter((_, item) => item !== index))}
                  >
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              )}
            </div>
            <div className="min-w-0">
              <FieldSlot label={t('tickets.route.airport')}>
                {airportSelect(row.airport, (code) => updateStop(row, { airport: code }),
                  t('tickets.stops.airport'), [previousAirport, nextAirport])}
              </FieldSlot>
              {towerNote(row.airport)}
            </div>
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 sm:items-start">
              <FieldSlot label={t(actualRoute ? 'tickets.route.actualArrivalDateTime' : 'tickets.stops.arrival')}>
                <DateTimePairField
                  ariaLabel={t(actualRoute ? 'tickets.route.actualArrivalDateTime' : 'tickets.stops.arrival')}
                  date={row.date}
                  time={row.time}
                  disabled={readOnly}
                  className={controlClass}
                  minuteStep={airportsFixed ? 5 : 1}
                  earliest={floor.day}
                  busyDays={takenDays}
                  busyMinutesForDay={(day) => minutesFor(day, true)}
                  checkingAvailability={booking.loading}
                  preventPast={!actualRoute}
                  earliestTime={floor.clock}
                  onDateChange={(date) => updateStop(row, {
                    date, time: date ? clockAfter(date, row.time, floor) : '',
                    ...(!sharesReturnDeparture && (!row.departureDate || row.departureDate === row.date)
                      ? { departureDate: date, departureTime: date ? row.departureTime || '' : '' } : {}),
                  })}
                  onTimeChange={(time) => updateStop(row, { time })}
                />
              </FieldSlot>
              <FieldSlot label={t(actualRoute ? 'tickets.route.actualDepartureDateTime' : 'tickets.stops.departure')}>
                <DateTimePairField
                  ariaLabel={t(actualRoute ? 'tickets.route.actualDepartureDateTime' : 'tickets.stops.departure')}
                  date={sharesReturnDeparture ? airportCode(returnDate) : row.departureDate || ''}
                  time={sharesReturnDeparture ? airportCode(returnClock) : row.departureTime || ''}
                  disabled={readOnly}
                  className={controlClass}
                  minuteStep={airportsFixed ? 5 : 1}
                  earliest={departureFloor.day}
                  busyDays={takenDays}
                  busyMinutesForDay={minutesFor}
                  checkingAvailability={booking.loading}
                  preventPast={!actualRoute}
                  earliestTime={departureFloor.clock}
                  onDateChange={(date) => {
                    const clock = sharesReturnDeparture ? airportCode(returnClock) : row.departureTime || '';
                    const time = date ? clockAfter(date, clock, departureFloor) : '';
                    if (sharesReturnDeparture) {
                      setValue('return_date', date, { shouldDirty: true, shouldValidate: true });
                      setValue('return_time', time, { shouldDirty: true, shouldValidate: true });
                    } else updateStop(row, { departureDate: date, departureTime: time });
                  }}
                  onTimeChange={(time) => sharesReturnDeparture
                    ? setValue('return_time', time, { shouldDirty: true, shouldValidate: true })
                    : updateStop(row, { departureTime: time })}
                />
              </FieldSlot>
            </div>
            {!hideAlternates && row.airport && (!alternatesReadOnly || row.alternateAirport) && (
              <div className="min-w-0 rounded-md border border-border/70 bg-muted/25 p-2">
                <FieldSlot label={`${t('tickets.route.alternateFor')} ${row.airport}`}>
                  {airportSelect(row.alternateAirport || '', (airport) => updateStop(row, { alternateAirport: airport }),
                    `${t('tickets.route.alternateFor')} ${row.airport}`, row.airport, alternatesReadOnly)}
                </FieldSlot>
                {towerNote(row.alternateAirport || '')}
              </div>
            )}
            {position === 'outbound' && assignOnRoute && (
              <AirportPeople
                pointId={`stop:${index}`}
                people={people}
                points={peoplePoints}
                readOnly={readOnly}
                onToggle={(personId, on) => togglePerson(`stop:${index}`, personId, on)}
              />
            )}
            {row.airport && [previousAirport, nextAirport].includes(row.airport) && (
              <small className="block text-destructive" role="alert">{t('tickets.route.sameAirport')}</small>
            )}
            {routeFallsBefore(row.date, row.time, boundFloor(stopFloors[index] ?? originMoment)) && (
              <small className="block text-destructive">{t('tickets.route.before')}</small>
            )}
          </div>
          );
        })}
        {editable && (
          <div className="flex items-center gap-2 py-0.5">
            <span className="h-px flex-1 border-t border-dashed border-border" aria-hidden />
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className={cn('h-auto min-h-9 shrink whitespace-normal rounded-md px-2 text-center font-medium text-muted-foreground hover:text-foreground', comfortable && 'min-h-11 text-sm')}
              aria-label={`${t('tickets.stops.add')} · ${label}`}
              onClick={() => commit([...stops, { airport: '', date: '', time: '', position, draftId: crypto.randomUUID() }])}
            >
              <Plus className="h-4 w-4 shrink-0" />
              {t('tickets.stops.add')} · {label}
            </Button>
            <span className="h-px flex-1 border-t border-dashed border-border" aria-hidden />
          </div>
        )}
      </div>
    );
  }

  const timeNotice =
    typeof errors.departure_time?.message === 'string' ? errors.departure_time.message : '';
  const hoistedNotice = clashes.length === 0 && timeNotice.includes(' ');

  return (
    <div className="grid min-w-0 grid-cols-1 gap-5 rounded-md border border-border p-2 sm:p-3">
      <section className="grid min-w-0 grid-cols-1 gap-4">
      <p className="label-strip">{t('tickets.route.outbound')}</p>
      <p
        className={cn(
          'text-sm',
          airportsFixed ? 'font-medium text-foreground' : 'text-muted-foreground',
        )}
        data-testid={airportsFixed ? 'confirm-clocks-hint' : undefined}
      >
        {t(actualRoute ? 'tickets.route.actualClocks' : airportsFixed ? 'tickets.route.confirmClocks' : 'tickets.route.timesLater')}
      </p>
      <div>
        <p className={cn('mb-2 font-medium', comfortable ? 'text-base' : 'text-sm')}>
          {t('tickets.route.origin')}
        </p>
        <div className="grid min-w-0 grid-cols-1 gap-2">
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
              firstAirport('outbound') || destinationCode,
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
          {clockPair({
            dateName: 'date',
            timeName: 'departure_time',
            dateLabel: t('tickets.route.date'),
            timeLabel: t('tickets.route.time'),
            earliest: earliestDay,
            busyDays: takenDays,
            timeErrorFilter: (message) => !message.includes(' '),
            dateExtra: (value) =>
              !actualRoute && isPastOperationDay(value, caracasDayKey(new Date())) ? (
                <small className="mt-1 block text-destructive">{t('tickets.route.pastDate')}</small>
              ) : null,
          })}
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
          {clashes.length === 0 && !booking.loading && !hoistedNotice && dayCodes.length > 0 && (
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

      {renderStops('outbound')}

      <div>
        <p className={cn('mb-2 font-medium', comfortable ? 'text-base' : 'text-sm')}>
          {t('tickets.route.destination')}
        </p>
        <div className="grid min-w-0 grid-cols-1 gap-2">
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
                  [lastAirport('outbound') || originCode, firstAirport('after_destination')],
                )
              }
            />
            {towerNote(typeof destination === 'string' ? destination : '')}
            {renderAlternate('destination', destinationCode)}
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
          {clockPair({
            dateName: 'destination_date',
            timeName: 'destination_time',
            dateLabel: t('tickets.route.returnArrivalDate'),
            timeLabel: t('tickets.route.returnArrivalTime'),
            earliest: destinationBound.day,
            busyDays: takenDays,
            arrival: true,
            earliestTime: destinationBound.clock,
            onDateChange: (date, setTime) => {
              if (!date) {
                setTime('');
                return;
              }
              const clock = typeof destinationClock === 'string' ? destinationClock : '';
              const next = clockAfter(date, clock, destinationBound);
              if (next !== clock) setTime(next);
            },
          })}
          {!actualRoute && <p className="text-xs text-muted-foreground">{t('tickets.route.returnArrivalHint')}</p>}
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
          <div className="mt-3 grid min-w-0 grid-cols-1 gap-3">
            <div>
              <p className="mb-1 text-xs text-muted-foreground">{t('tickets.route.overnightFrom')}</p>
              {clockPair({
                dateName: 'overnight_from',
                timeName: 'overnight_from_time',
                dateLabel: t('tickets.route.overnightFrom'),
                timeLabel: t('tickets.route.overnightFromTime'),
                earliest: overnightBound.day,
                earliestTime: overnightBound.clock,
                busyDays: takenDays,
                disabled: overnightLocked,
              })}
            </div>
            <div>
              <p className="mb-1 text-xs text-muted-foreground">{t('tickets.route.overnightUntil')}</p>
              {clockPair({
                dateName: 'overnight_until',
                timeName: 'overnight_until_time',
                dateLabel: t('tickets.route.overnightUntil'),
                timeLabel: t('tickets.route.overnightUntilTime'),
                earliest: overnightUntilBound.day,
                busyDays: takenDays,
                arrival: true,
                earliestTime: overnightUntilBound.clock,
                disabled: overnightLocked,
              })}
            </div>
            <Controller
              name="exclusive_hold"
              control={control}
              render={({ field }) => (
                <label className="flex min-h-11 items-center justify-between gap-3 text-sm">
                  <span>{t('tickets.route.exclusive')}</span>
                  <Switch
                    checked={field.value === true}
                    disabled={overnightLocked}
                    onChange={field.onChange}
                  />
                </label>
              )}
            />
            <p className="text-xs text-muted-foreground">{t('tickets.route.overnightHint')}</p>
          </div>
        )}
      </div>
      </section>
      {renderStops('after_destination')}

      {showReturn && (
        <section className="grid min-w-0 grid-cols-1 gap-3 border-t border-border pt-4">
          <p className="label-strip">{t('tickets.route.returnLeg')}</p>
          <div className="grid min-w-0 grid-cols-1 gap-4">
            <div>
              <p className={cn('mb-2 font-medium', comfortable ? 'text-base' : 'text-sm')}>
                {t('tickets.route.returnOrigin')}
              </p>
              {airportSelect(
                returnOriginCode,
                (code) => setValue('return_origin', code, { shouldDirty: true, shouldValidate: true }),
                t('tickets.route.returnOrigin'),
                firstAirport('return') || returnArrivalCode,
              )}
              {towerNote(returnOriginCode)}
              <p className="mt-1 text-xs text-muted-foreground">{t('tickets.route.returnOriginLocked')}</p>
              <div className="mt-2">
                {clockPair({
                  dateName: 'return_date',
                  timeName: 'return_time',
                  dateLabel: t('tickets.route.date'),
                  timeLabel: t('tickets.route.time'),
                  earliest: returnBound.day,
                  busyDays: takenDays,
                  earliestTime: returnBound.clock,
                  onDateChange: (date, setTime) => {
                    if (!date) {
                      setTime('');
                      return;
                    }
                    const clock = typeof returnClock === 'string' ? returnClock : '';
                    const next = clockAfter(date, clock, returnBound);
                    if (next !== clock) setTime(next);
                    const arrivalDay = typeof returnArrivalDate === 'string' ? returnArrivalDate : '';
                    const arrivalClock = typeof returnArrivalClock === 'string' ? returnArrivalClock : '';
                    const floor = boundFloor(lastStopMoment('return', laterRouteMoment(returnFloor, momentOf(date, next))));
                    const kept = clockAfter(arrivalDay, arrivalClock, floor);
                    if (kept !== arrivalClock) {
                      setValue('return_arrival_time', kept, { shouldDirty: true, shouldValidate: true });
                    }
                  },
                  onTimeChange: (clock) => {
                    const day = typeof returnDate === 'string' ? returnDate : '';
                    const arrivalDay = typeof returnArrivalDate === 'string' ? returnArrivalDate : '';
                    const arrivalClock = typeof returnArrivalClock === 'string' ? returnArrivalClock : '';
                    const floor = boundFloor(lastStopMoment('return', laterRouteMoment(returnFloor, momentOf(day, clock))));
                    const kept = clockAfter(arrivalDay, arrivalClock, floor);
                    if (kept !== arrivalClock) {
                      setValue('return_arrival_time', kept, { shouldDirty: true, shouldValidate: true });
                    }
                  },
                })}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{t('tickets.route.returnDepartureHint')}</p>
              {routeFallsBefore(
                typeof returnDate === 'string' ? returnDate : '',
                typeof returnClock === 'string' ? returnClock : '',
                returnBound,
              ) && <small className="block text-destructive">{t('tickets.route.before')}</small>}
              {assignLegs && legList('back')}
            </div>
            {renderStops('return')}
            <div>
              <p className={cn('mb-2 font-medium', comfortable ? 'text-base' : 'text-sm')}>
                {privateReturn ? t('tickets.route.returnAirport') : t('tickets.route.returnDestination')}
              </p>
              {airportSelect(
                returnArrivalCode,
                (code) => {
                  setValue('return_destination', code, { shouldDirty: true, shouldValidate: true });
                  setValue('return_airport', privateReturn ? code : '', { shouldDirty: true, shouldValidate: true });
                },
                privateReturn ? t('tickets.route.returnAirport') : t('tickets.route.returnDestination'),
                [lastAirport('return') || returnOriginCode, firstAirport('after_return')],
              )}
              {towerNote(returnArrivalCode)}
              {renderAlternate('return_destination', returnArrivalCode)}
              <p className="mt-1 text-xs text-muted-foreground">
                {privateReturn ? t('tickets.route.returnAirportHint') : t('tickets.route.returnDestinationHint')}
              </p>
              <div className="mt-2">
                {clockPair({
                  dateName: 'return_arrival_date',
                  timeName: 'return_arrival_time',
                  dateLabel: t('tickets.route.returnArrivalDate'),
                  timeLabel: t('tickets.route.returnArrivalTime'),
                  earliest: arrivalBound.day,
                  busyDays: takenDays,
                  arrival: true,
                  earliestTime: arrivalBound.clock,
                  onDateChange: (date, setTime) => {
                    if (!date) {
                      setTime('');
                      return;
                    }
                    const clock = typeof returnArrivalClock === 'string' ? returnArrivalClock : '';
                    const next = clockAfter(date, clock, arrivalBound);
                    if (next !== clock) setTime(next);
                  },
                })}
              </div>
              {!actualRoute && <p className="mt-1 text-xs text-muted-foreground">{t('tickets.route.returnArrivalHint')}</p>}
              {routeFallsBefore(
                typeof returnArrivalDate === 'string' ? returnArrivalDate : '',
                typeof returnArrivalClock === 'string' ? returnArrivalClock : '',
                arrivalBound,
              ) && <small className="block text-destructive">{t('tickets.route.before')}</small>}
            </div>
          </div>
        </section>
      )}
      {showReturn && renderStops('after_return')}
      {routeIssue && (
        <p className="text-xs text-destructive" role="alert">
          {t(routeIssue.key, { n: routeIssue.n ?? 1 })}
        </p>
      )}
    </div>
  );
}
