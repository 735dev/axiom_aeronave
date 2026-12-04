import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Controller, useFormContext, useFormState, useWatch } from 'react-hook-form';
import {
  airportOptionLabel,
  boardingTotal,
  buildBoarding,
  formatStops,
  headcountTotal,
  orderAirportsByReach,
  parseStops,
  takeBoarding,
  type LegPeople,
  type StopRow,
} from '../utils/operationRules';
import { useCatalogOptions } from '@/features/catalogs/hooks/useCatalog';
import { DateTimeField } from '@/shared/components/form/DateTimeField';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Select } from '@/shared/components/ui/select';
import { useT } from '@/shared/hooks/useT';
import { cn } from '@/shared/utils/cn';

type StopDraft = StopRow & LegPeople;

const EMPTY_PEOPLE: LegPeople = { adults: '', minors: '', seniors: '' };

/**
 * The flight in order: origin (date, time, who boards), destination (date, time),
 * and stops only when the condition includes a scale.
 */
export function RouteEditor({ readOnly, comfortable }: { readOnly?: boolean; comfortable?: boolean }) {
  const t = useT();
  const { control, getValues, setValue } = useFormContext();
  const { errors } = useFormState({ control, name: ['origin', 'destination', 'date', 'departure_time'] });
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
  const adults = useWatch({ name: 'passengers_adults' });
  const minors = useWatch({ name: 'passengers_minors' });
  const seniors = useWatch({ name: 'passengers_seniors' });
  const roundTrip = Array.isArray(condition) && condition.includes('round_trip');
  const overnight = Array.isArray(condition) && condition.includes('overnight');
  const showReturn = roundTrip || overnight;
  const wasReturn = useRef<boolean | null>(null);
  const stopover = Array.isArray(condition) && condition.includes('stopover');
  const showStops = stopover || stops.some((row) => row.airport.trim());

  function readDrafts() {
    const parsed = parseStops(getValues('stops'));
    const split = takeBoarding(
      typeof getValues('origin') === 'string' ? getValues('origin') : '',
      parsed,
      getValues('boarding'),
    );
    setOriginPeople(split.originPeople);
    setStops(parsed.map((row, index) => ({ ...row, ...(split.stopPeople[index] ?? EMPTY_PEOPLE) })));
  }

  useEffect(() => {
    if (wasReturn.current === true && !showReturn) {
      setValue('return_date', '');
      setValue('return_time', '');
    }
    wasReturn.current = showReturn;
  }, [showReturn, setValue]);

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
    setOriginPeople(nextPeople);
    setStops(nextStops);
    const code = originCode ?? (typeof getValues('origin') === 'string' ? getValues('origin') : '');
    const stopText = formatStops(nextStops);
    const boardText = buildBoarding(code, nextPeople, nextStops);
    written.current = `${stopText}\n${boardText}`;
    setValue('stops', stopText, { shouldDirty: true, shouldValidate: true });
    setValue('boarding', boardText, { shouldDirty: true, shouldValidate: true });
  }

  const controlClass = comfortable ? 'h-11 min-h-11 text-base' : undefined;
  const labelClass = cn('mb-1.5 block', comfortable && 'text-base');
  const total = headcountTotal(adults, minors, seniors);
  const byAirport = boardingTotal(buildBoarding(typeof origin === 'string' ? origin : '', originPeople, stops));

  function airportSelect(
    value: string,
    onChange: (code: string) => void,
    aria: string,
  ) {
    const known = airports.some((option) => option.value === value);
    return (
      <Select aria-label={aria} disabled={readOnly} className={controlClass} value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t('common.optional')}</option>
        {value && !known && <option value={value}>{value}</option>}
        {airports.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    );
  }

  function peopleInputs(people: LegPeople, onChange: (patch: Partial<LegPeople>) => void) {
    return (['adults', 'minors', 'seniors'] as const).map((key) => (
      <Input
        key={key}
        type="number"
        min={0}
        step={1}
        inputMode="numeric"
        aria-label={t(`tickets.boarding.${key}`)}
        disabled={readOnly}
        className={controlClass}
        value={people[key]}
        onChange={(event) => onChange({ [key]: event.target.value })}
      />
    ));
  }

  const whenColumns = 'grid-cols-2 sm:grid-cols-[10rem_8.5rem_repeat(3,minmax(4.25rem,1fr))]';
  const arrivalColumns = 'grid-cols-2 sm:grid-cols-[10rem_8.5rem]';

  return (
    <div className="grid gap-4 rounded-md border border-border p-3">
      <div>
        <p className={cn('mb-2 font-medium', comfortable ? 'text-base' : 'text-sm')}>{t('tickets.route.origin')}</p>
        <div className="grid gap-2">
          <div>
            <span className="mb-1 block text-xs text-muted-foreground">{t('tickets.route.airport')}</span>
            {airportSelect(typeof origin === 'string' ? origin : '', (code) => {
              setValue('origin', code, { shouldDirty: true, shouldValidate: true });
              commit(originPeople, stops, code);
            }, t('tickets.route.origin'))}
          </div>
          <div className={cn('grid gap-2', whenColumns)}>
          <span className="text-xs text-muted-foreground">{t('tickets.route.date')}</span>
          <span className="text-xs text-muted-foreground">{t('tickets.route.time')}</span>
          <span className="text-xs text-muted-foreground">{t('tickets.boarding.adults')}</span>
          <span className="text-xs text-muted-foreground">{t('tickets.boarding.minors')}</span>
          <span className="text-xs text-muted-foreground">{t('tickets.boarding.seniors')}</span>
          <Controller
            name="date"
            control={control}
            render={({ field, fieldState }) => (
              <div>
                <DateTimeField
                  kind="date"
                  value={typeof field.value === 'string' ? field.value : ''}
                  disabled={readOnly}
                  className={controlClass}
                  onChange={field.onChange}
                />
                {fieldState.error && (
                  <small className="mt-1 block text-destructive">{t(fieldState.error.message ?? 'errors.invalid')}</small>
                )}
              </div>
            )}
          />
          <Controller
            name="departure_time"
            control={control}
            render={({ field, fieldState }) => (
              <div>
                <DateTimeField
                  kind="time"
                  value={typeof field.value === 'string' ? field.value : ''}
                  disabled={readOnly}
                  className={controlClass}
                  onChange={field.onChange}
                />
                {fieldState.error && (
                  <small className="mt-1 block text-destructive">{t(fieldState.error.message ?? 'errors.invalid')}</small>
                )}
              </div>
            )}
          />
          {peopleInputs(originPeople, (patch) => commit({ ...originPeople, ...patch }, stops))}
          </div>
        </div>
        {errors.origin && (
          <small className="mt-1 block text-destructive">{t(String(errors.origin.message ?? 'errors.invalid'))}</small>
        )}
      </div>

      <div>
        <p className={cn('mb-2 font-medium', comfortable ? 'text-base' : 'text-sm')}>{t('tickets.route.destination')}</p>
        <div className="grid gap-2">
          <div>
            <span className="mb-1 block text-xs text-muted-foreground">{t('tickets.route.airport')}</span>
            <Controller
              name="destination"
              control={control}
              render={({ field }) => airportSelect(typeof field.value === 'string' ? field.value : '', field.onChange, t('tickets.route.destination'))}
            />
          </div>
          <div className={cn('grid gap-2', arrivalColumns)}>
          <span className="text-xs text-muted-foreground">{t('tickets.route.date')}</span>
          <span className="text-xs text-muted-foreground">{t('tickets.route.time')}</span>
          <Controller
            name="destination_date"
            control={control}
            render={({ field }) => (
              <DateTimeField
                kind="date"
                value={typeof field.value === 'string' ? field.value : ''}
                disabled={readOnly}
                className={controlClass}
                onChange={field.onChange}
              />
            )}
          />
          <Controller
            name="destination_time"
            control={control}
            render={({ field }) => (
              <DateTimeField
                kind="time"
                value={typeof field.value === 'string' ? field.value : ''}
                disabled={readOnly}
                className={controlClass}
                onChange={field.onChange}
              />
            )}
          />
          </div>
        </div>
        {errors.destination && (
          <small className="mt-1 block text-destructive">{t(String(errors.destination.message ?? 'errors.invalid'))}</small>
        )}
        {showReturn && (
          <div className="mt-2 grid max-w-md gap-2 sm:grid-cols-2">
            <div>
              <Label className={labelClass}>{t('tickets.route.returnDate')}</Label>
              <Controller
                name="return_date"
                control={control}
                render={({ field }) => (
                  <DateTimeField
                    kind="date"
                    value={typeof field.value === 'string' ? field.value : ''}
                    disabled={readOnly}
                    className={controlClass}
                    onChange={field.onChange}
                  />
                )}
              />
            </div>
            <div>
              <Label className={labelClass}>{t('tickets.route.return')}</Label>
              <Controller
                name="return_time"
                control={control}
                render={({ field }) => (
                  <DateTimeField
                    kind="time"
                    value={typeof field.value === 'string' ? field.value : ''}
                    disabled={readOnly}
                    className={controlClass}
                    onChange={field.onChange}
                  />
                )}
              />
            </div>
            <p className="text-xs text-muted-foreground sm:col-span-2">{t('tickets.route.returnHint')}</p>
          </div>
        )}
      </div>

      {showStops && (
        <div>
          <p className={cn('mb-2 font-medium', comfortable ? 'text-base' : 'text-sm')}>{t('tickets.route.stops')}</p>
          <div className="grid gap-2">
            {stops.map((row, index) => (
              <div key={index} className="grid gap-2">
                {airportSelect(row.airport, (code) => {
                  const next = stops.slice();
                  next[index] = { ...row, airport: code };
                  commit(originPeople, next);
                }, t('tickets.stops.airport'))}
                <div className={cn('grid gap-2', whenColumns, 'sm:grid-cols-[10rem_8.5rem_repeat(3,minmax(4.25rem,1fr))_auto]')}>
                <DateTimeField
                  kind="date"
                  value={row.date}
                  disabled={readOnly}
                  className={controlClass}
                  onChange={(date) => {
                    const next = stops.slice();
                    next[index] = { ...row, date };
                    commit(originPeople, next);
                  }}
                />
                <DateTimeField
                  kind="time"
                  value={row.time}
                  disabled={readOnly}
                  className={controlClass}
                  onChange={(time) => {
                    const next = stops.slice();
                    next[index] = { ...row, time };
                    commit(originPeople, next);
                  }}
                />
                {peopleInputs(row, (patch) => {
                  const next = stops.slice();
                  next[index] = { ...row, ...patch };
                  commit(originPeople, next);
                })}
                {!readOnly && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={t('tickets.stops.remove')}
                    onClick={() => commit(originPeople, stops.filter((_, item) => item !== index))}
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
                onClick={() => commit(originPeople, [...stops, { airport: '', date: '', time: '', ...EMPTY_PEOPLE }])}
              >
                <Plus className="h-4 w-4" />
                {t('tickets.stops.add')}
              </Button>
            )}
          </div>
        </div>
      )}
      <p className="text-xs text-muted-foreground">{t('tickets.route.help')}</p>
      {total !== null && byAirport !== null && total !== byAirport && (
        <p className="text-xs text-warning">{t('tickets.boarding.mismatch', { count: byAirport, total })}</p>
      )}
    </div>
  );
}
