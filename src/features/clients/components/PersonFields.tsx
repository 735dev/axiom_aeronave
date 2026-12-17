import { useRef, type ReactNode } from 'react';
import { isStoredPersonFile, ViewPersonFile } from './ViewPersonFile';
import { isMinor, isUnderTen, isVenezuelan } from '../personRules';
import { cedulaShapeIssue, DocKind, passportShapeIssue, readDocument, writeDocument } from '../documentKind';
import { DateTimeField } from '@/shared/components/form/DateTimeField';
import { LabeledField } from '@/shared/components/form/LabeledField';
import { NationalityField } from '@/shared/components/form/NationalityField';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { Select } from '@/shared/components/ui/select';
import { Switch } from '@/shared/components/ui/switch';
import { Textarea } from '@/shared/components/ui/textarea';
import { useT } from '@/shared/hooks/useT';

export interface PersonFieldValue {
  full_name: string;
  nationality?: string;
  birth_date?: string;
  is_foreign?: boolean;
  document?: string;
  passport_number?: string | null;
  passport_expires_on?: string | null;
  birth_record?: string | null;
  documents?: { kind: string; number: string; label?: string | null; file_name?: string | null }[];
  travels_with_parents?: boolean | null;
  notarized_permit?: string | null;
  has_disability?: boolean;
  disability_note?: string | null;
  flight_status?: 'fit' | 'unfit' | string | null;
  is_active?: boolean;
}

export type PersonFileSlot = 'birth' | 'permit' | 'cedula' | 'passport' | `extra:${number}`;

interface Props {
  value: PersonFieldValue;
  onChange: (next: PersonFieldValue) => void;
  /** Día con el que se calcula si es menor. */
  day: string;
  /** Estatus del directorio: activo y apto para volar. */
  showDirectory?: boolean;
  /** Person already saved. Its archived files can be opened. */
  personId?: string;
  onAttach?: (slot: PersonFileSlot, file: File) => void;
  /** El archivo deja de aplicar, por ejemplo al marcar que viaja con los padres. */
  onForget?: (slot: PersonFileSlot) => void;
  /** Un archivo suelto pasa a ser la cédula o el pasaporte. */
  onRetype?: (from: PersonFileSlot, to: 'cedula' | 'passport') => void;
}

function fileLabel(file: File): string {
  return file.name.slice(0, 80);
}

export function AttachRow({
  label,
  name,
  required,
  disabled,
  onFile,
  onRemove,
  view,
  leading,
}: {
  label: string;
  name?: string | null;
  required?: boolean;
  disabled?: boolean;
  onFile: (file: File) => void;
  onRemove?: () => void;
  view?: ReactNode;
  leading?: ReactNode;
}) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const shown = name?.trim() ?? '';
  return (
    <div className="flex items-center gap-2 rounded-lg border border-input bg-secondary px-3 py-2">
      {leading}
      <div className="min-w-0 flex-1">
        <p className="text-sm">{label}</p>
        <p className={`truncate text-xs ${shown ? 'text-foreground' : 'text-muted-foreground'}`}>
          {shown || (required ? t('persons.fileRequired') : t('persons.noFile'))}
        </p>
      </div>
      {view}
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      >
        {t('persons.attachFile')}
      </Button>
      {onRemove ? (
        <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
          {t('persons.removeDocument')}
        </Button>
      ) : null}
      <input
        ref={inputRef}
        className="sr-only"
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,.webp"
        aria-label={label}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) onFile(file);
        }}
      />
    </div>
  );
}

/** Los mismos datos de una persona, en el módulo y en el vuelo. */
const STORED_KINDS = new Set(['cedula', 'passport', 'birth_record', 'notarized_permit']);
const FILE_KINDS = ['cedula', 'passport', 'other'] as const;

function IdentityFile({
  label,
  saved,
  personId,
  doc,
  onFile,
}: {
  label: string;
  saved: string;
  personId?: string;
  doc?: { number: string; label?: string | null; file_name?: string | null };
  onFile: (file: File) => void;
}) {
  const pending = doc?.label?.trim();
  const storedName = doc?.file_name;
  return (
    <AttachRow
      label={label}
      name={isStoredPersonFile(storedName) ? saved : pending || ''}
      onFile={onFile}
      view={
        personId && isStoredPersonFile(storedName) ? (
          <ViewPersonFile personId={personId} stored={storedName} name={doc?.label || doc?.number || label} />
        ) : null
      }
    />
  );
}

function officialCedula(value: PersonFieldValue): string {
  const current = readDocument(value.document ?? '', Boolean(value.is_foreign));
  if (current.kind === 'P') return '';
  const written = writeDocument(current.kind, current.number);
  return /^[VE]\d{6,9}$/.test(written) ? written : '';
}

export function PersonFields({ value, onChange, day, showDirectory, personId, onAttach, onForget, onRetype }: Props) {
  const t = useT();
  const minor = isMinor(value.birth_date, day);
  const underTen = isUnderTen(value.birth_date, day);
  const current = readDocument(value.document ?? '', Boolean(value.is_foreign));
  const askRecord = underTen || (minor && (current.kind === 'V' || isVenezuelan(value.nationality)));
  const askPermit = minor && value.travels_with_parents === false;
  const documents = value.documents ?? [];

  const setKind = (kind: DocKind) => {
    onChange({
      ...value,
      is_foreign: kind !== 'V',
      document: writeDocument(kind, underTen ? '' : current.number),
    });
  };

  return (
    <div className="space-y-3">
      <LabeledField label={t('persons.name')}>
        <Input
          placeholder={t('persons.name')}
          value={value.full_name}
          onChange={(event) => onChange({ ...value, full_name: event.target.value })}
        />
      </LabeledField>
      <LabeledField label={t('persons.nationality')}>
        <NationalityField
          value={value.nationality ?? ''}
          onChange={(nationality) => onChange({ ...value, nationality })}
        />
      </LabeledField>
      <LabeledField label={t('persons.birthDate')}>
        <DateTimeField
          kind="date"
          yearFirst
          ariaLabel={t('persons.birthDate')}
          value={value.birth_date ?? ''}
          onChange={(birth_date) =>
            onChange({
              ...value,
              birth_date,
              document: isUnderTen(birth_date, day) ? writeDocument(current.kind, '') : value.document,
            })
          }
        />
      </LabeledField>
      <LabeledField label={t('persons.documentKind')}>
        <Select
          aria-label={t('persons.documentKind')}
          value={current.kind}
          onChange={(event) => {
            const kind: DocKind = event.target.value === 'E' ? 'E' : event.target.value === 'P' ? 'P' : 'V';
            setKind(kind);
          }}
        >
          <option value="V">{t('persons.kind.V')}</option>
          <option value="E">{t('persons.kind.E')}</option>
          <option value="P">{t('persons.kind.P')}</option>
        </Select>
        <p className="mt-1 text-xs text-muted-foreground">
          {t(underTen ? `persons.hint.underTen.${current.kind}` : `persons.hint.${current.kind}`)}
        </p>
      </LabeledField>
      {!underTen && current.kind !== 'P' && (
        <LabeledField label={t('persons.document')}>
          <Input
            inputMode="numeric"
            maxLength={9}
            aria-label={t('persons.document')}
            aria-invalid={cedulaShapeIssue(current.number)}
            placeholder={t('persons.documentNumber')}
            value={current.number}
            className={cedulaShapeIssue(current.number) ? 'data border-destructive' : 'data'}
            onChange={(event) => {
              const pasted = event.target.value.trim().toUpperCase().match(/^(?:CE|([VE]))(.*)$/);
              const nextKind: DocKind = pasted?.[1] === 'E' ? 'E' : pasted?.[1] === 'V' ? 'V' : current.kind;
              const number = (pasted ? pasted[2] ?? '' : event.target.value).replace(/\D/g, '').slice(0, 9);
              onChange({
                ...value,
                is_foreign: nextKind !== 'V',
                document: writeDocument(nextKind, number),
              });
            }}
          />
          {cedulaShapeIssue(current.number) && (
            <p className="mt-1 text-xs text-destructive">{t('persons.cedulaFormat')}</p>
          )}
        </LabeledField>
      )}
      <LabeledField label={t('persons.passport')}>
        <Input
          maxLength={12}
          aria-invalid={passportShapeIssue(value.passport_number)}
          placeholder={t('persons.passport')}
          value={value.passport_number ?? ''}
          className={passportShapeIssue(value.passport_number) ? 'data border-destructive' : 'data'}
          onChange={(event) =>
            onChange({
              ...value,
              passport_number: event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12),
            })
          }
        />
        {passportShapeIssue(value.passport_number) && (
          <p className="mt-1 text-xs text-destructive">{t('persons.passportFormat')}</p>
        )}
      </LabeledField>
      <LabeledField label={t('persons.passportExpires')}>
        <DateTimeField
          kind="date"
          ariaLabel={t('persons.passportExpires')}
          value={value.passport_expires_on ?? ''}
          onChange={(passport_expires_on) => onChange({ ...value, passport_expires_on })}
        />
      </LabeledField>
      {minor && (
        <label className="flex min-h-11 items-center justify-between gap-3 text-base">
          <span>{t('persons.travelsWithParents')}</span>
          <Switch
            aria-label={t('persons.travelsWithParents')}
            checked={value.travels_with_parents !== false}
            onChange={(checked) => {
              if (checked) onForget?.('permit');
              onChange({
                ...value,
                travels_with_parents: checked,
                notarized_permit: checked ? '' : value.notarized_permit,
              });
            }}
          />
        </label>
      )}
      <label className="flex min-h-11 items-center justify-between gap-3 text-base">
        <span>{t('persons.disability')}</span>
        <Switch
          aria-label={t('persons.disability')}
          checked={Boolean(value.has_disability)}
          onChange={(checked) =>
            onChange({
              ...value,
              has_disability: checked,
              disability_note: checked ? value.disability_note : '',
            })
          }
        />
      </label>
      {value.has_disability && (
        <LabeledField label={t('persons.disabilityType')}>
          <Textarea
            rows={3}
            maxLength={200}
            placeholder={t('persons.disabilityType')}
            aria-label={t('persons.disabilityType')}
            value={value.disability_note ?? ''}
            onChange={(event) => onChange({ ...value, disability_note: event.target.value })}
          />
        </LabeledField>
      )}
      {showDirectory && (
        <>
          <LabeledField label={t('persons.status')}>
            <Select
              aria-label={t('persons.status')}
              value={value.is_active === false ? 'inactive' : 'active'}
              onChange={(event) => onChange({ ...value, is_active: event.target.value !== 'inactive' })}
            >
              <option value="active">{t('persons.active')}</option>
              <option value="inactive">{t('persons.inactive')}</option>
            </Select>
          </LabeledField>
          <LabeledField label={t('persons.flightStatus')}>
            <Select
              aria-label={t('persons.flightStatus')}
              value={value.flight_status === 'unfit' ? 'unfit' : 'fit'}
              onChange={(event) =>
                onChange({ ...value, flight_status: event.target.value === 'unfit' ? 'unfit' : 'fit' })
              }
            >
              <option value="fit">{t('persons.fit')}</option>
              <option value="unfit">{t('persons.unfit')}</option>
            </Select>
          </LabeledField>
        </>
      )}
      <div className="space-y-2">
        <p className="text-sm font-medium">{t('persons.documents')}</p>
        {askRecord && (
          <AttachRow
            label={t('persons.birthRecord')}
            name={value.birth_record}
            required
            onFile={(file) => {
              onAttach?.('birth', file);
              onChange({ ...value, birth_record: fileLabel(file) });
            }}
          />
        )}
        {askPermit && (
          <AttachRow
            label={t('persons.notarizedPermit')}
            name={value.notarized_permit}
            required
            onFile={(file) => {
              onAttach?.('permit', file);
              onChange({ ...value, notarized_permit: fileLabel(file) });
            }}
          />
        )}
        {!underTen && current.kind !== 'P' && (
          <IdentityFile
            label={t('persons.doc.cedula')}
            saved={t('persons.fileSaved')}
            personId={personId}
            doc={documents.find((item) => item.kind === 'cedula')}
            onFile={(file) => {
              onAttach?.('cedula', file);
              const number = officialCedula(value) || fileLabel(file);
              onChange({
                ...value,
                documents: [
                  ...documents.filter((item) => item.kind !== 'cedula'),
                  { kind: 'cedula', number, label: fileLabel(file) },
                ],
              });
            }}
          />
        )}
        <IdentityFile
          label={t('persons.doc.passport')}
          saved={t('persons.fileSaved')}
          personId={personId}
          doc={documents.find((item) => item.kind === 'passport')}
          onFile={(file) => {
            onAttach?.('passport', file);
            const number = (value.passport_number ?? '').trim() || fileLabel(file);
            onChange({
              ...value,
              documents: [
                ...documents.filter((item) => item.kind !== 'passport'),
                { kind: 'passport', number, label: fileLabel(file) },
              ],
            });
          }}
        />
        {documents.map((item, index) => ({ item, index })).filter(({ item }) => !STORED_KINDS.has(item.kind)).map(({ item, index }, extraIndex) => (
          <AttachRow
            key={`${item.kind}-${index}`}
            label={t(`persons.doc.${FILE_KINDS.includes(item.kind as (typeof FILE_KINDS)[number]) ? item.kind : 'other'}`)}
            name={item.label || item.number}
            leading={
              <Select
                aria-label={t('persons.extraKind')}
                className="w-36 shrink-0"
                value={FILE_KINDS.includes(item.kind as (typeof FILE_KINDS)[number]) ? item.kind : 'other'}
                onChange={(event) => {
                  const kind = event.target.value === 'cedula' || event.target.value === 'passport' ? event.target.value : 'other';
                  if (kind === item.kind) return;
                  const label = item.label || item.number;
                  const number = kind === 'cedula'
                    ? officialCedula(value) || item.number
                    : kind === 'passport'
                      ? (value.passport_number ?? '').trim() || item.number
                      : label || item.number;
                  const nextItem = { ...item, kind, number, label };
                  const rest = documents.filter((_, at) => at !== index);
                  onChange({
                    ...value,
                    documents: kind === 'other' ? [...rest, nextItem] : [...rest.filter((row) => row.kind !== kind), nextItem],
                  });
                  if (kind !== 'other') onRetype?.(`extra:${extraIndex}`, kind);
                }}
              >
                <option value="cedula">{t('persons.doc.cedula')}</option>
                <option value="passport">{t('persons.doc.passport')}</option>
                <option value="other">{t('persons.doc.other')}</option>
              </Select>
            }
            onFile={(file) => {
              onAttach?.(`extra:${extraIndex}`, file);
              const next = [...documents];
              const kind = item.kind || 'other';
              next[index] = {
                ...item,
                kind,
                number: kind === 'other' ? fileLabel(file) : item.number,
                label: fileLabel(file),
                file_name: undefined,
              };
              onChange({ ...value, documents: next });
            }}
            onRemove={() => {
              onForget?.(`extra:${extraIndex}`);
              onChange({ ...value, documents: documents.filter((_, at) => at !== index) });
            }}
            view={
              personId && isStoredPersonFile(item.file_name) ? (
                <ViewPersonFile personId={personId} stored={item.file_name} name={item.label || item.number || item.file_name} />
              ) : null
            }
          />
        ))}
        <Button
          type="button"
          variant="outline"
          onClick={() => onChange({ ...value, documents: [...documents, { kind: 'other', number: '' }] })}
        >
          {t('persons.addDocument')}
        </Button>
      </div>
    </div>
  );
}
