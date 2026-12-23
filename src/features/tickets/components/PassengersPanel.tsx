import { useId, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { IdCard, Plus, Trash2, UserRound } from 'lucide-react';
import { getPassengers } from '../api/ticketsApi';
import { apiAxios } from '@/shared/api/api';
import { handleErrorAxios, handleMessageAxios, isSuccessfully } from '@/shared/api/handlers';
import { getClientPeople } from '../api/passengersApi';
import { getPersons } from '@/features/clients/api';
import { isStoredPersonFile, ViewPersonFile } from '@/features/clients/components/ViewPersonFile';
import { Person } from '@/features/clients/types';
import { cedulaShapeIssue, passportShapeIssue } from '@/features/clients/documentKind';
import {
  isMinor,
  isUnderTen,
  mergeDocuments,
} from '@/features/clients/personRules';
import { useAuth } from '@/shared/hooks/useAuth';
import { Attachment, Passenger } from '../types/ticket.types';
import { attachPassport, manifestFiles } from '../passengers/passport';
import { firstPassportTripIssue, passportTripCopy, passportTripIssue } from '../passengers/passportExpiry';
import { DateTimeField } from '@/shared/components/form/DateTimeField';
import { LabeledField } from '@/shared/components/form/LabeledField';
import { NationalityField } from '@/shared/components/form/NationalityField';
import { Select } from '@/shared/components/ui/select';
import { AttachmentRejected, toAttachmentInput } from '../utils/prepareFile';

const PERSON_FLAGS = [
  ['has_disability', 'passengers.disability'],
  ['needs_wheelchair', 'passengers.wheelchair'],
  ['has_minor_permit', 'passengers.minorPermit'],
] as const;
import { AttachmentImage } from './AttachmentImage';
import { OpenAttachment } from './OpenAttachment';
import { Input } from '@/shared/components/ui/input';
import { Switch } from '@/shared/components/ui/switch';
import { Textarea } from '@/shared/components/ui/textarea';
import { Button } from '@/shared/components/ui/button';
import { nationalityLabel } from '@/shared/data/nationalities';
import { useT } from '@/shared/hooks/useT';
import { notify } from '@/shared/utils/notify';
import {
  ageGroup,
  ageReference,
  asksWhoReturns,
  assignPersonAt,
  ridesOutbound,
  ridesReturn,
  setRide,
  normalizePassengerRoute,
  routePoints,
  showsItinerary,
} from '../utils/passengerMode';
import { AirportPeople } from './AirportPeople';
import { PassengerAge, PassengerCountLine } from './PassengerAge';

function docLabel(kind: string): string {
  if (
    kind === 'cedula' ||
    kind === 'passport' ||
    kind === 'birth_record' ||
    kind === 'notarized_permit' ||
    kind === 'other'
  ) {
    return `passengers.doc.${kind}`;
  }
  return 'passengers.doc.other';
}

function passengerBody(person: Passenger, day: string) {
  const minor = isMinor(person.birth_date, day);
  const withParents = minor ? person.travels_with_parents !== false : null;
  return {
    full_name: person.full_name,
    document: person.document,
    nationality: person.nationality || undefined,
    birth_date: person.birth_date || undefined,
    is_foreign: Boolean(person.is_foreign),
    passport_number: person.passport_number || undefined,
    passport_expires_on: person.passport_expires_on || undefined,
    person_id: person.person_id || undefined,
    passport_file_id: person.passport_file_id || undefined,
    is_minor: Boolean(person.is_minor),
    has_disability: Boolean(person.has_disability),
    needs_wheelchair: Boolean(person.needs_wheelchair),
    has_minor_permit: Boolean(person.has_minor_permit),
    birth_record: person.birth_record || undefined,
    documents: person.documents ?? [],
    travels_with_parents: withParents,
    notarized_permit:
      minor && withParents === false ? person.notarized_permit || undefined : undefined,
    disability_note: person.has_disability ? person.disability_note || undefined : undefined,
    traveled: person.traveled ?? null,
    alights_at: person.alights_at || undefined,
    boards_at: person.boards_at || undefined,
    leg: person.leg || undefined,
  };
}

async function putPassengers(ticketId: string, people: Passenger[], day: string) {
  try {
    const res = await apiAxios.put({
      url: `/tickets/${ticketId}/passengers/`,
      data: { passengers: people.map((person) => passengerBody(person, day)) } as never,
    });
    if (isSuccessfully(res.status)) return { ok: true as const, data: res.data as Passenger[] };
    return handleMessageAxios(res.data);
  } catch (e) {
    return handleErrorAxios(e as never);
  }
}

function withSavedFiles(person: Passenger, directory: Person[]): Passenger {
  const saved = directory.find((item) => item.id === person.person_id);
  if (!saved?.documents?.length) return person;
  const documents = (person.documents ?? []).map((doc) => ({ ...doc }));
  for (const doc of saved.documents) {
    const same = documents.find((item) => item.kind === doc.kind && item.number === doc.number);
    if (same) {
      if (!same.file_name && doc.file_name) same.file_name = doc.file_name;
      continue;
    }
    const byKind =
      doc.kind === 'other'
        ? undefined
        : documents.find((item) => item.kind === doc.kind && !item.file_name);
    if (byKind && doc.file_name) {
      byKind.file_name = doc.file_name;
      continue;
    }
    documents.push({ ...doc });
  }
  return { ...person, documents };
}

function DocumentList({ person, ticketId }: { person: Passenger; ticketId: string }) {
  const t = useT();
  const docs = mergeDocuments(person);
  if (docs.length === 0 && !person.passport_file_id) return null;

  return (
    <div className="rounded-md border border-border px-3 py-2" data-testid="passenger-documents">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {t('passengers.documents')}
      </p>
      <ul className="mt-1 space-y-1 text-sm">
        {docs.map((doc) => (
          <li key={`${doc.kind}-${doc.number}`} className="flex flex-wrap items-center gap-2">
            <span className="data min-w-0 flex-1">
              {t(docLabel(doc.kind))}: {doc.number}
              {doc.kind === 'passport' && person.passport_expires_on
                ? ` · ${person.passport_expires_on}`
                : ''}
            </span>
            {doc.attachment_id && (
              <OpenAttachment ticketId={ticketId} fileId={doc.attachment_id} name={doc.number} />
            )}
            {person.person_id && isStoredPersonFile(doc.file_name) ? (
              <ViewPersonFile personId={person.person_id} stored={doc.file_name} name={doc.number} />
            ) : null}
          </li>
        ))}
        {person.passport_file_id && (
          <li className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1">{t('passengers.passport')}</span>
            <OpenAttachment
              ticketId={ticketId}
              fileId={person.passport_file_id}
              name={t('passengers.passport')}
            />
          </li>
        )}
      </ul>
    </div>
  );
}

function ManifestMark({
  traveled,
  enabled,
  onChange,
}: {
  traveled?: boolean | null;
  enabled: boolean;
  onChange: (traveled: boolean) => void;
}) {
  const t = useT();
  const group = useId();
  return (
    <fieldset className="space-y-1" disabled={!enabled}>
      <legend className="text-sm font-medium">{t('passengers.manifestMark')}</legend>
      <label className="flex min-h-11 items-center gap-2 text-base">
        <input
          type="radio"
          name={group}
          checked={traveled === true}
          onChange={() => onChange(true)}
        />
        {t('passengers.traveled')}
      </label>
      <label className="flex min-h-11 items-center gap-2 text-base">
        <input
          type="radio"
          name={group}
          checked={traveled === false}
          onChange={() => onChange(false)}
        />
        {t('passengers.didNotTravel')}
      </label>
      {!enabled && <p className="text-xs text-muted-foreground">{t('passengers.manifestCrew')}</p>}
    </fieldset>
  );
}

export interface ManifestRegistration {
  save: () => Promise<boolean>;
}

export interface PassengersPanelProps {
  ticketId: string;
  /** Valor inicial; la lista vigente se pide al servidor. */
  passengers?: Passenger[];
  /** Soportes de la operación: de ahí salen el manifiesto firmado y los pasaportes. */
  files?: Attachment[];
  clientId?: string;
  international?: boolean;
  /** Días del vuelo (salida, destino, regreso). El pasaporte tiene que cubrir el último. */
  tripDates?: Array<string | null | undefined>;
  /** Día de salida. Con él, la fecha de nacimiento dice si es menor, adulto o de tercera edad. */
  flightDate?: string;
  /** Paradas y destino, en orden. Si hay más de uno, cada persona elige dónde se baja. */
  landings?: { value: string; label: string }[];
  /** La salida real ya está anotada: el manifiesto queda como salió. */
  departed?: boolean;
  /** Ruta de la operación: condición, origen, escalas y destino. */
  route?: Record<string, unknown>;
  places?: { value: string; label: string }[];
  readOnly?: boolean;
  /** Solo quién viajó. El alta de la persona sigue en el panel completo. */
  marksOnly?: boolean;
  registrationRef?: Ref<ManifestRegistration>;
  refreshKey?: string;
  /** Quien registra Planificación puede marcar el manifiesto, aunque no sea el rol Piloto. */
  onSaved: () => void;
}

/**
 * Manifiesto de pasajeros como dato, no como foto.
 *
 * La imagen del manifiesto firmado se sigue guardando entre los comprobantes;
 * esto es lo que permite responder en qué vuelos viajó una persona sin abrir
 * las fotos una por una.
 */
export function PassengersPanel({
  ticketId,
  passengers = [],
  files = [],
  clientId,
  international,
  tripDates = [],
  flightDate,
  landings = [],
  departed,
  route = {},
  readOnly,
  marksOnly = false,
  registrationRef,
  refreshKey,
  onSaved,
}: PassengersPanelProps) {
  const t = useT();
  const { user } = useAuth();
  const crew = user?.role_code === 'pilot' || user?.role_code === 'copilot';
  const day = ageReference(flightDate);
  const [rows, setRows] = useState<Passenger[]>(passengers);
  const [manifestStatus, setManifestStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [directory, setDirectory] = useState<Person[]>([]);
  const [directoryReady, setDirectoryReady] = useState(false);
  const [isSaving, setSaving] = useState(false);
  const [uploadingIndex, setUploadingIndex] = useState<number | null>(null);
  const passportInput = useRef<HTMLInputElement>(null);
  const passportTarget = useRef<number>(-1);
  const manifest = manifestFiles(files)[0];

  // El manifiesto es su propio recurso: no viene dentro del ticket. Lo que la persona ya empezó a
  // escribir no se pisa con una respuesta que llega tarde.
  const edited = useRef(false);
  useEffect(() => {
    let current = true;
    setManifestStatus('loading');
    void getPassengers(ticketId).then((res) => {
      if (!current) return;
      setManifestStatus(res.ok ? 'ready' : 'error');
      if (res.ok && !edited.current) setRows(res.data);
    });
    return () => {
      current = false;
    };
  }, [ticketId, refreshKey]);

  useEffect(() => {
    if (!clientId) {
      setDirectory([]);
      setDirectoryReady(true);
      return;
    }
    let current = true;
    setDirectoryReady(false);
    void (async () => {
      const scoped = await getClientPeople(ticketId);
      if (!current) return;
      if (scoped.ok) {
        setDirectory(scoped.data);
        setDirectoryReady(true);
        return;
      }
      // The published API still lists people only through the directory.
      const listed = await getPersons({ client_id: clientId, is_active: true, limit: 100 });
      if (!current) return;
      setDirectory(listed.ok ? listed.data.data : []);
      setDirectoryReady(true);
    })();
    return () => {
      current = false;
    };
  }, [clientId, ticketId]);

  const passportOf = (p: Passenger) => files.find((f) => f.id === p.passport_file_id);

  const uploadPassport = async (file: File | undefined) => {
    const index = passportTarget.current;
    if (!file || index < 0) return;
    setUploadingIndex(index);
    try {
      const input = await toAttachmentInput(file);
      const res = await attachPassport({ id: ticketId, files }, rows, index, input);
      if (!res.ok) {
        notify.fromApiError(res);
        return;
      }
      // Sin esto la fila local no conoce el enlace y el siguiente "Guardar" lo borraría.
      setRows(res.data);
      notify.toast.success(t('passengers.passportSaved'));
      onSaved();
    } catch (e) {
      notify.toast.error(
        e instanceof AttachmentRejected ? t(e.messageKey, e.vars) : t('attachments.failed'),
      );
    } finally {
      setUploadingIndex(null);
    }
  };

  const manifestBlock = (
    <div className="mb-3 flex items-center gap-3" data-testid="manifest-block">
      {manifest ? (
        <AttachmentImage
          ticketId={ticketId}
          fileId={manifest.id}
          name={manifest.name}
          zoom
          className="h-16 w-16 rounded-md border border-border"
        />
      ) : null}
      <p className="text-xs text-muted-foreground">
        {manifest ? t('passengers.manifestSigned') : t('passengers.manifestMissing')}
      </p>
    </div>
  );

  const set = (index: number, patch: Partial<Passenger>) => {
    edited.current = true;
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };

  const frozen = Boolean(readOnly || departed);
  const markEnabled = !readOnly && crew;

  const add = () => {
    edited.current = true;
    setRows((prev) => [
      ...prev,
      {
        id: `nuevo-${prev.length + 1}`,
        full_name: '',
        document: '',
        nationality: '',
        birth_date: '',
        is_foreign: false,
        birth_record: '',
        documents: [],
        travels_with_parents: true,
        notarized_permit: '',
        disability_note: '',
        traveled: null,
        passport_number: '',
        passport_expires_on: '',
        is_minor: false,
        has_disability: false,
        needs_wheelchair: false,
        has_minor_permit: false,
      },
    ]);
  };

  const save = async (registering = false): Promise<boolean> => {
    const limpio = rows.filter((r) => r.full_name.trim());
    const incomplete = limpio.some((p) => {
      const minor = isMinor(p.birth_date, day);
      const underTen = isUnderTen(p.birth_date, day);
      const needsCedula = !p.is_foreign && !underTen && !p.document.trim();
      const needsPassport = Boolean(p.is_foreign || international) && !p.passport_number?.trim();
      const needsExpiry = Boolean(international) && !p.passport_expires_on;
      const needsRecord = (underTen || (minor && !p.is_foreign)) && !p.birth_record?.trim();
      const needsPermit = minor && p.travels_with_parents === false && !p.notarized_permit?.trim();
      const needsNote = Boolean(p.has_disability) && !p.disability_note?.trim();
      return (
        !p.nationality?.trim() ||
        !p.birth_date ||
        needsCedula ||
        needsPassport ||
        needsExpiry ||
        needsRecord ||
        needsPermit ||
        needsNote
      );
    });
    if (incomplete || limpio.length !== rows.length) {
      notify.toast.warning(t('passengers.check'));
      return false;
    }
    const expired = firstPassportTripIssue(limpio, tripDates, international === true);
    if (expired) {
      const copy = passportTripCopy(expired);
      notify.toast.warning(t(copy.key, copy.vars));
      return false;
    }
    setSaving(true);
    const res = await putPassengers(
      ticketId,
      limpio.map((person) => normalizePassengerRoute(person, route)),
      day,
    );
    setSaving(false);
    if (!res.ok) {
      notify.fromApiError(res);
      return false;
    }
    setRows(res.data);
    edited.current = false;
    if (!registering) {
      notify.toast.success(t('passengers.saved'));
      onSaved();
    }
    return true;
  };

  useImperativeHandle(registrationRef, () => ({
    async save() {
      if (manifestStatus === 'loading') {
        notify.toast.warning(t('common.loading'));
        return false;
      }
      if (manifestStatus === 'error') {
        const res = await getPassengers(ticketId);
        if (!res.ok) {
          notify.fromApiError(res);
          return false;
        }
        setRows(res.data);
        setManifestStatus('ready');
        if (res.data.length === 0 || res.data.every((person) => person.traveled != null)) return true;
        notify.toast.warning(t('passengers.confirmTravel'));
        return false;
      }
      if (rows.some((person) => person.traveled == null)) {
        notify.toast.warning(t('passengers.confirmTravel'));
        return false;
      }
      return !edited.current || save(true);
    },
  }));

  if (marksOnly) {
    const listed = rows.filter((row) => row.full_name.trim());
    return (
      <div className="space-y-2" data-testid="planning-manifest">
        <p className="text-sm font-medium">{t('passengers.manifestMark')}</p>
        {manifestStatus !== 'ready' ? (
          <p className="text-sm text-muted-foreground" role="status">
            {t(manifestStatus === 'loading' ? 'common.loading' : 'passengers.manifestLoadError')}
          </p>
        ) : listed.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('passengers.empty')}</p>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {listed.map((person) => (
              <li key={person.id} className="space-y-2 px-3 py-3">
                <p className="text-sm font-medium">
                  {person.full_name}
                  {person.document ? (
                    <span className="font-normal text-muted-foreground"> · {person.document}</span>
                  ) : null}
                </p>
                {(person.boards_at || person.alights_at) && (
                  <p className="text-xs text-muted-foreground">
                    {[person.boards_at, person.alights_at].filter(Boolean).join(' → ')}
                  </p>
                )}
                {markEnabled ? (
                  <ManifestMark
                    traveled={person.traveled}
                    enabled
                    onChange={(traveled) => set(rows.indexOf(person), { traveled })}
                  />
                ) : (
                  <p className="text-sm">
                    {person.traveled == null ? t('passengers.travelPending') : person.traveled ? t('passengers.traveled') : t('passengers.didNotTravel')}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
        {!registrationRef && markEnabled && listed.length > 0 && (
          <Button size="sm" disabled={isSaving} onClick={() => void save()}>
            {t('common.save')}
          </Button>
        )}
      </div>
    );
  }

  const named = rows.filter((row) => row.full_name.trim());
  const countLine = (
    <PassengerCountLine births={named.map((row) => row.birth_date)} day={day} />
  );

  const departedNote = departed ? (
    <p className="text-sm text-muted-foreground" data-testid="passenger-departed">
      {t('passengers.departed')}
    </p>
  ) : null;

  if (frozen) {
    if (rows.length === 0) {
      return (
        <div className="space-y-2">
          {manifestBlock}
          {countLine}
          {departedNote}
          <p className="text-sm text-muted-foreground">{t('passengers.empty')}</p>
        </div>
      );
    }
    return (
      <div className="space-y-2">
        {manifestBlock}
        {countLine}
        {departedNote}
        <ul className="divide-y divide-border rounded-lg border border-border">
          {rows.map((p) => {
            const shown = withSavedFiles(p, directory);
            const facts = [
              [t('passengers.nationality'), p.nationality ? nationalityLabel(p.nationality) : ''],
              [t('passengers.birthDate'), p.birth_date],
              [
                t('passengers.classified'),
                p.birth_date
                  ? t(`passengers.group.${ageGroup(p.birth_date, day)}`)
                  : t('passengers.unclassified'),
              ],
              [
                t('passengers.leg'),
                p.leg === 'out'
                  ? t('passengers.legOut')
                  : p.leg === 'back'
                    ? t('passengers.legBack')
                    : p.leg === 'both'
                      ? t('passengers.legBoth')
                      : '',
              ],
              [t('passengers.boards'), p.boards_at],
              [
                t('passengers.alights'),
                p.alights_at || (landings.length > 1 ? t('passengers.alightsFinal') : ''),
              ],
              [t('passengers.foreign'), p.is_foreign ? t('common.yes') : t('common.no')],
              ...PERSON_FLAGS.filter(([key]) => p[key]).map(([, label]) => [t(label), t('common.yes')] as const),
            ].filter(([, value]) => value);
            return (
              <li key={p.id} className="space-y-2 px-3 py-3">
                <div className="flex items-center gap-2">
                  <UserRound className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 text-sm font-medium">{p.full_name}</span>
                  {passportOf(shown) && (
                    <AttachmentImage
                      ticketId={ticketId}
                      fileId={shown.passport_file_id as string}
                      name={t('passengers.passport')}
                      zoom
                      className="h-10 w-10 rounded border border-border"
                    />
                  )}
                </div>
                <DocumentList person={shown} ticketId={ticketId} />
                <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                  {facts.map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-[11px] text-muted-foreground">{label}</dt>
                      <dd className="data text-sm">{value}</dd>
                    </div>
                  ))}
                </dl>
                {crew && !readOnly ? (
                  <ManifestMark
                    traveled={p.traveled}
                    enabled
                    onChange={(traveled) => set(rows.indexOf(p), { traveled })}
                  />
                ) : (
                  <p className="text-sm">
                    {t('passengers.manifestMark')}:{' '}
                    {p.traveled == null ? t('passengers.travelPending') : p.traveled ? t('passengers.traveled') : t('passengers.didNotTravel')}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
        {crew && !readOnly && (
          <Button size="sm" disabled={isSaving} onClick={() => void save()}>
            {t('common.save')}
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {manifestBlock}
      {countLine}
      <input
        ref={passportInput}
        data-testid="passport-file-input"
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          void uploadPassport(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {clientId && directory.length > 0 && (
        <LabeledField label={t('passengers.pickPerson')}>
          <Select
            aria-label={t('passengers.pickPerson')}
            value=""
            onChange={(e) => {
              const found = directory.find((p) => p.id === e.target.value);
              if (!found || found.flight_status === 'unfit') {
                if (found) notify.toast.warning(t('passengers.unfit'));
                return;
              }
              edited.current = true;
              setRows((prev) => [
                ...prev,
                {
                  id: `nuevo-${prev.length + 1}`,
                  person_id: found.id,
                  full_name: found.full_name,
                  document: found.document,
                  nationality: found.nationality,
                  birth_date: found.birth_date,
                  is_foreign: found.is_foreign,
                  passport_number: found.passport_number ?? '',
                  passport_expires_on: found.passport_expires_on ?? '',
                  birth_record: found.birth_record ?? '',
                  documents: found.documents ?? [],
                  travels_with_parents: found.travels_with_parents !== false,
                  notarized_permit: found.notarized_permit ?? '',
                  has_disability: Boolean(found.has_disability),
                  disability_note: found.disability_note ?? '',
                  traveled: null,
                },
              ]);
            }}
          >
            <option value="">{t('passengers.pickPerson')}</option>
            {directory.map((p) => (
              <option key={p.id} value={p.id} disabled={p.flight_status === 'unfit'}>
                {p.full_name}
                {p.document ? ` · ${p.document}` : ''}
                {p.flight_status === 'unfit' ? ` · ${t('passengers.unfit')}` : ''}
              </option>
            ))}
          </Select>
        </LabeledField>
      )}
      {clientId && directoryReady && directory.length === 0 && (
        <p className="text-xs text-muted-foreground">{t('passengers.noSavedPeople')}</p>
      )}
      {!clientId && (
        <p className="text-xs text-muted-foreground">{t('passengers.needClient')}</p>
      )}
      {rows.map((row, index) =>
        row.person_id ? (
          <div key={row.id} className="space-y-2 rounded-md border border-border px-3 py-2">
            <div className="flex items-center gap-2">
            <UserRound className="h-4 w-4 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {row.full_name}
              {row.document ? (
                <span className="font-normal text-muted-foreground"> · {row.document}</span>
              ) : null}
            </span>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={t('common.delete')}
              title={t('common.delete')}
              onClick={() => {
                edited.current = true;
                setRows((prev) => prev.filter((_, i) => i !== index));
              }}
            >
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
            </div>
            <PassengerAge birth={row.birth_date} day={day} />
            <DocumentList person={withSavedFiles(row, directory)} ticketId={ticketId} />
            {(isUnderTen(row.birth_date, day) || (isMinor(row.birth_date, day) && !row.is_foreign)) && (
              <LabeledField label={t('passengers.birthRecord')}>
                <Input
                  placeholder={t('passengers.birthRecord')}
                  aria-label={t('passengers.birthRecord')}
                  value={row.birth_record ?? ''}
                  onChange={(event) => set(index, { birth_record: event.target.value })}
                />
              </LabeledField>
            )}
            {row.has_disability && (
              <LabeledField label={t('passengers.disabilityType')}>
                <Textarea
                  rows={3}
                  maxLength={200}
                  placeholder={t('passengers.disabilityType')}
                  aria-label={t('passengers.disabilityType')}
                  value={row.disability_note ?? ''}
                  onChange={(event) => set(index, { disability_note: event.target.value })}
                />
              </LabeledField>
            )}
            {isMinor(row.birth_date, day) && (
              <label className="flex min-h-11 items-center justify-between gap-3 text-base">
                <span>{t('passengers.travelsWithParents')}</span>
                <Switch
                  aria-label={t('passengers.travelsWithParents')}
                  checked={row.travels_with_parents !== false}
                  onChange={(checked) => set(index, { travels_with_parents: checked })}
                />
              </label>
            )}
            {isMinor(row.birth_date, day) && row.travels_with_parents === false && (
              <LabeledField label={t('passengers.notarizedPermit')}>
                <Input
                  placeholder={t('passengers.notarizedPermit')}
                  aria-label={t('passengers.notarizedPermit')}
                  value={row.notarized_permit ?? ''}
                  onChange={(event) => set(index, { notarized_permit: event.target.value })}
                />
              </LabeledField>
            )}
            <ManifestMark
              traveled={row.traveled}
              enabled={crew}
              onChange={(traveled) => set(index, { traveled })}
            />
          </div>
        ) : (
        <div key={row.id} className="space-y-2 rounded-md border border-border p-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-start">
            <div className="grid gap-2 sm:grid-cols-3">
              <LabeledField label={t('passengers.name')}>
                <Input
                  placeholder={t('passengers.name')}
                  value={row.full_name}
                  onChange={(e) => set(index, { full_name: e.target.value })}
                />
              </LabeledField>
              {!isUnderTen(row.birth_date, day) && (
              <LabeledField label={t('passengers.document')}>
                <Input
                  placeholder={t('passengers.document')}
                  value={row.document}
                  aria-invalid={cedulaShapeIssue(row.document)}
                  className={cedulaShapeIssue(row.document) ? 'data border-destructive' : 'data'}
                  onChange={(e) => set(index, { document: e.target.value })}
                />
                {cedulaShapeIssue(row.document) && (
                  <p className="mt-1 text-xs text-destructive">{t('persons.cedulaFormat')}</p>
                )}
              </LabeledField>
              )}
              <LabeledField label={t('passengers.nationality')}>
                <NationalityField
                  value={row.nationality ?? ''}
                  onChange={(nationality) => set(index, { nationality })}
                />
              </LabeledField>
              <LabeledField label={t('passengers.birthDate')}>
                <DateTimeField
                  kind="date"
                  yearFirst
                  ariaLabel={t('passengers.birthDate')}
                  value={row.birth_date ?? ''}
                  onChange={(birth_date) => set(index, { birth_date })}
                />
              </LabeledField>
              {(row.full_name.trim() || row.birth_date) && (
                <PassengerAge birth={row.birth_date} day={day} />
              )}
              {(isUnderTen(row.birth_date, day) || (isMinor(row.birth_date, day) && !row.is_foreign)) && (
                <LabeledField label={t('passengers.birthRecord')}>
                  <Input
                    placeholder={t('passengers.birthRecord')}
                    aria-label={t('passengers.birthRecord')}
                    value={row.birth_record ?? ''}
                    onChange={(event) => set(index, { birth_record: event.target.value })}
                  />
                </LabeledField>
              )}
              <LabeledField label={t('passengers.passportNumber')}>
                <Input
                  placeholder={t('passengers.passportNumber')}
                  maxLength={12}
                  aria-invalid={passportShapeIssue(row.passport_number)}
                  value={row.passport_number ?? ''}
                  className={passportShapeIssue(row.passport_number) ? 'data border-destructive' : 'data'}
                  onChange={(e) =>
                    set(index, {
                      passport_number: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12),
                    })
                  }
                />
                {passportShapeIssue(row.passport_number) && (
                  <p className="mt-1 text-xs text-destructive">{t('persons.passportFormat')}</p>
                )}
              </LabeledField>
              <LabeledField label={t('passengers.passportExpires')}>
                <DateTimeField
                  kind="date"
                  ariaLabel={t('passengers.passportExpires')}
                  value={row.passport_expires_on ?? ''}
                  onChange={(passport_expires_on) => set(index, { passport_expires_on })}
                />
              </LabeledField>
              {(() => {
                const issue = passportTripIssue(row, tripDates, international === true);
                if (!issue) return null;
                const copy = passportTripCopy(issue);
                return (
                  <p className="text-xs text-warning sm:col-span-3" role="status">
                    {t(copy.key, copy.vars)}
                  </p>
                );
              })()}
            </div>
            <div className="flex items-center gap-1">
            {passportOf(row) && (
              <AttachmentImage
                ticketId={ticketId}
                fileId={row.passport_file_id as string}
                name={t('passengers.passport')}
                zoom
                className="h-9 w-9 rounded border border-border"
              />
            )}
            <Button
              size="icon"
              variant="ghost"
              title={t('passengers.passport')}
              aria-label={t('passengers.passport')}
              disabled={uploadingIndex !== null || !row.full_name.trim() || !row.document.trim()}
              onClick={() => {
                passportTarget.current = index;
                passportInput.current?.click();
              }}
            >
              <IdCard className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={t('common.delete')}
              title={t('common.delete')}
              onClick={() => {
                edited.current = true;
                setRows((prev) => prev.filter((_, i) => i !== index));
              }}
            >
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
            </div>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-base">
            <input
              type="checkbox"
              className="h-11 w-11 min-h-11 min-w-11 accent-[hsl(var(--primary))]"
              checked={Boolean(row.is_foreign)}
              onChange={(event) => set(index, { is_foreign: event.target.checked })}
            />
            {t('passengers.foreign')}
            {international ? ` · ${t('passengers.passportExpires')}` : ''}
          </label>
          {isMinor(row.birth_date, day) && (
            <label className="flex min-h-11 items-center justify-between gap-3 text-base">
              <span>{t('passengers.travelsWithParents')}</span>
              <Switch
                aria-label={t('passengers.travelsWithParents')}
                checked={row.travels_with_parents !== false}
                onChange={(checked) => set(index, { travels_with_parents: checked })}
              />
            </label>
          )}
          {isMinor(row.birth_date, day) && row.travels_with_parents === false && (
            <LabeledField label={t('passengers.notarizedPermit')}>
              <Input
                placeholder={t('passengers.notarizedPermit')}
                aria-label={t('passengers.notarizedPermit')}
                value={row.notarized_permit ?? ''}
                onChange={(event) => set(index, { notarized_permit: event.target.value })}
              />
            </LabeledField>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            {PERSON_FLAGS.map(([key, label]) => (
              <label key={key} className="flex min-h-11 items-center gap-2 text-base">
                <input
                  type="checkbox"
                  className="h-11 w-11 min-h-11 min-w-11 accent-[hsl(var(--primary))]"
                  checked={Boolean(row[key])}
                  onChange={(event) => set(index, { [key]: event.target.checked })}
                />
                {t(label)}
              </label>
            ))}
          </div>
          {row.has_disability && (
            <LabeledField label={t('passengers.disabilityType')}>
              <Textarea
                rows={3}
                maxLength={200}
                placeholder={t('passengers.disabilityType')}
                aria-label={t('passengers.disabilityType')}
                value={row.disability_note ?? ''}
                onChange={(event) => set(index, { disability_note: event.target.value })}
              />
            </LabeledField>
          )}
          <DocumentList person={withSavedFiles(row, directory)} ticketId={ticketId} />
          <ManifestMark
            traveled={row.traveled}
            enabled={crew}
            onChange={(traveled) => set(index, { traveled })}
          />
        </div>
        ),
      )}

      {asksWhoReturns(route) && (
        <div className="grid gap-3 rounded-md border border-border p-3">
          <AirportPeople
            pointId="out"
            legend={t('passengers.onOutbound')}
            people={rows}
            points={routePoints(route)}
            isChecked={(person) => ridesOutbound(person)}
            onToggle={(personId, on) => {
              edited.current = true;
              setRows((prev) => prev.map((person) => (person.id === personId ? setRide(person, 'out', on) : person)));
            }}
          />
          <AirportPeople
            pointId="back"
            legend={t('passengers.onReturn')}
            people={rows}
            points={routePoints(route)}
            isChecked={(person) => ridesReturn(person)}
            onToggle={(personId, on) => {
              edited.current = true;
              setRows((prev) => prev.map((person) => (person.id === personId ? setRide(person, 'back', on) : person)));
            }}
          />
        </div>
      )}
      {showsItinerary(route) && (
        <div className="grid gap-3 rounded-md border border-border p-3">
          {routePoints(route).map((point) => {
            const role =
              point.role === 'origin'
                ? t('passengers.pointOrigin')
                : point.role === 'destination'
                  ? t('passengers.pointDestination')
                  : t('passengers.pointStop', { n: (point.index ?? 0) + 1 });
            const where = point.code || t('passengers.pointMissing');
            return (
              <AirportPeople
                key={point.id}
                pointId={point.id}
                heading={`${role} · ${where}`}
                people={rows}
                points={routePoints(route)}
                onToggle={(personId, on) => {
                  edited.current = true;
                  const points = routePoints(route);
                  setRows((prev) =>
                    prev.map((person) =>
                      person.id === personId ? assignPersonAt(person, points, point.id, on) : person,
                    ),
                  );
                }}
              />
            );
          })}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={add}>
          <Plus className="h-4 w-4" />
          {t('passengers.add')}
        </Button>
        <Button size="sm" disabled={isSaving} onClick={() => void save()}>
          {t('common.save')}
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">{t('passengers.hint')}</p>
    </div>
  );
}
