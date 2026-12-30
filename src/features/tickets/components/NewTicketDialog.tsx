import { useEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { useWatch } from 'react-hook-form';
import { AttachmentInput, passengerWrite, readReceipt, savePassengers, uploadDraftPersonFiles } from '../api/ticketsApi';
import { createWithAttachments } from '../api/createWithAttachments';
import { getClients, getPersons } from '@/features/clients/api';
import { PersonFields, type PersonFileSlot } from '@/features/clients/components/PersonFields';
import { personFieldProblem } from '@/features/clients/personRules';
import { Client, Person } from '@/features/clients/types';
import { Passenger, PassengerFiles } from '../types/ticket.types';
import { useCatalogOptions } from '@/features/catalogs/hooks/useCatalog';
import { LabeledField } from '@/shared/components/form/LabeledField';
import { Select } from '@/shared/components/ui/select';
import { useCan } from '@/shared/hooks/useCan';
import { PERMISSIONS } from '@/shared/auth/permissions';
import { PendingFiles } from './PendingFiles';
import { scansReceipts, toAttachmentInput } from '../utils/prepareFile';
import { DynamicForm } from './DynamicForm';
import { Extraction, Ticket, TicketType } from '../types/ticket.types';
import { DynamicValues } from '../schemas/dynamicSchema';
import { firstPassportTripIssue, passportTripCopy, passportTripIssue } from '../passengers/passportExpiry';
import { carriesPeople, fboServicesBesideName, omitSystemFields, serviceCodes } from '../utils/operationRules';
import { ageReference, normalizePassengerRoute } from '../utils/passengerMode';
import { PassengerAge, PassengerCountLine } from './PassengerAge';
import { withLegOptions } from '../utils/routeLegs';
import { alreadyKnown, heldByParent } from '../utils/stepFields';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { Button } from '@/shared/components/ui/button';
import { useT } from '@/shared/hooks/useT';
import { useTypeAccess } from '@/shared/auth/typeAccess';
import { notify } from '@/shared/utils/notify';
import { cn } from '@/shared/utils/cn';
import { useAppSelector } from '@/shared/store/hooks';
import { newIdempotencyKey } from '@/shared/offline/idempotency';
import { submitOrQueue } from '@/shared/offline/queue';
import { offlineQueue } from '@/features/offline/queue';

interface Props {
  open: boolean;
  types: TicketType[];
  parentId?: string;
  parentCode?: string;
  /** Campos del vuelo padre. El hijo no vuelve a preguntar lo que el vuelo ya pide. */
  parentFieldKeys?: string[];
  parentPayload?: Record<string, unknown>;
  /** Abre directo en este tipo, por ejemplo el gasto que falta contabilizar. */
  initialTypeCode?: string;
  initialPayload?: Record<string, unknown>;
  onOpenChange: (open: boolean) => void;
  onCreated: (ticket?: Ticket) => void;
}

export function NewTicketDialog({
  open,
  types,
  parentId,
  parentCode,
  parentFieldKeys,
  parentPayload,
  initialTypeCode,
  initialPayload,
  onOpenChange,
  onCreated,
}: Props) {
  const t = useT();
  const userId = useAppSelector((st) => st.auth.user?.id);
  const { canForType } = useTypeAccess();
  const { can } = useCan();
  const airports = useCatalogOptions('airports');
  const [selected, setSelected] = useState<TicketType | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [clientId, setClientId] = useState('');
  const [people, setPeople] = useState<Passenger[]>([]);
  const [isSubmitting, setSubmitting] = useState(false);
  const [files, setFiles] = useState<AttachmentInput[]>([]);
  const [proposal, setProposal] = useState<Extraction | undefined>();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string> | undefined>();
  const [passengerGap, setPassengerGap] = useState<string | null>(null);
  const personFiles = useRef<Record<string, PassengerFiles>>({});
  const animalPermitFile = useRef<File | null>(null);
  const inacPermitFile = useRef<File | null>(null);

  // Con la primera foto el sistema lee el comprobante y propone el renglón.
  // Si no puede (ilegible, sin señal) la carga sigue siendo manual, sin trabar.
  const firstImage = files.find((f) => f.mime.startsWith('image/'));
  useEffect(() => {
    if (!selected || !firstImage || selected.is_root) {
      setProposal(undefined);
      return;
    }
    let cancelled = false;
    void readReceipt(selected.code, firstImage).then((res) => {
      if (cancelled) return;
      setProposal(res.ok && res.data.status === 'extracted' ? res.data : undefined);
      if (res.ok && res.data.status === 'unreadable')
        notify.toast.warning(t('tickets.readUnreadable'));
      // Sin lectura la carga sigue siendo manual, pero la persona debe saber por qué no hubo propuesta.
      if (!res.ok && res.status === 429) notify.toast.warning(t('errors.tooManyDetail'));
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, firstImage?.name, firstImage?.size]);

  const available = types.filter((type) => type.is_active && canForType('create', type.code));

  useEffect(() => {
    if (!open || !initialTypeCode) return;
    const match = available.find((type) => type.code === initialTypeCode);
    if (match) setSelected(match);
    // available cambia de identidad en cada render; el código basta para elegir el tipo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialTypeCode]);

  useEffect(() => {
    if (!open || !can(PERMISSIONS.clientsView)) return;
    void getClients({ is_active: true, limit: 100 }).then((res) => {
      if (res.ok) setClients(res.data.data);
    });
  }, [open, can]);

  const close = () => {
    setSelected(null);
    setFieldErrors(undefined);
    setFiles([]);
    setProposal(undefined);
    setClientId('');
    setPeople([]);
    personFiles.current = {};
    setPassengerGap(null);
    onOpenChange(false);
  };

  const blankPerson = (): Passenger => ({
    id: `nuevo-${people.length + 1}-${Date.now()}`,
    full_name: '',
    document: '',
    nationality: '',
    birth_date: '',
    is_foreign: false,
    is_minor: false,
    has_disability: false,
    needs_wheelchair: false,
    has_minor_permit: false,
    passport_number: '',
    passport_expires_on: '',
    birth_record: '',
    documents: [],
    travels_with_parents: true,
    notarized_permit: '',
    disability_note: '',
  });

  const internationalRoute = (values: DynamicValues) => {
    const codes = [values.origin, values.destination, values.alternate].filter(
      (code): code is string => typeof code === 'string' && code.length > 0,
    );
    return codes.some(
      (code) => airports.find((airport) => airport.value === code)?.extra === 'international',
    );
  };

  const onSubmit = async (values: DynamicValues) => {
    if (!selected) return;
    const filled = selected.is_root ? people.filter((p) => p.full_name.trim()) : [];
    if (selected.is_root && carriesPeople(values.service_type) && filled.length === 0) {
      notify.toast.warning(t('tickets.service.needPeople'));
      return;
    }
    const abroad = selected.is_root && internationalRoute(values);
    const personDay = ageReference(typeof values.date === 'string' ? values.date : undefined);
    const incomplete = filled.some((person) => personFieldProblem(person, personDay));
    if (incomplete) {
      notify.toast.warning(t('passengers.check'));
      return;
    }
    const dayOf = (value: unknown) => (typeof value === 'string' ? value : null);
    const expired = firstPassportTripIssue(
      filled,
      [dayOf(values.date), dayOf(values.destination_date), dayOf(values.overnight_date), dayOf(values.return_date)],
      abroad,
    );
    if (expired) {
      const copy = passportTripCopy(expired);
      notify.toast.warning(t(copy.key, copy.vars));
      return;
    }
    setSubmitting(true);
    const parentKeys = new Set(parentFieldKeys ?? []);
    const payload = omitSystemFields(
      selected.fields,
      Object.fromEntries(
        Object.entries(values).filter(([key]) => {
          const field = selected.fields.find((item) => item.key === key);
          return !field?.edit_permission || can(field.edit_permission);
        }),
      ),
    );
    for (const key of ['scope', 'actual_departure'] as const) {
      const field = selected.fields.find((item) => item.key === key);
      const inherited = parentPayload?.[key];
      if (
        field &&
        heldByParent(field, parentKeys, parentPayload) &&
        typeof inherited === 'string' &&
        inherited.trim() &&
        (payload[key] == null || payload[key] === '')
      ) {
        payload[key] = inherited.trim();
      }
    }
    if (selected.is_root) {
      // The list is who flies. Send the mode only when this type still has that field.
      if (selected.fields.some((field) => field.key === 'passenger_mode')) {
        payload.passenger_mode = 'people';
      } else {
        delete payload.passenger_mode;
      }
      for (const key of [
        'passengers',
        'passengers_adults',
        'passengers_minors',
        'passengers_seniors',
        'boarding',
      ]) {
        delete payload[key];
      }
    }
    const input = {
      type_code: selected.code,
      title: parentCode ? `${selected.name} · ${parentCode}` : selected.name,
      parent_id: parentId,
      assigned_role_id: selected.default_role_id,
      payload,
      client_id: selected.is_root && clientId ? clientId : undefined,
      passengers: filled.map((person) => passengerWrite(person, personDay)),
    };
    const key = newIdempotencyKey();
    const attachmentKey = selected.fields.find(
      (field) => field.key === 'attachments' && field.type === 'file',
    )?.key;
    const staged = attachmentKey
      ? files.map((file) => ({ ...file, field_key: attachmentKey }))
      : [...files];
    const permit = animalPermitFile.current;
    const inacPermit = inacPermitFile.current;
    if (permit && serviceCodes(payload.service_type).includes('live_animals')) {
      try {
        staged.push({ ...(await toAttachmentInput(permit)), field_key: 'animal_permit' });
      } catch {
        notify.toast.error(t('attachments.failed'));
        setSubmitting(false);
        return;
      }
    }
    if (inacPermit && payload.inac_permit === true) {
      try {
        staged.push({ ...(await toAttachmentInput(inacPermit)), field_key: 'inac_permit_file' });
      } catch {
        notify.toast.error(t('attachments.failed'));
        setSubmitting(false);
        return;
      }
    }
    // Una operación raíz no se difiere: su numeración correlativa la decide el
    // servidor y tiene que verla el resto del equipo al momento.
    const outcome = selected.is_root
      ? { queued: false as const, result: await createWithAttachments(input, staged, key) }
      : await submitOrQueue(
          offlineQueue,
          {
            key,
            kind: 'create_ticket',
            userId: userId ?? '',
            label:
              `${t('offline.kindCreate')}: ${selected.name}${parentCode ? ` · ${parentCode}` : ''}` +
              (files.length > 0 ? ` · ${t('offline.withFiles', { count: files.length })}` : ''),
            request: { body: input, attachments: staged },
          },
          () => createWithAttachments(input, staged, key),
        );
    setSubmitting(false);
    if (outcome.queued) {
      notify.toast.warning(t('offline.queued'));
      close();
      return;
    }
    const res = outcome.result;
    if (res.ok) {
      if (filled.length > 0) {
        const stamped = filled.map((person) =>
          personFiles.current[person.id]
            ? { ...person, pending_files: personFiles.current[person.id] }
            : person,
        );
        const saved = await savePassengers(
          res.data.id,
          stamped.map((person) => normalizePassengerRoute(person, values)),
          personDay,
        );
        if (!saved.ok) {
          notify.fromApiError(saved);
          onCreated(res.data);
          close();
          return;
        }
        const filesOk = await uploadDraftPersonFiles(res.data.id, stamped, saved.data, personDay);
        if (!filesOk) notify.toast.warning(t('persons.fileKept'));
      }
      notify.toast.success(t('tickets.createdOk'));
      onCreated(res.data);
      close();
      return;
    }
    setFieldErrors(res.fieldErrors ? { ...res.fieldErrors } : undefined);
    notify.fromApiError(res);
    // Si falló al subir un soporte, el registro ya pudo haberse creado.
    if (files.length > 0) onCreated();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => (v ? onOpenChange(true) : close())}>
      <DialogContent
        onPointerDownOutside={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => event.preventDefault()}
        className={cn(
          'max-h-[85vh] max-w-2xl overflow-y-auto',
          selected?.code === 'operation' &&
            'max-sm:left-0 max-sm:top-0 max-sm:h-[100dvh] max-sm:max-h-none max-sm:w-full max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-none',
        )}
      >
        <DialogHeader>
          <DialogTitle>{selected ? selected.name : t('tickets.new')}</DialogTitle>
        </DialogHeader>

        {!selected ? (
          <div className="grid gap-2 pt-4 sm:grid-cols-2">
            {available.map((type) => (
              <button
                key={type.id}
                type="button"
                onClick={() => setSelected(type)}
                className={cn(
                  'rounded-lg border border-border p-3 text-left hover:border-primary hover:bg-muted',
                )}
              >
                <p className="text-sm font-medium">{type.name}</p>
                {type.description && (
                  <p className="mt-0.5 text-xs text-muted-foreground">{type.description}</p>
                )}
                <p className="mt-2 text-xs text-muted-foreground">
                  {type.fields.length} {t('ticketTypes.fieldsShort')}
                  {type.default_role_name ? ` · ${type.default_role_name}` : ''}
                </p>
              </button>
            ))}
            {available.length === 0 && (
              <p className="col-span-full py-6 text-center text-sm text-muted-foreground">
                {t('tickets.noTypes')}
              </p>
            )}
          </div>
        ) : (
          <div className="pt-4">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="mb-3"
              onClick={() => setSelected(null)}
            >
              ‹ {t('common.back')}
            </Button>
            <PendingFiles
              files={files}
              onChange={setFiles}
              disabled={isSubmitting}
              scan={!selected.is_root && scansReceipts(selected.fields)}
              titleKey={selected.is_root ? 'attachments.operationTitle' : undefined}
            />
            {selected.is_root && !selected.fields.some((field) => field.key === 'origin') && (
              <DraftPeople
                showClient={can(PERMISSIONS.clientsView)}
                canPickPeople={can(PERMISSIONS.personsView)}
                clients={clients}
                clientId={clientId}
                onClient={setClientId}
                people={people}
                onPeople={setPeople}
                onAdd={() => setPeople((prev) => [...prev, blankPerson()])}
                filesRef={personFiles}
              />
            )}
            <DynamicForm
              fields={withLegOptions(fboServicesBesideName(selected.fields), parentPayload).filter(
                (field) =>
                  field.type !== 'file' &&
                  field.read_only !== true &&
                  field.key !== 'operated_minutes' &&
                  field.key !== 'actt' &&
                  !field.step_code &&
                  !alreadyKnown(field, selected.code) &&
                  !heldByParent(field, new Set(parentFieldKeys ?? []), parentPayload),
              )}
              defaultValues={initialPayload}
              isSubmitting={isSubmitting}
              proposal={proposal}
              serverErrors={fieldErrors}
              comfortable={selected.code === 'operation'}
              operationHints={selected.code === 'operation'}
              beforeKey={
                selected.fields.some((field) => field.key === 'origin') ? 'origin' : undefined
              }
              before={
                selected.is_root && selected.fields.some((field) => field.key === 'origin') ? (
                  <DraftPeople
                    showClient={can(PERMISSIONS.clientsView)}
                    canPickPeople={can(PERMISSIONS.personsView)}
                    clients={clients}
                    clientId={clientId}
                    onClient={setClientId}
                    people={people}
                    onPeople={setPeople}
                    onAdd={() => setPeople((prev) => [...prev, blankPerson()])}
                    filesRef={personFiles}
                    airports={airports}
                    live
                    onGap={setPassengerGap}
                  />
                ) : undefined
              }
              animalFileSink={animalPermitFile}
              inacFileSink={inacPermitFile}
              onSubmit={onSubmit}
              onCancel={close}
              watchPeople={selected.code === 'operation' ? people : undefined}
              onPeopleChange={selected.code === 'operation' ? setPeople : undefined}
              submitLabel="tickets.create"
              submitDisabled={passengerGap !== null}
              submitNote={passengerGap}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function LivePassengerGap({
  people,
  airports,
  onGap,
}: {
  people: Passenger[];
  airports: { value: string; extra?: string | null }[];
  onGap?: (message: string | null) => void;
}) {
  const t = useT();
  const origin = useWatch({ name: 'origin' });
  const destination = useWatch({ name: 'destination' });
  const alternate = useWatch({ name: 'alternate' });
  const date = useWatch({ name: 'date' });
  const destinationDate = useWatch({ name: 'destination_date' });
  const returnDate = useWatch({ name: 'return_date' });
  const named = people.filter((person) => person.full_name.trim());
  const international = [origin, destination, alternate].some(
    (code) => typeof code === 'string' && airports.some((airport) => airport.value === code && airport.extra === 'international'),
  );
  const passport = firstPassportTripIssue(named, [date, destinationDate, returnDate], international);
  const passportCopy = passport ? passportTripCopy(passport) : null;
  const passportText = passportCopy ? t(passportCopy.key, passportCopy.vars) : null;

  useEffect(() => {
    onGap?.(passportText);
    return () => onGap?.(null);
  }, [passportText, onGap]);

  return null;
}

function PassportHint({
  person,
  airports,
  className,
}: {
  person: Passenger;
  airports: { value: string; extra?: string | null }[];
  className?: string;
}) {
  const t = useT();
  const origin = useWatch({ name: 'origin' });
  const destination = useWatch({ name: 'destination' });
  const alternate = useWatch({ name: 'alternate' });
  const date = useWatch({ name: 'date' });
  const destinationDate = useWatch({ name: 'destination_date' });
  const returnDate = useWatch({ name: 'return_date' });
  const international = [origin, destination, alternate].some(
    (code) => typeof code === 'string' && airports.some((airport) => airport.value === code && airport.extra === 'international'),
  );
  const issue = passportTripIssue(person, [date, destinationDate, returnDate], international);
  if (!issue) return null;
  const copy = passportTripCopy(issue);
  return (
    <p className={cn('text-xs text-warning', className)} role="status" data-testid="passport-hint">
      {t(copy.key, copy.vars)}
    </p>
  );
}

export function DraftPeople(props: {
  showClient: boolean;
  canPickPeople: boolean;
  clients: Client[];
  clientId: string;
  onClient: (id: string) => void;
  people: Passenger[];
  onPeople: Dispatch<SetStateAction<Passenger[]>>;
  onAdd: () => void;
  filesRef?: MutableRefObject<Record<string, PassengerFiles>>;
  airports?: { value: string; label?: string; extra?: string | null }[];
  live?: boolean;
  onGap?: (message: string | null) => void;
}) {
  if (!props.live) return <PeopleEditor {...props} />;
  return <PeopleEditorInForm {...props} />;
}

function PeopleEditorInForm(props: Omit<PeopleEditorProps, 'flightDate'>) {
  const flightDate = useWatch({ name: 'date' });
  return (
    <PeopleEditor
      {...props}
      flightDate={typeof flightDate === 'string' ? flightDate : undefined}
    />
  );
}

interface PeopleEditorProps {
  showClient: boolean;
  canPickPeople: boolean;
  clients: Client[];
  clientId: string;
  onClient: (id: string) => void;
  people: Passenger[];
  onPeople: Dispatch<SetStateAction<Passenger[]>>;
  onAdd: () => void;
  filesRef?: MutableRefObject<Record<string, PassengerFiles>>;
  airports?: { value: string; label?: string; extra?: string | null }[];
  /** Compara el conteo de a bordo con la lista mientras se escribe. Solo dentro del formulario. */
  live?: boolean;
  onGap?: (message: string | null) => void;
  flightDate?: string;
}

function PeopleEditor({
  showClient,
  canPickPeople,
  clients,
  clientId,
  onClient,
  people,
  onPeople,
  onAdd,
  filesRef,
  airports = [],
  live,
  onGap,
  flightDate,
}: PeopleEditorProps) {
  const t = useT();
  const flightDay = ageReference(flightDate);
  const ownFiles = useRef<Record<string, PassengerFiles>>({});
  const files = filesRef ?? ownFiles;
  const keepFile = (id: string, slot: PersonFileSlot, file: File) => {
    const current = files.current[id] ?? { extras: [] };
    const extras = [...current.extras];
    if (slot === 'birth') files.current[id] = { ...current, birth: file, extras };
    else if (slot === 'permit') files.current[id] = { ...current, permit: file, extras };
    else if (slot === 'cedula') files.current[id] = { ...current, cedula: file, extras };
    else if (slot === 'passport') files.current[id] = { ...current, passport: file, extras };
    else {
      extras[Number(slot.slice(6))] = file;
      files.current[id] = { ...current, extras };
    }
  };
  const dropFile = (id: string, slot: PersonFileSlot) => {
    const current = files.current[id];
    if (!current) return;
    if (slot === 'permit') files.current[id] = { ...current, permit: undefined };
    else if (slot === 'cedula') files.current[id] = { ...current, cedula: undefined };
    else if (slot === 'passport') files.current[id] = { ...current, passport: undefined };
    else if (slot.startsWith('extra:')) {
      const extras = [...current.extras];
      extras.splice(Number(slot.slice(6)), 1);
      files.current[id] = { ...current, extras };
    }
  };
  const [saved, setSaved] = useState<Person[]>([]);
  const [savedReady, setSavedReady] = useState(false);
  const patch = (index: number, values: Partial<Passenger>) =>
    onPeople((prev) =>
      prev.map((person, item) => (item === index ? { ...person, ...values } : person)),
    );

  useEffect(() => {
    if (!canPickPeople || !clientId) {
      setSaved([]);
      setSavedReady(true);
      return;
    }
    let alive = true;
    setSavedReady(false);
    void getPersons({ client_id: clientId, is_active: true, limit: 100 }).then((res) => {
      if (!alive) return;
      setSaved(res.ok ? res.data.data : []);
      setSavedReady(true);
    });
    return () => {
      alive = false;
    };
  }, [canPickPeople, clientId]);

  const addSaved = (personId: string) => {
    const found = saved.find((person) => person.id === personId);
    if (!found) return;
    onPeople((prev) => {
      if (prev.some((row) => row.person_id === found.id)) return prev;
      const row: Passenger = {
        id: `persona-${found.id}`,
        person_id: found.id,
        full_name: found.full_name,
        document: found.document,
        nationality: found.nationality,
        birth_date: found.birth_date,
        is_foreign: found.is_foreign,
        is_minor: false,
        needs_wheelchair: false,
        has_minor_permit: false,
        passport_number: found.passport_number ?? '',
        passport_expires_on: found.passport_expires_on ?? '',
        birth_record: found.birth_record ?? '',
        documents: (found.documents ?? []).filter(
          (item) => !['cedula', 'passport', 'birth_record', 'notarized_permit'].includes(item.kind),
        ),
        travels_with_parents: found.travels_with_parents !== false,
        notarized_permit: found.notarized_permit ?? '',
        has_disability: Boolean(found.has_disability),
        disability_note: found.disability_note ?? '',
      };
      const blank = prev.findIndex((item) => !item.full_name.trim() && !item.person_id);
      if (blank >= 0)
        return prev.map((item, index) => (index === blank ? { ...row, id: item.id } : item));
      return [...prev, row];
    });
  };

  return (
    <div className="space-y-4">
      {showClient && (
        <label className="block space-y-1 text-sm">
          <span className="text-muted-foreground">{t('passengers.client')}</span>
          <Select value={clientId} onChange={(event) => onClient(event.target.value)}>
            <option value="">{t('passengers.noClient')}</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.code ? `${client.code} · ${client.full_name}` : client.full_name}
              </option>
            ))}
          </Select>
        </label>
      )}
      <div className="space-y-2">
        <p className="text-sm font-medium">{t('passengers.title')}</p>
        <PassengerCountLine
          births={people.filter((row) => row.full_name.trim()).map((row) => row.birth_date)}
          day={flightDay}
        />
        {live && <LivePassengerGap people={people} airports={airports} onGap={onGap} />}
        {canPickPeople && clientId && saved.length > 0 && (
          <LabeledField label={t('passengers.pickPerson')}>
            <Select
              aria-label={t('passengers.pickPerson')}
              value=""
              onChange={(event) => addSaved(event.target.value)}
            >
              <option value="">{t('passengers.pickPerson')}</option>
              {saved.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.full_name}
                  {person.document ? ` · ${person.document}` : ''}
                </option>
              ))}
            </Select>
          </LabeledField>
        )}
        {canPickPeople && clientId && savedReady && saved.length === 0 && (
          <p className="text-xs text-muted-foreground">{t('passengers.noSavedPeople')}</p>
        )}
        {canPickPeople && !clientId && (
          <p className="text-xs text-muted-foreground">{t('passengers.needClient')}</p>
        )}
        {people.map((row, index) =>
          row.person_id ? (
            <div key={row.id} className="space-y-2 rounded-md border border-border px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {row.full_name}
                  {row.document ? (
                    <span className="font-normal text-muted-foreground"> · {row.document}</span>
                  ) : null}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  onClick={() => onPeople((prev) => prev.filter((_, item) => item !== index))}
                >
                  {t('common.delete')}
                </Button>
              </div>
              <PassengerAge birth={row.birth_date} day={flightDay} />
              {live && <PassportHint person={row} airports={airports} className="mt-1" />}
            </div>
          ) : (
            <div key={row.id} className="space-y-2 rounded-md border border-border p-3">
              {(row.full_name.trim() || row.birth_date) && (
                <PassengerAge birth={row.birth_date} day={flightDay} />
              )}
              <PersonFields
                value={row}
                day={flightDay}
                onChange={(next) =>
                  patch(index, {
                    ...next,
                    nationality: next.nationality ?? '',
                    birth_date: next.birth_date ?? '',
                    passport_number: next.passport_number ?? '',
                    passport_expires_on: next.passport_expires_on ?? '',
                    birth_record: next.birth_record ?? '',
                    notarized_permit: next.notarized_permit ?? '',
                    disability_note: next.disability_note ?? '',
                    documents: next.documents ?? [],
                  })
                }
                onAttach={(slot, file) => keepFile(row.id, slot, file)}
                onForget={(slot) => dropFile(row.id, slot)}
                onRetype={(from, to) => {
                  if (!from.startsWith('extra:')) return;
                  const current = files.current[row.id];
                  if (!current) return;
                  const index = Number(from.slice(6));
                  const extras = [...current.extras];
                  const file = extras[index];
                  extras.splice(index, 1);
                  files.current[row.id] = { ...current, extras, [to]: file ?? current[to] };
                }}
              />
              {live && <PassportHint person={row} airports={airports} />}
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  onClick={() => onPeople((prev) => prev.filter((_, item) => item !== index))}
                >
                  {t('common.delete')}
                </Button>
              </div>
            </div>
          ),
        )}
        <Button type="button" size="sm" variant="outline" onClick={onAdd}>
          {t('passengers.add')}
        </Button>
      </div>
    </div>
  );
}
