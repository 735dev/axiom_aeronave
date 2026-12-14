import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Lock, Plane, Plus, Send, TriangleAlert } from 'lucide-react';
import { useTicketDetail, useTicketTotals, useTicketTypes } from '../hooks/useTickets';
import { authorizeTicket, TotalsQuery, updateTicket } from '../api/ticketsApi';
import { DynamicForm } from '../components/DynamicForm';
import { StepsTimeline } from '../components/StepsTimeline';
import { TicketsList } from '../components/TicketsList';
import { NewTicketDialog } from '../components/NewTicketDialog';
import { TotalsPanel } from '../components/TotalsPanel';
import { AttachmentsPanel } from '../components/AttachmentsPanel';
import { scansReceipts } from '../utils/prepareFile';
import { PassengersPanel } from '../components/PassengersPanel';
import { ClientSelect } from '../components/ClientSelect';
import { InvoicePanel } from '@/features/invoices/components/InvoicePanel';
import { ReminderButton } from '@/features/calendar/components/ReminderButton';
import { RouteSummary } from '../components/RouteSummary';
import { OperationGlance } from '../components/OperationGlance';
import { ClosingPanel } from '../components/ClosingPanel';
import { AuditTimeline } from '@/features/audit/components/AuditTimeline';
import { useEntityAudit } from '@/features/audit/hooks/useAudit';
import { DynamicValues } from '../schemas/dynamicSchema';
import {
  alreadyKnown,
  applicableSteps,
  heldByParent,
  ownStepFields,
  stepOwnedKeys,
  visibleSteps,
} from '../utils/stepFields';
import { fboServicesBesideName, omitSystemFields, operationHeadcount } from '../utils/operationRules';
import { landingChoices } from '../utils/passengerMode';
import { expenseGaps } from '../utils/pendingExpenses';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Textarea } from '@/shared/components/ui/textarea';
import { BackLink } from '@/shared/components/navigation/BackLink';
import { Can } from '@/shared/components/auth/Can';
import { useCan } from '@/shared/hooks/useCan';
import { useAuth } from '@/shared/hooks/useAuth';
import { useTypeAccess } from '@/shared/auth/typeAccess';
import { PERMISSIONS } from '@/shared/auth/permissions';
import { useT } from '@/shared/hooks/useT';
import { notify } from '@/shared/utils/notify';
import { formatDateTime } from '@/shared/utils/formatters';
import { cn } from '@/shared/utils/cn';

function tripDatesOf(payload: Record<string, unknown>): Array<string | null> {
  return ['date', 'destination_date', 'return_date'].map((key) =>
    typeof payload[key] === 'string' ? payload[key] : null,
  );
}

export function TicketDetailPage() {
  const t = useT();
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { can } = useCan();
  const seesAll = user?.sees_full_ticket !== false;
  const canActForOthers = can(PERMISSIONS.ticketsDecideAny);
  const { ticket, children, isLoading, reload: reloadTicket } = useTicketDetail(id);
  const { ticket: parentOperation, reload: reloadParent } = useTicketDetail(ticket?.parent_id);
  const [revision, setRevision] = useState(0);
  const totalsQuery = useMemo<TotalsQuery>(() => ({ parent_id: id }), [id]);
  const { totals } = useTicketTotals(totalsQuery, Boolean(id), revision);
  const canAudit = can(PERMISSIONS.auditView);
  const { events: auditEvents, reload: reloadAudit } = useEntityAudit(
    'ticket',
    canAudit ? id : undefined,
  );

  /** Toda escritura refresca ticket, totales y bitácora a la vez. */
  const reload = useCallback(() => {
    void reloadTicket();
    reloadAudit();
    setRevision((n) => n + 1);
  }, [reloadTicket, reloadAudit]);
  const { types } = useTicketTypes();
  const { canForType } = useTypeAccess();
  const [comment, setComment] = useState('');
  const [isSubmitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string> | undefined>();
  const [creatingChild, setCreatingChild] = useState(false);
  const [expenseConcept, setExpenseConcept] = useState<string | null>(null);
  const [operationOpen, setOperationOpen] = useState(false);

  useEffect(() => {
    setOperationOpen(false);
  }, [id]);

  if (isLoading || !ticket) {
    return <p className="p-6 text-center text-sm text-muted-foreground">{t('common.loading')}</p>;
  }

  const type = types.find((x) => x.code === ticket.type_code);
  const stepViewer = {
    role_id: user?.role_id,
    role_code: user?.role_code,
    location: user?.location,
  };
  const ownSteps = type ? visibleSteps(type.steps, { ...stepViewer, sees_full_ticket: false }) : [];
  const showFlow = seesAll || canActForOthers;
  // El superusuario (y quien puede actuar por otro rol) ve cada acción.
  // Cualquier otro cargo solo ve la suya, aunque coordine el ticket completo.
  const flowViewer = {
    ...stepViewer,
    sees_full_ticket: false,
    canActForOthers,
  };
  const shownSteps = type
    ? applicableSteps(visibleSteps(type.steps, flowViewer), ticket.payload)
    : [];
  const formFields = fboServicesBesideName(type?.fields ?? []);
  const owned = type ? stepOwnedKeys(formFields, type.steps, type.code) : new Set<string>();
  // Un estado con condiciones llega solo. Si ninguno las tiene, se elige a mano.
  const statusFollowsSteps = Boolean(type?.statuses.some((status) => status.advance_rules?.length));
  const looseFields = formFields.filter(
    (field) => !owned.has(field.key) && !alreadyKnown(field, type?.code),
  );
  const canInstruct = can('operations.instruction');
  const canRequest = can(PERMISSIONS.operationsRequest);
  const seesPeople = can(PERMISSIONS.passengersView);
  const childTypes = types.filter((x) => type?.child_type_codes.includes(x.code));
  const parentType = parentOperation
    ? types.find((item) => item.code === parentOperation.type_code)
    : undefined;
  // El reporte técnico nace dentro de la operación. Sus acciones son las del vuelo.
  const mirrorsOperation =
    ticket.type_code === 'technical_report' &&
    Boolean(parentOperation?.type_is_root && parentType);
  const operationFields = fboServicesBesideName(parentType?.fields ?? []);
  const parentKeys = new Set(operationFields.map((field) => field.key));
  const reportFields = ownStepFields(
    formFields.filter(
      (field) =>
        !heldByParent(field, parentOperation ? parentKeys : undefined, parentOperation?.payload),
    ),
    type?.steps ?? [],
    flowViewer,
    ticket.payload,
  );
  const shownLoose = looseFields.filter(
    (field) =>
      (seesAll || canInstruct || !field.edit_permission || can(field.edit_permission)) &&
      !heldByParent(field, parentOperation ? parentKeys : undefined, parentOperation?.payload),
  );
  const operationSteps = parentType
    ? applicableSteps(visibleSteps(parentType.steps, flowViewer), parentOperation?.payload)
    : [];
  const parentOpen = Boolean(parentOperation && !parentOperation.status_is_final);
  const canRunOperation =
    parentOpen &&
    (canActForOthers || canForType('edit', parentOperation?.type_code ?? 'operation'));
  // Un expediente en estado final es inmutable: el servidor responde 409 a
  // cualquier cambio, así que la pantalla deja de ofrecerlo.
  const isLocked = ticket.status_is_final;
  const canEdit = canForType('edit', ticket.type_code) && !isLocked;
  const looseEditable = looseFields.some(
    (field) =>
      field.read_only !== true &&
      field.key !== 'scope' &&
      (!field.edit_permission || can(field.edit_permission)),
  );
  // La instrucción, los comprobantes y los pasajeros son de quien arma la operación.
  // Gerencia General corrige el requerimiento (ruta, personas, catering) sin eso.
  const canEditShared = canEdit && (canInstruct || looseEditable);
  const canReviseRequest = !isLocked && ticket.type_code === 'operation' && (canEdit || canRequest);
  const canEditRequestForm = canEditShared || canReviseRequest;
  // El paso propio se adjunta con tickets.edit. El permiso mayor adjunta el de otro rol.
  const canAttach =
    !isLocked && (canActForOthers || canEditShared || (canEdit && ownSteps.length > 0));
  const canComment = !isLocked && (canEdit || canActForOthers);

  const savePayload = async (
    ticketId: string,
    fields: typeof formFields,
    values: DynamicValues,
  ): Promise<boolean> => {
    setSubmitting(true);
    const res = await updateTicket(ticketId, {
      payload: omitSystemFields(
        fields,
        Object.fromEntries(
          Object.entries(values).filter(([key]) => {
            const field = fields.find((item) => item.key === key);
            return (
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

  const persist = (values: DynamicValues) => savePayload(ticket.id, formFields, values);
  const persistOperation = (values: DynamicValues) =>
    parentOperation
      ? savePayload(parentOperation.id, operationFields, values)
      : Promise.resolve(false);

  const onSave = async (values: DynamicValues) => {
    const ok = await persist(values);
    if (!ok) return;
    notify.toast.success(t('tickets.savedOk'));
    void reload();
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

  const gaps = ticket.type_code === 'operation' ? expenseGaps(ticket.payload, children) : [];

  return (
    <section className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <BackLink fallback="/tickets" />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <CardTitle className="data text-xl font-medium tracking-tight">{ticket.code}</CardTitle>
            <Badge variant={ticket.status_color}>{ticket.status_name}</Badge>
          </div>
          <p className="text-base text-muted-foreground">{ticket.title}</p>
          {ticket.control_number && (
            <p className="text-sm">
              <span className="text-muted-foreground">{t('list.col.control')}</span>
              <span className="data ml-2 font-medium text-foreground">{ticket.control_number}</span>
            </p>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs font-medium text-muted-foreground">{ticket.type_name}</span>
            {(ticket.assigned_user_name || ticket.assigned_role_name) && (
              <span className="text-xs text-muted-foreground">
                · {t('list.col.assigned')}: {ticket.assigned_user_name || ticket.assigned_role_name}
              </span>
            )}
            {ticket.relations.map((r) => (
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
          <p className="pt-1 text-xs text-muted-foreground">
            {ticket.created_by} · {formatDateTime(ticket.created_at)}
          </p>
        </CardHeader>
      </Card>

      {parentOperation?.type_is_root && (
        <OperationGlance
          code={parentOperation.code}
          href={`/tickets/${parentOperation.id}`}
          payload={parentOperation.payload}
          fields={operationFields}
          typeCode={parentOperation.type_code}
          steps={parentType?.steps}
          ticketId={parentOperation.id}
          showPeople={seesPeople}
          open={operationOpen}
          onOpenChange={setOperationOpen}
        />
      )}

      {ticket.type_code === 'operation' && <RouteSummary payload={ticket.payload} />}
      {parentOperation?.type_is_root && <RouteSummary payload={parentOperation.payload} />}
      {ticket.type_code === 'operation' && (!seesAll || !canEditRequestForm) && (
        <OperationGlance
          code={ticket.code}
          payload={ticket.payload}
          fields={formFields}
          typeCode={ticket.type_code}
          steps={type?.steps}
          ticketId={ticket.id}
          showPeople={seesPeople}
          open={operationOpen}
          onOpenChange={setOperationOpen}
        />
      )}

      {isLocked && (
        <p className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          <Lock className="h-4 w-4 shrink-0" />
          {t('tickets.lockedNotice')}
        </p>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-4">
          {showFlow && parentOperation?.type_is_root && parentType && !mirrorsOperation && (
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
                  onSave={async () => false}
                  onDecided={() => undefined}
                />
              </CardContent>
            </Card>
          )}

          {parentOperation?.type_is_root &&
            seesPeople &&
            parentOperation.payload.passenger_mode !== 'counts' && (
            <Card>
              <CardHeader>
                <CardTitle className="label-strip">{t('tickets.people')}</CardTitle>
              </CardHeader>
              <CardContent>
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
                  expected={
                    parentOperation.payload.passenger_mode === 'people'
                      ? null
                      : operationHeadcount(parentOperation.payload)
                  }
                  readOnly
                  onSaved={reload}
                />
              </CardContent>
            </Card>
          )}

          {((mirrorsOperation && operationSteps.length > 0) ||
            (!mirrorsOperation && shownSteps.length > 0)) && (
            <Card>
              <CardHeader>
                <CardTitle className="label-strip">
                  {mirrorsOperation
                    ? `${t('tickets.flowchart')} · ${parentOperation?.code ?? ''}`
                    : ticket.type_is_root
                      ? t('tickets.flowchart')
                      : t('tickets.steps')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <StepsTimeline
                  ticketId={mirrorsOperation ? parentOperation!.id : ticket.id}
                  typeCode={mirrorsOperation ? parentOperation?.type_code : ticket.type_code}
                  steps={mirrorsOperation ? operationSteps : shownSteps}
                  decisions={mirrorsOperation ? parentOperation!.decisions : ticket.decisions}
                  fields={mirrorsOperation ? operationFields : formFields}
                  payload={mirrorsOperation ? parentOperation!.payload : ticket.payload}
                  canDecide={mirrorsOperation ? canRunOperation : canEdit || canActForOthers}
                  canDecideAny={canActForOthers}
                  serverErrors={fieldErrors}
                  comfortable={ticket.type_code === 'operation' || mirrorsOperation}
                  onSave={mirrorsOperation ? persistOperation : persist}
                  onDecided={() => {
                    reload();
                    if (mirrorsOperation) void reloadParent();
                  }}
                />
              </CardContent>
            </Card>
          )}

          {type && canEdit && !statusFollowsSteps && (
            <Card>
              <CardHeader>
                <CardTitle className="label-strip">{t('tickets.state')}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {[...type.statuses]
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
          )}

          {ticket.type_is_root && totals && (
            <Card>
              <CardHeader>
                <CardTitle className="label-strip">{t('totals.title')}</CardTitle>
              </CardHeader>
              <CardContent>
                <TotalsPanel totals={totals} />
              </CardContent>
            </Card>
          )}

          {ticket.type_is_root && (
            <ClosingPanel
              ticket={ticket}
              type={type}
              canEdit={canEdit}
              canSeal={can(PERMISSIONS.operationsSeal)}
              onChanged={reload}
            />
          )}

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
                      {!isLocked && (
                        <Can permission={PERMISSIONS.ticketsCreate}>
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
                        </Can>
                      )}
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

          {ticket.type_is_root && (
            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0">
                <CardTitle className="label-strip">
                  {t('tickets.children')} ({children.length})
                </CardTitle>
                {childTypes.length > 0 && !isLocked && (
                  <Can permission={PERMISSIONS.ticketsCreate}>
                    <Button size="sm" variant="outline" onClick={() => setCreatingChild(true)}>
                      <Plus className="h-4 w-4" />
                      {t('tickets.addChild')}
                    </Button>
                  </Can>
                )}
              </CardHeader>
              <CardContent>
                <TicketsList items={children} isLoading={false} compact />
              </CardContent>
            </Card>
          )}

          {(ticket.rule_hits?.length ?? 0) > 0 && (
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
            (canEditShared || canReviseRequest) && (
              <Card>
                <CardHeader>
                  <CardTitle className="label-strip">{t('passengers.client')}</CardTitle>
                </CardHeader>
                <CardContent>
                  <ClientSelect
                    ticketId={ticket.id}
                    clientId={ticket.client_id}
                    clientName={ticket.client_name}
                    readOnly={!canEditRequestForm}
                    onSaved={reload}
                  />
                </CardContent>
              </Card>
            )}

          {ticket.type_is_root && can(PERMISSIONS.invoicesView) && (
            <Card>
              <CardHeader>
                <CardTitle className="label-strip">{t('invoices.title')}</CardTitle>
              </CardHeader>
              <CardContent>
                <InvoicePanel
                  ticketId={ticket.id}
                  clientId={ticket.client_id}
                  canManage={can(PERMISSIONS.invoicesManage)}
                />
              </CardContent>
            </Card>
          )}

          {ticket.type_is_root && can(PERMISSIONS.calendarManage) && (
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

          {ticket.type_is_root && seesPeople && ticket.payload.passenger_mode !== 'counts' && (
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
                  expected={
                    ticket.payload.passenger_mode === 'people'
                      ? null
                      : operationHeadcount(ticket.payload)
                  }
                  readOnly={!canEdit}
                  onSaved={reload}
                />
              </CardContent>
            </Card>
          )}

          {((canEditRequestForm && shownLoose.length > 0) ||
            (mirrorsOperation && reportFields.length > 0)) && (
            <Card>
              <CardHeader>
                <CardTitle className="label-strip">{t('tickets.data')}</CardTitle>
              </CardHeader>
              <CardContent>
                <DynamicForm
                  fields={mirrorsOperation ? reportFields : shownLoose}
                  defaultValues={ticket.payload}
                  isSubmitting={isSubmitting}
                  readOnly={mirrorsOperation ? !canEdit : !canEditRequestForm}
                  serverErrors={fieldErrors}
                  comfortable={ticket.type_code === 'operation'}
                  operationHints={ticket.type_code === 'operation' && canEditRequestForm}
                  excludeTicketId={ticket.type_code === 'operation' ? ticket.id : undefined}
                  onSubmit={onSave}
                />
              </CardContent>
            </Card>
          )}
        </div>

        <aside className="min-w-0 space-y-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
          <Card>
            <CardHeader>
              <CardTitle className="label-strip">{t('attachments.title')}</CardTitle>
            </CardHeader>
            <CardContent>
              <AttachmentsPanel
                ticketId={ticket.id}
                files={ticket.files}
                readOnly={!canAttach}
                scan={scansReceipts(type?.fields)}
                onUploaded={reload}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="label-strip">{t('tickets.comments')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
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
              {canComment && (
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

          <Can permission={PERMISSIONS.auditView}>
            <Card>
              <CardHeader>
                <CardTitle className="label-strip">{t('audit.ticketTitle')}</CardTitle>
              </CardHeader>
              <CardContent>
                <AuditTimeline events={auditEvents} emptyLabel={t('audit.empty')} />
              </CardContent>
            </Card>
          </Can>
        </aside>
      </div>

      <NewTicketDialog
        open={creatingChild}
        types={childTypes}
        parentId={ticket.id}
        parentCode={ticket.code}
        parentFieldKeys={type?.fields.map((field) => field.key)}
        parentPayload={ticket.payload}
        initialTypeCode={expenseConcept ? 'expense' : undefined}
        initialPayload={expenseConcept ? { concept: expenseConcept } : undefined}
        onOpenChange={(open) => {
          setCreatingChild(open);
          if (!open) setExpenseConcept(null);
        }}
        onCreated={reload}
      />
    </section>
  );
}
