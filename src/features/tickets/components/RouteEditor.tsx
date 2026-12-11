import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CircleAlert, Plus, Trash2 } from 'lucide-react';
import { Controller, useFormContext, useFormState, useWatch } from 'react-hook-form';
import {
  airportOptionLabel,
  boardingTotal,
  buildBoarding,
  formatBoarding,
  formatStops,
  parseBoarding,
  headcountTotal,
  orderAirportsByReach,
  orderStops,
  hasRoundTrip,
  parseStops,
  routeOrderIssue,
  takeBoarding,
  type LegPeople,
  type StopRow,
} from '../utils/operationRules';
import { useCatalogOptions } from '@/features/catalogs/hooks/useCatalog';
import { useBooking } from './BookingWatch';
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
import { Input } from '@/shared/components/ui/input';
import { Select } from '@/shared/components/ui/select';
import { useT } from '@/shared/hooks/useT';
import { cn } from '@/shared/utils/cn';

type StopDraft = StopRow & LegPeople;

const EMPTY_PEOPLE: LegPeople = { adults: '', minors: '', seniors: '' };

function FieldSlot({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 content-end gap-1">
      <span className="text-xs leading-tight text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

/**
 * The flight in order: origin (date, time, who boards), destination (date, time),
 * and stops only when the condition includes a scale.
 */
export function RouteEditor({
  readOnly,
  comfortable,
}: {
  readOnly?: boolean;
  comfortable?: boolean;
}) {
  const t = useT();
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
  const [originPeople, setOriginPeople] = useState<LegPeople>(EMPTY_PEOPLE);
  const [stops, setStops] = useState<StopDraft[]>([]);
  const written = useRef<string | null>(null);
  const condition = useWatch({ name: 'service_condition' });
  const origin = useWatch({ name: 'origin' });
  const departureDate = useWatch({ name: 'date' });
  const departureClock = useWatch({ name: 'departure_time' });
  const destination = useWatch({ name: 'destination' });
  const destinationDate = useWatch({ name: 'destination_date' });
  const destinationClock = useWatch({ name: 'destination_time' });
  const returnDate = useWatch({ name: 'return_date' });
  const returnClock = useWatch({ name: 'return_time' });
  const adults = useWatch({ name: 'passengers_adults' });
  const minors = useWatch({ name: 'passengers_minors' });
  const seniors = useWatch({ name: 'passengers_seniors' });
  const passengerMode = useWatch({ name: 'passenger_mode' });
  const countsMode = passengerMode === 'counts';
  const peopleMode = passengerMode === 'people';
  const showReturn = hasRoundTrip(condition);
  const wasReturn = useRef<boolean | null>(null);
  const stopover = Array.isArray(condition) && condition.includes('stopover');
  const showStops = stopover || stops.some((row) => row.airport.trim());

  function readDrafts() {
    const parsed = parseStops(getValues('stops'));
    const mode = getValues('passenger_mode');
    if (mode === 'counts') {
      const lines = parseBoarding(getValues('boarding'));
      setOriginPeople(EMPTY_PEOPLE);
      setStops(
        parsed.map((row) => {
          const line = lines.find((item) => item.airport === row.airport);
          return {
            ...row,
            adults: line?.adults ?? '',
            minors: line?.minors ?? '',
            seniors: line?.seniors ?? '',
          };
        }),
      );
      return;
    }
    if (mode === 'people') {
      setOriginPeople(EMPTY_PEOPLE);
      setStops(parsed.map((row) => ({ ...row, ...EMPTY_PEOPLE })));
      return;
    }
    const split = takeBoarding(
      typeof getValues('origin') === 'string' ? getValues('origin') : '',
      parsed,
      getValues('boarding'),
    );
    setOriginPeople(split.originPeople);
    setStops(
      parsed.map((row, index) => ({ ...row, ...(split.stopPeople[index] ?? EMPTY_PEOPLE) })),
    );
  }

  useEffect(() => {
    if (wasReturn.current === true && !showReturn) {
      setValue('return_date', '');
      setValue('return_time', '');
    }
    wasReturn.current = showReturn;
  }, [showReturn, setValue]);

  useEffect(() => {
    if (passengerMode !== 'counts' && passengerMode !== 'people') return;
    readDrafts();
    // The mode decides which numbers the route keeps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passengerMode]);

  useEffect(() => {
    const stamp = `${getValues('stops') ?? ''}\n${getValues('boarding') ?? ''}`;
    if (written.current === null || stamp !== written.current) {
      readDrafts();
      written.current = stamp;
    }
    // Mount only: later edits come from the controls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function commit(nextPeople: LegPeople, nextStops: StopDraft[], originCode?: string) {
    const ordered = orderStops(nextStops) as StopDraft[];
    setOriginPeople(nextPeople);
    setStops(ordered);
    nextStops = ordered;
    const code = originCode ?? (typeof getValues('origin') === 'string' ? getValues('origin') : '');
    const stopText = formatStops(nextStops);
    const mode = getValues('passenger_mode');
    const boardText =
      mode === 'people'
        ? ''
        : mode === 'counts'
          ? formatBoarding(nextStops)
          : buildBoarding(code, nextPeople, nextStops);
    written.current = `${stopText}\n${boardText}`;
    setValue('stops', stopText, { shouldDirty: true, shouldValidate: true });
    setValue('boarding', boardText, { shouldDirty: true, shouldValidate: true });
  }

  const controlClass = comfortable ? 'h-11 min-h-11 text-base' : undefined;
  const total = headcountTotal(adults, minors, seniors);
  const byAirport = boardingTotal(
    buildBoarding(typeof origin === 'string' ? origin : '', originPeople, stops),
  );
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
      stops: formatStops(stops),
    },
    { requireDestination: true },
  );

  function airportSelect(value: string, onChange: (code: string) => void, aria: string) {
    const known = airports.some((option) => option.value === value);
    return (
      <Select
        aria-label={aria}
        disabled={readOnly}
        className={controlClass}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{t('common.selectRequired')}</option>
        {value && !known && <option value={value}>{value}</option>}
        {airports.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    );
  }

  function peopleInputs(
    people: LegPeople,
    onChange: (patch: Partial<LegPeople>) => void,
    group: 'boarding' | 'alighting',
  ) {
    return (['adults', 'minors', 'seniors'] as const).map((key) => (
      <FieldSlot key={key} label={t(`tickets.${group}.${key}`)}>
        <Input
          type="number"
          min={0}
          step={1}
          inputMode="numeric"
          aria-label={t(`tickets.${group}.${key}`)}
          disabled={readOnly}
          className={controlClass}
          value={people[key]}
          onChange={(event) => onChange({ [key]: event.target.value })}
        />
      </FieldSlot>
    ));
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
    <div className="grid gap-4 rounded-md border border-border p-3">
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
                commit(originPeople, stops, code);
              },
              t('tickets.route.origin'),
            )}
          </div>
          <div
            className={cn(
              'grid grid-cols-2 items-end gap-2',
              peopleMode || countsMode
                ? 'sm:grid-cols-[10rem_8.5rem]'
                : 'sm:grid-cols-[10rem_8.5rem_repeat(3,minmax(4.25rem,1fr))]',
            )}
          >
            <FieldSlot label={t('tickets.route.originDate')}>
              <Controller
                name="date"
                control={control}
                render={({ field, fieldState }) => (
                  <div>
                    <DateTimeField
                      kind="date"
                      ariaLabel={t('tickets.route.originDate')}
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
                  </div>
                )}
              />
            </FieldSlot>
            <FieldSlot label={t('tickets.route.originTime')}>
              <Controller
                name="departure_time"
                control={control}
                render={({ field, fieldState }) => (
                  <div>
                    <DateTimeField
                      kind="time"
                      ariaLabel={t('tickets.route.originTime')}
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
            {!peopleMode && !countsMode && (
              <div className="col-span-2 grid grid-cols-3 items-end gap-2 sm:contents">
                {peopleInputs(originPeople, (patch) => commit({ ...originPeople, ...patch }, stops), 'boarding')}
              </div>
            )}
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
                  field.onChange,
                  t('tickets.route.destination'),
                )
              }
            />
          </div>
          <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[10rem_8.5rem]">
            <FieldSlot label={t('tickets.route.destinationDate')}>
              <Controller
                name="destination_date"
                control={control}
                render={({ field }) => (
                  <DateTimeField
                    kind="date"
                    ariaLabel={t('tickets.route.destinationDate')}
                    value={typeof field.value === 'string' ? field.value : ''}
                    disabled={readOnly}
                    className={controlClass}
                    busyDays={takenDays}
                    onChange={field.onChange}
                  />
                )}
              />
            </FieldSlot>
            <FieldSlot label={t('tickets.route.destinationTime')}>
              <Controller
                name="destination_time"
                control={control}
                render={({ field }) => (
                  <DateTimeField
                    kind="time"
                    ariaLabel={t('tickets.route.destinationTime')}
                    value={typeof field.value === 'string' ? field.value : ''}
                    disabled={readOnly}
                    className={controlClass}
                    busyHours={hoursFor(destinationDate)}
                    onChange={field.onChange}
                  />
                )}
              />
            </FieldSlot>
          </div>
        </div>
        {errors.destination && (
          <small className="mt-1 block text-destructive">
            {t(String(errors.destination.message ?? 'errors.invalid'))}
          </small>
        )}
      </div>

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
                    commit(originPeople, next);
                  },
                  t('tickets.stops.airport'),
                )}
                <div
                  className={cn(
                    'grid grid-cols-2 items-end gap-2',
                    peopleMode
                      ? 'sm:grid-cols-[10rem_8.5rem_auto]'
                      : 'sm:grid-cols-[10rem_8.5rem_repeat(3,minmax(4.25rem,1fr))_auto]',
                  )}
                >
                  <FieldSlot label={t('tickets.route.stopDate')}>
                    <DateTimeField
                      kind="date"
                      ariaLabel={t('tickets.route.stopDate')}
                      value={row.date}
                      disabled={readOnly}
                      className={controlClass}
                      busyDays={takenDays}
                      onChange={(date) => {
                        const next = stops.slice();
                        next[index] = { ...row, date };
                        commit(originPeople, next);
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
                      onChange={(time) => {
                        const next = stops.slice();
                        next[index] = { ...row, time };
                        commit(originPeople, next);
                      }}
                    />
                  </FieldSlot>
                  {!peopleMode && (
                    <div className="col-span-2 grid grid-cols-3 items-end gap-2 sm:contents">
                      {peopleInputs(
                        row,
                        (patch) => {
                          const next = stops.slice();
                          next[index] = { ...row, ...patch };
                          commit(originPeople, next);
                        },
                        countsMode ? 'alighting' : 'boarding',
                      )}
                    </div>
                  )}
                  {!readOnly && (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={t('tickets.stops.remove')}
                      onClick={() =>
                        commit(
                          originPeople,
                          stops.filter((_, item) => item !== index),
                        )
                      }
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </div>
              </div>
            ))}
            {!readOnly && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={cn('w-fit', comfortable && 'h-11 text-base')}
                onClick={() =>
                  commit(originPeople, [
                    ...stops,
                    { airport: '', date: '', time: '', ...EMPTY_PEOPLE },
                  ])
                }
              >
                <Plus className="h-4 w-4" />
                {t('tickets.stops.add')}
              </Button>
            )}
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t('tickets.route.help')}</p>
      {routeIssue && (
        <p className="text-xs text-destructive" role="alert">
          {t(routeIssue.key, { n: routeIssue.n ?? 1 })}
        </p>
      )}
      {countsMode && total !== null && byAirport !== null && byAirport > total && (
        <p className="text-xs text-warning">
          {t('tickets.alighting.tooMany', { count: byAirport, total })}
        </p>
      )}
      {countsMode && total !== null && byAirport !== null && byAirport <= total && (
        <p className="text-xs text-muted-foreground">
          {t('tickets.alighting.rest', {
            count: total - byAirport,
            airport:
              typeof destination === 'string' && destination
                ? destination
                : t('tickets.route.destination'),
          })}
        </p>
      )}
      {!countsMode && total !== null && byAirport !== null && total !== byAirport && (
        <p className="text-xs text-warning">
          {t('tickets.boarding.mismatch', { count: byAirport, total })}
        </p>
      )}
    </div>
  );
}
