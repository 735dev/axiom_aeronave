import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CalendarX, Lock, Plane, Plus, ScrollText, Send, TriangleAlert } from 'lucide-react';
import { useTicketDetail, useTicketTypes } from '../hooks/useTickets';
import { authorizeTicket, savePassengers, updateTicket, uploadDraftPersonFiles } from '../api/ticketsApi';

import { DynamicForm } from '../components/DynamicForm';
import { StepsTimeline } from '../components/StepsTimeline';
import { TicketsList } from '../components/TicketsList';
import { NewTicketDialog } from '../components/NewTicketDialog';
import { TicketEditDialog } from '../components/TicketEditDialog';
import { AttachmentsPanel } from '../components/AttachmentsPanel';
import { OpenAttachment } from '../components/OpenAttachment';
import { scansReceipts } from '../utils/prepareFile';
import { PassengersPanel } from '../components/PassengersPanel';
import { ClientSelect } from '../components/ClientSelect';
import { ReassignDialog } from '../components/ReassignDialog';
import { InvoicePanel } from '@/features/invoices/components/InvoicePanel';
import { ReminderButton } from '@/features/calendar/components/ReminderButton';
import { RouteSummary } from '../components/RouteSummary';
import { ActtSummary } from '../components/ActtSummary';
import { shownStatus } from '../utils/shownStatus';
import { acttFromMinutes, operatedMinutes } from '../utils/actt';
import { OperationGlance } from '../components/OperationGlance';
import { OperationReceiptPanel } from '../components/OperationReceiptPanel';
import { ForecastPanel } from '../components/ForecastPanel';
import { ClosingPanel } from '../components/ClosingPanel';
import { AuditTimeline } from '@/features/audit/components/AuditTimeline';
import { useExpenseForecast } from '../hooks/useExpenseForecast';
import { useTicketHistory } from '../hooks/useTicketHistory';
import { DynamicValues } from '../schemas/dynamicSchema';
import { FieldDef, Passenger } from '../types/ticket.types';
import {
  alreadyKnown,
  flowStepsForViewer,
  heldByParent,
  PLANNING_ROUTE_KEYS,
  crewReportFields,
  stepOwnedKeys,
  crewOwnsField,
} from '../utils/stepFields';
import {
  caracasDayKey,
  carriesPeople,
  fboServicesBesideName,
  isPastOperationDay,
  liveAnimalsPermitIssue,
  omitSystemFields,
} from '../utils/operationRules';
import { ageReference, landingChoices, normalizePassengerRoute } from '../utils/passengerMode';
import { legLabel, withLegOptions } from '../utils/routeLegs';
import { expenseGaps } from '../utils/pendingExpenses';
import { Disclosure } from '@/shared/components/ui/disclosure';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Textarea } from '@/shared/components/ui/textarea';
import { BackLink } from '@/shared/components/navigation/BackLink';
import { useCan } from '@/shared/hooks/useCan';
import { useCatalogLoad, useCatalogOptions } from '@/features/catalogs/hooks/useCatalog';
import { leadingMeasure, parseAircraftSheet } from '@/features/catalogs/utils/aircraftSheet';
import { useAuth } from '@/shared/hooks/useAuth';
import { useTypeAccess } from '@/shared/auth/typeAccess';
import { PERMISSIONS } from '@/shared/auth/permissions';
import { useT } from '@/shared/hooks/useT';
import { notify } from '@/shared/utils/notify';
import { formatDate, formatDateTime } from '@/shared/utils/formatters';
import { cn } from '@/shared/utils/cn';

function tripDatesOf(payload: Record<string, unknown>): Array<string | null> {
  return ['date', 'destination_date', 'overnight_date', 'return_date'].map((key) =>
    typeof payload[key] === 'string' ? payload[key] : null,
  );
}

function hasDeparted(payload: Record<string, unknown>): boolean {
  return ['actual_departure', 'actual_arrival'].some(
    (key) => typeof payload[key] === 'string' && String(payload[key]).trim() !== '',
  );
}

export function TicketDetailPage() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { can } = useCan();
  const sheets = useCatalogOptions('aircraft_sheets');
  const fboOptions = useCatalogOptions('fbos');
  const fboServices = useCatalogOptions('fbo_services');
  const { canForType } = useTypeAccess();
  const seesAll = user?.sees_full_ticket !== false;
  const canActForOthers = can(PERMISSIONS.ticketsDecideAny);
  const { ticket, children, loadFailed, reload: reloadTicket } = useTicketDetail(id);
  const { options: expenseConcepts } = useCatalogLoad(ticket?.type_code === 'expense' || ticket?.type_is_root ? 'expense_concepts' : undefined);
  const { options: suppliers } = useCatalogLoad(ticket?.type_code === 'expense' ? 'suppliers' : undefined);
  const { ticket: parentOperation, children: parentChildren, reload: reloadParent } = useTicketDetail(ticket?.parent_id);
  const { events: auditEvents, reload: reloadAudit } = useTicketHistory(id);
  const [revision, setRevision] = useState(0);

  const seesForecast =
    ticket?.type_code === 'operation' &&
    (user?.role_code === 'ground' ||
      // Piloto y copiloto solo ven los gastos que ellos registran, no los de la empresa.
      (canForType('view', 'expense') && (seesAll || !['pilot', 'copilot'].includes(user?.role_code ?? ''))));
  const forecast = useExpenseForecast(seesForecast ? ticket?.id : undefined, revision);

  /** Toda escritura refresca el ticket, el resumen y la bitácora. */
  const reload = useCallback(() => {
    void reloadTicket();
    reloadAudit();
    setRevision((value) => value + 1);
  }, [reloadTicket, reloadAudit]);
  const { types } = useTicketTypes();
  const [comment, setComment] = useState('');
  const [isSubmitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string> | undefined>();
  const [creatingChild, setCreatingChild] = useState(false);
  const [expenseConcept, setExpenseConcept] = useState<string | null>(null);
  const [operationOpen, setOperationOpen] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);

  useEffect(() => {
    setOperationOpen(false);
    setDetailOpen(false);
  }, [id]);

  if (!ticket || ticket.id !== id) {
    if (loadFailed) return (
      <section className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
        <BackLink fallback="/tickets" />
        <Card className="space-y-3 p-4" role="alert">
          <p>{t('tickets.admin.loadError')}</p>
          <Button variant="outline" onClick={() => void reloadTicket()}>{t('closing.retry')}</Button>
        </Card>
      </section>
    );
    return <p className="p-6 text-center text-sm text-muted-foreground">{t('common.loading')}</p>;
  }

  const type = types.find((x) => x.code === ticket.type_code);
  const stepViewer = {
    role_id: user?.role_id,
    role_code: user?.role_code,
    location: user?.location,
  };
  const showFlow = seesAll || canActForOthers;
  // El superusuario (y quien puede actuar por otro rol) ve cada acción.
  // Cualquier otro cargo solo ve la suya, aunque coordine el ticket completo.
  const flowViewer = {
    ...stepViewer,
    sees_full_ticket: false,
    canActForOthers,
  };
  const ticketFlow = type
    ? flowStepsForViewer(type.steps, flowViewer, ticket.payload, ticket.decisions)
    : { steps: [], quiet: new Map<string, readonly string[]>() };
  const towReference = forecast?.tow_reference;
  const formFields = withLegOptions(
    fboServicesBesideName(type?.fields ?? []),
    parentOperation?.payload,
    ticket.payload.leg,
  ).map((field) =>
    field.key === 'tow_unit_price' && towReference
      ? { ...field, help: t('tickets.forecast.lastTow', { amount: towReference.amount_base.toLocaleString('es-VE', { minimumFractionDigits: 2 }) }) }
      : field,
  );
  const owned = type ? stepOwnedKeys(formFields, type.steps, type.code) : new Set<string>();
  // Un estado con condiciones llega solo. Si ninguno las tiene, se elige a mano.
  const statusFollowsSteps = Boolean(type?.statuses.some((status) => status.advance_rules?.length));
  const looseFields = formFields.filter(
    (field) => !owned.has(field.key) && !alreadyKnown(field, type?.code),
  );
  const canInstruct = can('operations.instruction');
  const canRequest = can(PERMISSIONS.operationsRequest);
  const canManageTicket =
    ['superuser', 'executive', 'admin'].includes(user?.role_code ?? '') ||
    (ticket.type_code === 'hangar_incident' && user?.role_code === 'maintenance');
  const canCorrect = canManageTicket &&
    (can(PERMISSIONS.ticketsCorrect) || can(`${PERMISSIONS.ticketsCorrect}.${ticket.type_code}`));
  const seesPeople = can(PERMISSIONS.passengersView);
  const isCrew = user?.role_code === 'pilot' || user?.role_code === 'copilot';
  const groundViewer = !canActForOthers && user?.role_code === 'ground';
  const maintenanceViewer = !canActForOthers && user?.role_code === 'maintenance';
  const avsecViewer = !canActForOthers && user?.role_code === 'avsec';
  // La novedad en hangar no es de un vuelo: quien la atiende ve y corrige todos sus datos.
  const limitedFlightView =
    ticket.type_code !== 'hangar_incident' && (groundViewer || maintenanceViewer || avsecViewer);
  const adminViewer = user?.role_code === 'admin';
  const adminExpense = adminViewer && ticket.type_code === 'expense';
  const adminFlight = adminViewer && ticket.type_code === 'operation';
  const expenseName = ticket.type_code === 'expense' ? expenseConcepts.find((concept) => concept.value === ticket.payload.concept)?.label : undefined;
  const supplierName = suppliers.find((supplier) => supplier.value === ticket.payload.supplier)?.label;
  const expenseDate = ticket.accounting_date || (typeof ticket.payload.expense_date === 'string' ? ticket.payload.expense_date : undefined);
  const pendingReceipt = adminExpense && !ticket.status_is_final && ticket.files.find((file) => file.extraction?.status === 'extracted');
  const reportsOf = (operationId: string) => (operationId === ticket.id ? children : parentChildren)
    .filter((child) => child.type_code === 'technical_report');
  const flightDeparted = (operation: typeof ticket) => hasDeparted(operation.payload) ||
    operation.decisions.some((decision) => decision.step_code === 'requirements' && decision.decision === 'done') ||
    reportsOf(operation.id).some((report) => hasDeparted(report.payload));
  const displayRoute = (operation: typeof ticket) => {
    const report = reportsOf(operation.id).find((child) => child.payload.actual_arrival);
    return {
      ...operation.payload,
      actual_departure: operation.payload.actual_departure || report?.payload.actual_departure,
      actual_arrival: operation.payload.actual_arrival || report?.payload.actual_arrival,
      arrival_next_day: operation.payload.arrival_next_day || report?.payload.arrival_next_day,
    };
  };
  const childTypes = types.filter((x) => type?.child_type_codes.includes(x.code) && canForType('view', x.code) && canForType('create', x.code));
  const associatedChildren = children.filter((child) => maintenanceViewer ? child.type_code === 'technical_report' : limitedFlightView || child.type_code !== 'expense');
  const associatedTypes = childTypes.filter((child) => limitedFlightView || child.code !== 'expense');
  const parentType = parentOperation
    ? types.find((item) => item.code === parentOperation.type_code)
    : undefined;
  const operationFields = fboServicesBesideName(parentType?.fields ?? []);
  const parentKeys = new Set(operationFields.map((field) => field.key));
  const activePostflightReport = ticket.type_code === 'operation' && maintenanceViewer
    ? children.find((child) => child.type_code === 'technical_report' && child.payload.has_finding === true)
    : undefined;
  const postflightType = activePostflightReport ? types.find((item) => item.code === 'technical_report') : undefined;
  const postflightFlow = activePostflightReport && postflightType
    ? flowStepsForViewer(postflightType.steps, flowViewer, activePostflightReport.payload)
    : undefined;
  // Lo que se reporta vive en los pasos del reporte. La salida real ya está en el vuelo.
  const timelineFields = (ticket.type_code === 'technical_report' ? crewReportFields(formFields) : formFields).filter(
    (field) =>
      !heldByParent(field, parentOperation ? parentKeys : undefined, parentOperation?.payload),
  );
  const routeOnThisPlanning = ticketFlow.steps.some((step) => step.code === 'planning');
  const planningRoute = new Set<string>([...PLANNING_ROUTE_KEYS, 'service_condition']);
  const shownLoose = looseFields.filter(
    (field) =>
      !(routeOnThisPlanning && planningRoute.has(field.key)) &&
      field.type !== 'file' &&
      ((canCorrect && !ticket.status_is_final) ||
        seesAll ||
        canInstruct ||
        !field.edit_permission ||
        can(field.edit_permission)) &&
      !heldByParent(field, parentOperation ? parentKeys : undefined, parentOperation?.payload),
  );
  const operationFlow = parentType
    ? flowStepsForViewer(parentType.steps, flowViewer, parentOperation?.payload, parentOperation?.decisions)
    : { steps: [], quiet: new Map<string, readonly string[]>() };
  const operationSteps = operationFlow.steps;
  const operationWorkSteps = operationSteps.filter((step) => !step.requires_signature);
  const operationSigningSteps = operationSteps.filter((step) => step.requires_signature);
  const shownSteps = ticket.type_code === 'operation' ? ticketFlow.steps.filter((step) => !step.requires_signature) : ticketFlow.steps;
  const parentFlightConfirmed = parentOperation?.decisions.some((decision) => decision.step_code === 'requirements' && decision.decision === 'done') ?? false;
  const crewReportRecorded = ticket.status_is_final || ticket.decisions.some((decision) => decision.step_code === 'report' && decision.decision === 'done');
  const parentOpen = Boolean(
    parentOperation && !parentOperation.status_is_final && parentOperation.status_code !== 'expired',
  );
  const canRunOperation =
    parentOpen &&
    (canActForOthers || canForType('edit', parentOperation?.type_code ?? 'operation'));
  const canRegisterFlightExpense = Boolean(
    ticket.type_code === 'technical_report' && parentOpen && parentType?.child_type_codes.includes('expense') &&
    canForType('view', 'expense') && canForType('create', 'expense') && !limitedFlightView,
  );
  // El reporte cuelga del vuelo. El flujograma conserva Planificación, Apoyo en tierra
  // y el resto de pasos de la operación, y detrás van los pasos del reporte.
  const flightOnReport =
    ticket.type_code === 'technical_report' &&
    Boolean(parentOperation?.type_is_root && operationSteps.length > 0);
  // Un expediente en estado final es inmutable: el servidor responde 409 a
  // cualquier cambio, así que la pantalla deja de ofrecerlo.
  // Una operación expirada solo la reprograma o anula Gerencia; nadie registra pasos en ella.
  const isExpired = ticket.type_code === 'operation' && ticket.status_code === 'expired';
  // Gerencia General cierra la operación; nadie más ve ese estado como opción.
  const canSeal = can(PERMISSIONS.operationsSeal);
  const canReschedule = can(PERMISSIONS.operationsReschedule);
  const isLocked = ticket.status_is_final || (isExpired && !canReschedule);
  const mayCorrect = canCorrect && !isLocked;
  const canEdit = canForType('edit', ticket.type_code) && !isLocked;
  // Piloto y copiloto solo llenan sus pasos; un gasto que abrieron lo corrigen hasta que se verifique.
  const ownOpenExpense =
    ticket.type_code === 'expense' && !isLocked && Boolean(user?.id) && ticket.created_by_id === user?.id;
  const crewOwnDuties = isCrew && !canCorrect;
  const looseEditable = looseFields.some(
    (field) =>
      field.read_only !== true &&
      field.key !== 'scope' &&
      (!field.edit_permission || can(field.edit_permission)),
  );
  // La instrucción, los comprobantes y los pasajeros son de quien arma la operación.
  // Gerencia General corrige el requerimiento (ruta, personas, catering) sin eso.
  // La tripulación solo ajusta la ruta volada, y lo hace dentro de sus pasos.
  const crewStepsOnly = crewOwnDuties && !ownOpenExpense;
  const adminDutiesOnly = user?.role_code === 'admin' && ['operation', 'technical_report', 'inac_permit'].includes(ticket.type_code);
  const canEditShared = canManageTicket && canEdit && !crewStepsOnly && !adminDutiesOnly && (canInstruct || looseEditable);
  const canReviseRequest =
    canManageTicket && !isLocked && !adminDutiesOnly && ticket.type_code === 'operation' && ((canEdit && !crewStepsOnly) || canRequest);
  const canEditRequestForm = canEditShared || canReviseRequest || mayCorrect;
  // Anyone who can open the ticket may attach files and comment until it is closed.
  const canShare = !ticket.status_is_final;
  const canChangeStatus =
    canManageTicket && !isLocked &&
    (ticket.type_code !== 'expense' || can(PERMISSIONS.reconciliationClose) || (canActForOthers && canEdit)) &&
    (mayCorrect ||
      can(PERMISSIONS.ticketsStatus) ||
      can(`${PERMISSIONS.ticketsStatus}.${ticket.type_code}`));
  // Cada campo nombra el permiso que lo abre. Sin ese permiso no entra al formulario.
  const fieldWritable = (field: FieldDef, typeCode: string, locked: boolean) => {
    if (locked || field.read_only === true || field.type === 'file' || field.key === 'scope') {
      return false;
    }
    if (canCorrect) return true;
    const adminOwnDuties = user?.role_code === 'admin' && ['operation', 'technical_report', 'inac_permit'].includes(typeCode);
    if (adminOwnDuties || (crewOwnDuties && !(ownOpenExpense && typeCode === 'expense'))) {
      const steps = types.find((item) => item.code === typeCode)?.steps ?? [];
      return canForType('edit', typeCode) && crewOwnsField(field, steps, user ?? {}, can);
    }
    if (field.edit_permission) {
      return can(field.edit_permission) || (canActForOthers && Boolean(field.step_code?.trim()));
    }
    return canForType('edit', typeCode);
  };
  // El reporte no tiene datos sueltos: cada campo es de un paso. Sin incluirlos,
  // el botón Editar no sale en TK-0022 ni en ningún reporte.
  const editableTimeline = timelineFields.filter(
    (field) => field.read_only !== true && field.type !== 'file' && field.key !== 'scope',
  );
  const flight =
    ticket.type_code === 'operation'
      ? ticket
      : parentOperation?.type_is_root
        ? parentOperation
        : null;
  const flightPayload = flight?.payload ?? {};
  const registration = String(flightPayload.aircraft || '');
  const aircraftCapacity = leadingMeasure(parseAircraftSheet(sheets.find((item) => item.value === registration)?.extra).pax);
  const flightType = flight ? types.find((item) => item.code === flight.type_code) : undefined;
  const flightLocked = !flight || flight.status_is_final;
  const flightFields = fboServicesBesideName(flightType?.fields ?? []).filter(
    (field) =>
      field.type !== 'file' &&
      !field.step_code &&
      !alreadyKnown(field, flight?.type_code) &&
      fieldWritable(field, flight?.type_code ?? 'operation', flightLocked),
  );
  const canEditFlight = Boolean(flight && !flight.status_is_final && flightFields.length > 0);
  const reportEditorFields =
    ticket.type_code === 'operation'
      ? []
      : editableTimeline.filter((field) => fieldWritable(field, ticket.type_code, isLocked));
  const canEditReport = reportEditorFields.length > 0;
  const canEditTicket = canManageTicket && (canEditFlight || canEditReport);
  const showPeople = Boolean(
    flight && !flight.status_is_final && !flightDeparted(flight) &&
      (user?.role_code !== 'executive' || flight.payload.regime === 'rav_91') &&
      (canCorrect || can(PERMISSIONS.operationsRequest)),
  );

  const savePayload = async (
    ticketId: string,
    fields: typeof formFields,
    values: DynamicValues,
    clientId?: string | null,
  ): Promise<boolean> => {
    const targetType = ticketId === ticket.id ? ticket.type_code : parentOperation?.type_code;
    const crewAdjustsRoute = isCrew && targetType === 'operation';
    setSubmitting(true);
    const res = await updateTicket(ticketId, {
      ...(clientId !== undefined ? { client_id: clientId } : {}),
      payload: omitSystemFields(
        fields,
        Object.fromEntries(
          Object.entries(values).filter(([key]) => {
            const field = fields.find((item) => item.key === key);
            return (
              mayCorrect ||
              (crewAdjustsRoute && planningRoute.has(key) && key !== 'exclusive_hold') ||
              !field?.edit_permission ||
              can(field.edit_permission) ||
              (canActForOthers && Boolean(field.step_code?.trim()))
            );
          }),
        ),
      ),
    });
    setSubmitting(false);
    if (res.ok) {
      setFieldErrors(undefined);
      return true;
    }
    setFieldErrors(res.fieldErrors ? { ...res.fieldErrors } : undefined);
    notify.fromApiError(res);
    return false;
  };

  const persist = (values: DynamicValues) => savePayload(ticket.id, timelineFields, values);
  const persistOperation = (values: DynamicValues) =>
    parentOperation
      ? savePayload(parentOperation.id, operationFields, values)
      : Promise.resolve(false);

  const animalPermitFiles = ticket.files.filter(
    (file) => file.document_type === 'permiso_animales',
  ).length;

  const flightRuleIssue = (values: DynamicValues): string | null => {
    if (isPastOperationDay(values.date, caracasDayKey(new Date()))) return 'tickets.route.pastDate';
    return null;
  };

  const onSave = async (values: DynamicValues) => {
    if (ticket.type_code === 'operation') {
      const issue = flightRuleIssue(values);
      if (issue) {
        notify.toast.warning(t(issue));
        return;
      }
    }
    const ok = await persist(values);
    if (!ok) return;
    notify.toast.success(t('tickets.savedOk'));
    setEditingTicket(false);
    void reload();
  };

  const onSaveEdit = async (input: {
    flightValues?: DynamicValues;
    reportValues?: DynamicValues;
    clientId?: string | null;
    people?: Passenger[];
  }) => {
    if (flight && input.flightValues) {
      const issue = flightRuleIssue(input.flightValues);
      if (issue) {
        notify.toast.warning(t(issue));
        return false;
      }
      const named = input.people;
      const withPeople = carriesPeople(input.flightValues.service_type);
      const keepFiles = async (rows: Passenger[]) => {
        const seated = await savePassengers(
          flight.id,
          rows,
          ageReference(typeof input.flightValues?.date === 'string' ? input.flightValues.date : undefined),
        );
        if (!seated.ok) {
          notify.fromApiError(seated);
          return false;
        }
        const filesOk = await uploadDraftPersonFiles(flight.id, rows, seated.data, ageReference(typeof input.flightValues?.date === 'string' ? input.flightValues.date : undefined));
        if (!filesOk) notify.toast.warning(t('persons.fileKept'));
        return true;
      };
      if (named && withPeople) {
        const kept = await keepFiles(
          named.map((person) => normalizePassengerRoute(person, input.flightValues ?? {})),
        );
        if (!kept) return false;
      }
      const ok = await savePayload(flight.id, flightFields, input.flightValues, input.clientId);
      if (!ok) return false;
      if (named && !withPeople) {
        const kept = await keepFiles(
          named.map((person) => normalizePassengerRoute(person, input.flightValues ?? {})),
        );
        if (!kept) return false;
      }
    }
    if (input.reportValues && ticket.type_code !== 'operation') {
      const ok = await savePayload(ticket.id, reportEditorFields, input.reportValues);
      if (!ok) return false;
    }
    notify.toast.success(t('tickets.savedOk'));
    void reload();
    void reloadParent();
    return true;
  };

  const onStatus = async (statusCode: string) => {
    const res = await updateTicket(ticket.id, { status_code: statusCode });
    if (res.ok) {
      void reload();
      return;
    }
    notify.fromApiError(res);
  };

  const onComment = async () => {
    if (!comment.trim()) return;
    const res = await updateTicket(ticket.id, { comment });
    if (res.ok) {
      setComment('');
      void reload();
      return;
    }
    notify.fromApiError(res);
  };

  const manifestOf = (flight: typeof ticket, quiet: boolean) =>
    seesPeople && isCrew && !quiet && !flight.status_is_final ? {
      ticketId: flight.id,
      files: flight.files,
      clientId: flight.client_id,
      international: flight.payload.scope === 'international',
      tripDates: tripDatesOf(flight.payload),
      flightDate: typeof flight.payload.date === 'string' ? flight.payload.date : undefined,
      landings: landingChoices(flight.payload),
      departed: flightDeparted(flight),
      route: flight.payload,
      refreshKey: flight.updated_at,
      onSaved: () => {
        reload();
        void reloadParent();
      },
    } : null;

  const reportedArrival = (rootId: string) => {
    return reportsOf(rootId).find((child) => child.payload.actual_arrival)?.payload.actual_arrival;
  };
  const dossierMembers = parentOperation?.type_is_root
    ? [parentOperation, ...parentChildren.filter((child) => child.id !== ticket.id)]
    : children;
  const visibleDocumentIds = new Set(ticket.files.map((file) => file.storage.document_id));
  const dossierFiles = dossierMembers.flatMap((member) => (member.files ?? []).flatMap((file) => {
    if (visibleDocumentIds.has(file.storage.document_id)) return [];
    visibleDocumentIds.add(file.storage.document_id);
    return [{ member, file }];
  }));
  const headerStatus = shownStatus(
    { ...ticket, parent_status_code: ticket.parent_status_code ?? parentOperation?.status_code },
    t,
  );
  const gaps = ticket.type_code === 'operation' && can(PERMISSIONS.closingViewAll) ? expenseGaps(ticket.payload, children) : [];

  const invoicePanel = ticket.type_is_root && can(PERMISSIONS.invoicesView) && (
    <Card>
      <CardHeader>
        <CardTitle className="label-strip">{t('invoices.title')}</CardTitle>
      </CardHeader>
      <CardContent>
        <InvoicePanel
          key={ticket.id}
          ticketId={ticket.id}
          clientId={ticket.client_id}
          canManage={can(PERMISSIONS.invoicesManage)}
          operatedLine={(() => {
            const minutes = operatedMinutes(ticket.payload);
            if (minutes == null) return null;
            return t('tickets.actt.line', {
              minutes,
              actt: acttFromMinutes(minutes),
            });
          })()}
        />
      </CardContent>
    </Card>
  );

  const flightContext = (
    <>
      {parentOperation?.type_is_root && !limitedFlightView && !adminExpense && (
        <OperationGlance
          code={parentOperation.code}
          href={`/tickets/${parentOperation.id}`}
          payload={parentOperation.payload}
          fields={operationFields.filter((field) => !field.view_permission || can(field.view_permission))}
          typeCode={parentOperation.type_code}
          steps={parentType?.steps}
          ticketId={parentOperation.id}
          showPeople={seesPeople}
          open={operationOpen}
          onOpenChange={setOperationOpen}
        />
      )}

      {ticket.type_code === 'operation' && !limitedFlightView && !adminExpense && <RouteSummary payload={displayRoute(ticket)} />}
      {parentOperation?.type_is_root && !limitedFlightView && !adminExpense && !(isCrew && flightOnReport) && <RouteSummary payload={displayRoute(parentOperation)} />}

      {!limitedFlightView && !adminExpense && <ActtSummary payload={flight ? displayRoute(flight) : ticket.payload} />}
      {!adminExpense && flight && (groundViewer || maintenanceViewer || aircraftCapacity) && (
        <Card>
          <CardContent className="space-y-3 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-medium">{t('tickets.aircraftContext')} · {registration || '—'}</span>
              {aircraftCapacity && <span className="text-muted-foreground">{t('tickets.aircraftCapacity', { count: aircraftCapacity })}</span>}
              {limitedFlightView && parentOperation && <Link className="text-primary" to={`/tickets/${parentOperation.id}`}>{parentOperation.code}</Link>}
            </div>
            {groundViewer && (
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div><dt className="text-xs text-muted-foreground">{t('tickets.ground.plannedFuel')}</dt><dd className="text-base font-semibold">{flightPayload.planned_fuel != null && flightPayload.planned_fuel !== '' ? `${flightPayload.planned_fuel} L` : '—'}</dd>{flightPayload.off_base === true && <p className="mt-0.5 text-xs text-muted-foreground">{t('tickets.ground.offBaseFuel')}</p>}</div>
                <div><dt className="text-xs text-muted-foreground">Catering</dt><dd>{flightPayload.catering === true ? String(flightPayload.catering_detail || t('common.yes')) : t('common.no')}</dd></div>
                <div><dt className="text-xs text-muted-foreground">FBO</dt><dd>{flightPayload.fbo_processed === true ? fboOptions.find((option) => option.value === flightPayload.fbo_name)?.label || String(flightPayload.fbo_name || '—') : t('common.no')}</dd></div>
                {Array.isArray(flightPayload.fbo_services) && flightPayload.fbo_services.length > 0 && <div><dt className="text-xs text-muted-foreground">{t('tickets.ground.fboServices')}</dt><dd>{flightPayload.fbo_services.map((value) => fboServices.find((item) => item.value === value)?.label || String(value)).join(' · ')}</dd></div>}
              </dl>
            )}
          </CardContent>
        </Card>
      )}
      {ticket.type_code === 'operation' && !limitedFlightView && (
        <OperationGlance
          code={ticket.code}
          payload={ticket.payload}
          fields={formFields.filter((field) => !field.view_permission || can(field.view_permission))}
          typeCode={ticket.type_code}
          steps={type?.steps}
          ticketId={ticket.id}
          showPeople={seesPeople}
          open={operationOpen}
          onOpenChange={setOperationOpen}
        />
      )}

    </>
  );

  const statusPanel = (
    <>
      {type && canChangeStatus && (
        <Disclosure title={t('tickets.admin.otherActions')} enabled={adminExpense}>
        <Card className={adminExpense ? 'border-0' : undefined}>
          <CardHeader className={adminExpense ? 'p-0 pb-3' : undefined}>
            {!adminExpense && <CardTitle className="label-strip">{t('tickets.state')}</CardTitle>}
            <p className="text-sm text-muted-foreground">
              {adminExpense ? t('tickets.admin.expenseStatusHint') : mayCorrect && !statusFollowsSteps ? t('tickets.correctHint') : t('tickets.statusManual')}
            </p>
          </CardHeader>
          <CardContent className={cn('flex flex-wrap gap-2', adminExpense && 'p-0')}>
            {[...type.statuses]
              .filter((status) =>
                ticket.status_code === status.code ||
                (status.code !== 'expired' && status.code !== 'flight_blocked' &&
                  (!adminExpense || status.code !== 'verified' || !shownSteps.some((step) => step.code === 'verify')) &&
                  (ticket.status_code !== 'flight_blocked' || status.code === 'cancelled') &&
                  (canSeal || ticket.type_code !== 'operation' || !status.counts_as_committed) &&
                  (!isExpired || (status.is_final && !status.counts_as_committed))),
              )
              .sort((a, b) => a.sort_order - b.sort_order)
              .map((status) => (
                <button
                  key={status.id}
                  type="button"
                  onClick={() => void onStatus(status.code)}
                  className={cn(
                    'rounded-full border border-border px-3 py-1.5 text-[13px] font-medium text-muted-foreground transition-colors duration-200 ease-apple hover:border-foreground/25 hover:text-foreground',
                    ticket.status_code === status.code &&
                      'border-primary bg-primary text-primary-foreground',
                  )}
                >
                  {status.name}
                </button>
              ))}
          </CardContent>
        </Card>
        </Disclosure>
      )}

    </>
  );

  return (
    <section className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <BackLink fallback="/tickets" />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="data text-xl font-medium tracking-tight">{ticket.code}</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={headerStatus.color} title={headerStatus.hint}>
                {headerStatus.name}
              </Badge>
              {canEditTicket && !adminExpense && (
                <Button type="button" size="sm" onClick={() => setEditingTicket(true)}>
                  {t('common.edit')}
                </Button>
              )}
              {canRegisterFlightExpense && (
                <Button type="button" size="sm" onClick={() => { setExpenseConcept(''); setCreatingChild(true); }}>
                  <Plus className="h-4 w-4" />
                  {t('tickets.expenseReceipt.registerExpense')}
                </Button>
              )}
            </div>
          </div>
          <p className="text-base text-muted-foreground">{expenseName ?? ticket.title}</p>
          {expenseName && ticket.title !== ticket.type_name && ticket.title !== expenseName && !ticket.title.startsWith(`${ticket.type_name} · `) && (
            <p className="text-sm text-muted-foreground">{ticket.title}</p>
          )}
          {ticket.control_number && (
            <p className="text-sm">
              <span className="text-muted-foreground">{t('list.col.control')}</span>
              <span className="data ml-2 font-medium text-foreground">{ticket.control_number}</span>
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs font-medium text-muted-foreground">{ticket.type_name}</span>
            {(ticket.client_code ||
              ticket.client_name ||
              parentOperation?.client_code ||
              parentOperation?.client_name) && (
              <span className="text-xs text-muted-foreground">
                ·{' '}
                {[
                  ticket.client_code || parentOperation?.client_code,
                  ticket.client_name || parentOperation?.client_name,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            )}
            {!adminExpense && (ticket.assigned_user_name || ticket.assigned_role_name) && (
              <span className="text-xs text-muted-foreground">
                · {t('list.col.assigned')}: {ticket.assigned_user_name || ticket.assigned_role_name}
              </span>
            )}
            {ticket.assignee_can_view === false && !ticket.status_is_final && (
              <span
                role="status"
                data-testid="assignee-blind"
                className="flex items-center gap-1 text-xs text-warning"
              >
                <TriangleAlert className="h-3 w-3 shrink-0" />
                {t('tickets.assigneeBlind')}
              </span>
            )}
            {mayCorrect && <ReassignDialog ticket={ticket} onSaved={() => void reload()} />}
            {ticket.relations.filter((r) => !limitedFlightView || r.kind !== 'airport').map((r) => (
              <span key={r.id} className="flex items-center gap-1 text-xs text-muted-foreground">
                <Plane className="h-3 w-3" />
                <span className="data">{r.code}</span>
                <span>{r.label}</span>
              </span>
            ))}
            {ticket.parent_code && (
              <Link
                to={`/tickets/${ticket.parent_id}`}
                className="text-xs text-primary hover:underline"
              >
                ← {ticket.parent_code}
              </Link>
            )}
          </div>
          {adminExpense && ticket.money ? (
            <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border pt-3">
              <div>
                <p className="label-strip">{t('list.col.amount')}</p>
                <p className="data text-2xl font-semibold">{new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(ticket.money.amount)} {ticket.money.currency}</p>
                {ticket.money.currency !== ticket.money.base_currency && <p className="data text-sm text-muted-foreground">{new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(ticket.money.amount_base)} {ticket.money.base_currency}</p>}
              </div>
              <div className="space-y-1 text-xs text-muted-foreground sm:text-right">
                {expenseDate && <p>{t('ticketTypes.fields.roles.accounting_date')} · {formatDate(`${expenseDate.slice(0, 10)}T12:00:00`)}</p>}
                {ticket.type_code === 'expense' && typeof ticket.payload.leg === 'string' && ticket.payload.leg && (
                  <p>{t('tickets.forecast.leg')} · {legLabel(ticket.payload.leg)}</p>
                )}
                {supplierName && <p>{t('ticketTypes.fields.roles.supplier')} · {supplierName}</p>}
                <p>{t('tickets.admin.registeredBy')} <span className="font-medium text-foreground">{ticket.created_by}</span> · {formatDateTime(ticket.created_at)}</p>
              </div>
            </div>
          ) : (
            <p className="pt-1 text-xs text-muted-foreground">{ticket.created_by} · {formatDateTime(ticket.created_at)}</p>
          )}
        </CardHeader>
      </Card>

      {(ticket.status_code === 'flight_blocked' || parentOperation?.status_code === 'flight_blocked') && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-destructive">
          <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <div><p className="font-semibold">{t('tickets.flightBlocked')}</p><p className="text-sm">{t('tickets.flightBlockedHint')}</p></div>
        </div>
      )}

      {pendingReceipt && can(PERMISSIONS.reviewValidate) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/5 p-4">
          <div className="flex items-center gap-2 text-sm">
            <TriangleAlert className="h-4 w-4 shrink-0 text-warning" />
            {t('tickets.admin.receiptBeforePayment')}
          </div>
          <Button size="sm" asChild>
            <Link to={`/validacion?ticket_id=${ticket.id}&file_id=${pendingReceipt.id}`}>{t('review.title')}</Link>
          </Button>
        </div>
      )}

      {!adminExpense && statusPanel}

      {ticket.type_is_root && (
        <ClosingPanel
          ticket={ticket}
          type={type}
          canEdit={canEdit}
          canSeal={canSeal}
          compact={limitedFlightView}
          revision={revision}
          onAddExpense={!isLocked && !limitedFlightView && childTypes.some((child) => child.code === 'expense')
            ? () => { setExpenseConcept(''); setCreatingChild(true); }
            : undefined}
          onChanged={reload}
        />
      )}

      {!adminFlight && flightContext}

      {isExpired ? (
        <p
          className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm"
          role="status"
        >
          <CalendarX className="h-4 w-4 shrink-0 text-destructive" />
          {t(canReschedule ? 'tickets.expired.reschedule' : 'tickets.expired.notice')}
        </p>
      ) : (
        isLocked && (
          <p className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
            <Lock className="h-4 w-4 shrink-0" />
            {t('tickets.lockedNotice')}
          </p>
        )
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          {showFlow && !adminExpense &&
            parentOperation?.type_is_root &&
            parentType &&
            ticket.type_code !== 'technical_report' && (
            <Card>
              <CardHeader>
                <CardTitle className="label-strip">
                  {t('tickets.flowchart')} · {parentOperation.code}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <StepsTimeline
                  ticketId={parentOperation.id}
                  typeCode={parentOperation.type_code}
                  steps={operationSteps}
                  decisions={parentOperation.decisions}
                  fields={operationFields}
                  payload={parentOperation.payload}
                  canDecide={false}
                  canDecideAny={false}
                  quiet={operationFlow.quiet}
                  manifest={
                    parentOperation
                      ? manifestOf(parentOperation, operationFlow.quiet.has('planning'))
                      : null
                  }
                  onSave={async () => false}
                  onDecided={() => undefined}
                />
              </CardContent>
            </Card>
          )}

          {(flightOnReport || shownSteps.length > 0) && (
            <Card>
              <CardHeader>
                <CardTitle className="label-strip">
                  {flightOnReport
                    ? `${t('tickets.flowchart')} · ${parentOperation?.code ?? ''}`
                    : ticket.type_is_root || ticket.type_code === 'technical_report'
                      ? t('tickets.flowchart')
                      : t('tickets.steps')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                {flightOnReport && parentOperation && (
                  <StepsTimeline
                    ticketId={parentOperation.id}
                    typeCode={parentOperation.type_code}
                    steps={operationWorkSteps}
                    decisions={parentOperation.decisions}
                    fields={operationFields}
                    payload={parentOperation.payload}
                    files={parentOperation.files}
                    parentArrival={reportedArrival(parentOperation.id)}
                    canDecide={canRunOperation}
                    canDecideAny={canActForOthers}
                    serverErrors={fieldErrors}
                    comfortable
                    quiet={operationFlow.quiet}
                    blockedSteps={parentOperation.status_code === 'flight_blocked' ? new Map([['planning', 'tickets.flightBlockedHint'], ['requirements', 'tickets.flightBlockedHint']]) : maintenanceViewer && ticket.payload.has_finding === true && !ticket.status_is_final ? new Map([['technical', 'tickets.report.waitDiagnosis']]) : undefined}
                    manifest={
                      !limitedFlightView && parentOperation
                        ? manifestOf(parentOperation, operationFlow.quiet.has('planning'))
                        : null
                    }
                    onSave={persistOperation}
                    onDecided={() => {
                      reload();
                      void reloadParent();
                    }}
                  />
                )}
                {shownSteps.length > 0 && (
                  <StepsTimeline
                    ticketId={ticket.id}
                    typeCode={ticket.type_code}
                    steps={shownSteps}
                    decisions={ticket.decisions}
                    fields={timelineFields}
                    payload={ticket.payload}
                    canDecide={!isLocked && !isExpired && (canEdit || canActForOthers)}
                    canDecideAny={!isLocked && !isExpired && canActForOthers}
                    serverErrors={fieldErrors}
                    comfortable={ticket.type_code === 'operation'}
                    sequential={ticket.type_code === 'technical_report'}
                    startIndex={flightOnReport ? operationWorkSteps.length : 0}
                    linkedFlight={Boolean(parentOperation?.type_code === 'operation')}
                    blockedSteps={ticket.type_code === 'operation' && ticket.status_code === 'flight_blocked' ? new Map([['planning', 'tickets.flightBlockedHint'], ['requirements', 'tickets.flightBlockedHint']]) : flightOnReport && !parentFlightConfirmed ? new Map([['report', 'tickets.report.waitFlight'], ['diagnosis', 'tickets.report.waitFlight']]) : maintenanceViewer && ticket.type_code === 'technical_report' && !crewReportRecorded ? new Map([['diagnosis', 'tickets.report.waitReport']]) : activePostflightReport && !activePostflightReport.status_is_final ? new Map([['technical', 'tickets.report.waitDiagnosis']]) : undefined}
                    quiet={ticketFlow.quiet}
                    files={ticket.files}
                    parentArrival={ticket.type_is_root ? reportedArrival(ticket.id) : parentOperation?.payload.actual_arrival}
                    manifest={limitedFlightView ? null : manifestOf(ticket, ticketFlow.quiet.has('planning'))}
                    onSave={persist}
                    onDecided={reload}
                  />
                )}
                {flightOnReport && parentOperation && operationSigningSteps.length > 0 && (
                  <StepsTimeline
                    ticketId={parentOperation.id}
                    typeCode={parentOperation.type_code}
                    steps={operationSigningSteps}
                    decisions={parentOperation.decisions}
                    fields={[]}
                    payload={parentOperation.payload}
                    canDecide={canRunOperation}
                    canDecideAny={canActForOthers}
                    startIndex={operationWorkSteps.length + shownSteps.length}
                    blockedSteps={!parentFlightConfirmed || !crewReportRecorded ? new Map([['sign_captain', 'tickets.report.waitSignature']]) : undefined}
                    onSave={persistOperation}
                    onDecided={() => { reload(); void reloadParent(); }}
                  />
                )}
              </CardContent>
            </Card>
          )}

          {ticket.type_code !== 'operation' && (!adminExpense || !canEditRequestForm) && (!limitedFlightView || maintenanceViewer && ticket.type_code === 'technical_report') && (
            <OperationGlance
              code={ticket.code}
              title={t('tickets.data')}
              payload={ticket.payload}
              fields={(maintenanceViewer ? crewReportFields(formFields) : formFields).filter((field) => !field.view_permission || can(field.view_permission))}
              steps={type?.steps}
              ticketId={ticket.id}
              showPeople={false}
              open={detailOpen}
              onOpenChange={setDetailOpen}
            />
          )}
          {!adminExpense && parentOperation?.type_is_root && seesPeople && (
            <Disclosure enabled={isCrew && flightOnReport} title={t('tickets.people')}>
              <Card className={isCrew && flightOnReport ? 'border-0' : undefined}>
                {!(isCrew && flightOnReport) && <CardHeader><CardTitle className="label-strip">{t('tickets.people')}</CardTitle></CardHeader>}
                <CardContent className={isCrew && flightOnReport ? 'p-0' : undefined}>
                  <PassengersPanel
                    ticketId={parentOperation.id}
                    files={parentOperation.files}
                    clientId={parentOperation.client_id}
                    international={parentOperation.payload.scope === 'international'}
                    tripDates={tripDatesOf(parentOperation.payload)}
                    flightDate={
                      typeof parentOperation.payload.date === 'string'
                        ? parentOperation.payload.date
                        : undefined
                    }
                    landings={landingChoices(parentOperation.payload)}
                    departed={flightDeparted(parentOperation)}
                    route={parentOperation.payload}
                    refreshKey={parentOperation.updated_at}
                    readOnly
                    onSaved={reload}
                  />
                </CardContent>
              </Card>
            </Disclosure>
          )}

          {adminViewer && invoicePanel}

          {activePostflightReport && postflightType && postflightFlow && (
            <Card>
              <CardHeader><CardTitle className="label-strip flex flex-wrap items-center gap-2">{t('tickets.report.postflight')} <Link to={`/tickets/${activePostflightReport.id}`} className="text-primary hover:underline">{activePostflightReport.code}</Link></CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <StepsTimeline
                  ticketId={activePostflightReport.id}
                  typeCode="technical_report"
                  steps={postflightFlow.steps}
                  decisions={activePostflightReport.decisions}
                  fields={crewReportFields(postflightType.fields)}
                  payload={activePostflightReport.payload}
                  files={activePostflightReport.files}
                  canDecide={!isLocked && !activePostflightReport.status_is_final && canForType('edit', 'technical_report')}
                  canDecideAny={canActForOthers}
                  sequential
                  quiet={postflightFlow.quiet}
                  linkedFlight
                  onSave={(values) => savePayload(activePostflightReport.id, postflightType.fields, values)}
                  onDecided={reload}
                />
                {activePostflightReport.files.length > 0 && <div className="space-y-2 border-t border-border pt-3">{activePostflightReport.files.map((file) => <div key={file.id} className="flex items-center justify-between gap-2 text-sm"><span className="min-w-0 truncate">{file.name}</span><OpenAttachment ticketId={activePostflightReport.id} fileId={file.id} name={file.name} /></div>)}</div>}
              </CardContent>
            </Card>
          )}
          {forecast && <ForecastPanel forecast={forecast} />}
          {gaps.length > 0 && (
              <Card className="border-warning/40">
                <CardHeader>
                  <CardTitle className="label-strip text-warning">
                    {t('tickets.pendingExpenses.title')}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm text-muted-foreground">{t('tickets.pendingExpenses.intro')}</p>
                  {gaps.map((gap) => (
                    <div key={gap.concept} className="flex items-start justify-between gap-3">
                      <p className="text-sm">
                        {t(
                          gap.needsProof
                            ? 'tickets.pendingExpenses.needsProof'
                            : 'tickets.pendingExpenses.missing',
                          { name: gap.name },
                        )}{' '}
                        <span className="text-muted-foreground">
                          {t('tickets.pendingExpenses.by', { role: gap.role })}
                        </span>
                      </p>
                      {!isLocked && (gap.needsProof ? (
                        <Button asChild size="sm" variant="outline" className="shrink-0">
                          <Link to={`/tickets/${children.find((child) => child.type_code === 'expense' && child.status_code !== 'rejected' && child.payload.concept === gap.concept)?.id}`}>{t('tickets.expenseReceipt.openExpense')}</Link>
                        </Button>
                      ) : can(PERMISSIONS.reconciliationClose) && canForType('create', 'expense') && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="shrink-0"
                            onClick={() => {
                              setExpenseConcept(gap.concept);
                              setCreatingChild(true);
                            }}
                          >
                            {t('tickets.pendingExpenses.upload')}
                          </Button>
                      ))}
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

          {ticket.type_is_root && (
            <Disclosure enabled={adminFlight} title={`${t('tickets.children')} (${associatedChildren.length})`}>
            <Card className={adminFlight ? 'border-0' : undefined}>
              <CardHeader className={cn('flex-row items-center justify-between space-y-0', adminFlight && 'p-0 pb-3 justify-end')}>
                {!adminFlight && <CardTitle className="label-strip">{t('tickets.children')} ({associatedChildren.length})</CardTitle>}
                {associatedTypes.length > 0 && !isLocked && (
                  <Button size="sm" variant="outline" onClick={() => setCreatingChild(true)}>
                    <Plus className="h-4 w-4" />
                    {t('tickets.addChild')}
                  </Button>
                )}
              </CardHeader>
              <CardContent className={adminFlight ? 'p-0' : undefined}>
                <TicketsList items={associatedChildren} isLoading={false} compact expenseConcepts={expenseConcepts} />
              </CardContent>
            </Card>
            </Disclosure>
          )}

          {!limitedFlightView && (ticket.rule_hits?.length ?? 0) > 0 && (
            <Card className="border-warning/40 bg-warning/5">
              <CardHeader>
                <CardTitle className="label-strip text-warning">{t('tickets.ruleHits')}</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {ticket.rule_hits?.map((hit) => (
                  <p key={hit.rule_id} className="flex items-start gap-2 text-sm">
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
                    <span>
                      <span className="font-medium">{hit.rule_name}.</span> {hit.message}
                    </span>
                  </p>
                ))}
                {ticket.rule_hits?.some((h) => h.action === 'require_authorization') && (
                  <div className="border-t border-warning/30 pt-3 text-sm">
                    {ticket.authorization &&
                    ticket.authorization.amount_base === (ticket.money?.amount_base ?? 0) ? (
                      <p data-testid="authorization-stamp">
                        {t('tickets.authorizedBy', {
                          name: ticket.authorization.by,
                          role: ticket.authorization.role,
                          date: formatDateTime(ticket.authorization.at),
                        })}
                      </p>
                    ) : (
                      <div className="flex flex-wrap items-center gap-3">
                        <p className="text-muted-foreground">{t('tickets.authorizationPending')}</p>
                        {!isLocked && can(PERMISSIONS.ticketsDecideAny) && (
                          <Button
                            size="sm"
                            data-testid="authorize-button"
                            onClick={async () => {
                              const res = await authorizeTicket(ticket.id);
                              if (res.ok) reload();
                              else notify.fromApiError(res);
                            }}
                          >
                            {t('tickets.authorize')}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {ticket.type_is_root &&
            can(PERMISSIONS.clientsView) &&
            (canEditShared || canReviseRequest || mayCorrect) && (
              <Card>
                <CardHeader>
                  <CardTitle className="label-strip">{t('passengers.client')}</CardTitle>
                </CardHeader>
                <CardContent>
                  <ClientSelect
                    ticketId={ticket.id}
                    clientId={ticket.client_id}
                    clientName={ticket.client_name}
                    clientCode={ticket.client_code}
                    readOnly={!canEditRequestForm}
                    onSaved={reload}
                  />
                </CardContent>
              </Card>
            )}

          {!adminViewer && invoicePanel}

          <Disclosure enabled={adminFlight} title={t('tickets.admin.flightDetails')}>
          {adminFlight && flightContext}
          {ticket.type_is_root && !limitedFlightView && can(PERMISSIONS.calendarManage) && (
            <Card>
              <CardHeader>
                <CardTitle className="label-strip">{t('calendar.title')}</CardTitle>
              </CardHeader>
              <CardContent>
                <ReminderButton
                  ticketId={ticket.id}
                  code={ticket.code}
                  title={ticket.title}
                  date={typeof ticket.payload.date === 'string' ? ticket.payload.date : undefined}
                  time={
                    typeof ticket.payload.departure_time === 'string'
                      ? ticket.payload.departure_time
                      : undefined
                  }
                  inac={
                    ticket.payload.inac_permit === true || ticket.payload.inac_permit === 'true'
                  }
                />
              </CardContent>
            </Card>
          )}

          {ticket.type_is_root && seesPeople && (
            <Card>
              <CardHeader>
                <CardTitle className="label-strip">{t('tickets.people')}</CardTitle>
              </CardHeader>
              <CardContent>
                <PassengersPanel
                  ticketId={ticket.id}
                  files={ticket.files}
                  clientId={ticket.client_id}
                  international={ticket.payload.scope === 'international'}
                  tripDates={tripDatesOf(ticket.payload)}
                  flightDate={typeof ticket.payload.date === 'string' ? ticket.payload.date : undefined}
                  landings={landingChoices(ticket.payload)}
                  departed={flightDeparted(ticket)}
                  route={ticket.payload}
                  marksOnly={crewStepsOnly}
                  refreshKey={ticket.updated_at}
                  readOnly={
                    crewStepsOnly || adminDutiesOnly || isLocked ||
                    (!isCrew && flightDeparted(ticket)) ||
                    (user?.role_code === 'executive'
                      ? ticket.payload.regime !== 'rav_91' || !mayCorrect
                      : !canEdit && !mayCorrect)
                  }
                  onSaved={reload}
                />
              </CardContent>
            </Card>
          )}

          </Disclosure>

          {ticket.type_code === 'operation' &&
            liveAnimalsPermitIssue(ticket.payload.service_type, animalPermitFiles) && (
            <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm" role="status">
              {t('tickets.liveAnimals.exact')}
            </p>
          )}
          {ticket.type_code === 'inac_permit' && ticket.files.length === 0 && (
            <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm" role="status">
              {t('tickets.inac.needAttachment')}
            </p>
          )}

          {!limitedFlightView && canEditRequestForm && shownLoose.length > 0 && (
            <Disclosure title={t('tickets.admin.editExpense')} enabled={adminExpense}>
            <Card className={adminExpense ? 'border-0' : undefined}>
              {!adminExpense && <CardHeader><CardTitle className="label-strip">{t('tickets.data')}</CardTitle></CardHeader>}
              <CardContent className={adminExpense ? 'p-0' : undefined}>
                <DynamicForm
                  fields={shownLoose}
                  defaultValues={ticket.payload}
                  isSubmitting={isSubmitting}
                  readOnly={!canEditRequestForm}
                  bypassFieldEdit={mayCorrect}
                  serverErrors={fieldErrors}
                  comfortable={ticket.type_code === 'operation'}
                  operationHints={ticket.type_code === 'operation' && canEditRequestForm}
                  excludeTicketId={ticket.type_code === 'operation' ? ticket.id : undefined}
                  animalPermit={
                    ticket.type_code === 'operation'
                      ? { ticketId: ticket.id, files: ticket.files, onUploaded: reload }
                      : undefined
                  }
                  inacPermit={
                    ticket.type_code === 'operation'
                      ? { ticketId: ticket.id, files: ticket.files, onUploaded: reload }
                      : undefined
                  }
                  onSubmit={onSave}
                />
              </CardContent>
            </Card>
            </Disclosure>
          )}
        </div>

        <aside className="min-w-0 space-y-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
          {!(maintenanceViewer && ticket.type_code === 'operation') && <Card>
            <CardHeader>
              <CardTitle className="label-strip">{t('attachments.title')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {ticket.type_is_root && !adminFlight && (
                <p className="text-xs text-muted-foreground">{t('tickets.manifest.notEnrollment')}</p>
              )}
              <AttachmentsPanel
                ticketId={ticket.id}
                files={adminExpense && !isLocked ? ticket.files.filter((file) => file.document_type !== 'pago_gasto') : groundViewer && ticket.type_code === 'operation' ? ticket.files.filter((file) => ['soporte_combustible', 'factura_suministros', 'adjunto'].includes(file.document_type)) : ticket.files}
                totalFiles={ticket.files.length}
                readOnly={!canShare || (user?.role_code === 'ground' && (ticket.type_code === 'operation' || ticket.type_code === 'technical_report') && !(flight?.payload.fbo_processed && flight?.payload.fbo_name))}
                scan={scansReceipts(type?.fields)}
                fieldKey={
                  adminExpense ? 'support' : type?.fields.some((field) => field.key === 'attachments' && field.type === 'file')
                    ? 'attachments'
                    : undefined
                }
                onUploaded={reload}
              />
              {ticket.type_code === 'expense' && parentOperation && (
                <OperationReceiptPanel ticket={ticket} operation={parentOperation} siblings={parentChildren.filter((child) => child.id !== ticket.id)} canLink={canEdit && can(PERMISSIONS.reconciliationClose) && !parentOperation.status_is_final} onLinked={() => { reload(); void reloadParent(); }} />
              )}
              {!adminExpense && dossierFiles.length > 0 && (
                <Disclosure enabled={adminFlight} title={`${t('tickets.dossierFiles')} (${dossierFiles.length})`}>
                <div>
                  {!adminFlight && <p className="mb-2 text-xs font-medium text-muted-foreground">{t('tickets.dossierFiles')}</p>}
                  <ul className="space-y-1">
                    {dossierFiles.map(({ member: child, file }) => (
                        <li key={file.id} className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="min-w-0 flex-1 truncate">
                            <span className="text-muted-foreground">{child.code} · </span>
                            {file.name}
                          </span>
                          <OpenAttachment ticketId={child.id} fileId={file.id} name={file.name} />
                        </li>
                    ))}
                  </ul>
                </div>
                </Disclosure>
              )}
            </CardContent>
          </Card>}

          <Disclosure enabled={adminViewer} title={`${t('tickets.comments')} (${ticket.comments.length})`}>
          <Card className={adminViewer ? 'border-0' : undefined}>
            {!adminViewer && <CardHeader><CardTitle className="label-strip">{t('tickets.comments')}</CardTitle></CardHeader>}
            <CardContent className={cn('space-y-3', adminViewer && 'p-0')}>
              {ticket.comments.map((c) => (
                <div key={c.id} className="rounded-md border border-border p-3">
                  <p className="text-sm">{c.body}</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {c.author} · {formatDateTime(c.created_at)}
                  </p>
                </div>
              ))}
              {ticket.comments.length === 0 && (
                <p className="text-sm text-muted-foreground">{t('tickets.noComments')}</p>
              )}
              {canShare && (
                <div className="flex gap-2">
                  <Textarea
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder={t('tickets.commentPlaceholder')}
                    className="min-h-[44px]"
                  />
                  <Button type="button" size="icon" onClick={() => void onComment()}>
                    <Send className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
          </Disclosure>

          <>
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={() => setAuditOpen(true)}
            >
              <ScrollText className="h-4 w-4" />
              {t('audit.ticketTitle')}
              {auditEvents.length > 0 && (
                <span className="data text-muted-foreground">{auditEvents.length}</span>
              )}
            </Button>
            <Dialog open={auditOpen} onOpenChange={setAuditOpen}>
              <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
                <DialogHeader className="pr-6 text-left">
                  <DialogTitle>{t('audit.ticketTitle')}</DialogTitle>
                </DialogHeader>
                <AuditTimeline events={auditEvents} emptyLabel={t('audit.empty')} />
              </DialogContent>
            </Dialog>
          </>
        </aside>
      </div>

      {adminExpense && statusPanel}

      {parentOperation?.type_is_root && !limitedFlightView && (
        <details key={ticket.id} className="rounded-lg border border-border bg-card p-4">
          <summary className="cursor-pointer text-sm font-medium">{t('tickets.admin.relatedSummary')} · {parentOperation.code}</summary>
          <div className="mt-4 space-y-3">
            <Button asChild size="sm" variant="outline"><Link to={`/tickets/${parentOperation.id}`}>{t('review.openTicket')}</Link></Button>
            <ClosingPanel ticket={parentOperation} type={parentType} canEdit={false} relatedTicketId={ticket.id} revision={revision} onChanged={reload} />
          </div>
        </details>
      )}

      {editingTicket && canEditTicket && (
        <TicketEditDialog
          ticket={ticket}
          flight={canEditFlight ? flight : null}
          flightFields={flightFields}
          reportFields={canEditReport ? reportEditorFields : []}
          mayCorrect={mayCorrect}
          showPeople={showPeople}
          operationHints={canEditRequestForm}
          fieldErrors={fieldErrors}
          isSubmitting={isSubmitting}
          onClose={() => setEditingTicket(false)}
          onSave={onSaveEdit}
          onUploaded={reload}
        />
      )}

      <NewTicketDialog
        open={creatingChild}
        types={expenseConcept !== null ? (canRegisterFlightExpense ? types.filter((child) => child.code === 'expense') : childTypes.filter((child) => child.code === 'expense')) : associatedTypes}
        parentId={canRegisterFlightExpense ? parentOperation?.id : ticket.id}
        parentCode={canRegisterFlightExpense ? parentOperation?.code : ticket.code}
        parentFieldKeys={(canRegisterFlightExpense ? parentType : type)?.fields.map((field) => field.key)}
        parentPayload={canRegisterFlightExpense ? parentOperation?.payload : ticket.payload}
        initialTypeCode={expenseConcept !== null ? 'expense' : undefined}
        initialPayload={expenseConcept ? { concept: expenseConcept } : undefined}
        onOpenChange={(open) => {
          setCreatingChild(open);
          if (!open) setExpenseConcept(null);
        }}
        onCreated={() => { reload(); void reloadParent(); }}
      />
    </section>
  );
}
