import { ReactNode, useEffect, useRef } from 'react';
import { Check } from 'lucide-react';
import { Controller, useFormContext, useWatch } from 'react-hook-form';
import { FieldDef, FieldOption } from '../types/ticket.types';
import { AtaCodeField } from './AtaCodeField';
import { filterDependentOptions, isValidOption } from '../utils/aircraftAutofill';
import {
  airportOptionLabel,
  emptyFor,
  filterAircraftByRegime,
  orderAirportsByReach,
  isEmptyValue,
  allowsMixedLoad,
  exclusiveServiceSelection,
  reconcileServiceCondition,
  reconcileServiceType,
  visibleConditionOptions,
  visibleServiceOptions,
  whenGateKey,
  isTruthyGate,
  servicesOfFbo,
} from '../utils/operationRules';
import { useCatalogLoad, useCatalogOptions } from '@/features/catalogs/hooks/useCatalog';
import { BoardingField } from './BoardingField';
import { HeadcountNote } from './HeadcountNote';
import { StopsField } from './StopsField';
import { DateTimeField } from '@/shared/components/form/DateTimeField';
import { FormInput } from '@/shared/components/form/FormInput';
import { FormTextarea } from '@/shared/components/form/FormTextarea';
import { FormSelect } from '@/shared/components/form/FormSelect';
import { FormFileInput } from '@/shared/components/form/FormFileInput';
import { Label } from '@/shared/components/ui/label';
import { useT } from '@/shared/hooks/useT';
import { notify } from '@/shared/utils/notify';
import { useCan } from '@/shared/hooks/useCan';
import { cn } from '@/shared/utils/cn';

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
  belowChoices,
  lockedValues,
  ataChapters,
}: {
  field: FieldDef;
  locked?: boolean;
  /** Operación en el teléfono: texto y controles más grandes. */
  comfortable?: boolean;
  /** tickets.decide_any is filling this step for its role. */
  bypassFieldEdit?: boolean;
  /** Se dibuja entre las opciones y la ayuda. El permiso de animales va ahí. */
  belowChoices?: ReactNode;
  /** Opciones que se ven marcadas o no, pero no se pueden cambiar. */
  lockedValues?: ReadonlySet<string>;
  ataChapters?: FieldOption[];
}) {
  const t = useT();
  const { can } = useCan();
  const { control, getValues, setValue } = useFormContext();
  const controlClass = comfortable ? 'h-11 min-h-11 text-base' : undefined;
  const labelClass = comfortable ? 'text-base' : undefined;

  const allCatalogOptions = useCatalogOptions(field.catalog);
  const ownValue = useWatch({ control, name: field.key });
  const isServiceType = field.key === 'service_type';
  const loadRegime = useWatch({ control, name: 'regime', disabled: !isServiceType });
  const dangerousGoods = useWatch({ control, name: 'dangerous_goods', disabled: !isServiceType });
  const mixedLoad = isServiceType && allowsMixedLoad(loadRegime, dangerousGoods);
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
    ).map((option) => ({
      ...option,
      label: option.value ? `${option.value} · ${option.label}` : option.label,
    }));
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
    if (field.key !== 'service_type' || !Array.isArray(ownValue)) return;
    const current = ownValue.filter((item): item is string => typeof item === 'string');
    const next = exclusiveServiceSelection(current, mixedLoad);
    if (next.length === current.length && next.every((item, index) => item === current[index])) return;
    setValue(field.key, next, { shouldDirty: true, shouldValidate: true });
    notify.toast.warning(t('tickets.service.cargoDropped'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [field.key, ownValue, mixedLoad]);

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

  if (field.key === 'has_finding' && field.type === 'checkbox' && field.step_code === 'report') {
    return (
      <div className="space-y-2">
        <Label className={labelClass}>{label}</Label>
        <Controller
          control={control}
          name={field.key}
          render={({ field: rhf }) => (
            <div className="grid grid-cols-2 gap-2" role="group" aria-label={label}>
              {[false, true].map((value) => (
                <button
                  key={String(value)}
                  type="button"
                  disabled={readOnly}
                  aria-pressed={rhf.value === value}
                  className={cn('min-h-11 rounded-lg border px-3 py-2 text-sm font-medium',
                    rhf.value === value ? 'border-primary/60 bg-primary/10 text-foreground' : 'border-border bg-secondary text-muted-foreground hover:text-foreground')}
                  onClick={() => rhf.onChange(value)}
                >
                  {t(value ? 'tickets.report.withFinding' : 'tickets.report.noFinding')}
                </button>
              ))}
            </div>
          )}
        />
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
        {belowChoices}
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
            const raw = Array.isArray(rhf.value)
              ? (rhf.value as string[])
              : typeof rhf.value === 'string' && rhf.value
                ? [rhf.value]
                : [];
            const selected = field.key === 'service_type' ? exclusiveServiceSelection(raw, mixedLoad) : raw;
            const options =
              field.key === 'service_condition'
                ? visibleConditionOptions(field.options ?? [], selected)
                : field.key === 'service_type'
                  ? visibleServiceOptions(field.options ?? [], selected, mixedLoad)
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
                      readOnly || lockedValues?.has(option.value)
                        ? 'cursor-not-allowed'
                        : 'cursor-pointer hover:bg-muted/60',
                      comfortable ? 'min-h-10 text-base' : 'text-sm',
                    )}
                  >
                    <ChoiceBox
                      checked={selected.includes(option.value)}
                      disabled={readOnly || lockedValues?.has(option.value)}
                      onChange={(value) => rhf.onChange(
                        field.key === 'service_condition'
                          ? reconcileServiceCondition(selected, option.value, value)
                          : field.key === 'service_type'
                            ? reconcileServiceType(selected, option.value, value, mixedLoad)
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
        {belowChoices}
        {field.key === 'preflight_findings' && Array.isArray(ownValue) && ownValue.length > 0 && !readOnly && (
          <p role="status" className="mt-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {t('tickets.preflight.findingsBlocked')}
          </p>
        )}
        {field.help && <p className="mt-1 text-xs text-muted-foreground">{field.help}</p>}
      </div>
    );
  }

  if (field.key === 'ata_failure_code' && field.step_code === 'report' && ataChapters?.length) {
    return (
      <div className={className}>
        <AtaCodeField name={field.key} label={label} chapters={ataChapters} disabled={readOnly} comfortable={comfortable} />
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
          searchable={field.catalog === 'airports' || field.key === 'ata_chapter'}
          searchPlaceholder={t(field.key === 'ata_chapter' ? 'tickets.report.ataSearch' : 'tickets.route.airportSearch')}
          searchEmpty={t(field.key === 'ata_chapter' ? 'tickets.report.ataEmpty' : 'tickets.route.airportEmpty')}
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
