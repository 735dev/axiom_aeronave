import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { usePagination } from '@/shared/hooks/usePagination';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { boolFilter, orUndefined, useListFilters } from '@/shared/hooks/useListFilters';
import { Client, Person, PersonDocument, PersonPayload } from '../types';
import { isMinor, isUnderTen, isVenezuelan, personFieldProblem, todayIso } from '../personRules';
import { readDocument, writeDocument } from '../documentKind';
import { PersonFields } from '../components/PersonFields';
import { isStoredPersonFile } from '../components/ViewPersonFile';
import { PersonQuery, createPerson, getClients, getPersons, updatePerson, uploadPersonFile } from '../api';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { LabeledField } from '@/shared/components/form/LabeledField';
import { Select } from '@/shared/components/ui/select';
import { PaginatedComplete } from '@/shared/components/pagination/PaginatedComplete';
import { ListToolbar, FilterDef } from '@/shared/components/list/ListToolbar';
import { Column, DataTable } from '@/shared/components/list/DataTable';
import { TableActions } from '@/shared/components/list/TableActions';
import { Can } from '@/shared/components/auth/Can';
import { useCan } from '@/shared/hooks/useCan';
import { PERMISSIONS } from '@/shared/auth/permissions';
import { useT } from '@/shared/hooks/useT';
import { nationalityLabel } from '@/shared/data/nationalities';
import { notify } from '@/shared/utils/notify';
import { fetchAllPages } from '@/shared/utils/fetchAllPages';
import { getTickets } from '@/features/tickets/api/ticketsApi';

const EMPTY: PersonPayload = {
  client_id: '',
  full_name: '',
  nationality: '',
  birth_date: '',
  is_foreign: false,
  document: '',
  passport_number: '',
  passport_expires_on: '',
  birth_record: '',
  documents: [],
  travels_with_parents: true,
  notarized_permit: '',
  has_disability: false,
  disability_note: '',
  flight_status: 'fit',
  is_active: true,
};

export function PersonsPage() {
  const t = useT();
  const { can } = useCan();
  const [search, setSearch] = useState('');
  const q = useDebounce(search, 300);
  const filters = useListFilters();
  const canBrowseClients = can(PERMISSIONS.clientsView);
  const canManagePersons = can(PERMISSIONS.personsManage);
  const [clients, setClients] = useState<Array<Pick<Client, 'id' | 'code' | 'full_name'>>>([]);
  const [clientsLoading, setClientsLoading] = useState(true);
  const [editClientName, setEditClientName] = useState('');
  const query = useMemo<PersonQuery>(
    () => ({
      q,
      client_id: orUndefined(filters.values.client_id),
      is_active: boolFilter(filters.values.is_active),
    }),
    [q, filters.values],
  );
  const list = usePagination<Person, PersonQuery>({ fetcher: getPersons, initialParams: query });
  const [draft, setDraft] = useState<PersonPayload | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const pendingFiles = useRef<{
    birth?: File;
    permit?: File;
    cedula?: File;
    passport?: File;
    extras: File[];
  }>({ extras: [] });
  const storedFiles = useRef<PersonDocument[]>([]);

  useEffect(() => {
    let active = true;
    setClientsLoading(true);
    setClients([]);
    async function loadClientReferences() {
      if (canBrowseClients) {
        const res = await getClients({ is_active: true, limit: 100 });
        if (active && res.ok) setClients(res.data.data);
      } else if (canManagePersons) {
        // La tripulación puede asociar una persona al cliente de un vuelo abierto.
        const res = await fetchAllPages(getTickets, { type_code: 'operation', open: true });
        if (active && res.ok) {
          const references = new Map<string, Pick<Client, 'id' | 'code' | 'full_name'>>();
          for (const ticket of res.data.rows) {
            if (ticket.client_id && ticket.client_name) {
              references.set(ticket.client_id, {
                id: ticket.client_id,
                code: ticket.client_code ?? '',
                full_name: ticket.client_name,
              });
            }
          }
          setClients([...references.values()].sort((a, b) => a.full_name.localeCompare(b.full_name)));
        }
      }
      if (active) setClientsLoading(false);
    }
    void loadClientReferences();
    return () => { active = false; };
  }, [canBrowseClients, canManagePersons]);

  const filterDefs = useMemo<FilterDef[]>(
    () => canBrowseClients ? [
      {
        key: 'client_id',
        label: t('persons.client'),
        type: 'select',
        options: clients.map((c) => ({ value: c.id, label: c.full_name })),
      },
    ] : [],
    [t, clients, canBrowseClients],
  );

  const columns: Column<Person>[] = [
    {
      key: 'name',
      header: 'persons.name',
      primary: true,
      cell: (row) => (
        <div>
          <p className="font-medium">{row.full_name}</p>
          <p className="text-sm text-muted-foreground">
            {row.client_code ? `${row.client_code} · ` : ''}
            {row.client_name}
          </p>
        </div>
      ),
    },
    {
      key: 'nationality',
      header: 'persons.nationality',
      cell: (row) => nationalityLabel(row.nationality) || '—',
    },
    {
      key: 'born',
      header: 'persons.birthDate',
      cell: (row) => <span className="data">{row.birth_date || '—'}</span>,
    },
    {
      key: 'document',
      header: 'persons.document',
      cell: (row) => {
        const doc = readDocument(row.document, row.is_foreign);
        const shown =
          doc.kind === 'P'
            ? row.passport_number || '—'
            : doc.number
              ? `${doc.kind}-${doc.number}`
              : '—';
        return <span className="data">{shown}</span>;
      },
    },
    {
      key: 'passport',
      header: 'persons.passport',
      cell: (row) => <span className="data">{row.passport_number || '—'}</span>,
    },
    {
      key: 'passportExpires',
      header: 'persons.passportExpires',
      cell: (row) => <span className="data">{row.passport_expires_on || '—'}</span>,
    },
    {
      key: 'foreign',
      header: 'persons.foreign',
      cell: (row) => (
        <Badge variant={row.is_foreign ? 'info' : 'success'}>
          {row.is_foreign ? t('persons.foreign') : t('common.no')}
        </Badge>
      ),
    },
    {
      key: 'status',
      header: 'list.col.status',
      cell: (row) => (
        <Badge variant={row.is_active ? 'success' : 'default'}>
          {row.is_active ? t('persons.active') : t('persons.inactive')}
        </Badge>
      ),
    },
    {
      key: 'flight',
      header: 'persons.flightStatus',
      cell: (row) => (
        <Badge variant={row.flight_status === 'unfit' ? 'danger' : 'success'}>
          {row.flight_status === 'unfit' ? t('persons.unfit') : t('persons.fit')}
        </Badge>
      ),
    },
  ];

  const openNew = () => {
    setEditingId(null);
    setEditClientName('');
    pendingFiles.current = { extras: [] };
    storedFiles.current = [];
    setDraft({ ...EMPTY, client_id: canBrowseClients || clients.length === 1 ? clients[0]?.id ?? '' : '' });
  };

  const openEdit = (row: Person) => {
    setEditingId(row.id);
    setEditClientName([row.client_code, row.client_name].filter(Boolean).join(' · '));
    pendingFiles.current = { extras: [] };
    storedFiles.current = row.documents ?? [];
    setDraft({
      client_id: row.client_id,
      full_name: row.full_name,
      nationality: row.nationality,
      birth_date: row.birth_date,
      is_foreign: row.is_foreign,
      document: row.document,
      passport_number: row.passport_number ?? '',
      passport_expires_on: row.passport_expires_on ?? '',
      birth_record: row.birth_record ?? '',
      documents: (row.documents ?? []).filter(
        (item) => !['birth_record', 'notarized_permit'].includes(item.kind),
      ),
      travels_with_parents: row.travels_with_parents !== false,
      notarized_permit: row.notarized_permit ?? '',
      has_disability: Boolean(row.has_disability),
      disability_note: row.disability_note ?? '',
      flight_status: row.flight_status === 'unfit' ? 'unfit' : 'fit',
      is_active: row.is_active,
    });
  };

  const save = async () => {
    if (!draft) return;
    const day = todayIso();
    const minor = isMinor(draft.birth_date, day);
    const underTen = isUnderTen(draft.birth_date, day);
    const doc = readDocument(draft.document ?? '', draft.is_foreign);
    const venezuelan = doc.kind === 'V' || isVenezuelan(draft.nationality);
    const needsRecord = underTen || (minor && venezuelan);
    const needsPermit = minor && draft.travels_with_parents === false;
    if (personFieldProblem(draft, day)) {
      notify.toast.warning(t('passengers.check'));
      return;
    }
    setSaving(true);
    const pending = pendingFiles.current;
    let extraIndex = -1;
    const kept: PersonDocument[] = (draft.documents ?? []).flatMap((item) => {
      const kind = item.kind || 'other';
      const loose = !['cedula', 'passport', 'birth_record', 'notarized_permit'].includes(kind);
      if (loose) extraIndex += 1;
      if (kind === 'cedula' && pending.cedula) return [];
      if (kind === 'passport' && pending.passport) return [];
      if (loose && pending.extras[extraIndex]) return [];
      if (!item.number.trim() && !isStoredPersonFile(item.file_name)) return [];
      return [{ ...item, kind, file_name: isStoredPersonFile(item.file_name) ? item.file_name : null }];
    });
    if (needsRecord && !pendingFiles.current.birth) {
      const stored = storedFiles.current.find((item) => item.kind === 'birth_record');
      if (stored) kept.push(stored);
    }
    if (needsPermit && !pendingFiles.current.permit) {
      const stored = storedFiles.current.find((item) => item.kind === 'notarized_permit');
      if (stored) kept.push(stored);
    }
    const payload: PersonPayload = {
      ...draft,
      is_foreign: doc.kind !== 'V',
      document: underTen ? '' : writeDocument(doc.kind, doc.number).replace(/^[VE]$/, ''),
      passport_number: draft.passport_number || null,
      passport_expires_on: draft.passport_expires_on || null,
      birth_record: draft.birth_record?.trim() || null,
      travels_with_parents: minor ? draft.travels_with_parents !== false : null,
      notarized_permit: minor && draft.travels_with_parents === false ? draft.notarized_permit || null : null,
      has_disability: Boolean(draft.has_disability),
      disability_note: draft.has_disability ? draft.disability_note?.trim() || null : null,
      flight_status: draft.flight_status === 'unfit' ? 'unfit' : 'fit',
      documents: kept,
    };
    const res = editingId
      ? await updatePerson(editingId, payload)
      : await createPerson(payload);
    if (!res.ok) {
      setSaving(false);
      notify.fromApiError(res);
      return;
    }
    const personId = res.data.id;
    const queued = [
      needsRecord && pendingFiles.current.birth
        ? { kind: 'birth_record', file: pendingFiles.current.birth }
        : null,
      needsPermit && pendingFiles.current.permit
        ? { kind: 'notarized_permit', file: pendingFiles.current.permit }
        : null,
      pending.cedula ? { kind: 'cedula', file: pending.cedula } : null,
      pending.passport ? { kind: 'passport', file: pending.passport } : null,
      ...(draft.documents ?? [])
        .filter((item) => !['cedula', 'passport', 'birth_record', 'notarized_permit'].includes(item.kind))
        .flatMap((item, index) => {
          const file = pending.extras[index];
          return file ? [{ kind: item.kind || 'other', file }] : [];
        }),
    ].filter((item): item is { kind: string; file: File } => item !== null);
    for (const item of queued) {
      const uploaded = await uploadPersonFile(personId, item.kind, item.file);
      if (!uploaded.ok) {
        setSaving(false);
        notify.fromApiError(uploaded);
        return;
      }
    }
    pendingFiles.current = { extras: [] };
    setSaving(false);
    setDraft(null);
    void list.reload();
  };

  return (
    <section className="space-y-5 p-4 md:p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold">{t('persons.title')}</h1>
          <p className="text-sm text-muted-foreground">{t(canBrowseClients ? 'persons.lead' : 'persons.crewLead')}</p>
          {!canBrowseClients && canManagePersons && !clientsLoading && clients.length === 0 && (
            <p className="mt-1 text-xs text-muted-foreground">{t('persons.crewNoClient')}</p>
          )}
        </div>
        <Can permission={PERMISSIONS.personsManage}>
          <Button onClick={openNew} disabled={clientsLoading || clients.length === 0}>
            <Plus className="h-4 w-4" />
            {t('persons.new')}
          </Button>
        </Can>
      </header>
      <ListToolbar
        search={search}
        onSearch={setSearch}
        searchPlaceholder={t('persons.search')}
        filters={filterDefs}
        values={filters.values}
        onFilter={filters.setFilter}
        onClear={() => {
          setSearch('');
          filters.reset();
        }}
      />
      <DataTable
        columns={columns}
        rows={list.items}
        rowKey={(row) => row.id}
        isLoading={list.isLoading}
        emptyMessage="persons.empty"
        onRowClick={can(PERMISSIONS.personsManage) ? openEdit : undefined}
        actions={can(PERMISSIONS.personsManage) ? (row) => <TableActions onEdit={() => openEdit(row)} /> : undefined}
      />
      <PaginatedComplete
        page={list.page}
        limit={list.limit}
        total={list.total}
        links={list.links}
        onPageChange={list.setPage}
        onLimitChange={list.setLimit}
      />
      <Dialog open={draft !== null} onOpenChange={(open) => !open && setDraft(null)}>
        <DialogContent className="flex flex-col !overflow-hidden">
          <DialogHeader className="shrink-0 pb-3">
            <DialogTitle>{editingId ? t('persons.edit') : t('persons.new')}</DialogTitle>
          </DialogHeader>
          {draft && (
            <>
              <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
              <LabeledField label={t(!canBrowseClients && !editingId ? 'persons.flightClient' : 'persons.client')}>
                {editingId ? <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">{editClientName}</p> : <Select
                  aria-label={t(!canBrowseClients && !editingId ? 'persons.flightClient' : 'persons.client')}
                  value={draft.client_id}
                  onChange={(e) => setDraft({ ...draft, client_id: e.target.value })}
                >
                  <option value="">{t('common.selectRequired')}</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code ? `${c.code} · ` : ''}{c.full_name}
                    </option>
                  ))}
                </Select>}
              </LabeledField>
              <PersonFields
                value={draft}
                day={todayIso()}
                showDirectory
                personId={editingId ?? undefined}
                onChange={(next) =>
                  setDraft({
                    ...draft,
                    ...next,
                    client_id: draft.client_id,
                    nationality: next.nationality ?? draft.nationality,
                    birth_date: next.birth_date ?? draft.birth_date,
                    flight_status: next.flight_status === 'unfit' ? 'unfit' : 'fit',
                    is_active: next.is_active !== false,
                  })
                }
                onAttach={(slot, file) => {
                  if (slot === 'birth') pendingFiles.current.birth = file;
                  else if (slot === 'permit') pendingFiles.current.permit = file;
                  else if (slot === 'cedula') pendingFiles.current.cedula = file;
                  else if (slot === 'passport') pendingFiles.current.passport = file;
                  else pendingFiles.current.extras[Number(slot.slice(6))] = file;
                }}
                onForget={(slot) => {
                  if (slot === 'permit') pendingFiles.current.permit = undefined;
                  else if (slot === 'cedula') pendingFiles.current.cedula = undefined;
                  else if (slot === 'passport') pendingFiles.current.passport = undefined;
                  else if (slot.startsWith('extra:')) pendingFiles.current.extras.splice(Number(slot.slice(6)), 1);
                }}
                onRetype={(from, to) => {
                  if (!from.startsWith('extra:')) return;
                  const index = Number(from.slice(6));
                  const file = pendingFiles.current.extras[index];
                  pendingFiles.current.extras.splice(index, 1);
                  if (file) pendingFiles.current[to] = file;
                }}
              />
            </div>
            <div className="shrink-0 -mx-5 border-t border-border bg-card px-5 pt-4">
              <Button
                className="w-full"
                disabled={saving || !draft.client_id || !draft.full_name.trim() || !draft.birth_date}
                onClick={() => void save()}
              >
                {t('common.save')}
              </Button>
            </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
