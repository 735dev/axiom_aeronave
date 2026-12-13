import { useEffect, useMemo, useRef } from 'react';
import { Check } from 'lucide-react';
import { Controller, useFormContext, useWatch } from 'react-hook-form';
import { FieldDef } from '../types/ticket.types';
import { filterDependentOptions, isValidOption } from '../utils/aircraftAutofill';
import {
  airportOptionLabel,
  emptyFor,
  filterAircraftByRegime,
  orderAirportsByReach,
  isEmptyValue,
  hasRoundTrip,
  reconcileServiceCondition,
  visibleConditionOptions,
  whenGateKey,
  isTruthyGate,
  servicesOfFbo,
} from '../utils/operationRules';
import { useCatalogLoad, useCatalogOptions } from '@/features/catalogs/hooks/useCatalog';
import { busyDays, busyHours, freeDayCodes } from '../utils/occupation';
import { BoardingField } from './BoardingField';
import { useBooking } from './BookingWatch';
import { HeadcountNote } from './HeadcountNote';
import { StopsField } from './StopsField';
import { DateTimeField } from '@/shared/components/form/DateTimeField';
import { FormInput } from '@/shared/components/form/FormInput';
import { FormTextarea } from '@/shared/components/form/FormTextarea';
import { FormSelect } from '@/shared/components/form/FormSelect';
import { FormFileInput } from '@/shared/components/form/FormFileInput';
import { Label } from '@/shared/components/ui/label';
import { useT } from '@/shared/hooks/useT';
import { useCan } from '@/shared/hooks/useCan';
import { cn } from '@/shared/utils/cn';

/** Ida y vuelta: el retorno ve los mismos días y horas ocupados que los otros tramos. */
function RoundTripReturn({
  readOnly,
  controlClass,
  labelClass,
}: {
  readOnly?: boolean;
  controlClass?: string;
  labelClass?: string;
}) {
  const t = useT();
  const { control } = useFormContext();
  const booking = useBooking();
  const aircraft = useWatch({ control, name: 'aircraft' });
  const returnDate = useWatch({ control, name: 'return_date' });
  const returnTime = useWatch({ control, name: 'return_time' });
  const departureDate = useWatch({ control, name: 'date' });
  const departureTime = useWatch({ control, name: 'departure_time' });
  const destinationDate = useWatch({ control, name: 'destination_date' });
  const destinationTime = useWatch({ control, name: 'destination_time' });
  const tail = typeof aircraft === 'string' ? aircraft.trim().toUpperCase() : '';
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
  const hours =
    tail && typeof returnDate === 'string' && returnDate
      ? busyHours(planeWindows, returnDate)
      : undefined;
  const dayCodes = useMemo(() => {
    if (!tail || typeof returnDate !== 'string' || !returnDate) return [];
    return freeDayCodes(planeWindows, returnDate, {
      date: departureDate,
      departure_time: departureTime,
      destination_date: destinationDate,
      destination_time: destinationTime,
      return_date: returnDate,
      return_time: returnTime,
    });
  }, [
    planeWindows,
    tail,
    returnDate,
    returnTime,
    departureDate,
    departureTime,
    destinationDate,
    destinationTime,
  ]);

  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <div>
        <Label className={labelClass}>{t('tickets.route.returnDate')}</Label>
        <Controller
          name="return_date"
          control={control}
          render={({ field: dateField }) => (
            <DateTimeField
              kind="date"
              ariaLabel={t('tickets.route.returnDate')}
              value={typeof dateField.value === 'string' ? dateField.value : ''}
              disabled={readOnly}
              className={controlClass}
              busyDays={takenDays}
              onChange={dateField.onChange}
            />
          )}
        />
      </div>
      <div>
        <Label className={labelClass}>{t('tickets.route.return')}</Label>
        <Controller
          name="return_time"
          control={control}
          render={({ field: timeField }) => (
            <DateTimeField
              kind="time"
              ariaLabel={t('tickets.route.return')}
              value={typeof timeField.value === 'string' ? timeField.value : ''}
              disabled={readOnly}
              className={controlClass}
              busyHours={hours}
              onChange={timeField.onChange}
            />
          )}
        />
      </div>
      {dayCodes.length > 0 && (
        <p
          className="rounded-md bg-secondary px-3 py-2 text-sm leading-5 text-muted-foreground sm:col-span-2"
          role="status"
        >
          {t('tickets.busy.day', { codes: dayCodes.join(', ') })}
        </p>
      )}
      <p className="text-xs text-muted-foreground sm:col-span-2">{t('tickets.route.returnHint')}</p>
    </div>
  );
}

/** Caja chica, del mismo tono que los campos. La fila sigue siendo el área de toque. */
function ChoiceBox({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <span className="relative inline-flex shrink-0">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className={cn(
          'grid h-[18px] w-[18px] place-items-center rounded-[5px] border border-input bg-secondary text-primary-foreground transition-colors',
          'peer-checked:border-primary peer-checked:bg-primary peer-checked:[&>svg]:opacity-100',
          'peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background',
          'peer-disabled:opacity-50',
        )}
      >
        <Check className="h-3 w-3 opacity-0" strokeWidth={2.75} />
      </span>
    </span>
  );
}

/**
 * Renderiza un campo cuya definición viene de la base de datos.
 * Nada aquí conoce los campos de antemano: todo sale de FieldDef.
 */
export function DynamicField({
  field,
  locked,
  comfortable,
  bypassFieldEdit,
}: {
  field: FieldDef;
  locked?: boolean;
  /** Operación en el teléfono: texto y controles más grandes. */
  comfortable?: boolean;
  /** tickets.decide_any is filling this step for its role. */
  bypassFieldEdit?: boolean;
}) {
  const t = useT();
  const { can } = useCan();
  const { control, getValues, setValue } = useFormContext();
  const controlClass = comfortable ? 'h-11 min-h-11 text-base' : undefined;
  const labelClass = comfortable ? 'text-base' : undefined;

  const allCatalogOptions = useCatalogOptions(field.catalog);
  const ownValue = useWatch({ control, name: field.key });
  const gateKey = whenGateKey(field.depends_on);
  const filtersByParent = Boolean(field.depends_on) && !gateKey;
  const parentValue = useWatch({
    control,
    name: filtersByParent ? field.depends_on! : field.key,
    disabled: !filtersByParent,
  });
  const gateValue = useWatch({
    control,
    name: gateKey ?? field.key,
    disabled: !gateKey,
  });
  const visibleByWhen = !gateKey || isTruthyGate(gateValue);
  const watchesFboServices = field.key === 'fbo_services';
  const fboServiceLoad = useCatalogLoad(watchesFboServices ? 'fbo_services' : undefined);
  const fboNameValue = useWatch({
    control,
    name: 'fbo_name',
    disabled: !watchesFboServices,
  });
  const watchesRegime = field.key === 'aircraft';
  const regimeValue = useWatch({ control, name: 'regime', disabled: !watchesRegime });
  const sheets = useCatalogLoad(watchesRegime ? 'aircraft_sheets' : undefined);
  let catalogOptions = filtersByParent
    ? filterDependentOptions(allCatalogOptions, parentValue)
    : allCatalogOptions;
  if (field.catalog === 'airports') {
    catalogOptions = orderAirportsByReach(
      catalogOptions.map((option) => ({
        ...option,
        label: airportOptionLabel(option.label, option.extra),
      })),
    );
  }
  if (watchesRegime) {
    catalogOptions = filterAircraftByRegime(catalogOptions, regimeValue, sheets.options);
  }

  // Si la persona cambia el padre y lo ya elegido deja de corresponder, se limpia.
  // Al abrir un expediente existente no se toca: solo reacciona a un cambio real.
  const lastParent = useRef(parentValue);
  useEffect(() => {
    if (!filtersByParent || lastParent.current === parentValue) return;
    lastParent.current = parentValue;
    const current = getValues(field.key);
    if (current && catalogOptions.length > 0 && !isValidOption(catalogOptions, current)) {
      setValue(field.key, '', { shouldDirty: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parentValue, catalogOptions.length, filtersByParent]);

  const lastFboName = useRef(fboNameValue);
  useEffect(() => {
    if (!watchesFboServices || !fboServiceLoad.loaded || lastFboName.current === fboNameValue) return;
    lastFboName.current = fboNameValue;
    const current = getValues(field.key);
    if (!Array.isArray(current) || current.length === 0) return;
    const allowed = new Set(
      servicesOfFbo(field.options ?? [], fboServiceLoad.options, fboNameValue, []).map(
        (option) => option.value,
      ),
    );
    const next = current.filter((item) => typeof item === 'string' && allowed.has(item));
    if (next.length !== current.length) setValue(field.key, next, { shouldDirty: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fboNameValue, fboServiceLoad.loaded, fboServiceLoad.options, watchesFboServices]);

  const lastRegime = useRef(regimeValue);
  const regimePending = useRef(false);
  useEffect(() => {
    if (!watchesRegime) return;
    if (lastRegime.current !== regimeValue) {
      lastRegime.current = regimeValue;
      regimePending.current = true;
    }
    if (!regimePending.current || !sheets.loaded) return;
    regimePending.current = false;
    const current = getValues(field.key);
    if (current && !isValidOption(catalogOptions, current)) {
      setValue(field.key, '', { shouldDirty: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regimeValue, sheets.loaded, catalogOptions]);

  useEffect(() => {
    if (!gateKey || visibleByWhen) return;
    const current = getValues(field.key);
    if (isEmptyValue(current, field.type)) return;
    setValue(field.key, emptyFor(field.type), { shouldDirty: true, shouldValidate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gateKey, visibleByWhen]);

  const className = cn(field.width === 'half' ? 'sm:col-span-1' : 'sm:col-span-2');

  // Permisos por campo: sin el de ver, el campo no existe para este usuario;
  // sin el de editar, se muestra pero no se toca. La decisión va después de
  // los hooks para no romper su orden entre renders.
  const hidden =
    Boolean(field.view_permission) && !can(field.view_permission!) && !bypassFieldEdit;
  const readOnly =
    locked ||
    field.read_only === true ||
    field.key === 'scope' ||
    (Boolean(field.edit_permission) && !can(field.edit_permission!) && !bypassFieldEdit);
  if (hidden || !visibleByWhen) return null;
  if (field.key === 'scope' || field.key === 'passengers') return null;

  const label = field.required ? `${field.label} *` : field.label;

  if (field.key === 'stops') {
    return (
      <div className={className}>
        <StopsField name={field.key} label={label} readOnly={readOnly} comfortable={comfortable} />
      </div>
    );
  }

  if (field.key === 'boarding') {
    return (
      <div className={className}>
        <BoardingField name={field.key} label={label} readOnly={readOnly} comfortable={comfortable} />
      </div>
    );
  }

  if (field.type === 'checkbox') {
    return (
      <div className={className}>
        <Controller
          control={control}
          name={field.key}
          render={({ field: rhf }) => (
            <label
              className={cn(
                'flex items-center gap-2.5 rounded-md border border-border px-3 py-2',
                readOnly ? 'cursor-not-allowed' : 'cursor-pointer',
                comfortable ? 'min-h-11 text-base' : 'text-sm',
              )}
            >
              <ChoiceBox
                checked={Boolean(rhf.value)}
                disabled={readOnly}
                onChange={(value) => rhf.onChange(value)}
              />
              {label}
            </label>
          )}
        />
        {field.help && <p className="mt-1 text-xs text-muted-foreground">{field.help}</p>}
      </div>
    );
  }

  if (field.type === 'checkbox_group') {
    return (
      <div className={className}>
        <Label className={cn('mb-1.5 block', labelClass)}>{label}</Label>
        <Controller
          control={control}
          name={field.key}
          render={({ field: rhf }) => {
            const selected = Array.isArray(rhf.value)
              ? (rhf.value as string[])
              : typeof rhf.value === 'string' && rhf.value
                ? [rhf.value]
                : [];
            const options =
              field.key === 'service_condition'
                ? visibleConditionOptions(field.options ?? [], selected)
                : field.key === 'fbo_services'
                  ? servicesOfFbo(field.options ?? [], fboServiceLoad.options, fboNameValue, selected)
                  : (field.options ?? []);
            return (
              <div className="grid gap-1 rounded-md border border-border p-2 sm:grid-cols-2">
                {options.map((option) => (
                  <label
                    key={option.value}
                    className={cn(
                      'flex items-center gap-2.5 rounded-md px-1.5 py-1',
                      readOnly ? 'cursor-not-allowed' : 'cursor-pointer hover:bg-muted/60',
                      comfortable ? 'min-h-10 text-base' : 'text-sm',
                    )}
                  >
                    <ChoiceBox
                      checked={selected.includes(option.value)}
                      disabled={readOnly}
                      onChange={(value) => rhf.onChange(
                        field.key === 'service_condition'
                          ? reconcileServiceCondition(selected, option.value, value)
                          : value
                            ? [...selected, option.value]
                            : selected.filter((item) => item !== option.value),
                      )}
                    />
                    {option.label}
                  </label>
                ))}
              </div>
            );
          }}
        />
        {field.help && <p className="mt-1 text-xs text-muted-foreground">{field.help}</p>}
        {field.key === 'service_condition' && hasRoundTrip(ownValue) && (
          <RoundTripReturn readOnly={readOnly} controlClass={controlClass} labelClass={labelClass} />
        )}
      </div>
    );
  }

  if (field.type === 'select') {
    const listed = field.catalog ? catalogOptions : (field.options ?? []);
    // Un valor guardado antes de que el campo fuera una lista (texto libre, o una persona que
    // ya no está activa) se sigue mostrando: no desaparece ni se pierde al editar el resto.
    const saved = typeof ownValue === 'string' ? ownValue : '';
    const options =
      saved && !listed.some((o) => o.value === saved)
        ? [{ value: saved, label: `${saved} ${t('tickets.savedValueSuffix')}` }, ...listed]
        : listed;
    return (
      <div className={className}>
        <FormSelect
          name={field.key}
          label={label}
          disabled={readOnly}
          controlClassName={controlClass}
          labelClassName={labelClass}
          options={[
            { value: '', label: field.required ? t('common.selectRequired') : t('common.optional') },
            ...options,
          ]}
        />
        {field.help && <p className="mt-1 text-xs text-muted-foreground">{field.help}</p>}
      </div>
    );
  }

  if (field.type === 'textarea') {
    return (
      <div className={className}>
        <FormTextarea
          name={field.key}
          label={label}
          readOnly={readOnly}
          controlClassName={comfortable ? 'min-h-11 text-base' : undefined}
          labelClassName={labelClass}
        />
        {field.help && <p className="mt-1 text-xs text-muted-foreground">{field.help}</p>}
      </div>
    );
  }

  if (field.type === 'file') {
    return (
      <div className={className}>
        <Label className={cn('mb-1.5 block', labelClass)}>{label}</Label>
        {readOnly ? (
          <p className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
            {t('tickets.readOnlyField')}
          </p>
        ) : (
          <FormFileInput name={field.key} />
        )}
        {field.help && <p className="mt-1 text-xs text-muted-foreground">{field.help}</p>}
      </div>
    );
  }

  if (field.type === 'date' || field.type === 'time') {
    return (
      <div className={className}>
        <Label className={cn('mb-1.5 block', labelClass)}>{label}</Label>
        <Controller
          name={field.key}
          control={control}
          render={({ field: controlField, fieldState }) => (
            <>
              <DateTimeField
                kind={field.type === 'time' ? 'time' : 'date'}
                value={typeof controlField.value === 'string' ? controlField.value : ''}
                onChange={controlField.onChange}
                disabled={readOnly}
                className={controlClass}
              />
              {fieldState.error && (
                <small className="mt-1 block text-destructive">
                  {t(fieldState.error.message ?? 'errors.invalid')}
                </small>
              )}
            </>
          )}
        />
        {field.help && <p className="mt-1 text-xs text-muted-foreground">{field.help}</p>}
      </div>
    );
  }

  const inputType =
    field.type === 'number' || field.type === 'integer' || field.type === 'money' ? 'number' : 'text';

  return (
    <div className={className}>
      <FormInput
        name={field.key}
        label={label}
        type={inputType}
        readOnly={readOnly}
        inputClassName={cn(
          field.type === 'money' || field.type === 'number' || field.type === 'integer' ? 'data' : undefined,
          controlClass,
        )}
        labelClassName={labelClass}
        min={inputType === 'number' ? 0 : undefined}
        step={field.type === 'integer' ? 1 : inputType === 'number' ? 'any' : undefined}
      />
      {field.help && <p className="mt-1 text-xs text-muted-foreground">{field.help}</p>}
      {field.key === 'passengers_seniors' && <HeadcountNote />}
    </div>
  );
}
