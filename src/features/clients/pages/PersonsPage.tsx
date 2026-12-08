import { useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { usePagination } from '@/shared/hooks/usePagination';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { boolFilter, orUndefined, useListFilters } from '@/shared/hooks/useListFilters';
import { Client, Person, PersonPayload } from '../types';
import { PersonQuery, createPerson, getClients, getPersons, updatePerson } from '../api';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { DateTimeField } from '@/shared/components/form/DateTimeField';
import { LabeledField } from '@/shared/components/form/LabeledField';
import { NationalityField } from '@/shared/components/form/NationalityField';
import { Input } from '@/shared/components/ui/input';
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

const EMPTY: PersonPayload = {
  client_id: '',
  full_name: '',
  nationality: '',
  birth_date: '',
  is_foreign: false,
  document: '',
  passport_number: '',
  passport_expires_on: '',
};

export function PersonsPage() {
  const t = useT();
  const { can } = useCan();
  const [search, setSearch] = useState('');
  const q = useDebounce(search, 300);
  const filters = useListFilters();
  const [clients, setClients] = useState<Client[]>([]);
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

  useEffect(() => {
    void getClients({ is_active: true, limit: 100 }).then((res) => {
      if (res.ok) setClients(res.data.data);
    });
  }, []);

  const filterDefs = useMemo<FilterDef[]>(
    () => [
      {
        key: 'client_id',
        label: t('persons.client'),
        type: 'select',
        options: clients.map((c) => ({ value: c.id, label: c.full_name })),
      },
    ],
    [t, clients],
  );

  const columns: Column<Person>[] = [
    {
      key: 'name',
      header: 'persons.name',
      primary: true,
      cell: (row) => (
        <div>
          <p className="font-medium">{row.full_name}</p>
          <p className="text-sm text-muted-foreground">{row.client_name}</p>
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
      cell: (row) => <span className="data">{row.document || '—'}</span>,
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
  ];

  const openNew = () => {
    setEditingId(null);
    setDraft({ ...EMPTY, client_id: clients[0]?.id ?? '' });
  };

  const openEdit = (row: Person) => {
    setEditingId(row.id);
    setDraft({
      client_id: row.client_id,
      full_name: row.full_name,
      nationality: row.nationality,
      birth_date: row.birth_date,
      is_foreign: row.is_foreign,
      document: row.document,
      passport_number: row.passport_number ?? '',
      passport_expires_on: row.passport_expires_on ?? '',
      is_active: row.is_active,
    });
  };

  const save = async () => {
    if (!draft) return;
    const missingDocument = draft.is_foreign
      ? !draft.passport_number?.trim()
      : !draft.document?.trim();
    if (!draft.nationality.trim() || !draft.birth_date || missingDocument) {
      notify.toast.warning(t('passengers.check'));
      return;
    }
    setSaving(true);
    const payload: PersonPayload = {
      ...draft,
      document: draft.document?.trim() ?? '',
      passport_number: draft.passport_number || null,
      passport_expires_on: draft.passport_expires_on || null,
    };
    const res = editingId
      ? await updatePerson(editingId, payload)
      : await createPerson(payload);
    setSaving(false);
    if (!res.ok) {
      notify.fromApiError(res);
      return;
    }
    setDraft(null);
    void list.reload();
  };

  return (
    <section className="space-y-5 p-4 md:p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold">{t('persons.title')}</h1>
          <p className="text-sm text-muted-foreground">{t('persons.lead')}</p>
        </div>
        <Can permission={PERMISSIONS.personsManage}>
          <Button onClick={openNew} disabled={clients.length === 0}>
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
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? t('persons.edit') : t('persons.new')}</DialogTitle>
          </DialogHeader>
          {draft && (
            <div className="space-y-3">
              <LabeledField label={t('persons.client')}>
                <Select
                  aria-label={t('persons.client')}
                  value={draft.client_id}
                  disabled={Boolean(editingId)}
                  onChange={(e) => setDraft({ ...draft, client_id: e.target.value })}
                >
                  <option value="">{t('common.selectRequired')}</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.full_name}
                    </option>
                  ))}
                </Select>
              </LabeledField>
              <LabeledField label={t('persons.name')}>
                <Input
                  placeholder={t('persons.name')}
                  value={draft.full_name}
                  onChange={(e) => setDraft({ ...draft, full_name: e.target.value })}
                />
              </LabeledField>
              <LabeledField label={t('persons.nationality')}>
                <NationalityField
                  value={draft.nationality}
                  onChange={(nationality) => setDraft({ ...draft, nationality })}
                />
              </LabeledField>
              <LabeledField label={t('persons.birthDate')}>
                <DateTimeField
                  kind="date"
                  yearFirst
                  ariaLabel={t('persons.birthDate')}
                  value={draft.birth_date}
                  onChange={(birth_date) => setDraft({ ...draft, birth_date })}
                />
              </LabeledField>
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={draft.is_foreign}
                  onChange={(e) => setDraft({ ...draft, is_foreign: e.target.checked })}
                />
                {t('persons.foreign')}
              </label>
              <LabeledField label={t('persons.document')}>
                <Input
                  className="data"
                  placeholder={t('persons.document')}
                  value={draft.document ?? ''}
                  onChange={(e) => setDraft({ ...draft, document: e.target.value })}
                />
              </LabeledField>
              <LabeledField label={t('persons.passport')}>
                <Input
                  className="data"
                  placeholder={t('persons.passport')}
                  value={draft.passport_number ?? ''}
                  onChange={(e) => setDraft({ ...draft, passport_number: e.target.value })}
                />
              </LabeledField>
              <LabeledField label={t('persons.passportExpires')}>
                <DateTimeField
                  kind="date"
                  ariaLabel={t('persons.passportExpires')}
                  value={draft.passport_expires_on ?? ''}
                  onChange={(passport_expires_on) => setDraft({ ...draft, passport_expires_on })}
                />
              </LabeledField>
              <Button
                disabled={saving || !draft.client_id || !draft.full_name.trim() || !draft.birth_date}
                onClick={() => void save()}
              >
                {t('common.save')}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
