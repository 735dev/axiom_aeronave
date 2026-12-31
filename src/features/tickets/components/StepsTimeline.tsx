import { useRef, useState } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useCatalogLoad } from '@/features/catalogs/hooks/useCatalog';
import { aircraftWeightLabel, parseAircraftSheet } from '@/features/catalogs/utils/aircraftSheet';
import { Check, ChevronDown, CircleSlash, PenLine, X } from 'lucide-react';
import { Attachment, Decision, DecisionValue, FieldDef, StepDef } from '../types/ticket.types';
import { DynamicValues } from '../schemas/dynamicSchema';
import { confirmationFromRoute } from '../utils/actt';
import { Link } from 'react-router-dom';
import { getMySignature } from '@/features/auth/api/signatureApi';
import { decideStep } from '../api/ticketsApi';
import {
  blockedByEarlierRoleStep,
  blockedByEarlierStep,
  fieldsForPlanning,
  fieldsForPreflight,
  fieldsForRequirements,
  groupStepFields,
  sharesOperationalStep,
} from '../utils/stepFields';
import { inacAttachmentIssue, isTruthyGate, reportArrivalIssue, withGatesFromFlight, withoutFboOnlyFields } from '../utils/operationRules';
import { DynamicForm } from './DynamicForm';
import { StepFields } from './StepFields';
import { PassengersPanel, type ManifestRegistration, type PassengersPanelProps } from './PassengersPanel';
import { OffBaseFuelEditor, OffBaseFuelSummary } from './OffBaseFuelEditor';
import { confirmedGroundFuel, fuelReceipts, OFF_BASE_FUEL_ENTRIES, offBaseFuelEntries, validFuelEntries } from '../utils/offBaseFuel';
import { AttachmentsPanel } from './AttachmentsPanel';
import { expensePaymentIssue, expensePaymentProofLabel, expenseRequiresPayment } from '../utils/expensePayment';
import { useCan } from '@/shared/hooks/useCan';
import { Button } from '@/shared/components/ui/button';
import { Textarea } from '@/shared/components/ui/textarea';
import { Select } from '@/shared/components/ui/select';
import { Label } from '@/shared/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { useT } from '@/shared/hooks/useT';
import { useAuth } from '@/shared/hooks/useAuth';
import { notify } from '@/shared/utils/notify';
import { formatDateTime } from '@/shared/utils/formatters';
import { cn } from '@/shared/utils/cn';

function PaymentProofTitle() {
  const t = useT();
  const { control } = useFormContext<DynamicValues>();
  const method = useWatch({ control, name: 'payment_method' });
  return <p className="text-sm font-medium">{t(expensePaymentProofLabel(method))}{method ? ' *' : ''}</p>;
}

const ICONS: Record<DecisionValue, typeof Check> = {
  done: Check,
  rejected: X,
  not_applicable: CircleSlash,
};

interface Props {
  ticketId: string;
  steps: StepDef[];
  decisions: Decision[];
  fields: FieldDef[];
  payload: DynamicValues;
  canDecide: boolean;
  /** Permite registrar decisiones de pasos que corresponden a otro rol. */
  canDecideAny: boolean;
  serverErrors?: Record<string, string>;
  /** La operación se llena en el teléfono: controles más altos. */
  comfortable?: boolean;
  /** Guarda solo los datos del paso. El registro del paso lo hace esta línea de tiempo. */
  onSave: (values: DynamicValues) => Promise<boolean>;
  onDecided: () => void;
  /** El tipo dueño de estos campos. La operación no vuelve a pedir la falla del reporte. */
  typeCode?: string | null;
  /** Un solo paso abierto. El siguiente espera a que se registre el anterior. */
  sequential?: boolean;
  /** Sigue la numeración de otro tramo del mismo flujograma. */
  startIndex?: number;
  /** Pasos que se ven, pero no se registran. El valor son las claves visibles. */
  quiet?: ReadonlyMap<string, readonly string[]>;
  /** Adjuntos del ticket. El permiso INAC no se registra sin uno. */
  files?: Attachment[];
  parentArrival?: unknown;
  linkedFlight?: boolean;
  blockedSteps?: ReadonlyMap<string, string>;
  /** Manifiesto de quién viajó, en el paso de confirmación de vuelo. */
  manifest?: Omit<PassengersPanelProps, 'marksOnly' | 'registrationRef' | 'readOnly'> | null;
}

export function StepsTimeline({
  ticketId,
  steps,
  decisions,
  fields,
  payload,
  canDecide,
  canDecideAny,
  serverErrors,
  comfortable,
  onSave,
  onDecided,
  typeCode,
  sequential = false,
  startIndex = 0,
  quiet,
  files = [],
  parentArrival,
  linkedFlight,
  blockedSteps,
  manifest,
}: Props) {
  const t = useT();
  const { user } = useAuth();
  const { can } = useCan();
  const planningAircraft = typeCode === 'operation' && steps.some((step) => step.code === 'planning') && !quiet?.has('planning')
    ? String(payload.aircraft || '') : '';
  const sheets = useCatalogLoad(planningAircraft ? 'aircraft_sheets' : undefined);
  const planningSheet = parseAircraftSheet(sheets.options.find((item) => item.value === planningAircraft)?.extra);
  const [active, setActive] = useState<StepDef | null>(null);
  const [opened, setOpened] = useState<string | null>(null);
  const [decision, setDecision] = useState<DecisionValue>('done');
  const [observation, setObservation] = useState('');
  const [isSubmitting, setSubmitting] = useState(false);
  const manifestRef = useRef<ManifestRegistration>(null);
  const [signatureAvailable, setSignatureAvailable] = useState<boolean | null>(null);
  /** Detalle del paso (ruta, formulario). Cerrado por defecto; el paso en curso se abre. */
  const [detailOpen, setDetailOpen] = useState<Record<string, boolean>>({});

  const sorted = [...steps].sort((a, b) => a.sort_order - b.sort_order);
  const fieldsByStep = groupStepFields(fields, steps, typeCode);
  const canAct = (
    step: Pick<StepDef, 'role_id' | 'role_code' | 'code'> & { requires_signature?: boolean },
  ) => {
    if (!canDecide) return false;
    const isMine = !step.role_id || step.role_id === user?.role_id;
    // La firma es personal: decide_any no la abre.
    if (step.requires_signature) return isMine;
    const crewShare = sharesOperationalStep(
      user?.role_code,
      step.role_code,
      Boolean(step.requires_signature),
    );
    return isMine || crewShare || (canDecideAny && can('tickets.edit'));
  };
  const decided = new Set(decisions.map((item) => item.step_code));
  const completed = (code: string) => decisions.find((item) => item.step_code === code && item.decision === 'done');
  const findings = Array.isArray(payload.preflight_findings) ? payload.preflight_findings.map(String) : [];
  const preflight = completed('preflight');
  const groundFuel = typeCode === 'operation' ? confirmedGroundFuel(payload, decisions) : null;
  const approval = completed('preflight_clearance');
  const approvalText = `Novedades de prevuelo: ${findings.join(', ')} · ${String(payload.preflight_detail || '')} · ATA ${String(payload.preflight_ata_chapter || '')}`;
  const preflightRecorded = Boolean(preflight && preflight.observation === approvalText && payload.crew_inspection === true);
  const preflightApproved = Boolean(preflightRecorded && preflight && approval && preflight.observation === approvalText && approval.observation === approvalText && approval.decided_at >= preflight.decided_at && payload.preflight_airworthy === true);
  const refusal = decisions.find((item) => item.step_code === 'preflight_clearance' && item.decision === 'rejected');
  const preflightRefused = Boolean(preflightRecorded && preflight && refusal && refusal.decided_at >= preflight.decided_at && refusal.observation === approvalText);
  const showPreflightStatus = typeCode === 'operation' && findings.length > 0 && !completed('requirements') && steps.some((step) => ['preflight', 'preflight_clearance', 'requirements'].includes(step.code));
  const findingOptions = fields.find((field) => field.key === 'preflight_findings')?.options ?? [];
  const findingLabels = findings.map((code) => findingOptions.find((option) => option.value === code)?.label ?? code);
  const ataChapter = String(payload.preflight_ata_chapter || '');
  const ataLabel = fields.find((field) => field.key === 'preflight_ata_chapter')?.options?.find((option) => option.value === ataChapter)?.label ?? ataChapter;
  const workflowWait = (stepCode: string): string | undefined => {
    if (blockedSteps?.has(stepCode)) return blockedSteps.get(stepCode);
    if (typeCode !== 'operation') return undefined;
    if (stepCode === 'preflight' && (payload.fuel_requested === true || (payload.off_base !== true && Number(payload.planned_fuel) > 0)) && !completed('ground')) return 'tickets.preflight.waitFuel';
    if (stepCode === 'preflight_clearance' && !preflightRecorded) return 'tickets.preflight.waitReport';
    if (stepCode === 'requirements' && steps.some((s) => s.code === 'preflight') && !preflightRecorded) return 'tickets.preflight.waitInspection';
    if (stepCode === 'requirements' && findings.length && !preflightApproved) return 'tickets.preflight.waitMaintenance';
    return undefined;
  };
  const waitsEarlier = (step: (typeof sorted)[number]) =>
    Boolean(workflowWait(step.code)) || (sequential
      ? blockedByEarlierStep(step, sorted, decided)
      : blockedByEarlierRoleStep(step, sorted, decided, canAct));
  const canOpenNow = (step: (typeof sorted)[number]) =>
    canAct(step) && !decided.has(step.code) && !waitsEarlier(step);
  // El formulario abierto es el primer paso pendiente del flujo.
  // Un paso posterior con campos no se adelanta a Planificación.
  const firstPending = sorted.find((step) => canOpenNow(step));
  const openCode =
    opened ??
    (firstPending && (fieldsByStep.get(firstPending.code)?.length ?? 0) > 0
      ? firstPending.code
      : null);

  const receiptTypes: Record<string, string> = {
    dosa_payment_file: 'pago_dosa',
    fuel_slip_file: 'soporte_combustible',
    off_base_fuel_file: 'soporte_combustible_foraneo',
    payment_proof: 'pago_gasto',
    per_diem_invoice: 'factura_viaticos',
    cost_invoice: 'factura_suministros',
  };
  const selectedFbo = isTruthyGate(payload.fbo_processed) && Boolean(payload.fbo_name);
  const blockedReason = (step: StepDef, values?: DynamicValues): string | null => {
    if (typeCode === 'expense' && step.code === 'verify') {
      return expensePaymentIssue({ ...payload, ...values }, files);
    }
    if (typeCode === 'inac_permit' && inacAttachmentIssue(files?.length ?? 0)) {
      return 'tickets.inac.needAttachment';
    }
    if (typeCode === 'operation' && step.code === 'requirements') {
      const route = values ?? payload;
      const confirmation = confirmationFromRoute(route);
      if (!confirmation || route.actual_departure !== confirmation.actual_departure || route.actual_arrival !== confirmation.actual_arrival) {
        return 'tickets.route.needActualClocks';
      }
    }
    if (typeCode === 'technical_report' && step.code === 'report' && linkedFlight) {
      const recorded = values && 'actual_arrival' in values ? values.actual_arrival : payload.actual_arrival;
      const issue = reportArrivalIssue(true, recorded || parentArrival);
      if (issue) return issue;
    }
    return null;
  };

  const submit = async () => {
    if (!active || (active.requires_signature && !signatureAvailable)) return;
    const rejectingExpense = typeCode === 'expense' && decision !== 'done';
    const reason = workflowWait(active.code) || (rejectingExpense ? null : blockedReason(active));
    if (reason) {
      notify.toast.warning(t(reason));
      return;
    }
    setSubmitting(true);
    const res = await decideStep(ticketId, { step_code: active.code, decision, observation });
    setSubmitting(false);
    if (res.ok) {
      if (active.requires_signature && !res.data.decisions.some((item) => item.step_code === active.code && item.signed)) {
        setSignatureAvailable(false);
        onDecided();
        return;
      }
      notify.toast.success(t(active.requires_signature ? 'closing.signedOk' : 'tickets.decisionSaved'));
      setActive(null);
      setObservation('');
      onDecided();
      return;
    }
    notify.fromApiError(res);
  };

  const submitFields = async (step: StepDef, values: DynamicValues) => {
    const reason = workflowWait(step.code) || blockedReason(step, values);
    if (reason) {
      notify.toast.warning(t(reason));
      return;
    }
    if (typeCode === 'operation' && ['preflight', 'requirements'].includes(step.code) && values.off_base === true && fields.some((field) => field.key === OFF_BASE_FUEL_ENTRIES)) {
      const entries = offBaseFuelEntries(values[OFF_BASE_FUEL_ENTRIES], fuelReceipts(files), payload.off_base_fuel_liters);
      if (!validFuelEntries(entries)) {
        notify.toast.warning(t('tickets.offBaseFuel.required'));
        return;
      }
      values = { ...values, [OFF_BASE_FUEL_ENTRIES]: JSON.stringify(entries) };
    }
    setSubmitting(true);
    if (step.code === 'requirements' && manifest) {
      const savedManifest = await manifestRef.current?.save();
      if (!savedManifest) {
        setSubmitting(false);
        return;
      }
    }
    const saved = await onSave(values);
    if (!saved) {
      setSubmitting(false);
      return;
    }
    const previous = decisions.find((item) => item.step_code === step.code);
    const res = await decideStep(ticketId, {
      step_code: step.code,
      decision: step.code === 'preflight_clearance' ? (values.preflight_airworthy === true ? 'done' : 'rejected') : previous?.decision ?? 'done',
      observation: previous?.observation,
    });
    setSubmitting(false);
    onDecided();
    if (res.ok) {
      notify.toast.success(t('tickets.decisionSaved'));
      setOpened(null);
      return;
    }
    notify.fromApiError(res);
  };

  return (
    <>
      {showPreflightStatus && (
        <div
          role="status"
          className={cn('mb-3 space-y-2 rounded-lg border p-3 text-sm', preflightApproved
            ? 'border-success/30 bg-success/5'
            : 'border-destructive/40 bg-destructive/10')}
        >
          <p className={cn('font-medium', preflightApproved ? 'text-success' : 'text-destructive')}>
            {t(preflightApproved ? 'tickets.preflight.clearanceGranted' : preflightRefused ? 'tickets.preflight.clearanceRefused' : 'tickets.preflight.waitMaintenance')}
          </p>
          <p>{t('tickets.preflight.findingsSummary', { findings: findingLabels.join(', ') })}</p>
          {ataLabel && <p>ATA · {ataLabel}</p>}
          {Boolean(payload.preflight_detail) && <p className="whitespace-pre-wrap">{String(payload.preflight_detail)}</p>}
          {(preflightApproved || preflightRefused) && Boolean(payload.preflight_maintenance_note) && (
            <p className="whitespace-pre-wrap">{t('tickets.preflight.evaluation', { note: String(payload.preflight_maintenance_note) })}</p>
          )}
          {!preflightRecorded && <p className="text-xs text-muted-foreground">{t('tickets.preflight.findingsBlocked')}</p>}
        </div>
      )}
      <ol className="divide-y divide-border">
        {sorted.map((step, index) => {
          const taken = decisions.find((d) => d.step_code === step.code);
          const Icon = taken ? ICONS[taken.decision] : null;
          const quietKeys = quiet?.get(step.code);
          const allowed = canAct(step) && !quietKeys;
          const assigned = withoutFboOnlyFields(fieldsByStep.get(step.code) ?? [], selectedFbo);
          // Los demás pasos ya arman su formulario con las casillas del vuelo.
          const ownFields = (
            typeCode === 'operation' && ['ground', 'avsec'].includes(step.code)
              ? withGatesFromFlight(assigned, payload)
              : assigned
          ).filter(
            (field) => !quietKeys || quietKeys.length === 0 || quietKeys.includes(field.key),
          );
          const planning = step.code === 'planning';
          const requirements = step.code === 'requirements';
          const ground = step.code === 'ground';
          const limitedPlanning = planning && Boolean(quietKeys?.length);
          const stepPayload = ground && !taken && payload.off_base !== true && Number(payload.planned_fuel) > 0
            ? { ...payload, fuel_requested: true, fuel_quantity: payload.fuel_quantity || payload.planned_fuel }
            : payload;
          const selectedStepFields = planning && !limitedPlanning
            ? fieldsForPlanning(fields, ownFields)
            : requirements
              ? fieldsForRequirements(fields, ownFields).map((field) =>
                  groundFuel !== null && field.key === 'off_base'
                    ? { ...field, label: t('tickets.offBaseFuel.duringFlight'), help: t('tickets.offBaseFuel.duringFlightHint') }
                    : field,
                )
              : (typeCode === 'operation' && step.code === 'preflight'
                  ? fieldsForPreflight(ownFields, payload, decisions)
                  : ownFields
                ).filter((field) => !['fuel_slip', 'off_base_fuel_slip'].includes(field.key)).map((field) =>
                  typeCode === 'expense' && step.code === 'verify' && field.key === 'payment_method'
                    ? { ...field, required: expenseRequiresPayment(payload) || files.some((file) => file.document_type === 'pago_gasto'), help: t('tickets.payment.methodHint') }
                    : field,
                );
          const hasFuelEntries = selectedStepFields.some((field) => field.key === OFF_BASE_FUEL_ENTRIES);
          const stepFields = hasFuelEntries
            ? selectedStepFields.filter((field) => field.key !== 'off_base_fuel_liters')
            : ['preflight', 'requirements'].includes(step.code)
              ? selectedStepFields.map((field) => field.key === 'off_base_fuel_liters' ? { ...field, required: true } : field)
              : selectedStepFields;
          const receiptFields = stepFields.filter((field) => field.type === 'file' && receiptTypes[field.key] && (!hasFuelEntries || field.key !== 'off_base_fuel_file'));
          const isLater = !taken && waitsEarlier(step);
          const showingForm = openCode === step.code && stepFields.length > 0 && allowed && !isLater;
          const stepExtras = (
            <>
              {receiptFields.map((field) => {
                const matching = files.filter((file) => file.document_type === receiptTypes[field.key]);
                if (!allowed && matching.length === 0) return null;
                return (
                  <div key={field.key} className="mt-3 space-y-2 border-t border-border pt-3">
                    {field.key === 'payment_proof'
                      ? showingForm ? <PaymentProofTitle /> : <p className="text-sm font-medium">{t(expensePaymentProofLabel(payload.payment_method))}</p>
                      : <p className="text-sm font-medium">{field.label}</p>}
                    {field.key === 'payment_proof' && showingForm && <p className="text-xs text-muted-foreground">{t('tickets.payment.proofHint')}</p>}
                    <AttachmentsPanel
                      ticketId={ticketId}
                      files={matching}
                      totalFiles={files.length}
                      fieldKey={field.key}
                      scan
                      readOnly={!allowed}
                      onUploaded={onDecided}
                    />
                  </div>
                );
              })}
              {hasFuelEntries && !showingForm && payload.off_base === true && (
                <div className="mt-3"><OffBaseFuelSummary ticketId={ticketId} files={files} payload={payload} onUploaded={onDecided} /></div>
              )}
              {requirements && manifest && (
                <div className="mt-3">
                  <PassengersPanel
                    {...manifest}
                    marksOnly
                    registrationRef={manifestRef}
                    readOnly={!showingForm || isSubmitting}
                  />
                </div>
              )}
            </>
          );
          const hasDetail = (!workflowWait(step.code) || Boolean(taken)) && (
            Boolean(planning && !quietKeys) ||
            (step.code === 'ground' && !selectedFbo) ||
            (planning && !showingForm && stepFields.length > 0) ||
            Boolean(quietKeys && !planning && stepFields.length > 0) ||
            showingForm ||
            Boolean(requirements && manifest) ||
            Boolean(receiptFields.length) ||
            Boolean(stepFields.some((field) => payload[field.key] !== undefined)) ||
            Boolean(taken?.observation) ||
            Boolean(taken?.signature_url) ||
            Boolean(taken?.signed && !taken.signature_url));
          // Completo o no: el usuario abre/cierra. El paso en curso nace abierto.
          const defaultOpen = showingForm || limitedPlanning || Boolean(quietKeys && ['report', 'preflight', 'preflight_clearance'].includes(step.code));
          const detailShown = detailOpen[step.code] ?? defaultOpen;
          const toggleDetail = () => {
            if (!hasDetail) return;
            setDetailOpen((prev) => ({
              ...prev,
              [step.code]: !(prev[step.code] ?? defaultOpen),
            }));
          };

          return (
            <li key={step.id} className="py-3">
              <div className="flex items-start gap-3">
              <span
                className={cn(
                  'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-[11px]',
                  taken?.decision === 'done' && 'border-success/30 bg-success/10 text-success',
                  taken?.decision === 'rejected' &&
                    'border-destructive/40 bg-destructive/10 text-destructive',
                  taken?.decision === 'not_applicable' && 'border-border bg-muted text-muted-foreground',
                  !taken && 'border-border bg-muted text-muted-foreground',
                )}
              >
                {Icon ? <Icon className="h-3.5 w-3.5" /> : startIndex + index + 1}
              </span>

              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  className={cn(
                    'flex w-full min-w-0 items-start gap-2 text-left',
                    hasDetail ? 'cursor-pointer' : 'cursor-default',
                  )}
                  aria-expanded={hasDetail ? detailShown : undefined}
                  aria-label={
                    hasDetail
                      ? detailShown
                        ? t('tickets.stepCollapse')
                        : t('tickets.stepExpand')
                      : undefined
                  }
                  disabled={!hasDetail}
                  onClick={toggleDetail}
                >
                  <span className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      {step.name}
                      {!step.required && !['preflight', 'preflight_clearance'].includes(step.code) && !(typeCode === 'expense' && step.code === 'verify') && (
                        <span className="text-xs text-muted-foreground">({t('common.optional')})</span>
                      )}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {taken && (!step.requires_signature || taken.signed)
                        ? `${t(`tickets.decision.${taken.decision}`)} · ${taken.decided_by} · ${formatDateTime(taken.decided_at)}`
                        : (step.responsible_area ?? step.role_name ?? t('tickets.anyRole'))}
                    </p>
                  </span>
                  {hasDetail && (
                    <ChevronDown
                      className={cn(
                        'mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform',
                        detailShown && 'rotate-180',
                      )}
                    />
                  )}
                </button>
              </div>

              {isLater && !(showingForm && detailShown) && (
                <span className="max-w-[45%] shrink-0 text-right text-xs text-muted-foreground">
                  {t(workflowWait(step.code) ?? (sequential ? 'tickets.stepWaitsPrevious' : 'tickets.stepWaits'))}
                </span>
              )}
              {step.requires_signature && !allowed && canDecide && canDecideAny && (
                <span className="max-w-[45%] shrink-0 text-right text-xs text-muted-foreground">{t('tickets.signatureOwnRole')}</span>
              )}
              {allowed && !isLater && !(showingForm && detailShown) && !(step.requires_signature && taken?.signed) && (
                <Button
                  size="sm"
                  variant={taken ? 'ghost' : 'outline'}
                  className="shrink-0"
                  onClick={() => {
                    if (stepFields.length > 0) {
                      setOpened(step.code);
                      setDetailOpen((prev) => ({ ...prev, [step.code]: true }));
                      return;
                    }
                    setActive(step);
                    setDecision(step.requires_signature ? 'done' : taken?.decision ?? 'done');
                    setObservation(taken?.observation ?? '');
                    if (step.requires_signature) {
                      setSignatureAvailable(null);
                      void getMySignature().then((result) => setSignatureAvailable(result.ok && Boolean(result.data.signature_url)));
                    }
                  }}
                >
                  {step.requires_signature ? <><PenLine className="h-4 w-4" />{t('closing.sign')}</> : taken
                    ? t('common.edit')
                    : canDecideAny && step.role_id && step.role_id !== user?.role_id
                      ? t('tickets.decideAsAdmin')
                      : t('tickets.decide')}
                </Button>
              )}
              </div>
              {detailShown && (
                <div className="mt-2">
                  {taken?.signed && !taken.signature_url && (
                    <p
                      data-testid="step-signed"
                      className="mt-1.5 pl-10 text-[10px] font-medium uppercase tracking-strip text-success"
                    >
                      {t('closing.stepSigned')}
                    </p>
                  )}
                  {taken?.signature_url && (
                    <figure className="mt-1.5 inline-flex flex-col items-start gap-1 rounded-lg border border-border bg-white p-2 pl-10">
                      <img
                        src={taken.signature_url}
                        alt={`${t('users.signatureOf')} ${taken.decided_by}`}
                        className="h-10 w-auto max-w-[180px] object-contain"
                      />
                      <figcaption className="text-[10px] uppercase tracking-strip text-neutral-500">
                        {taken.decided_by}
                      </figcaption>
                    </figure>
                  )}
                  {taken?.observation && (
                    <p className="mt-1 rounded-md border border-border bg-muted px-2.5 py-1.5 text-xs pl-10">
                      {taken.observation}
                    </p>
                  )}
                  {planning && !quietKeys && planningAircraft && (
                    <dl className="mb-3 rounded-lg border border-border bg-muted/30 p-3 text-sm sm:ml-10">
                      <dt className="text-xs text-muted-foreground">{t('catalogs.fields.mtow')}</dt>
                      <dd className="mt-1 text-base font-semibold">{aircraftWeightLabel(planningSheet.mtow) || t(sheets.loaded ? 'catalogs.capacityMissing' : 'common.loading')}</dd>
                    </dl>
                  )}
                  {step.code === 'planning' && !quietKeys && (
                    <p className="mt-2 pl-10 text-xs text-muted-foreground">{t('tickets.pilotFiles.hint')}</p>
                  )}
                  {step.code === 'ground' && !selectedFbo && (
                    <div className="mt-2 space-y-1 pl-10 text-xs text-muted-foreground">
                      <p>{t('tickets.ground.costOnly')}</p>
                      <p>{t('tickets.ground.towsNoInvoice')}</p>
                    </div>
                  )}
                  {((planning && !limitedPlanning) || requirements) && !showingForm && stepFields.length > 0 && (
                    <div className="min-w-0 sm:pl-10" data-testid={planning ? "planning-route" : "actual-route"}>
                      <DynamicForm
                        fields={stepFields}
                        defaultValues={payload}
                        readOnly
                        hideSubmit
                        comfortable={comfortable}
                        excludeTicketId={ticketId}
                        fixedConditions={planning}
                        actualRoute={requirements && Boolean(taken?.decision === 'done')}
                        onSubmit={() => undefined}
                      />
                    </div>
                  )}
                  {quietKeys && (!planning || limitedPlanning) && !requirements && stepFields.length > 0 && (
                    <div className="pl-10">
                      <StepFields fields={stepFields} payload={payload} readOnly onSubmit={() => undefined} />
                    </div>
                  )}
                  {step.code === 'preflight' && groundFuel !== null && !quietKeys && (
                    <div className="mt-3 flex items-center gap-2 rounded-md border border-success/30 bg-success/5 px-3 py-2 text-sm sm:ml-10" role="status">
                      <Check className="h-4 w-4 shrink-0 text-success" />
                      <span>{t('tickets.preflight.groundFuelRecorded', { liters: groundFuel })}</span>
                    </div>
                  )}
                  {showingForm && (
                    <div className="min-w-0 sm:pl-10" data-testid={planning ? 'planning-route' : requirements ? 'actual-route' : undefined}>
                      <StepFields
                        fields={stepFields}
                        payload={stepPayload}
                        readOnly={false}
                        showPhotoHint={typeCode === 'technical_report' && stepFields.some((field) => field.key === 'photo')}
                        isSubmitting={isSubmitting}
                        serverErrors={serverErrors}
                        comfortable={comfortable}
                        bypassFieldEdit={canDecideAny}
                        excludeTicketId={ticketId}
                        fixedConditions={planning}
                        actualRoute={requirements}
                        beforeSubmit={requirements || receiptFields.length ? stepExtras : undefined}
                        offBaseFuelEditor={hasFuelEntries ? <OffBaseFuelEditor ticketId={ticketId} files={files} payload={payload} onUploaded={onDecided} /> : undefined}
                        submitLabel={
                          canDecideAny && step.role_id && step.role_id !== user?.role_id
                            ? 'tickets.decideAsAdmin'
                            : typeCode === 'expense' && step.code === 'verify' ? 'tickets.payment.verify' : 'tickets.decide'
                        }
                        onSubmit={(values) => void submitFields(step, values)}
                      />
                    </div>
                  )}
                  {!planning && !requirements && !showingForm && !quietKeys && stepFields.length > 0 && (
                    <div className="pl-10">
                      <StepFields fields={stepFields} payload={payload} readOnly onSubmit={() => undefined} />
                    </div>
                  )}
                  {!((requirements || receiptFields.length > 0) && showingForm) && <div className="min-w-0 sm:pl-10">{stepExtras}</div>}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      <Dialog open={Boolean(active)} onOpenChange={(v) => !v && setActive(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{active?.name}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-4">
            {active?.requires_signature ? (
              <div className="space-y-3 text-sm">
                <p>{t('tickets.report.signatureHelp')}</p>
                {signatureAvailable === false && <p className="text-warning">{t('closing.reasonNoSignature')} <Link to="/perfil" className="tap text-primary underline">{t('closing.goToProfile')}</Link></p>}
              </div>
            ) : (
              <>
            <div>
              <Label className="mb-1.5 block">{t('tickets.decisionLabel')}</Label>
              <Select value={decision} onChange={(e) => setDecision(e.target.value as DecisionValue)}>
                <option value="done">{t('tickets.decision.done')}</option>
                <option value="rejected">{t('tickets.decision.rejected')}</option>
                <option value="not_applicable">{t('tickets.decision.not_applicable')}</option>
              </Select>
            </div>
            <div>
              <Label className="mb-1.5 block">{t('tickets.observation')}</Label>
              <Textarea value={observation} onChange={(e) => setObservation(e.target.value)} />
            </div>
              </>
            )}
            <div className="flex gap-3">
              <Button variant="outline" className="flex-1" onClick={() => setActive(null)}>
                {t('common.cancel')}
              </Button>
              <Button className="flex-1" disabled={isSubmitting || (active?.requires_signature && signatureAvailable !== true)} onClick={() => void submit()}>
                {t(active?.requires_signature ? 'closing.sign' : 'common.save')}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
