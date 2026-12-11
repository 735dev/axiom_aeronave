import { useEffect, useRef, useState } from 'react';
import { IdCard, Plus, Trash2, UserRound } from 'lucide-react';
import { getPassengers, savePassengers } from '../api/ticketsApi';
import { getClientPeople } from '../api/passengersApi';
import { getPersons } from '@/features/clients/api';
import { Person } from '@/features/clients/types';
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
import { Input } from '@/shared/components/ui/input';
import { Button } from '@/shared/components/ui/button';
import { nationalityLabel } from '@/shared/data/nationalities';
import { useT } from '@/shared/hooks/useT';
import { notify } from '@/shared/utils/notify';
import { ageGroup } from '../utils/passengerMode';

interface Props {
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
  /** Personas elegidas en la operación. El manifiesto tiene que nombrar exactamente esas. */
  expected?: number | null;
  readOnly?: boolean;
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
  expected,
  readOnly,
  onSaved,
}: Props) {
  const t = useT();
  const [rows, setRows] = useState<Passenger[]>(passengers);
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
    void getPassengers(ticketId).then((res) => {
      if (current && res.ok && !edited.current) setRows(res.data);
    });
    return () => {
      current = false;
    };
  }, [ticketId]);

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

  const counted = typeof expected === 'number';
  const atCapacity = counted && rows.length >= (expected as number);

  const refuseExtra = () => {
    notify.toast.warning(
      t('passengers.listFull', { count: expected as number }),
    );
  };

  const add = () => {
    if (atCapacity) {
      refuseExtra();
      return;
    }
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
        passport_number: '',
        passport_expires_on: '',
        is_minor: false,
        has_disability: false,
        needs_wheelchair: false,
        has_minor_permit: false,
      },
    ]);
  };

  const save = async () => {
    const limpio = rows.filter((r) => r.full_name.trim());
    const incomplete = limpio.some(
      (p) =>
        !p.nationality?.trim() ||
        !p.birth_date ||
        (!p.is_foreign && !p.document.trim()) ||
        (p.is_foreign && !p.passport_number?.trim()) ||
        (international && (!p.passport_number?.trim() || !p.passport_expires_on)),
    );
    if (counted && rows.length !== expected) {
      notify.toast.warning(t('passengers.mustMatch', { count: expected, current: rows.length }));
      return;
    }
    if (incomplete || limpio.length !== rows.length) {
      notify.toast.warning(t('passengers.check'));
      return;
    }
    const expired = firstPassportTripIssue(limpio, tripDates, international === true);
    if (expired) {
      const copy = passportTripCopy(expired);
      notify.toast.warning(t(copy.key, copy.vars));
      return;
    }
    setSaving(true);
    const res = await savePassengers(ticketId, limpio);
    setSaving(false);
    if (!res.ok) {
      notify.fromApiError(res);
      return;
    }
    setRows(res.data);
    notify.toast.success(t('passengers.saved'));
    onSaved();
  };

  const countLine = counted ? (
    <p className="text-sm text-muted-foreground" data-testid="passenger-count">
      {t('passengers.countOf', { current: rows.length, count: expected })}
    </p>
  ) : null;

  if (readOnly) {
    if (rows.length === 0) {
      return (
        <div className="space-y-2">
          {manifestBlock}
          {countLine}
          <p className="text-sm text-muted-foreground">{t('passengers.empty')}</p>
        </div>
      );
    }
    return (
      <div className="space-y-2">
        {manifestBlock}
        {countLine}
        <ul className="divide-y divide-border rounded-lg border border-border">
          {rows.map((p) => {
            const facts = [
              [t('passengers.nationality'), p.nationality ? nationalityLabel(p.nationality) : ''],
              [t('passengers.birthDate'), p.birth_date],
              [
                t('passengers.classified'),
                p.birth_date && flightDate
                  ? t(`passengers.group.${ageGroup(p.birth_date, flightDate)}`)
                  : '',
              ],
              [
                t('passengers.alights'),
                p.alights_at || (landings.length > 1 ? t('passengers.alightsFinal') : ''),
              ],
              [t('passengers.document'), p.document],
              [t('passengers.passportNumber'), p.passport_number],
              [t('passengers.passportExpires'), p.passport_expires_on],
              [t('passengers.foreign'), p.is_foreign ? t('common.yes') : t('common.no')],
              ...PERSON_FLAGS.filter(([key]) => p[key]).map(([, label]) => [t(label), t('common.yes')] as const),
            ].filter(([, value]) => value);
            return (
              <li key={p.id} className="space-y-2 px-3 py-3">
                <div className="flex items-center gap-2">
                  <UserRound className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 text-sm font-medium">{p.full_name}</span>
                  {passportOf(p) && (
                    <AttachmentImage
                      ticketId={ticketId}
                      fileId={p.passport_file_id as string}
                      name={t('passengers.passport')}
                      zoom
                      className="h-10 w-10 rounded border border-border"
                    />
                  )}
                </div>
                <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-2">
                  {facts.map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-[11px] text-muted-foreground">{label}</dt>
                      <dd className="data text-sm">{value}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            );
          })}
        </ul>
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
              if (!found) return;
              if (atCapacity) {
                refuseExtra();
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
                },
              ]);
            }}
          >
            <option value="">{t('passengers.pickPerson')}</option>
            {directory.map((p) => (
              <option key={p.id} value={p.id}>
                {p.full_name}
                {p.document ? ` · ${p.document}` : ''}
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
          <div key={row.id} className="flex items-center gap-2 rounded-md border border-border px-3 py-2">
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
              <LabeledField label={t('passengers.document')}>
                <Input
                  className="data"
                  placeholder={t('passengers.document')}
                  value={row.document}
                  onChange={(e) => set(index, { document: e.target.value })}
                />
              </LabeledField>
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
              {row.birth_date && flightDate && (
                <p className="self-end text-sm text-muted-foreground">
                  {t('passengers.classified')}: {t(`passengers.group.${ageGroup(row.birth_date, flightDate)}`)}
                </p>
              )}
              {landings.length > 1 && (
                <LabeledField label={t('passengers.alights')}>
                  <Select
                    aria-label={t('passengers.alights')}
                    value={row.alights_at ?? ''}
                    onChange={(event) => set(index, { alights_at: event.target.value })}
                  >
                    <option value="">{t('passengers.alightsFinal')}</option>
                    {landings.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </Select>
                </LabeledField>
              )}
              <LabeledField label={t('passengers.passportNumber')}>
                <Input
                  className="data"
                  placeholder={t('passengers.passportNumber')}
                  value={row.passport_number ?? ''}
                  onChange={(e) => set(index, { passport_number: e.target.value })}
                />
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
        </div>
        ),
      )}

      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={atCapacity} onClick={add}>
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
