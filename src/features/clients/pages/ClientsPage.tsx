import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { usePagination } from '@/shared/hooks/usePagination';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { boolFilter, orUndefined, useListFilters } from '@/shared/hooks/useListFilters';
import { Client, ClientPayload } from '../types';
import { ClientQuery, createClient, getClients, updateClient } from '../api';
import { Badge } from '@/shared/components/ui/badge';
import { Button } from '@/shared/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { LabeledField } from '@/shared/components/form/LabeledField';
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
import { notify } from '@/shared/utils/notify';

const EMPTY: ClientPayload = {
  full_name: '',
  kind: 'natural',
  document_type: 'cedula',
  document_number: '',
  passport_number: '',
  is_foreign: false,
};

export function ClientsPage() {
  const t = useT();
  const { can } = useCan();
  const [search, setSearch] = useState('');
  const q = useDebounce(search, 300);
  const filters = useListFilters();
  const query = useMemo<ClientQuery>(
    () => ({
      q,
      kind: orUndefined(filters.values.kind),
      is_active: boolFilter(filters.values.is_active),
    }),
    [q, filters.values],
  );
  const list = usePagination<Client, ClientQuery>({ fetcher: getClients, initialParams: query });
  const [draft, setDraft] = useState<ClientPayload | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filterDefs = useMemo<FilterDef[]>(
    () => [
      {
        key: 'kind',
        label: t('clients.kind'),
        type: 'select',
        options: [
          { value: 'natural', label: t('clients.natural') },
          { value: 'legal', label: t('clients.legal') },
        ],
      },
      {
        key: 'is_active',
        label: t('list.filter.status'),
        type: 'select',
        options: [
          { value: 'true', label: t('list.filter.active') },
          { value: 'false', label: t('list.filter.inactive') },
        ],
      },
    ],
    [t],
  );

  const columns: Column<Client>[] = [
    {
      key: 'code',
      header: 'clients.code',
      cell: (row) => <span className="data">{row.code}</span>,
    },
    {
      key: 'name',
      header: 'clients.name',
      primary: true,
      cell: (row) => (
        <div>
          <p className="font-medium">{row.full_name}</p>
          <p className="text-sm text-muted-foreground">
            {row.kind === 'legal' ? t('clients.legal') : t('clients.natural')}
          </p>
        </div>
      ),
    },
    {
      key: 'document',
      header: 'clients.document',
      cell: (row) => (
        <span className="data">
          {t(`clients.doc.${row.document_type}`)} {row.document_number}
          {row.passport_number && row.passport_number !== row.document_number
            ? ` · ${t('clients.passport')} ${row.passport_number}`
            : ''}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'list.col.status',
      cell: (row) =>
        row.is_active ? (
          <Badge variant="success">{t('list.filter.active')}</Badge>
        ) : (
          <Badge variant="danger">{t('list.filter.inactive')}</Badge>
        ),
    },
  ];

  const openNew = () => {
    setEditingId(null);
    setEditingCode(null);
    setDraft({ ...EMPTY });
  };

  const openEdit = (row: Client) => {
    setEditingId(row.id);
    setEditingCode(row.code);
    const passportOnly = row.kind === 'natural' && row.document_type === 'passport';
    setDraft({
      full_name: row.full_name,
      kind: row.kind,
      document_type: row.kind === 'legal' ? 'rif' : 'cedula',
      document_number: passportOnly ? '' : row.document_number,
      passport_number: passportOnly
        ? row.passport_number || row.document_number
        : (row.passport_number ?? ''),
      is_foreign: Boolean(row.is_foreign),
      is_active: row.is_active,
    });
  };

  const onKind = (kind: ClientPayload['kind']) => {
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            kind,
            document_type: kind === 'legal' ? 'rif' : 'cedula',
            passport_number: kind === 'legal' ? '' : prev.passport_number,
          }
        : prev,
    );
  };

  const save = async () => {
    if (!draft) return;
    const cedula = draft.document_number.trim();
    const passport = (draft.passport_number ?? '').trim();
    const payload: ClientPayload =
      draft.kind === 'legal'
        ? { ...draft, document_type: 'rif', document_number: cedula, passport_number: null }
        : cedula
          ? { ...draft, document_type: 'cedula', document_number: cedula, passport_number: passport || null }
          : {
              ...draft,
              document_type: 'passport',
              document_number: passport,
              passport_number: passport,
            };
    const typed = (draft.code ?? '').trim();
    if (editingId || !typed) delete payload.code;
    else payload.code = typed;
    setSaving(true);
    const res = editingId ? await updateClient(editingId, payload) : await createClient(payload);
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
          <h1 className="text-2xl font-extrabold">{t('clients.title')}</h1>
          <p className="text-sm text-muted-foreground">{t('clients.lead')}</p>
        </div>
        <Can permission={PERMISSIONS.clientsManage}>
          <Button onClick={openNew}>
            <Plus className="h-4 w-4" />
            {t('clients.new')}
          </Button>
        </Can>
      </header>
      <ListToolbar
        search={search}
        onSearch={setSearch}
        searchPlaceholder={t('clients.search')}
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
        emptyMessage="clients.empty"
        onRowClick={can(PERMISSIONS.clientsManage) ? openEdit : undefined}
        actions={can(PERMISSIONS.clientsManage) ? (row) => <TableActions onEdit={() => openEdit(row)} /> : undefined}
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
            <DialogTitle>{editingId ? t('clients.edit') : t('clients.new')}</DialogTitle>
          </DialogHeader>
          {draft && (
            <div className="space-y-3">
              {editingId ? (
                <p className="text-sm text-muted-foreground">
                  {t('clients.code')}: <span className="data text-foreground">{editingCode}</span>
                </p>
              ) : (
                <LabeledField label={t('clients.code')}>
                  <Input
                    className="data"
                    aria-label={t('clients.code')}
                    placeholder="CL-0001"
                    value={draft.code ?? ''}
                    onChange={(e) => setDraft({ ...draft, code: e.target.value })}
                  />
                  <p className="text-xs text-muted-foreground">{t('clients.codeHint')}</p>
                </LabeledField>
              )}
              <LabeledField label={t('clients.name')}>
                <Input
                  placeholder={t('clients.name')}
                  value={draft.full_name}
                  onChange={(e) => setDraft({ ...draft, full_name: e.target.value })}
                />
              </LabeledField>
              <LabeledField label={t('clients.origin')}>
                <Select
                  aria-label={t('clients.origin')}
                  value={draft.is_foreign ? 'foreign' : 've'}
                  onChange={(e) => setDraft({ ...draft, is_foreign: e.target.value === 'foreign' })}
                >
                  <option value="ve">{t('clients.venezuelan')}</option>
                  <option value="foreign">{t('clients.foreign')}</option>
                </Select>
              </LabeledField>
              <LabeledField label={t('clients.kind')}>
                <Select
                  aria-label={t('clients.kind')}
                  value={draft.kind}
                  onChange={(e) => onKind(e.target.value as ClientPayload['kind'])}
                >
                  <option value="natural">{t('clients.natural')}</option>
                  <option value="legal">{t('clients.legal')}</option>
                </Select>
              </LabeledField>
              <LabeledField label={draft.kind === 'legal' ? t('clients.doc.rif') : t('clients.doc.cedula')}>
                <Input
                  className="data"
                  placeholder={draft.kind === 'legal' ? t('clients.doc.rif') : t('clients.doc.cedula')}
                  aria-label={draft.kind === 'legal' ? t('clients.doc.rif') : t('clients.doc.cedula')}
                  value={draft.document_number}
                  onChange={(e) => setDraft({ ...draft, document_number: e.target.value })}
                />
              </LabeledField>
              {draft.kind === 'natural' && (
                <LabeledField label={t('clients.passport')}>
                  <Input
                    className="data"
                    placeholder={t('clients.passport')}
                    aria-label={t('clients.passport')}
                    value={draft.passport_number ?? ''}
                    onChange={(e) => setDraft({ ...draft, passport_number: e.target.value })}
                  />
                </LabeledField>
              )}
              <Button
                disabled={
                  saving ||
                  !draft.full_name.trim() ||
                  (draft.kind === 'legal'
                    ? !draft.document_number.trim()
                    : !draft.document_number.trim() && !draft.passport_number?.trim())
                }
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
