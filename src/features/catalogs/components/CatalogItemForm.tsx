import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, CircleHelp } from 'lucide-react';
import { Controller, FormProvider, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { CatalogItemInput, catalogItemSchema } from '../schemas/catalogSchema';
import { createCatalogItem, getCatalogItems, updateCatalogItem } from '../api/catalogsApi';
import { FboServicesEditor } from './FboServicesEditor';
import {
  FboServiceDraft,
  applyFboServiceChanges,
  draftsFromStored,
  loadFboServices,
  planFboServices,
} from '../utils/fboServices';
import { CatalogItem, CatalogKey } from '../types/catalog.types';
import {
  AircraftSheetData,
  EMPTY_AIRCRAFT_SHEET,
  leadingMeasure,
  parseAircraftSheet,
  serializeAircraftSheet,
} from '../utils/aircraftSheet';
import { aircraftModelToStore, renamedCatalogName } from '../utils/modelLink';
import { orderServiceRegimes, parseServiceRegimes, serializeServiceRegimes } from '../utils/serviceRegimes';
import { useCatalogOptions } from '../hooks/useCatalog';
import { DateTimeField } from '@/shared/components/form/DateTimeField';
import { FormInput } from '@/shared/components/form/FormInput';
import { FormSelect } from '@/shared/components/form/FormSelect';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Label } from '@/shared/components/ui/label';
import { Select } from '@/shared/components/ui/select';
import { applyServerErrors } from '@/shared/utils/applyServerErrors';
import { notify } from '@/shared/utils/notify';
import { useT } from '@/shared/hooks/useT';

interface Props {
  catalog: CatalogKey;
  /** Presente al editar. */
  item?: CatalogItem | null;
  onSuccess: () => void;
  onClose: () => void;
}

const REGIME_FALLBACK = [
  { value: 'rav_91', label: 'Aviación privada (RAV 91)' },
  { value: 'rav_135', label: 'Taxi aéreo (RAV 135)' },
];

const STATUS_FALLBACK = [
  { value: 'operational', label: 'Operativa' },
  { value: 'watch', label: 'En observación' },
  { value: 'grounded', label: 'Fuera de servicio' },
  { value: 'maintenance', label: 'Mantenimiento' },
  { value: 'in_flight', label: 'En vuelo' },
  { value: 'in_hangar', label: 'En hangar' },
];

const REACH_OPTIONS = [
  { value: 'domestic', label: 'Nacional' },
  { value: 'international', label: 'Internacional' },
];

function withFallback(
  loaded: { value: string; label: string }[],
  fallback: { value: string; label: string }[],
) {
  const labels = new Map(fallback.map((option) => [option.value, option.label]));
  for (const option of loaded) labels.set(option.value, option.label);
  const seen = new Set<string>();
  const ordered = [...fallback.map((option) => option.value), ...loaded.map((option) => option.value)];
  return ordered.flatMap((value) => {
    if (seen.has(value)) return [];
    seen.add(value);
    return [{ value, label: labels.get(value) ?? value }];
  });
}

async function renameCatalogRow(catalog: CatalogKey, code: string, name: string) {
  const listed = await getCatalogItems({ catalog, limit: 100 });
  if (!listed.ok) return listed;
  const row = listed.data.data.find((entry) => entry.code === code);
  if (!row || row.name === name) return listed;
  return updateCatalogItem(row.id, { name, extra: row.extra ?? '' });
}

function parseFixedPrice(extra: string | undefined): { amount: string; currency: string } | null {
  if (!extra?.trim().startsWith('{')) return null;
  try {
    const data = JSON.parse(extra) as { amount?: number; currency?: string };
    if (!data.amount || !data.currency) return null;
    return { amount: String(data.amount), currency: data.currency };
  } catch {
    return null;
  }
}

export function CatalogItemForm({ catalog, item, onSuccess, onClose }: Props) {
  const t = useT();
  const editing = Boolean(item);
  const isAircraft = catalog === 'aircrafts';
  const isService = catalog === 'service_types';
  const codeRequired = isAircraft || (editing && catalog === 'airports');
  const schema = useMemo(
    () =>
      codeRequired
        ? catalogItemSchema.extend({
            code: z.string().trim().min(2, 'errors.minLength|2').max(30, 'errors.maxLength|30'),
          })
        : catalogItemSchema,
    [codeRequired],
  );
  const methods = useForm<CatalogItemInput>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: item?.name ?? (isAircraft ? 'Aeronave' : ''),
      code: item?.code ?? '',
      extra: isService ? '' : (item?.extra ?? ''),
      control: item?.control ?? '',
      runway_length_m: item?.runway_length_m ?? null,
    },
  });
  const extraValue = useWatch({ control: methods.control, name: 'extra' });
  const models = useCatalogOptions(isAircraft ? 'aircraft_models' : undefined);
  const brands = useCatalogOptions(isAircraft || catalog === 'aircraft_models' ? 'aircraft_brands' : undefined);
  const [brandCode, setBrandCode] = useState('');
  const [newBrand, setNewBrand] = useState('');
  const [newModel, setNewModel] = useState('');
  const [brandWrite, setBrandWrite] = useState(false);
  const [modelWrite, setModelWrite] = useState(false);
  const [brandName, setBrandName] = useState('');
  const [modelName, setModelName] = useState('');
  const isConcept = catalog === 'expense_concepts';
  const storedFixed = parseFixedPrice(item?.extra);
  const [fixedAmount, setFixedAmount] = useState(storedFixed?.amount ?? '');
  const [fixedCurrency, setFixedCurrency] = useState(storedFixed?.currency ?? 'USD');
  const [brandPicking, setBrandPicking] = useState(false);
  const [modelPicking, setModelPicking] = useState(false);

  useEffect(() => {
    if (!isAircraft) return;
    const linked = models.find((model) => model.value === (item?.extra ?? ''));
    if (linked?.extra) setBrandCode(linked.extra);
  }, [isAircraft, item?.extra, models]);
  const selectedBrandLabel = brands.find((brand) => brand.value === brandCode)?.label ?? '';
  const selectedModelLabel = models.find((model) => model.value === (extraValue ?? ''))?.label ?? '';
  useEffect(() => {
    if (!brandWrite) setBrandName(selectedBrandLabel);
  }, [brandWrite, selectedBrandLabel]);
  useEffect(() => {
    if (!modelWrite && !brandWrite) setModelName(selectedModelLabel);
  }, [brandWrite, modelWrite, selectedModelLabel]);
  const regimes = useCatalogOptions(isAircraft || isService ? 'flight_regimes' : undefined);
  const regimeChoices = withFallback(regimes, REGIME_FALLBACK);
  const [chosenRegimes, setChosenRegimes] = useState(() => parseServiceRegimes(item?.extra));
  const statuses = useCatalogOptions(isAircraft ? 'aircraft_statuses' : undefined);
  const pilots = useCatalogOptions(isAircraft ? 'users:pilot' : undefined);
  const copilots = useCatalogOptions(isAircraft ? 'users:copilot' : undefined);

  const isFbo = catalog === 'fbos';
  const [serviceRows, setServiceRows] = useState<FboServiceDraft[]>([]);
  const [removedServiceIds, setRemovedServiceIds] = useState<string[]>([]);
  const [storedServices, setStoredServices] = useState<FboServiceDraft[]>([]);
  const [servicesPhase, setServicesPhase] = useState<'ready' | 'loading' | 'error'>(
    isFbo && editing ? 'loading' : 'ready',
  );
  const serviceSeq = useRef(1);

  useEffect(() => {
    if (!isFbo || !item) return;
    let alive = true;
    void loadFboServices(item.code).then((loaded) => {
      if (!alive) return;
      if (!loaded.ok) {
        setServicesPhase('error');
        return;
      }
      const drafts = draftsFromStored(loaded.rows);
      setStoredServices(drafts);
      setServiceRows(drafts);
      setRemovedServiceIds([]);
      setServicesPhase('ready');
    });
    return () => {
      alive = false;
    };
  }, [isFbo, item]);

  const [sheet, setSheet] = useState<AircraftSheetData>({ ...EMPTY_AIRCRAFT_SHEET });
  const [sheetId, setSheetId] = useState<string | null>(null);
  const [sheetPhase, setSheetPhase] = useState<'ready' | 'loading' | 'error'>(
    isAircraft && editing ? 'loading' : 'ready',
  );

  useEffect(() => {
    if (!isAircraft || !item) return;
    let alive = true;
    void getCatalogItems({ catalog: 'aircraft_sheets', q: item.code, limit: 100 }).then((res) => {
      if (!alive) return;
      if (!res.ok) {
        setSheetPhase('error');
        notify.fromApiError(res);
        return;
      }
      const match = res.data.data.find((row) => row.code === item.code);
      if (match) {
        setSheet(parseAircraftSheet(match.extra));
        setSheetId(match.id);
      }
      setSheetPhase('ready');
    });
    return () => {
      alive = false;
    };
  }, [isAircraft, item]);

  const patchSheet = (patch: Partial<AircraftSheetData>) => setSheet((current) => ({ ...current, ...patch }));

  const saveSheet = async (code: string, name: string) => {
    if (sheetPhase === 'error') return;
    const extra = serializeAircraftSheet(sheet);
    const res = sheetId
      ? await updateCatalogItem(sheetId, {
          name,
          extra,
          ...(code !== item?.code ? { code } : {}),
        })
      : await createCatalogItem({ catalog: 'aircraft_sheets', code, name, extra });
    if (!res.ok) {
      notify.toast.error(t('catalogs.sheetSaveError'));
      notify.fromApiError(res);
    }
  };

  const onSubmit = async (input: CatalogItemInput) => {
    if (catalog === 'airports' && !input.extra?.trim()) {
      methods.setError('extra', { message: 'catalogs.reachRequired' });
      return;
    }
    const servicePlan =
      isFbo && servicesPhase === 'ready'
        ? planFboServices(
            storedServices.flatMap((row) =>
              row.id && row.code ? [{ id: row.id, code: row.code, name: row.name, extra: item?.code }] : [],
            ),
            serviceRows,
            removedServiceIds,
            item?.code || 'pending',
          )
        : null;
    if (servicePlan?.error) {
      notify.toast.warning(t(servicePlan.error === 'duplicate' ? 'catalogs.serviceDuplicate' : 'catalogs.serviceShort'));
      return;
    }
    let name = input.name;
    let extra = input.extra?.trim() ?? '';
    if (isService) {
      const marked = orderServiceRegimes(
        chosenRegimes,
        regimeChoices.map((option) => option.value),
      );
      if (marked.length === 0) {
        notify.toast.warning(t('catalogs.regimesRequired'));
        return;
      }
      extra = serializeServiceRegimes(marked);
    }
    if (isConcept) {
      const written = fixedAmount.trim();
      if (written) {
        const amount = Number(written.replace(',', '.'));
        if (!Number.isFinite(amount) || amount <= 0) {
          notify.toast.warning(t('catalogs.fixedInvalid'));
          return;
        }
        extra = JSON.stringify({ amount, currency: fixedCurrency });
      } else if (extra.startsWith('{')) {
        extra = '';
      }
    }
    if (isAircraft) {
      if (!brandWrite && brandCode) {
        const nextBrand = renamedCatalogName(
          brands.find((brand) => brand.value === brandCode)?.label,
          brandName,
        );
        if (nextBrand) {
          const renamed = await renameCatalogRow('aircraft_brands', brandCode, nextBrand);
          if (!renamed.ok) {
            notify.fromApiError(renamed);
            return;
          }
        }
      }
      if (!modelWrite && !brandWrite && extra) {
        const nextModel = renamedCatalogName(
          models.find((model) => model.value === extra)?.label,
          modelName,
        );
        if (nextModel) {
          const renamed = await renameCatalogRow('aircraft_models', extra, nextModel);
          if (!renamed.ok) {
            notify.fromApiError(renamed);
            return;
          }
        }
      }
      let brand = newBrand.trim() ? '' : brandCode;
      if (newBrand.trim()) {
        const created = await createCatalogItem({ catalog: 'aircraft_brands', name: newBrand.trim() });
        if (!created.ok) {
          notify.fromApiError(created);
          return;
        }
        brand = created.data.code;
      }
      if (!brand) {
        notify.toast.error(t('catalogs.brandRequired'));
        return;
      }
      const writingNew = Boolean(newModel.trim());
      let createdCode: string | null = null;
      if (writingNew) {
        const created = await createCatalogItem({
          catalog: 'aircraft_models',
          name: newModel.trim(),
          extra: brand,
        });
        if (!created.ok) {
          notify.fromApiError(created);
          return;
        }
        createdCode = created.data.code;
        if ((created.data.extra || '') !== brand) {
          const patched = await updateCatalogItem(created.data.id, { extra: brand, name: created.data.name });
          if (!patched.ok) {
            notify.fromApiError(patched);
            return;
          }
        }
        name = created.data.name;
      }
      const modelCode = aircraftModelToStore(writingNew, createdCode, extra);
      if (!modelCode) {
        notify.toast.error(t('catalogs.modelRequired'));
        return;
      }
      if (!writingNew) {
        const chosen = models.find((model) => model.value === modelCode);
        if (!chosen || (chosen.extra && chosen.extra !== brand)) {
          notify.toast.error(t('catalogs.modelRequired'));
          return;
        }
        name = modelName.trim() || chosen.label;
      }
      extra = modelCode;
    }
    if (catalog === 'aircraft_models' && !extra) {
      methods.setError('extra', { message: 'catalogs.brandRequired' });
      return;
    }
    const payload = {
      name,
      extra: extra || undefined,
      control: catalog === 'airports' ? input.control?.trim() || '' : undefined,
    };
    const nextCode = input.code?.trim() ?? '';
    const res = item
      ? await updateCatalogItem(item.id, {
          name: payload.name,
          extra: payload.extra ?? '',
          ...(nextCode && nextCode !== item.code ? { code: nextCode } : {}),
          ...(catalog === 'airports' ? { control: payload.control, runway_length_m: input.runway_length_m ?? null } : {}),
        })
      : await createCatalogItem({
          catalog,
          name: payload.name,
          code: input.code || undefined,
          extra: payload.extra,
          ...(catalog === 'airports' ? { control: payload.control, runway_length_m: input.runway_length_m ?? null } : {}),
        });
    if (!res.ok) {
      if (res.status === 422) applyServerErrors(methods.setError, res);
      notify.fromApiError(res);
      return;
    }
    if (isAircraft) {
      if (sheetPhase === 'error') notify.toast.error(t('catalogs.sheetLoadError'));
      else await saveSheet(res.data.code, res.data.name);
    }
    if (isFbo && servicesPhase === 'error') {
      notify.toast.error(t('catalogs.servicesLoadError'));
    } else if (servicePlan && res.data.code) {
      const planned = planFboServices(
        storedServices.flatMap((row) =>
          row.id && row.code ? [{ id: row.id, code: row.code, name: row.name, extra: item?.code }] : [],
        ),
        serviceRows,
        removedServiceIds,
        res.data.code,
      );
      if (planned.error || !(await applyFboServiceChanges(planned.changes))) {
        notify.toast.error(t('catalogs.servicesSaveError'));
        onSuccess();
        return;
      }
    }
    notify.toast.success(t(item ? 'catalogs.updatedOk' : 'catalogs.createdOk'));
    onSuccess();
    onClose();
  };

  const codeLabel = isAircraft ? 'catalogs.fields.tail' : catalog === 'airports' ? 'catalogs.fields.icao' : 'catalogs.fields.code';
  const nameLabel = catalog === 'aircraft_models' ? 'catalogs.fields.model' : 'catalogs.fields.name';
  const extraLabel = isAircraft
    ? 'catalogs.fields.model'
    : catalog === 'aircraft_models'
      ? 'catalogs.fields.brand'
      : catalog === 'airports'
        ? 'catalogs.reach'
        : 'catalogs.fields.extra';

  const brandChosen = brandWrite ? Boolean(newBrand.trim()) : Boolean(brandCode);
  const modelsOfBrand = brandCode ? models.filter((model) => model.extra === brandCode) : [];
  const modelWrites = brandWrite || modelWrite || (Boolean(brandCode) && modelsOfBrand.length === 0);

  const brandOptions = [
    { value: '', label: t('common.selectRequired') },
    ...brands.map((brand) => ({ value: brand.value, label: brand.label })),
  ];
  const controlOptions = [
    { value: '', label: t('catalogs.controlUnknown') },
    { value: 'controlled', label: t('catalogs.controlled') },
    { value: 'uncontrolled', label: t('catalogs.uncontrolled') },
  ];
  const reachOptions = [
    { value: '', label: t('common.selectRequired') },
    ...REACH_OPTIONS.map((option) => ({ value: option.value, label: option.label })),
  ];
  if (extraValue && catalog === 'airports' && !reachOptions.some((option) => option.value === extraValue)) {
    reachOptions.push({ value: extraValue, label: extraValue });
  }

  return (
    <FormProvider {...methods}>
      <form onSubmit={methods.handleSubmit(onSubmit)} className="space-y-4">
        {!isAircraft && <FormInput<CatalogItemInput> name="name" label={nameLabel} />}
        <FormInput<CatalogItemInput> name="code" label={codeLabel} readOnly={Boolean(item?.is_system)} />
        {editing && !item?.is_system && (
          <p className="text-xs text-muted-foreground">{t('catalogs.codeEditHint')}</p>
        )}
        {!editing && !isAircraft && <p className="text-xs text-muted-foreground">{t('catalogs.codeHint')}</p>}
        {isAircraft ? (
          <>
            <div>
              <Label className="mb-1.5 block">{t('catalogs.fields.brand')}</Label>
              {brandWrite ? (
                <Input
                  value={newBrand}
                  placeholder={t('catalogs.brandPlaceholder')}
                  onChange={(event) => setNewBrand(event.target.value)}
                />
              ) : brandPicking || !brandCode ? (
                <Select
                  value={brandCode}
                  onChange={(event) => {
                    const value = event.target.value;
                    setBrandCode(value);
                    setBrandPicking(false);
                    setModelWrite(false);
                    setNewModel('');
                    const chosen = models.find((model) => model.value === methods.getValues('extra'));
                    if (chosen && chosen.extra !== value) methods.setValue('extra', '');
                  }}
                >
                  <option value="">{t('common.selectRequired')}</option>
                  {brandOptions
                    .filter((option) => option.value)
                    .map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                </Select>
              ) : (
                <Input value={brandName} onChange={(event) => setBrandName(event.target.value)} />
              )}
              <div className="mt-1.5 flex gap-3 text-xs text-muted-foreground">
                {brandWrite ? (
                  <button
                    type="button"
                    className="underline-offset-2 hover:text-foreground hover:underline"
                    onClick={() => {
                      setBrandWrite(false);
                      setNewBrand('');
                      setModelWrite(false);
                    }}
                  >
                    {t('catalogs.pickFromList')}
                  </button>
                ) : (
                  <>
                    {brandCode && (
                      <button
                        type="button"
                        className="underline-offset-2 hover:text-foreground hover:underline"
                        onClick={() => setBrandPicking((current) => !current)}
                      >
                        {brandPicking ? t('catalogs.backToName') : t('catalogs.pickAnother')}
                      </button>
                    )}
                    <button
                      type="button"
                      className="underline-offset-2 hover:text-foreground hover:underline"
                      onClick={() => {
                        setBrandWrite(true);
                        setBrandCode('');
                        setBrandPicking(false);
                        setModelWrite(true);
                        setNewModel('');
                        methods.setValue('extra', '');
                      }}
                    >
                      {t('catalogs.createAnother')}
                    </button>
                  </>
                )}
              </div>
              {!brandWrite && Boolean(brandCode) && !brandPicking && (
                <p className="mt-1 text-xs text-muted-foreground">{t('catalogs.nameShared')}</p>
              )}
            </div>
            <div>
              <Label className="mb-1.5 block">{t('catalogs.fields.model')}</Label>
              {!brandChosen ? (
                <Select value="" disabled>
                  <option value="">{t('catalogs.brandFirst')}</option>
                </Select>
              ) : modelWrites ? (
                <Input
                  value={newModel}
                  placeholder={t('catalogs.modelPlaceholder')}
                  onChange={(event) => setNewModel(event.target.value)}
                />
              ) : modelPicking || !extraValue ? (
                <Select
                  value={extraValue ?? ''}
                  onChange={(event) => {
                    methods.setValue('extra', event.target.value);
                    setModelPicking(false);
                  }}
                >
                  <option value="">{t('common.selectRequired')}</option>
                  {modelsOfBrand.map((model) => (
                    <option key={model.value} value={model.value}>
                      {model.label}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input value={modelName} onChange={(event) => setModelName(event.target.value)} />
              )}
              {brandChosen && !brandWrite && (
                <div className="mt-1.5 flex gap-3 text-xs text-muted-foreground">
                  {extraValue && !modelWrite && (
                    <button
                      type="button"
                      className="underline-offset-2 hover:text-foreground hover:underline"
                      onClick={() => setModelPicking((current) => !current)}
                    >
                      {modelPicking ? t('catalogs.backToName') : t('catalogs.pickAnother')}
                    </button>
                  )}
                  {modelWrite && (
                    <button
                      type="button"
                      className="underline-offset-2 hover:text-foreground hover:underline"
                      onClick={() => {
                        setModelWrite(false);
                        setNewModel('');
                        if (item?.extra) methods.setValue('extra', item.extra);
                      }}
                    >
                      {t('catalogs.pickFromList')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="underline-offset-2 hover:text-foreground hover:underline"
                    onClick={() => {
                      setModelWrite(true);
                      setModelPicking(false);
                      setNewModel('');
                      methods.setValue('extra', '');
                    }}
                  >
                    {t('catalogs.createAnother')}
                  </button>
                </div>
              )}
              {brandChosen && !modelWrites && Boolean(extraValue) && !modelPicking && (
                <p className="mt-1 text-xs text-muted-foreground">{t('catalogs.nameShared')}</p>
              )}
            </div>
          </>
        ) : catalog === 'airports' || catalog === 'aircraft_models' ? (
          <>
            <FormSelect<CatalogItemInput> name="extra" label={extraLabel} options={catalog === 'airports' ? reachOptions : brandOptions} />
            {catalog === 'airports' && (
              <>
                <FormSelect<CatalogItemInput> name="control" label="catalogs.control" options={controlOptions} />
                <Controller
                  name="runway_length_m"
                  control={methods.control}
                  render={({ field, fieldState }) => (
                    <div>
                      <Label htmlFor="runway_length_m" className="mb-1.5 block">{t('catalogs.runwayLength')}</Label>
                      <Input
                        {...field}
                        id="runway_length_m"
                        type="number"
                        min={1}
                        max={30000}
                        step={1}
                        value={field.value ?? ''}
                        onChange={(event) => field.onChange(event.target.value === '' ? null : event.target.valueAsNumber)}
                      />
                      {fieldState.error && <p className="mt-1 text-xs text-destructive">{t('catalogs.runwayLengthInvalid')}</p>}
                    </div>
                  )}
                />
              </>
            )}
          </>
        ) : catalog === 'aircraft_brands' ? null : isService ? (
          <ServiceRegimeField
            options={regimeChoices}
            value={chosenRegimes}
            onChange={setChosenRegimes}
          />
        ) : isConcept ? (
          <div className="space-y-2 sm:col-span-2">
            <p className="text-xs text-muted-foreground">{t('catalogs.fixedHint')}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-sm">
                <span>{t('catalogs.fixedAmount')}</span>
                <Input
                  inputMode="decimal"
                  value={fixedAmount}
                  onChange={(event) => setFixedAmount(event.target.value)}
                />
              </label>
              <label className="space-y-1 text-sm">
                <span>{t('catalogs.fixedCurrency')}</span>
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={fixedCurrency}
                  onChange={(event) => setFixedCurrency(event.target.value)}
                >
                  <option value="USD">USD</option>
                  <option value="VES">VES</option>
                  <option value="EUR">EUR</option>
                </select>
              </label>
            </div>
          </div>
        ) : (
          <FormInput<CatalogItemInput> name="extra" label={extraLabel} />
        )}

        {isFbo && (
          <FboServicesEditor
            rows={serviceRows}
            loading={servicesPhase === 'loading'}
            failed={servicesPhase === 'error'}
            onChange={(key, name) =>
              setServiceRows((rows) => rows.map((row) => (row.key === key ? { ...row, name } : row)))
            }
            onAdd={() => {
              const key = `new-${serviceSeq.current}`;
              serviceSeq.current += 1;
              setServiceRows((rows) => [...rows, { key, name: '' }]);
            }}
            onRemove={(key) => {
              const row = serviceRows.find((itemRow) => itemRow.key === key);
              if (row?.id) setRemovedServiceIds((ids) => [...ids, row.id as string]);
              setServiceRows((rows) => rows.filter((itemRow) => itemRow.key !== key));
            }}
          />
        )}

        {isAircraft && (
          <AircraftSheetFields
            sheet={sheet}
            phase={sheetPhase}
            regimes={regimeChoices}
            statuses={withFallback(statuses, STATUS_FALLBACK)}
            pilots={pilots}
            copilots={copilots}
            onChange={patchSheet}
          />
        )}

        <div className="flex gap-3 pt-1">
          <Button type="button" variant="outline" className="flex-1" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            className="flex-1"
            disabled={methods.formState.isSubmitting || sheetPhase === 'loading' || servicesPhase === 'loading'}
          >
            {t('common.save')}
          </Button>
        </div>
      </form>
    </FormProvider>
  );
}

function ServiceRegimeField({
  options,
  value,
  onChange,
}: {
  options: { value: string; label: string }[];
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const listed = [
    ...options,
    ...value
      .filter((code) => !options.some((option) => option.value === code))
      .map((code) => ({ value: code, label: code })),
  ];
  const shown = value
    .map((code) => listed.find((option) => option.value === code)?.label ?? code)
    .join(', ');

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = (code: string) => {
    onChange(value.includes(code) ? value.filter((item) => item !== code) : [...value, code]);
  };

  return (
    <div ref={rootRef} className="relative">
      <Label className="mb-1.5 block">{t('catalogs.fields.regime')}</Label>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-input bg-secondary px-3.5 text-left text-sm focus-visible:border-ring focus-visible:bg-background focus-visible:outline-none"
        onClick={() => setOpen((current) => !current)}
      >
        <span className={shown ? 'truncate' : 'truncate text-muted-foreground'}>
          {shown || t('catalogs.regimesPlaceholder')}
        </span>
        <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
      </button>
      {open && (
        <ul role="listbox" aria-multiselectable="true" className="mt-1 w-full rounded-lg border border-border bg-card py-1">
          {listed.map((option) => {
            const checked = value.includes(option.value);
            return (
              <li key={option.value} role="option" aria-selected={checked}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-3.5 py-2 text-left text-sm hover:bg-secondary"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => toggle(option.value)}
                >
                  <input type="checkbox" readOnly checked={checked} className="h-4 w-4" />
                  {option.label}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-1 text-xs text-muted-foreground">{t('catalogs.regimesHint')}</p>
    </div>
  );
}

function CrewSelect({
  label,
  value,
  options,
  emptyHint,
  unknownHint,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  emptyHint: string;
  unknownHint: string;
  onChange: (value: string) => void;
}) {
  const known = !value || options.some((option) => option.value === value);
  return (
    <div>
      <FieldSelect label={label} value={value} options={options} onChange={onChange} />
      {!known && <p className="mt-1 text-xs text-muted-foreground">{unknownHint}</p>}
      {options.length === 0 && <p className="mt-1 text-xs text-muted-foreground">{emptyHint}</p>}
    </div>
  );
}

function FieldHelp({ text }: { text: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={t('catalogs.help.open')}
        onClick={() => setOpen((current) => !current)}
        className="flex text-muted-foreground hover:text-foreground"
      >
        <CircleHelp className="h-3.5 w-3.5" />
      </button>
      {open && (
        <p
          role="tooltip"
          className="absolute left-0 top-6 z-20 w-64 rounded-lg border border-border bg-card p-3 text-xs leading-relaxed shadow-2xl shadow-black/40"
        >
          {text}
        </p>
      )}
    </div>
  );
}

function FieldLabel({ label, help }: { label: string; help?: string }) {
  return (
    <div className="mb-1.5 flex items-center gap-1.5">
      <Label>{label}</Label>
      {help && <FieldHelp text={help} />}
    </div>
  );
}

function FieldText({
  label,
  value,
  help,
  onChange,
}: {
  label: string;
  value: string;
  help?: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <FieldLabel label={label} help={help} />
      <Input value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

function FieldNumber({
  label,
  value,
  unit,
  onChange,
}: {
  label: string;
  value: string;
  unit?: string;
  onChange: (value: string) => void;
}) {
  const numeric = leadingMeasure(value);
  const note = value.trim() && numeric !== value.trim() ? value.trim() : '';
  return (
    <div>
      <Label className="mb-1.5 block">{label}</Label>
      <div className="relative">
        <Input
          type="number"
          inputMode="numeric"
          min={0}
          step={1}
          value={numeric}
          onChange={(event) => onChange(event.target.value.replace(/[^\d]/g, ''))}
          className={unit ? 'pr-10 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none' : undefined}
        />
        {unit && (
          <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground">
            {unit}
          </span>
        )}
      </div>
      {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
    </div>
  );
}

function FieldSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const t = useT();
  const listed =
    value && !options.some((option) => option.value === value)
      ? [{ value, label: value }, ...options]
      : options;
  return (
    <div>
      <Label className="mb-1.5 block">{label}</Label>
      <Select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{t('common.optional')}</option>
        {listed.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </Select>
    </div>
  );
}

function AircraftSheetFields({
  sheet,
  phase,
  regimes,
  statuses,
  pilots,
  copilots,
  onChange,
}: {
  sheet: AircraftSheetData;
  phase: 'ready' | 'loading' | 'error';
  regimes: { value: string; label: string }[];
  statuses: { value: string; label: string }[];
  pilots: { value: string; label: string }[];
  copilots: { value: string; label: string }[];
  onChange: (patch: Partial<AircraftSheetData>) => void;
}) {
  const t = useT();
  return (
    <div className="space-y-4 border-t border-border pt-4">
      <p className="text-sm font-medium">{t('catalogs.sheetTitle')}</p>
      {phase === 'loading' && <p className="text-xs text-muted-foreground">{t('catalogs.sheetLoading')}</p>}
      {phase === 'error' && <p className="text-xs text-destructive">{t('catalogs.sheetLoadError')}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <FieldSelect
          label={t('catalogs.fields.regime')}
          value={sheet.regime}
          options={regimes}
          onChange={(regime) => onChange({ regime })}
        />
        <FieldText
          label={t('catalogs.fields.serial')}
          value={sheet.serial}
          onChange={(serial) => onChange({ serial })}
        />
        <DateTimeField
          kind="year"
          label={t('catalogs.fields.year')}
          value={sheet.year}
          onChange={(year) => onChange({ year })}
        />
        <FieldNumber
          label={t('catalogs.fields.pax')}
          value={sheet.pax}
          onChange={(pax) => onChange({ pax })}
        />
        <FieldNumber
          label={t('catalogs.fields.mtow')}
          value={sheet.mtow}
          unit="lb"
          onChange={(mtow) => onChange({ mtow })}
        />
        <FieldNumber
          label={t('catalogs.fields.cargo')}
          value={sheet.cargo}
          unit="lb"
          onChange={(cargo) => onChange({ cargo })}
        />
        <FieldText
          label={t('catalogs.fields.endurance')}
          help={t('catalogs.help.endurance')}
          value={sheet.endurance}
          onChange={(endurance) => onChange({ endurance })}
        />
        <FieldText
          label={t('catalogs.fields.nightNav')}
          value={sheet.night_nav}
          onChange={(night_nav) => onChange({ night_nav })}
        />
        <CrewSelect
          label={t('catalogs.fields.captain')}
          value={sheet.captain}
          options={pilots}
          emptyHint={t('catalogs.noPilots')}
          unknownHint={t('catalogs.crewNotUser')}
          onChange={(captain) => onChange({ captain })}
        />
        <CrewSelect
          label={t('catalogs.fields.copilot')}
          value={sheet.copilot}
          options={copilots}
          emptyHint={t('catalogs.noCopilots')}
          unknownHint={t('catalogs.crewNotUser')}
          onChange={(copilot) => onChange({ copilot })}
        />
        <FieldText
          label={t('catalogs.fields.certification')}
          help={t('catalogs.help.certification')}
          value={sheet.certification}
          onChange={(certification) => onChange({ certification })}
        />
        <FieldSelect
          label={t('catalogs.fields.aircraftStatus')}
          value={sheet.status}
          options={statuses}
          onChange={(status) => onChange({ status, expected_return: status === 'maintenance' ? sheet.expected_return : '' })}
        />
        {sheet.status === 'maintenance' && (
          <DateTimeField
            kind="date"
            label={t('catalogs.fields.expectedReturn')}
            value={sheet.expected_return}
            onChange={(expected_return) => onChange({ expected_return })}
          />
        )}
      </div>
    </div>
  );
}
