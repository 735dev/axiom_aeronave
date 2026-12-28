import { forwardRef, Fragment, MutableRefObject, useEffect, useId, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { buildDynamicSchema, DynamicValues } from '../schemas/dynamicSchema';
import { Attachment, Extraction, FieldDef, Passenger } from '../types/ticket.types';
import { SupplierAdd } from './SupplierAdd';
import { DynamicField } from './DynamicField';
import { AttachRow } from '@/features/clients/components/PersonFields';
import { uploadAttachment } from '../api/ticketsApi';
import { AttachmentRejected, toAttachmentInput } from '../utils/prepareFile';
import { newIdempotencyKey } from '@/shared/offline/idempotency';
import { BookingWatch, useBooking } from './BookingWatch';
import { BusyWindow, describeClashes, formatBusyRange } from '../utils/occupation';
import { withoutPersonNotices } from '../utils/personNotices';
import { RouteEditor } from './RouteEditor';
import { RouteDraftProvider } from './routeDraft';
import { resolveAircraftAutofill } from '../utils/aircraftAutofill';
import {
  aircraftConditionLabel,
  emptyFor,
  conditionList,
  headcountTotal,
  isEmptyValue,
  isTruthyGate,
  isWhenFieldVisible,
  occupiesFullRow,
  parseStops,
  resolveOperationScope,
  retainUnlistedValues,
  routeOrderIssue,
  caracasDayKey,
  isPastOperationDay,
  serviceCodes,
  servicesForRegime,
} from '../utils/operationRules';
import { hiddenByPassengerMode } from '../utils/passengerMode';
import { chapterFromAtaCode, reportAtaChapter, reportAtaFields } from '../utils/reportAta';
import { acttFromMinutes, confirmationFromRoute, operatedMinutes, routeWithLegacyActualClocks } from '../utils/actt';
import { leadingMeasure, parseAircraftSheet, sheetPeople, sheetRegime, sheetStatus } from '@/features/catalogs/utils/aircraftSheet';
import { ExchangeRate, getExchangeRate } from '../api/exchangeRateApi';
import { useCatalogLoad, useCatalogOptions } from '@/features/catalogs/hooks/useCatalog';
import { Button } from '@/shared/components/ui/button';
import { useT } from '@/shared/hooks/useT';
import { useAppSelector } from '@/shared/store/hooks';
import { notify } from '@/shared/utils/notify';
import { cn } from '@/shared/utils/cn';

/** Pausado: «Fuera del aeropuerto base» y lo que solo aparece con esa marca. */
const PAUSED_OFF_BASE = new Set([
  'off_base',
  'off_base_fuel_liters',
  'off_base_fuel_slip',
  'off_base_catering',
]);

const ROUTE_OWNED = new Set([
  'date',
  'origin',
  'departure_time',
  'destination',
  'destination_date',
  'destination_time',
  'return_date',
  'return_time',
  'return_arrival_date',
  'return_arrival_time',
  'return_origin',
  'return_destination',
  'overnight_date',
  'overnight_from',
  'overnight_from_time',
  'overnight_until',
  'overnight_until_time',
  'exclusive_hold',
  'stops',
  'boarding',
  'return_airport',
  'leg_alternates',
]);

/** Condición, régimen y matrícula alimentan el editor aunque el paso no los liste. */
const ROUTE_CONTEXT = new Set(['service_condition', 'regime', 'aircraft', 'alternate']);
const ROUTE_RETAIN = new Set([...ROUTE_OWNED, ...ROUTE_CONTEXT]);

function scaleBoarding(values: Record<string, unknown>): boolean {
  const condition = values.service_condition;
  if (conditionList(condition).includes('stopover')) return true;
  return parseStops(values.stops).some((row) => row.airport.trim());
}

interface Props {
  fields: FieldDef[];
  defaultValues?: DynamicValues;
  submitLabel?: string;
  isSubmitting?: boolean;
  onSubmit: (values: DynamicValues) => void;
  onCancel?: () => void;
  children?: React.ReactNode;
  beforeSubmit?: React.ReactNode;
  offBaseFuelEditor?: React.ReactNode;
  showPhotoHint?: boolean;
  /** Sin permiso de edición sobre el tipo: todo el formulario es de consulta. */
  readOnly?: boolean;
  /** Lo que el sistema leyó del comprobante: se propone, nunca se da por bueno. */
  proposal?: Extraction;
  /** Errores por campo que devolvió el servidor al guardar (clave del campo → mensaje). */
  serverErrors?: Record<string, string>;
  /** Solo la operación: controles más altos, para leerlos en el teléfono. */
  comfortable?: boolean;
  /** Avisos de la operación (alta y Datos). No bloquean el guardado. */
  operationHints?: boolean;
  /** Bloque que se dibuja justo antes de un campo, a todo el ancho. */
  beforeKey?: string;
  before?: React.ReactNode;
  /** El permiso mayor llena el paso de otro rol, aunque el campo pida otro permiso. */
  bypassFieldEdit?: boolean;
  /** Impide enviar. El aviso se muestra junto al botón. */
  submitDisabled?: boolean;
  submitNote?: string | null;
  /** El diálogo de edición junta dos formularios y pone un solo Guardar. */
  hideSubmit?: boolean;
  /** Personas ya escritas en el alta. El manifiesto de una edición llega por `excludeTicketId`. */
  watchPeople?: readonly Passenger[];
  /** Reparte esas personas en los aeropuertos de una escala. */
  onPeopleChange?: (people: Passenger[]) => void;
  excludeTicketId?: string;
  /** Permiso de animales vivos del vuelo abierto. El alta todavía no tiene ticket. */
  animalPermit?: {
    ticketId: string;
    files: Attachment[];
    onUploaded: () => void;
  };
  /** El alta guarda aquí el permiso elegido, para enviarlo con el ticket. */
  animalFileSink?: MutableRefObject<File | null>;
  /** Permiso especial INAC del vuelo abierto. El alta todavía no tiene ticket. */
  inacPermit?: {
    ticketId: string;
    files: Attachment[];
    onUploaded: () => void;
  };
  /** El alta guarda aquí el permiso INAC elegido, para enviarlo con el ticket. */
  inacFileSink?: MutableRefObject<File | null>;
  /**
   * Planificación: ida y vuelta y pernocta quedan como las abrió gerencia.
   * Solo la escala se puede cambiar. El piloto registra los alternos en este paso.
   */
  fixedConditions?: boolean;
  /**
   * Vuelo de la tripulación: aeropuertos fijos; solo fechas y horas.
   */
  lockAirports?: boolean;
  actualRoute?: boolean;
}

export interface DynamicFormHandle {
  /** Valores limpios, o null si la validación no deja guardar. */
  collect: () => Promise<DynamicValues | null>;
}

const NO_PEOPLE: readonly Passenger[] = [];

function namedPeople(
  people: ReadonlyArray<{ full_name?: string }>,
): number {
  return people.filter((person) => (person.full_name ?? '').trim().length > 0).length;
}

/**
 * Los campos de tipo archivo no se dibujan en el formulario.
 *
 * Un `File` metido en el `payload` viaja como `{}` en el JSON: el usuario
 * adjuntaba una foto y el servidor recibía un objeto vacío, sin aviso. Los
 * soportes se cargan en el panel de comprobantes (y en el selector del diálogo
 * de alta), que sí los envían como archivo.
 */
const isFormField = (f: FieldDef) => f.type !== 'file';

export const DynamicForm = forwardRef<DynamicFormHandle, Props>(function DynamicForm({
  fields,
  defaultValues,
  submitLabel = 'common.save',
  isSubmitting,
  onSubmit,
  onCancel,
  children,
  beforeSubmit,
  offBaseFuelEditor,
  showPhotoHint,
  readOnly,
  proposal,
  serverErrors,
  comfortable,
  operationHints,
  beforeKey,
  before,
  bypassFieldEdit,
  submitDisabled,
  submitNote,
  hideSubmit,
  watchPeople,
  onPeopleChange,
  excludeTicketId,
  animalPermit,
  animalFileSink,
  inacPermit,
  inacFileSink,
  fixedConditions,
  lockAirports,
  actualRoute,
}: Props, ref) {
  const t = useT();
  const formId = useId();
  const locale = useAppSelector((state) => (state.lang.current === 'en' ? 'en' : 'es'));
  const windowsRef = useRef<BusyWindow[]>([]);
  const formFields = useMemo(
    () => reportAtaFields(withoutPersonNotices(fields), defaultValues).filter((field) => field.key !== 'inac_permit_number'),
    [fields, defaultValues],
  );
  const watchesRoute = formFields.some((field) => field.key === 'origin');
  const hasLegAlternates = formFields.some((field) => field.key === 'leg_alternates');
  const fieldsRef = useRef(formFields);
  fieldsRef.current = formFields;

  const findingReport = formFields.some((field) => field.key === 'has_finding' && field.step_code === 'report');
  const initial = useMemo(() => {
    const base: DynamicValues = {};
    const defaults = actualRoute && defaultValues ? routeWithLegacyActualClocks(defaultValues) : defaultValues;
    formFields.filter(isFormField).forEach((f) => {
      const preset = f.key === 'ata_chapter' && defaults ? reportAtaChapter(defaults, f) : defaults?.[f.key];
      if (findingReport && f.key === 'description' && (defaults?.has_finding !== true || preset === 'Pendiente del piloto' || preset === 'Sin novedad')) {
        base[f.key] = '';
        return;
      }
      if (preset !== undefined) {
        base[f.key] = preset;
        return;
      }
      base[f.key] = f.type === 'checkbox' ? false : f.type === 'checkbox_group' ? [] : '';
    });
    // La ruta del paso no trae la condición ni la matrícula como campos,
    // y el editor las necesita para escalas, vuelta y la ocupación.
    if (defaults && formFields.some((field) => field.key === 'origin')) {
      for (const key of ['service_condition', 'regime', 'aircraft', 'alternate'] as const) {
        if (base[key] === undefined && defaults[key] !== undefined) {
          base[key] = defaults[key];
        }
      }
    }
    return base;
  }, [formFields, defaultValues, actualRoute, findingReport]);

  const methods = useForm<DynamicValues>({
    resolver: async (values, context, options) => {
      const routeOpen =
        Boolean(readOnly) || conditionList(values.service_condition).length > 0;
      const active = fieldsRef.current
        .filter(isFormField)
        .map((field) =>
          isWhenFieldVisible(field.depends_on, values) &&
          (routeOpen || !ROUTE_OWNED.has(field.key))
            ? field
            : { ...field, required: false },
        );
      const result = await zodResolver(buildDynamicSchema(active))(values, context, options);
      if (Object.keys(result.errors).length > 0) return result;
      return {
        values: retainUnlistedValues(result.values, values, ROUTE_RETAIN) as DynamicValues,
        errors: {},
      };
    },
    defaultValues: initial,
  });

  // Marca y modelo siguen a la matrícula (por rol de campo, sin claves a mano),
  // pero solo cuando la persona la cambia: un expediente abierto no se reescribe.
  const aircraftField = formFields.find((f) => f.role === 'aircraft');
  const brandField = formFields.find((f) => f.role === 'aircraft_brand');
  const modelField = formFields.find((f) => f.role === 'aircraft_model');
  const regimeField = formFields.find((f) => f.catalog === 'flight_regimes');
  const captainField = formFields.find((f) => f.catalog === 'users:pilot');
  const copilotField = formFields.find((f) => f.catalog === 'users:copilot');
  const aircrafts = useCatalogOptions(aircraftField?.catalog);
  const models = useCatalogOptions(modelField?.catalog ?? (brandField ? 'aircraft_models' : undefined));
  const tailSheets = useCatalogLoad(aircraftField ? 'aircraft_sheets' : undefined);
  const pilots = useCatalogLoad(captainField ? 'users:pilot' : undefined);
  const copilots = useCatalogLoad(copilotField ? 'users:copilot' : undefined);
  const aircraftValue = useWatch({
    control: methods.control,
    name: aircraftField?.key ?? '',
    disabled: !aircraftField,
  });
  const lastAircraft = useRef(aircraftValue);
  const pendingAircraft = useRef(false);
  useEffect(() => {
    if (lastAircraft.current !== aircraftValue) {
      lastAircraft.current = aircraftValue;
      pendingAircraft.current = Boolean(aircraftValue);
    }
    if (!pendingAircraft.current) return;
    if (!aircraftValue) {
      pendingAircraft.current = false;
      for (const key of [brandField?.key, modelField?.key, captainField?.key, copilotField?.key]) {
        if (key) methods.setValue(key, '', { shouldDirty: true, shouldValidate: false });
      }
      return;
    }
    // Los catálogos pueden llegar después del clic: se reintenta cuando lleguen.
    if (aircrafts.length === 0 || ((brandField || modelField) && models.length === 0)) return;
    if (regimeField && !tailSheets.loaded) return;
    if (captainField && !pilots.loaded) return;
    if (copilotField && !copilots.loaded) return;
    pendingAircraft.current = false;
    const proposal = resolveAircraftAutofill({
      fields: formFields,
      aircraftValue,
      aircrafts,
      models,
    });
    if (proposal) {
      Object.entries(proposal).forEach(([key, value]) =>
        methods.setValue(key, value, { shouldDirty: true, shouldValidate: false }),
      );
    }
    const sheetExtra = tailSheets.options.find((sheet) => sheet.value === aircraftValue)?.extra;
    if (regimeField) {
      const regime = sheetRegime(sheetExtra);
      if (regime)
        methods.setValue(regimeField.key, regime, { shouldDirty: true, shouldValidate: false });
    }
    const people = sheetPeople(sheetExtra);
    const known = (options: { value: string }[], name: string) =>
      Boolean(name) && options.some((option) => option.value === name);
    if (captainField && known(pilots.options, people.captain)) {
      methods.setValue(captainField.key, people.captain, {
        shouldDirty: true,
        shouldValidate: false,
      });
    }
    if (copilotField && known(copilots.options, people.copilot)) {
      methods.setValue(copilotField.key, people.copilot, {
        shouldDirty: true,
        shouldValidate: false,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    aircraftValue,
    aircrafts,
    models,
    tailSheets.loaded,
    tailSheets.options,
    pilots.loaded,
    pilots.options,
    copilots.loaded,
    copilots.options,
  ]);

  const hasScope = formFields.some((field) => field.key === 'scope');
  const airports = useCatalogOptions(hasScope ? 'airports' : undefined);
  const origin = useWatch({ control: methods.control, name: 'origin', disabled: !hasScope });
  const destination = useWatch({
    control: methods.control,
    name: 'destination',
    disabled: !hasScope,
  });
  const alternate = useWatch({ control: methods.control, name: 'alternate', disabled: !hasScope });
  const stops = useWatch({ control: methods.control, name: 'stops', disabled: !hasScope });
  useEffect(() => {
    if (!hasScope || airports.length === 0) return;
    const next = resolveOperationScope({ origin, destination, alternate, stops, airports });
    if (next == null || methods.getValues('scope') === next) return;
    methods.setValue('scope', next, { shouldDirty: true, shouldValidate: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasScope, origin, destination, alternate, stops, airports]);

  const showHints = operationHints === true;
  const hintAircraft = useWatch({
    control: methods.control,
    name: 'aircraft',
    disabled: !showHints,
  });
  const hintSheets = useCatalogOptions(showHints ? 'aircraft_sheets' : undefined);
  const hintStatuses = useCatalogOptions(showHints ? 'aircraft_statuses' : undefined);
  const passengerCapacity = leadingMeasure(parseAircraftSheet(hintSheets.find((item) => item.value === hintAircraft)?.extra).pax);
  const conditionLabel = useMemo(() => {
    if (!showHints || typeof hintAircraft !== 'string' || !hintAircraft) return null;
    const sheet = hintSheets.find((item) => item.value === hintAircraft);
    return aircraftConditionLabel(sheetStatus(sheet?.extra), hintStatuses);
  }, [showHints, hintAircraft, hintSheets, hintStatuses]);

  const selectedSheetStatus = sheetStatus(hintSheets.find((item) => item.value === hintAircraft)?.extra);
  const aircraftBlocked = ['grounded', 'maintenance'].includes(selectedSheetStatus);
  const blockedNewFlight = aircraftBlocked && submitLabel === 'tickets.create';

  // La tasa oficial se propone al crear. Nunca pisa lo que la persona escribió ni lo que ya
  // trae un expediente abierto, y si la fuente no responde queda el campo para escribirla.
  const rateField = formFields.find((f) => f.role === 'exchange_rate');
  const [proposedRate, setProposedRate] = useState<ExchangeRate | null>(null);
  const [rateFailed, setRateFailed] = useState(false);
  const [rateLoading, setRateLoading] = useState(false);
  const rateEditable = Boolean(rateField) && !readOnly;
  const rateKey = rateField?.key;
  const loadRate = async (overwrite: boolean) => {
    if (!rateKey) return;
    setRateLoading(true);
    const res = await getExchangeRate();
    setRateLoading(false);
    if (!res.ok) {
      setRateFailed(true);
      return;
    }
    setRateFailed(false);
    setProposedRate(res.data);
    const current = methods.getValues(rateKey);
    const empty =
      current === '' || current === undefined || current === null || Number.isNaN(current);
    if (overwrite || empty) {
      methods.setValue(rateKey, res.data.rate, { shouldDirty: true, shouldValidate: false });
    }
  };
  useEffect(() => {
    const preset = rateKey ? defaultValues?.[rateKey] : undefined;
    const hasValue = preset !== undefined && preset !== null && preset !== '';
    if (rateEditable && !hasValue) void loadRate(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rateEditable, rateKey]);

  useEffect(() => {
    if (!serverErrors) return;
    Object.entries(serverErrors).forEach(([key, message]) => {
      if (key in methods.getValues()) methods.setError(key, { type: 'server', message });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serverErrors]);

  // Confirmadas = la persona las aceptó o las corrigió. Las de baja confianza
  // no dejan guardar hasta entonces: nada leído por máquina entra sin que
  // alguien responda por ello.
  const [confirmed, setConfirmed] = useState<Set<string>>(new Set());
  const [animalFile, setAnimalFile] = useState<File | null>(null);
  const animalFileHeld = useRef<File | null>(null);
  animalFileHeld.current = animalFile;
  const [inacFile, setInacFile] = useState<File | null>(null);
  const inacFileHeld = useRef<File | null>(null);
  inacFileHeld.current = inacFile;
  const proposed = useMemo(
    () => new Map((proposal?.fields ?? []).map((f) => [f.key, f])),
    [proposal],
  );

  useEffect(() => {
    setConfirmed(new Set());
    proposed.forEach((f) => {
      if (f.confidence === 'unlisted') return;
      const current = methods.getValues(f.key);
      // Solo se llena lo que la persona no escribió: lo suyo manda.
      if (current === '' || current === undefined) {
        methods.setValue(f.key, f.value, { shouldDirty: true, shouldValidate: false });
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposed]);

  const pendingLow = [...proposed.values()].filter(
    (f) => f.confidence === 'low' && !confirmed.has(f.key),
  );

  const accept = async (values: DynamicValues): Promise<DynamicValues | null> => {
    if (pendingLow.length > 0) {
      notify.toast.warning(t('tickets.confirmReadFields'));
      return null;
    }
    const animals = serviceCodes(values.service_type).includes('live_animals');
    const storedPermits = (animalPermit?.files ?? []).filter(
      (file) => file.document_type === 'permiso_animales',
    ).length;
    const picked = animalFileHeld.current;
    if (animals && storedPermits === 0 && !picked) {
      notify.toast.warning(t('tickets.liveAnimals.need'));
      return null;
    }
    if (animals && storedPermits === 0 && picked && animalPermit) {
      try {
        const prepared = await toAttachmentInput(picked);
        const uploaded = await uploadAttachment(
          animalPermit.ticketId,
          { ...prepared, field_key: 'animal_permit' },
          newIdempotencyKey(),
        );
        if (!uploaded.ok) {
          notify.fromApiError(uploaded);
          return null;
        }
        animalPermit.onUploaded();
      } catch (error) {
        notify.toast.error(
          error instanceof AttachmentRejected
            ? t(error.messageKey, error.vars)
            : t('attachments.failed'),
        );
        return null;
      }
    }
    const inac = isTruthyGate(values.inac_permit);
    const storedInac = (inacPermit?.files ?? []).filter(
      (file) => file.document_type === 'permiso_inac_adjunto',
    ).length;
    const pickedInac = inacFileHeld.current;
    if (inac && storedInac === 0 && !pickedInac) {
      notify.toast.warning(t('tickets.inac.needAttachment'));
      return null;
    }
    if (inac && pickedInac && inacPermit) {
      try {
        const prepared = await toAttachmentInput(pickedInac);
        const uploaded = await uploadAttachment(
          inacPermit.ticketId,
          { ...prepared, field_key: 'inac_permit_file' },
          newIdempotencyKey(),
        );
        if (!uploaded.ok) {
          notify.fromApiError(uploaded);
          return null;
        }
        inacPermit.onUploaded();
      } catch (error) {
        notify.toast.error(
          error instanceof AttachmentRejected
            ? t(error.messageKey, error.vars)
            : t('attachments.failed'),
        );
        return null;
      }
    }
    const cleaned = { ...values };
    for (const field of formFields.filter(isFormField)) {
      if (
        !isWhenFieldVisible(field.depends_on, values) ||
        hiddenByPassengerMode(field.key, values, namedPeople(watchPeople ?? NO_PEOPLE))
      ) {
        cleaned[field.key] = emptyFor(field.type);
      }
    }
    if (findingReport && cleaned.has_finding === false) {
      cleaned.description = 'Sin novedad';
      if (defaultValues?.system && fields.some((field) => field.key === 'system')) cleaned.system = '';
    }
    const chapterField = formFields.find((field) => field.key === 'ata_chapter');
    if (findingReport && cleaned.has_finding === true && chapterField) {
      const detailedChapter = chapterFromAtaCode(cleaned.ata_failure_code, chapterField);
      if (detailedChapter && cleaned.ata_chapter && cleaned.ata_chapter !== detailedChapter) {
        methods.setError('ata_failure_code', { type: 'validate', message: 'tickets.report.ataMismatch' });
        notify.toast.warning(t('tickets.report.ataMismatch'));
        return null;
      }
      if (detailedChapter && !cleaned.ata_chapter) cleaned.ata_chapter = detailedChapter;
    }
    if (!actualRoute && formFields.some((field) => field.key === 'date') && isPastOperationDay(cleaned.date, caracasDayKey(new Date()))) {
      notify.toast.warning(t('tickets.route.pastDate'));
      return null;
    }
    if (formFields.some((field) => field.key === 'origin')) {
      if (!readOnly && conditionList(cleaned.service_condition).length === 0) {
        notify.toast.warning(t('tickets.route.needsCondition'));
        return null;
      }
      const modes = conditionList(cleaned.service_condition);
      const issue = routeOrderIssue(cleaned, {
        requireReturn: modes.includes('round_trip'),
        planningNow: actualRoute ? undefined : new Date(),
      });
      if (issue) {
        notify.toast.warning(t(issue.key, { n: issue.n ?? 1 }));
        return null;
      }
      if (actualRoute) {
        const confirmation = confirmationFromRoute(cleaned);
        if (!confirmation) {
          notify.toast.warning(t('tickets.route.needActualClocks'));
          return null;
        }
        Object.assign(cleaned, confirmation);
      }
      const clash = describeClashes(windowsRef.current, cleaned)[0];
      if (clash) {
        const aircraft = clash.aircraft || t('tickets.busy.otherAircraft');
        const key = clash.kind === 'passenger' ? 'tickets.busy.passenger' : 'tickets.busy.aircraft';
        notify.toast.warning(
          t(key, { ...clash, aircraft, range: formatBusyRange(clash, locale) }),
        );
        return null;
      }
    }
    const aboard = headcountTotal(
      cleaned.passengers_adults,
      cleaned.passengers_minors,
      cleaned.passengers_seniors,
    );
    if (formFields.some((field) => field.key === 'passengers') && aboard !== null) {
      cleaned.passengers = aboard;
    }
    return cleaned;
  };

  useImperativeHandle(ref, () => ({
    collect: () =>
      new Promise((resolve) => {
        void methods.handleSubmit(
          (values) => {
            void accept(values).then(resolve);
          },
          () => resolve(null),
        )();
      }),
  }));

  const submit = methods.handleSubmit((values) => {
    void accept(values).then((cleaned) => {
      if (cleaned) onSubmit(cleaned);
    });
  });

  const watched = useWatch({ control: methods.control });
  const liveMinutes = actualRoute && !confirmationFromRoute(watched ?? {}) ? null : operatedMinutes(watched ?? {});
  const animalsOn = serviceCodes((watched ?? {}).service_type).includes('live_animals');
  const storedPermit = (animalPermit?.files ?? []).some(
    (file) => file.document_type === 'permiso_animales',
  );
  const permitMissing = animalsOn && !storedPermit && !animalFile;
  useEffect(() => {
    if (animalFileSink) animalFileSink.current = animalsOn ? animalFile : null;
    if (!animalsOn && animalFile) setAnimalFile(null);
  }, [animalFile, animalFileSink, animalsOn]);
  const inacOn = isTruthyGate((watched ?? {}).inac_permit);
  const storedInac = (inacPermit?.files ?? []).find(
    (file) => file.document_type === 'permiso_inac_adjunto',
  );
  const inacMissing = inacOn && !storedInac && !inacFile;
  useEffect(() => {
    if (inacFileSink) inacFileSink.current = inacOn ? inacFile : null;
    if (!inacOn && inacFile) setInacFile(null);
  }, [inacFile, inacFileSink, inacOn]);
  const blockedNote = [
    permitMissing ? t('tickets.liveAnimals.need') : null,
    inacMissing ? t('tickets.inac.needAttachment') : null,
  ]
    .filter((note): note is string => Boolean(note))
    .join(' ');
  const regimeNow = (watched as Record<string, unknown> | undefined)?.regime;
  useEffect(() => {
    const showsFigures = formFields.some(
      (field) => field.key === 'operated_minutes' || field.key === 'actt',
    );
    if (!showsFigures) return;
    const minutes = operatedMinutes((watched ?? {}) as Record<string, unknown>);
    const nextMinutes = minutes ?? '';
    const nextActt = minutes == null ? '' : acttFromMinutes(minutes);
    if (String(methods.getValues('operated_minutes') ?? '') !== String(nextMinutes)) {
      methods.setValue('operated_minutes', nextMinutes as never, { shouldDirty: false });
    }
    if (String(methods.getValues('actt') ?? '') !== nextActt) {
      methods.setValue('actt', nextActt as never, { shouldDirty: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watched, formFields]);
  useEffect(() => {
    const field = formFields.find((item) => item.key === 'service_type');
    if (!field) return;
    const allowed = new Set(servicesForRegime(field.options ?? [], regimeNow).map((option) => option.value));
    const current = methods.getValues('service_type');
    if (!Array.isArray(current)) return;
    const next = current.filter((item): item is string => typeof item === 'string' && allowed.has(item));
    if (next.length === current.length) return;
    methods.setValue('service_type', next, { shouldDirty: true, shouldValidate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regimeNow, formFields]);
  const routeValues = (watched ?? {}) as Record<string, unknown>;
  const showRoute =
    Boolean(readOnly) ||
    conditionList(routeValues.service_condition).length > 0 ||
    String(routeValues.origin ?? '').trim() !== '' ||
    String(routeValues.destination ?? '').trim() !== '';
  const named = namedPeople(watchPeople ?? NO_PEOPLE);
  useEffect(() => {
    const current = (watched ?? {}) as Record<string, unknown>;
    for (const field of formFields.filter(isFormField)) {
      if (
        isWhenFieldVisible(field.depends_on, current) &&
        !hiddenByPassengerMode(field.key, current, named)
      ) {
        continue;
      }
      if (isEmptyValue(methods.getValues(field.key), field.type)) continue;
      methods.setValue(field.key, emptyFor(field.type) as never, {
        shouldDirty: true,
        shouldValidate: true,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watched, formFields, named]);

  const sorted = useMemo(
    () =>
      formFields
        .filter(isFormField)
        .filter(
          (field) =>
            field.key !== 'scope' && field.key !== 'passengers' && field.key !== 'control_number',
        )
        .filter((field) => !PAUSED_OFF_BASE.has(field.key) || ['requirements', 'preflight'].includes(field.step_code ?? ''))
        .filter(
          (field) =>
            field.key !== 'boarding' || scaleBoarding((watched ?? {}) as Record<string, unknown>),
        )
        .filter(
          (field) =>
            !hiddenByPassengerMode(field.key, (watched ?? {}) as Record<string, unknown>, named),
        )
        .filter((field) =>
          isWhenFieldVisible(field.depends_on, (watched ?? {}) as Record<string, unknown>),
        )
        .map((field) =>
          field.key === 'service_type'
            ? {
                ...field,
                options: servicesForRegime(field.options ?? [], regimeNow),
              }
            : field,
        )
        .sort((a, b) => a.sort_order - b.sort_order),
    [formFields, watched, named, regimeNow],
  );

  const saveActions = !readOnly && !hideSubmit ? (
    <SaveActions
      formId={formId}
      submitLabel={submitLabel}
      isSubmitting={isSubmitting}
      submitDisabled={submitDisabled || permitMissing || inacMissing || blockedNewFlight}
      submitNote={blockedNote || submitNote}
      onCancel={onCancel}
      blockWhenBusy={watchesRoute}
    />
  ) : null;

  return (
    <FormProvider {...methods}>
      <BookingWatch
        enabled={watchesRoute}
        aircraftKey={aircraftField?.key ?? 'aircraft'}
        people={watchPeople ?? NO_PEOPLE}
        excludeId={excludeTicketId}
        windowsRef={windowsRef}
      >
        <RouteDraftProvider>
        <form id={formId} onSubmit={submit} className={cn('min-w-0 space-y-4', comfortable && 'text-base')}>
          {children}
          <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
            {sorted.map((field) => {
              const lead =
                before && field.key === beforeKey ? (
                  <div key={`${field.id}-before`} className="sm:col-span-2">
                    {before}
                  </div>
                ) : null;
              if (field.key === 'off_base_fuel_entries') {
                return offBaseFuelEditor ? <div key={field.id} className="min-w-0 sm:col-span-2">{offBaseFuelEditor}</div> : null;
              }
              if (field.key === 'origin') {
                return (
                  <Fragment key={field.id}>
                    {lead}
                    {showRoute ? (
                      <div className="min-w-0 sm:col-span-2">
                        <RouteEditor
                          readOnly={readOnly}
                          comfortable={comfortable}
                          people={watchPeople ?? NO_PEOPLE}
                          onPeopleChange={onPeopleChange}
                          hideAlternates={(!fixedConditions && !actualRoute) || lockAirports || !hasLegAlternates}
                          lockOvernight={fixedConditions || lockAirports}
                          lockAirports={lockAirports}
                          actualRoute={actualRoute}
                        />
                      </div>
                    ) : (
                      <p
                        className="text-sm text-muted-foreground sm:col-span-2"
                        role="status"
                        data-testid="route-needs-condition"
                      >
                        {t('tickets.route.needsCondition')}
                      </p>
                    )}
                  </Fragment>
                );
              }
              if (ROUTE_OWNED.has(field.key)) return null;
              if (watchesRoute && field.key === 'alternate' && (!fixedConditions || hasLegAlternates)) return null;
              const read = proposed.get(field.key);
              const low = read?.confidence === 'low' && !confirmed.has(field.key);
              return (
                <div
                  key={field.id}
                  className={cn(
                    occupiesFullRow(field, formFields) ? 'sm:col-span-2' : 'sm:col-span-1',
                    low && 'rounded-md ring-2 ring-warning/60 ring-offset-2',
                  )}
                >
                  <DynamicField
                    field={{ ...field, width: 'full' }}
                    ataChapters={field.key === 'ata_failure_code' ? formFields.find((item) => item.key === 'ata_chapter')?.options : undefined}
                    locked={readOnly}
                    comfortable={comfortable}
                    bypassFieldEdit={bypassFieldEdit || ((fixedConditions || actualRoute) && field.key === 'service_condition')}
                    lockedValues={
                      (fixedConditions || actualRoute) && field.key === 'service_condition'
                        ? new Set(
                            (field.options ?? [])
                              .map((option) => option.value)
                              .filter((value) => value !== 'stopover'),
                          )
                        : undefined
                    }
                    belowChoices={
                      field.key === 'service_type' &&
                      serviceCodes((watched ?? {}).service_type).includes('live_animals') ? (
                        <div className="mt-2" data-testid="live-animals-permit">
                          <AttachRow
                            label={t('tickets.liveAnimals.file')}
                            name={
                              animalFile?.name ??
                              animalPermit?.files.find(
                                (file) => file.document_type === 'permiso_animales',
                              )?.name
                            }
                            required
                            disabled={readOnly}
                            onFile={(file) => {
                              animalFileHeld.current = file;
                              if (animalFileSink) animalFileSink.current = file;
                              setAnimalFile(file);
                            }}
                          />
                        </div>
                      ) : field.key === 'inac_permit' && inacOn ? (
                        <div className="mt-2" data-testid="inac-permit-file">
                          <AttachRow
                            label={t('tickets.inac.file')}
                            name={inacFile?.name ?? storedInac?.name}
                            required
                            disabled={readOnly}
                            onFile={(file) => {
                              inacFileHeld.current = file;
                              if (inacFileSink) inacFileSink.current = file;
                              setInacFile(file);
                            }}
                          />
                        </div>
                      ) : undefined
                    }
                  />
                  {field.key === 'aircraft' && passengerCapacity && <p className="mt-1 text-sm text-muted-foreground">{t('tickets.aircraftCapacity', { count: passengerCapacity })}</p>}
                  {rateEditable && field.key === rateKey && (
                    <p
                      className="mt-1 flex items-center gap-2 text-xs text-muted-foreground"
                      data-testid="rate-note"
                    >
                      <span>
                        {rateLoading
                          ? t('tickets.rate.loading')
                          : rateFailed
                            ? t('tickets.rate.failed')
                            : proposedRate
                              ? t('tickets.rate.proposed', {
                                  date: proposedRate.effective_date ?? '—',
                                })
                              : ''}
                      </span>
                      <button
                        type="button"
                        className="font-medium text-primary underline"
                        disabled={rateLoading}
                        onClick={() => void loadRate(true)}
                      >
                        {t('tickets.rate.refresh')}
                      </button>
                    </p>
                  )}
                  {read && !(read.confidence === 'unlisted' && (watched ?? {})[field.key]) && (
                    <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                      <span data-testid={`read-${field.key}`}>
                        {read.confidence === 'unlisted'
                          ? t('tickets.readUnlisted', { name: String(read.value) })
                          : low
                            ? t('tickets.readLow')
                            : t('tickets.readHigh')}
                      </span>
                      {low && (
                        <button
                          type="button"
                          className="font-medium text-primary underline"
                          onClick={() => setConfirmed((c) => new Set(c).add(field.key))}
                        >
                          {t('tickets.readConfirm')}
                        </button>
                      )}
                    </p>
                  )}
                  {field.catalog === 'suppliers' && !readOnly && !field.read_only && (
                    <SupplierAdd
                      key={read ? String(read.value) : 'manual'}
                      proposed={read?.confidence === 'unlisted' ? String(read.value) : undefined}
                      onAdded={(code) =>
                        methods.setValue(field.key, code, {
                          shouldDirty: true,
                          shouldValidate: true,
                        })
                      }
                    />
                  )}
                </div>
              );
            })}
          </div>
          {(formFields.some((field) => field.key === 'actual_arrival' || field.key === 'actual_departure') ||
            formFields.some((field) => field.key === 'departure_time' || field.key === 'destination_time' || field.key === 'return_arrival_time') ||
            formFields.some((field) => field.key === 'operated_minutes' || field.key === 'actt')) && (
              liveMinutes != null ? (
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-secondary/30 p-3" data-testid="actt-live" role="status">
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">{t('tickets.actt.minutes')}</p>
                    <p className="data mt-1 text-lg font-semibold">{liveMinutes}</p>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">{t('tickets.actt.value')}</p>
                    <p className="data mt-1 text-lg font-semibold">{acttFromMinutes(liveMinutes)}</p>
                  </div>
                </div>
              ) : actualRoute || parseStops(watched?.stops).length > 0 ? (
                <p className="text-sm text-muted-foreground" data-testid="actt-pending" role="status">{t(actualRoute ? 'tickets.route.needActualClocks' : 'tickets.actt.incompleteStops')}</p>
              ) : null
            )}
          {showPhotoHint && (!findingReport || watched?.has_finding === true) && (
            <p className="text-xs text-muted-foreground">{t('tickets.stepPhoto')}</p>
          )}
          {conditionLabel && (
            <p
              className={cn("rounded-md border px-3 py-2 text-sm", aircraftBlocked ? "border-destructive/40 bg-destructive/10 text-destructive" : "border-warning/40 bg-warning/10")}
              role="status"
            >
              {t(aircraftBlocked ? 'tickets.aircraftConditionBlocked' : 'tickets.aircraftCondition', { label: conditionLabel })}
            </p>
          )}
          {!beforeSubmit && saveActions}
        </form>
        {beforeSubmit && <div className="mt-4 space-y-4">{beforeSubmit}{saveActions}</div>}
        </RouteDraftProvider>
      </BookingWatch>
    </FormProvider>
  );
});

function SaveActions({
  formId,
  submitLabel,
  isSubmitting,
  submitDisabled,
  submitNote,
  onCancel,
  blockWhenBusy,
}: {
  formId: string;
  submitLabel: string;
  isSubmitting?: boolean;
  submitDisabled?: boolean;
  submitNote?: string | null;
  onCancel?: () => void;
  blockWhenBusy: boolean;
}) {
  const t = useT();
  const { windows } = useBooking();
  const values = useWatch();
  const clash = blockWhenBusy
    ? describeClashes(windows, (values ?? {}) as Record<string, unknown>)[0]
    : undefined;
  return (
    <div className="space-y-3 pt-1">
      {submitNote && (
        <p className="text-sm text-warning" role="status">
          {submitNote}
        </p>
      )}
      <div className="flex gap-3">
        {onCancel && (
          <Button type="button" variant="outline" className="flex-1" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        )}
        <Button
          type="submit"
          form={formId}
          className="flex-1"
          disabled={isSubmitting || submitDisabled || Boolean(clash)}
        >
          {t(submitLabel)}
        </Button>
      </div>
    </div>
  );
}
