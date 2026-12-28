import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTickets, useTicketTypes } from '../hooks/useTickets';
import { TicketsList } from '../components/TicketsList';
import { TicketFilters } from '../components/TicketFilters';
import { getTickets } from '../api/ticketsApi';
import { Ticket } from '../types/ticket.types';
import { useCatalogOptions, useWarmCatalogs } from '@/features/catalogs/hooks/useCatalog';
import { ExportButton } from '@/shared/components/list/ExportButton';
import { CsvColumn } from '@/shared/utils/csv';
import { fetchAllPages } from '@/shared/utils/fetchAllPages';
import { formatDate } from '@/shared/utils/formatters';
import { NewTicketDialog } from '../components/NewTicketDialog';
import { PaginatedComplete } from '@/shared/components/pagination/PaginatedComplete';
import { Button } from '@/shared/components/ui/button';
import { useMediaQuery } from '@/shared/hooks/useMediaQuery';
import { useCan } from '@/shared/hooks/useCan';
import { PERMISSIONS } from '@/shared/auth/permissions';
import { useT } from '@/shared/hooks/useT';
import { useAuth } from '@/shared/hooks/useAuth';
import { useTypeAccess } from '@/shared/auth/typeAccess';

export function TicketsPage() {
  const t = useT();
  const navigate = useNavigate();
  const { user } = useAuth();
  const admin = user?.role_code === 'admin';
  const isDesktop = useMediaQuery('(min-width: 768px)');
  const [creating, setCreating] = useState(false);

  // Los expedientes raíz del vuelo se consultan desde sus tickets asociados.
  const tickets = useTickets({ is_root: false });
  const { types: allTypes } = useTicketTypes({ is_active: true });
  const aircraftOptions = useCatalogOptions('aircrafts');
  const expenseConcepts = useCatalogOptions('expense_concepts');
  const { canForType } = useTypeAccess();
  const { canScoped } = useCan();
  const viewableTypes = allTypes.filter((type) => canForType('view', type.code));
  const types = viewableTypes.filter((type) => !type.is_root);
  const creatableTypes = viewableTypes.filter((type) => canForType('create', type.code));

  // El vuelo lo abre la oficina; lo que se registra sin señal es el trabajo.
  useWarmCatalogs(
    creatableTypes
      .filter((type) => !type.is_root)
      .flatMap((type) => type.fields.flatMap((field) => (field.catalog ? [field.catalog] : []))),
  );

  const onCreated = async (created?: Ticket) => {
    if (!created) {
      void tickets.reload();
      return;
    }
    if (created.type_is_root) {
      const reports = await getTickets({ parent_id: created.id, type_code: 'technical_report', limit: 1 });
      const report = reports.ok ? reports.data.data[0] : undefined;
      if (report) {
        navigate(`/tickets/${report.id}`);
        return;
      }
    }
    navigate(`/tickets/${created.id}`);
  };

  // Al recuperar un enlace antiguo, quitamos el filtro del expediente raíz.
  useEffect(() => {
    if (tickets.filters.type_code === 'operation' ||
        allTypes.some((type) => type.is_root && type.code === tickets.filters.type_code)) {
      tickets.setFilters({ ...tickets.filters, type_code: undefined, status_code: undefined });
    }
  }, [allTypes, tickets.filters, tickets.setFilters]);

  const exportColumns: CsvColumn<Ticket>[] = [
    { header: t('list.col.code'), value: (x) => x.code },
    { header: t('list.col.control'), value: (x) => x.control_number },
    { header: t('list.col.type'), value: (x) => x.type_name },
    { header: t('list.col.title'), value: (x) => x.title },
    { header: t('list.col.status'), value: (x) => x.status_name },
    { header: t('list.col.parent'), value: (x) => x.parent_code },
    { header: t('list.col.assigned'), value: (x) => x.assigned_user_name ?? x.assigned_role_name },
    { header: t('list.col.amount'), value: (x) => x.money?.amount },
    { header: t('list.col.currency'), value: (x) => x.money?.currency },
    { header: t('list.col.created'), value: (x) => formatDate(x.created_at) },
    { header: t('list.col.due'), value: (x) => (x.due_at ? formatDate(x.due_at) : '') },
    { header: t('list.col.closed'), value: (x) => (x.closed_at ? formatDate(x.closed_at) : '') },
  ];

  return (
    <section className="space-y-5 p-4 md:p-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold">{t('tickets.title')}</h1>
          {!admin && <p className="text-sm text-muted-foreground">{t('tickets.subtitle')}</p>}
        </div>
        {canScoped(PERMISSIONS.ticketsCreate) && creatableTypes.length > 0 && (
          <Button onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" />
            {t('tickets.new')}
          </Button>
        )}
      </header>

      {admin && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={!Object.values(tickets.filters).some((value) => value !== undefined) && !tickets.search ? 'default' : 'outline'} onClick={tickets.clear}>
            {t('tickets.admin.allTickets')}
          </Button>
          <Button size="sm" variant={tickets.filters.type_code === 'expense' && tickets.filters.open === true ? 'default' : 'outline'} onClick={() => { tickets.setSearch(''); tickets.setFilters({ type_code: 'expense', open: true }); }}>
            {t('tickets.admin.pendingExpenses')}
          </Button>
        </div>
      )}

      <TicketFilters
        types={types}
        simplified={admin || !isDesktop}
        search={tickets.search}
        filters={tickets.filters}
        onSearch={tickets.setSearch}
        onChange={tickets.setFilters}
        onClear={tickets.clear}
        aircraftOptions={aircraftOptions}
        actions={
          <ExportButton
            filename="tickets"
            columns={exportColumns}
            disabled={tickets.total === 0}
            load={() => fetchAllPages(getTickets, tickets.query)}
          />
        }
      />

      <TicketsList items={tickets.items} isLoading={tickets.isLoading} financial={admin} expenseConcepts={expenseConcepts} />

      <PaginatedComplete
        page={tickets.page}
        limit={tickets.limit}
        total={tickets.total}
        links={tickets.links}
        onPageChange={tickets.setPage}
        onLimitChange={tickets.setLimit}
      />

      <NewTicketDialog
        open={creating}
        types={creatableTypes}
        onOpenChange={setCreating}
        onCreated={(created) => void onCreated(created)}
      />
    </section>
  );
}
