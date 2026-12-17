import { useEffect, useRef, useState } from 'react';
import { getClients } from '@/features/clients/api';
import { personFieldProblem } from '@/features/clients/personRules';
import { useCatalogOptions } from '@/features/catalogs/hooks/useCatalog';
import { Client } from '@/features/clients/types';
import { PERMISSIONS } from '@/shared/auth/permissions';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { useCan } from '@/shared/hooks/useCan';
import { useT } from '@/shared/hooks/useT';
import { notify } from '@/shared/utils/notify';
import { firstPassportTripIssue, passportTripCopy } from '../passengers/passportExpiry';
import { getPassengers } from '../api/ticketsApi';
import { DynamicValues } from '../schemas/dynamicSchema';
import { FieldDef, Passenger, PassengerFiles, Ticket } from '../types/ticket.types';
import { carriesPeople } from '../utils/operationRules';
import { ageReference } from '../utils/passengerMode';
import { scansReceipts } from '../utils/prepareFile';
import { AttachmentsPanel } from './AttachmentsPanel';
import { DynamicForm, DynamicFormHandle } from './DynamicForm';
import { DraftPeople } from './NewTicketDialog';

interface Props {
  ticket: Ticket;
  /** La operación de este vuelo. En un reporte es el ticket padre. */
  flight: Ticket | null;
  flightFields: FieldDef[];
  reportFields: FieldDef[];
  mayCorrect: boolean;
  /** Cliente y personas: requerimiento o corrección. Otro cargo no los toca. */
  showPeople: boolean;
  operationHints: boolean;
  fieldErrors?: Record<string, string>;
  isSubmitting: boolean;
  onClose: () => void;
  onSave: (input: {
    flightValues?: DynamicValues;
    reportValues?: DynamicValues;
    clientId?: string | null;
    people?: Passenger[];
  }) => Promise<boolean>;
  onUploaded: () => void;
}

function blankPerson(count: number): Passenger {
  return {
    id: `nuevo-${count}-${Date.now()}`,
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
  };
}

/**
 * Editar un ticket abre el mismo formulario con el que se creó la operación
 * (matrícula, servicio, condición, cliente y personas) y, si es un reporte,
 * también los campos del reporte.
 */
export function TicketEditDialog({
  ticket,
  flight,
  flightFields,
  reportFields,
  mayCorrect,
  showPeople,
  operationHints,
  fieldErrors,
  isSubmitting,
  onClose,
  onSave,
  onUploaded,
}: Props) {
  const t = useT();
  const { can } = useCan();
  const airports = useCatalogOptions('airports');
  const personFiles = useRef<Record<string, PassengerFiles>>({});
  const flightRef = useRef<DynamicFormHandle>(null);
  const reportRef = useRef<DynamicFormHandle>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [clientId, setClientId] = useState(flight?.client_id ?? '');
  const [people, setPeople] = useState<Passenger[]>([]);
  const [peopleReady, setPeopleReady] = useState(!showPeople);
  const [peopleLoaded, setPeopleLoaded] = useState(!showPeople);
  const showFlight = Boolean(flight && flightFields.length > 0);
  const showReport = reportFields.length > 0;

  useEffect(() => {
    if (!showPeople || !can(PERMISSIONS.clientsView)) return;
    void getClients({ is_active: true, limit: 100 }).then((res) => {
      if (res.ok) setClients(res.data.data);
    });
  }, [showPeople, can]);

  useEffect(() => {
    if (!flight || !showPeople) return;
    let cancelled = false;
    void getPassengers(flight.id).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setPeople(res.data);
        setPeopleLoaded(true);
      }
      setPeopleReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [flight, showPeople]);

  const save = async () => {
    const flightValues = showFlight ? await flightRef.current?.collect() : undefined;
    if (showFlight && !flightValues) return;
    const reportValues = showReport ? await reportRef.current?.collect() : undefined;
    if (showReport && !reportValues) return;
    const named = showPeople ? people.filter((person) => person.full_name.trim()) : [];
    if (showPeople && flightValues && carriesPeople(flightValues.service_type) && named.length < 1) {
      notify.toast.warning(t('tickets.service.needPeople'));
      return;
    }
    if (showPeople && flightValues) {
      const day = ageReference(typeof flightValues.date === 'string' ? flightValues.date : undefined);
      if (named.some((person) => personFieldProblem(person, day))) {
        notify.toast.warning(t('passengers.check'));
        return;
      }
      const abroad = [flightValues.origin, flightValues.destination, flightValues.alternate].some(
        (code) =>
          typeof code === 'string' &&
          airports.find((airport) => airport.value === code)?.extra === 'international',
      );
      const dayOf = (value: unknown) => (typeof value === 'string' ? value : null);
      const expired = firstPassportTripIssue(
        named,
        [dayOf(flightValues.date), dayOf(flightValues.destination_date), dayOf(flightValues.overnight_date), dayOf(flightValues.return_date)],
        abroad,
      );
      if (expired) {
        const copy = passportTripCopy(expired);
        notify.toast.warning(t(copy.key, copy.vars));
        return;
      }
    }
    const stamped = named.map((person) =>
      personFiles.current[person.id] ? { ...person, pending_files: personFiles.current[person.id] } : person,
    );
    const ok = await onSave({
      flightValues: flightValues ?? undefined,
      reportValues: reportValues ?? undefined,
      clientId: showPeople ? clientId || null : undefined,
      people: showPeople && peopleLoaded ? stamped : undefined,
    });
    if (ok) onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {t('common.edit')} · {ticket.code}
          </DialogTitle>
        </DialogHeader>
        {showFlight && flight && (
          <section className="space-y-4">
            {showReport && <h3 className="text-base font-medium">{flight.type_name}</h3>}
            <AttachmentsPanel
              ticketId={flight.id}
              files={flight.files}
              readOnly={false}
              scan={scansReceipts(flightFields)}
              onUploaded={onUploaded}
            />
            <DynamicForm
              ref={flightRef}
              fields={flightFields}
              defaultValues={flight.payload}
              readOnly={false}
              hideSubmit
              bypassFieldEdit={mayCorrect}
              serverErrors={fieldErrors}
              comfortable
              operationHints={operationHints}
              excludeTicketId={flight.id}
              animalPermit={{ ticketId: flight.id, files: flight.files, onUploaded }}
              inacPermit={{ ticketId: flight.id, files: flight.files, onUploaded }}
              watchPeople={people}
              onPeopleChange={setPeople}
              beforeKey="origin"
              before={
                showPeople ? (
                  <DraftPeople
                    showClient={can(PERMISSIONS.clientsView)}
                    canPickPeople={can(PERMISSIONS.personsView)}
                    clients={clients}
                    clientId={clientId}
                    onClient={setClientId}
                    people={people}
                    onPeople={setPeople}
                    onAdd={() => setPeople((prev) => [...prev, blankPerson(prev.length)])}
                    filesRef={personFiles}
                    live
                  />
                ) : undefined
              }
              onSubmit={() => undefined}
            />
          </section>
        )}
        {showReport && (
          <section className="space-y-4 border-t border-border pt-4">
            {showFlight && <h3 className="text-base font-medium">{ticket.type_name}</h3>}
            <DynamicForm
              ref={reportRef}
              fields={reportFields}
              defaultValues={ticket.payload}
              readOnly={false}
              hideSubmit
              bypassFieldEdit={mayCorrect}
              serverErrors={fieldErrors}
              onSubmit={() => undefined}
            />
          </section>
        )}
        <Button type="button" disabled={isSubmitting || (showPeople && !peopleReady)} onClick={() => void save()}>
          {t('common.save')}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
