import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { useWatch } from 'react-hook-form';
import { AttachmentInput, readReceipt, savePassengers } from '../api/ticketsApi';
import { createWithAttachments } from '../api/createWithAttachments';
import { getClients, getPersons } from '@/features/clients/api';
import { Client, Person } from '@/features/clients/types';
import { Passenger } from '../types/ticket.types';
import { useCatalogOptions } from '@/features/catalogs/hooks/useCatalog';
import { DateTimeField } from '@/shared/components/form/DateTimeField';
import { LabeledField } from '@/shared/components/form/LabeledField';
import { NationalityField } from '@/shared/components/form/NationalityField';
import { Select } from '@/shared/components/ui/select';
import { Input } from '@/shared/components/ui/input';
import { useCan } from '@/shared/hooks/useCan';
import { PERMISSIONS } from '@/shared/auth/permissions';
import { PendingFiles } from './PendingFiles';
import { scansReceipts } from '../utils/prepareFile';
import { DynamicForm } from './DynamicForm';
import { Extraction, TicketType } from '../types/ticket.types';
import { DynamicValues } from '../schemas/dynamicSchema';
import { firstPassportTripIssue, passportTripCopy, passportTripIssue } from '../passengers/passportExpiry';
import { fboServicesBesideName, headcountTotal, omitSystemFields } from '../utils/operationRules';
import { listOwnsPeople } from '../utils/passengerMode';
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
  onCreated: () => void;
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
  });

  const personFlags = [
    ['has_disability', 'passengers.disability'],
    ['needs_wheelchair', 'passengers.wheelchair'],
    ['has_minor_permit', 'passengers.minorPermit'],
  ] as const;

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
    const listed = listOwnsPeople(values.passenger_mode, filled.length);
    const expected = selected.is_root
      ? headcountTotal(
          values.passengers_adults,
          values.passengers_minors,
          values.passengers_seniors,
        )
      : null;
    if (!listed && expected !== null && filled.length !== expected) {
      notify.toast.warning(t('passengers.mustMatch', { count: expected, current: filled.length }));
      return;
    }
    const abroad = selected.is_root && internationalRoute(values);
    const incomplete = filled.some(
      (p) =>
        !p.nationality?.trim() ||
        !p.birth_date ||
        (!p.is_foreign && !p.document.trim()) ||
        (p.is_foreign && !p.passport_number?.trim()) ||
        (abroad && (!p.passport_number?.trim() || !p.passport_expires_on)),
    );
    if (incomplete) {
      notify.toast.warning(t('passengers.check'));
      return;
    }
    const dayOf = (value: unknown) => (typeof value === 'string' ? value : null);
    const expired = firstPassportTripIssue(
      filled,
      [dayOf(values.date), dayOf(values.destination_date), dayOf(values.return_date)],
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
    if (filled.length > 0 && payload.passenger_mode !== 'counts') {
      payload.passenger_mode = 'people';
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
      passengers: filled.map((person) => ({
        full_name: person.full_name,
        document: person.document,
        nationality: person.nationality,
        birth_date: person.birth_date,
        is_foreign: Boolean(person.is_foreign),
        passport_number: person.passport_number || undefined,
        passport_expires_on: person.passport_expires_on || undefined,
        person_id: person.person_id,
        is_minor: Boolean(person.is_minor),
        has_disability: Boolean(person.has_disability),
        needs_wheelchair: Boolean(person.needs_wheelchair),
        has_minor_permit: Boolean(person.has_minor_permit),
      })),
    };
    const key = newIdempotencyKey();
    // Una operación raíz no se difiere: su numeración correlativa la decide el
    // servidor y tiene que verla el resto del equipo al momento.
    const outcome = selected.is_root
      ? { queued: false as const, result: await createWithAttachments(input, files, key) }
      : await submitOrQueue(
          offlineQueue,
          {
            key,
            kind: 'create_ticket',
            userId: userId ?? '',
            label:
              `${t('offline.kindCreate')}: ${selected.name}${parentCode ? ` · ${parentCode}` : ''}` +
              (files.length > 0 ? ` · ${t('offline.withFiles', { count: files.length })}` : ''),
            request: { body: input, attachments: files },
          },
          () => createWithAttachments(input, files, key),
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
        const saved = await savePassengers(res.data.id, filled);
        if (!saved.ok) {
          notify.fromApiError(saved);
          onCreated();
          close();
          return;
        }
      }
      notify.toast.success(t('tickets.createdOk'));
      onCreated();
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
            {!selected.is_root && (
              <PendingFiles
                files={files}
                onChange={setFiles}
                disabled={isSubmitting}
                scan={scansReceipts(selected.fields)}
              />
            )}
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
                flags={personFlags}
              />
            )}
            <DynamicForm
              fields={fboServicesBesideName(selected.fields).filter(
                (field) =>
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
                    flags={personFlags}
                    airports={airports}
                    live
                    onGap={setPassengerGap}
                  />
                ) : undefined
              }
              onSubmit={onSubmit}
              onCancel={close}
              watchPeople={selected.code === 'operation' ? people : undefined}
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
  const mode = useWatch({ name: 'passenger_mode' });
  const adults = useWatch({ name: 'passengers_adults' });
  const minors = useWatch({ name: 'passengers_minors' });
  const seniors = useWatch({ name: 'passengers_seniors' });
  const origin = useWatch({ name: 'origin' });
  const destination = useWatch({ name: 'destination' });
  const alternate = useWatch({ name: 'alternate' });
  const date = useWatch({ name: 'date' });
  const destinationDate = useWatch({ name: 'destination_date' });
  const returnDate = useWatch({ name: 'return_date' });
  const expected = headcountTotal(adults, minors, seniors);
  const named = people.filter((person) => person.full_name.trim());
  const headcount =
    !listOwnsPeople(mode, named.length) && expected !== null && named.length !== expected
      ? t('passengers.mustMatch', { count: expected, current: named.length })
      : null;
  const international = [origin, destination, alternate].some(
    (code) => typeof code === 'string' && airports.some((airport) => airport.value === code && airport.extra === 'international'),
  );
  const passport = firstPassportTripIssue(named, [date, destinationDate, returnDate], international);
  const passportCopy = passport ? passportTripCopy(passport) : null;
  const passportText = passportCopy ? t(passportCopy.key, passportCopy.vars) : null;
  const message = [headcount, passportText].filter(Boolean).join(' ');

  useEffect(() => {
    onGap?.(message || null);
    return () => onGap?.(null);
  }, [message, onGap]);

  if (!headcount) return null;
  return (
    <p className="text-sm text-warning" role="status" data-testid="passenger-gap">
      {headcount}
    </p>
  );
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

function DraftPeople(props: {
  showClient: boolean;
  canPickPeople: boolean;
  clients: Client[];
  clientId: string;
  onClient: (id: string) => void;
  people: Passenger[];
  onPeople: Dispatch<SetStateAction<Passenger[]>>;
  onAdd: () => void;
  flags: readonly (readonly ['has_disability' | 'needs_wheelchair' | 'has_minor_permit', string])[];
  airports?: { value: string; extra?: string | null }[];
  live?: boolean;
  onGap?: (message: string | null) => void;
}) {
  if (!props.live) return <PeopleEditor {...props} mode={undefined} />;
  return <PeopleEditorInForm {...props} />;
}

function PeopleEditorInForm(props: Omit<PeopleEditorProps, 'mode'>) {
  const mode = useWatch({ name: 'passenger_mode' });
  return <PeopleEditor {...props} mode={typeof mode === 'string' ? mode : undefined} />;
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
  flags: readonly (readonly ['has_disability' | 'needs_wheelchair' | 'has_minor_permit', string])[];
  airports?: { value: string; extra?: string | null }[];
  /** Compara el conteo de a bordo con la lista mientras se escribe. Solo dentro del formulario. */
  live?: boolean;
  onGap?: (message: string | null) => void;
  mode?: string;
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
  flags,
  airports = [],
  live,
  onGap,
  mode,
}: PeopleEditorProps) {
  const t = useT();
  const [saved, setSaved] = useState<Person[]>([]);
  const [savedReady, setSavedReady] = useState(false);
  const patch = (index: number, values: Partial<Passenger>) =>
    onPeople((prev) =>
      prev.map((person, item) => (item === index ? { ...person, ...values } : person)),
    );

  useEffect(() => {
    if (mode !== 'counts') return;
    onPeople((prev) => (prev.length === 0 ? prev : []));
  }, [mode, onPeople]);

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
        has_disability: false,
        needs_wheelchair: false,
        has_minor_permit: false,
        passport_number: found.passport_number ?? '',
        passport_expires_on: found.passport_expires_on ?? '',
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
      {mode !== 'counts' && (
      <div className="space-y-2">
        <p className="text-sm font-medium">{t('passengers.title')}</p>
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
            <div key={row.id} className="rounded-md border border-border px-3 py-2">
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
              {live && <PassportHint person={row} airports={airports} className="mt-1" />}
            </div>
          ) : (
            <div
              key={row.id}
              className="grid gap-2 rounded-md border border-border p-3 sm:grid-cols-2"
            >
              <LabeledField label={t('passengers.name')}>
                <Input
                  placeholder={t('passengers.name')}
                  value={row.full_name}
                  onChange={(event) => patch(index, { full_name: event.target.value })}
                />
              </LabeledField>
              <LabeledField label={t('passengers.document')}>
                <Input
                  placeholder={t('passengers.document')}
                  value={row.document}
                  onChange={(event) => patch(index, { document: event.target.value })}
                />
              </LabeledField>
              <LabeledField label={t('passengers.nationality')}>
                <NationalityField
                  value={row.nationality ?? ''}
                  onChange={(nationality) => patch(index, { nationality })}
                />
              </LabeledField>
              <LabeledField label={t('passengers.birthDate')}>
                <DateTimeField
                  kind="date"
                  yearFirst
                  ariaLabel={t('passengers.birthDate')}
                  value={row.birth_date ?? ''}
                  onChange={(birth_date) => patch(index, { birth_date })}
                />
              </LabeledField>
              <div className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
                <label className="flex min-h-10 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    checked={Boolean(row.is_foreign)}
                    onChange={(event) => patch(index, { is_foreign: event.target.checked })}
                  />
                  {t('passengers.foreign')}
                </label>
                {flags.map(([key, label]) => (
                  <label key={key} className="flex min-h-10 items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      checked={Boolean(row[key])}
                      onChange={(event) => patch(index, { [key]: event.target.checked })}
                    />
                    {t(label)}
                  </label>
                ))}
              </div>
              <div className="grid gap-2 sm:col-span-2 sm:grid-cols-2">
                <LabeledField label={t('passengers.passportNumber')}>
                  <Input
                    placeholder={t('passengers.passportNumber')}
                    value={row.passport_number ?? ''}
                    onChange={(event) => patch(index, { passport_number: event.target.value })}
                  />
                </LabeledField>
                <LabeledField label={t('passengers.passportExpires')}>
                  <DateTimeField
                    kind="date"
                    ariaLabel={t('passengers.passportExpires')}
                    value={row.passport_expires_on ?? ''}
                    onChange={(passport_expires_on) => patch(index, { passport_expires_on })}
                  />
                </LabeledField>
                {live && (
                  <div className="sm:col-span-2">
                    <PassportHint person={row} airports={airports} />
                  </div>
                )}
              </div>
              <div className="flex justify-end sm:col-span-2">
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
      )}
    </div>
  );
}
