import { UserRound } from 'lucide-react';
import { PassengerMatch, PassengerOperation } from '../api/passengersApi';
import { AttachmentImage } from './AttachmentImage';
import { Badge } from '@/shared/components/ui/badge';
import { DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/shared/components/ui/dialog';
import { ListToolbar, FilterDef } from '@/shared/components/list/ListToolbar';
import { DataTable, Column } from '@/shared/components/list/DataTable';
import { TableActions } from '@/shared/components/list/TableActions';
import { ClientPagination } from '@/shared/components/list/ClientPagination';
import { useClientList } from '@/shared/hooks/useClientList';
import { nationalityLabel } from '@/shared/data/nationalities';
import { useT } from '@/shared/hooks/useT';

export interface PassengerStats {
  times: number;
  routes: number;
  open: number;
  closed: number;
  first: string;
  last: string;
  /** Ruta que más se repite, solo si viajó por ella más de una vez. */
  usual: string;
}

/** Cifras del historial que ya vino en la búsqueda. */
export function passengerStats(operations: PassengerOperation[]): PassengerStats {
  const routes = operations.map((op) => op.route).filter(Boolean);
  const counts = new Map<string, number>();
  for (const route of routes) counts.set(route, (counts.get(route) ?? 0) + 1);
  let usual = '';
  let usualCount = 1;
  for (const [route, count] of counts) {
    if (count > usualCount) {
      usual = route;
      usualCount = count;
    }
  }
  const dates = operations.map((op) => op.date).filter(Boolean).sort();
  return {
    times: operations.length,
    routes: counts.size,
    open: operations.filter((op) => !op.status_is_final).length,
    closed: operations.filter((op) => op.status_is_final).length,
    first: dates[0] ?? '',
    last: dates[dates.length - 1] ?? '',
    usual,
  };
}

function PassengerDocuments({ person }: { person: PassengerMatch }) {
  const t = useT();
  const extra = (person as PassengerMatch & { documents?: { kind: string; number: string }[] }).documents;
  const docs =
    extra && extra.length > 0
      ? extra
      : person.document
        ? [{ kind: 'cedula', number: person.document }]
        : [];
  if (docs.length === 0) return null;
  return (
    <span className="mt-1 block text-xs font-normal text-muted-foreground">
      {docs
        .map((doc) => {
          const key =
            doc.kind === 'cedula' ||
            doc.kind === 'passport' ||
            doc.kind === 'birth_record' ||
            doc.kind === 'notarized_permit' ||
            doc.kind === 'other'
              ? `passengers.doc.${doc.kind}`
              : 'passengers.doc.other';
          return `${t(key)} ${doc.number}`;
        })
        .join(' · ')}
    </span>
  );
}

function Kpi({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-lg border border-border bg-muted/60 p-3">
      <p className="label-strip">{label}</p>
      <p className="data mt-1 text-lg font-semibold">{value === '' ? '—' : value}</p>
    </div>
  );
}

/** Historial de una persona: cuántas veces viajó y en qué tickets. */
export function PassengerDetail({ person }: { person: PassengerMatch }) {
  const t = useT();
  const stats = passengerStats(person.operations);
  const list = useClientList<PassengerOperation>({
    items: person.operations,
    searchText: (op) => `${op.code} ${op.route} ${op.status_name}`,
    filters: { status: (op, value) => op.status_name === value },
  });
  const statuses = [...new Set(person.operations.map((op) => op.status_name).filter(Boolean))].sort();
  const filters: FilterDef[] = [
    {
      key: 'status',
      label: t('listData.csv.status'),
      type: 'select',
      options: statuses.map((status) => ({ value: status, label: status })),
    },
  ];
  const columns: Column<PassengerOperation>[] = [
    {
      key: 'code',
      header: 'listData.csv.ticket',
      primary: true,
      cell: (op) => <span className="data font-medium">{op.code}</span>,
    },
    {
      key: 'date',
      header: 'listData.csv.date',
      cell: (op) => <span className="data text-muted-foreground">{op.date}</span>,
    },
    {
      key: 'route',
      header: 'listData.csv.route',
      cell: (op) => op.route || '—',
    },
    {
      key: 'status',
      header: 'listData.csv.status',
      cell: (op) => <Badge variant={op.status_is_final ? 'success' : 'default'}>{op.status_name}</Badge>,
    },
  ];

  return (
    <DialogContent className="max-h-[88vh] max-w-4xl overflow-y-auto">
      <DialogHeader className="text-left">
        <DialogTitle className="flex items-center gap-3 pr-8">
          {person.passport ? (
            <AttachmentImage
              ticketId={person.passport.ticket_id}
              fileId={person.passport.file_id}
              name={t('passengers.passport')}
              zoom
              className="h-12 w-12 rounded-md border border-border"
            />
          ) : (
            <UserRound className="h-6 w-6 shrink-0 text-muted-foreground" />
          )}
          <span className="min-w-0">
            <span className="block truncate">{person.full_name}</span>
            <span className="data block text-sm font-normal text-muted-foreground">{person.document}</span>
            <PassengerDocuments person={person} />
          </span>
        </DialogTitle>
        <DialogDescription>
          {person.nationality ? `${nationalityLabel(person.nationality)} · ` : ''}
          {t('passengerSearch.detailLead')}
        </DialogDescription>
      </DialogHeader>

      <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi label={t('passengerSearch.kpiTimes')} value={stats.times} />
        <Kpi label={t('passengerSearch.kpiRoutes')} value={stats.routes} />
        <Kpi label={t('passengerSearch.kpiOpen')} value={stats.open} />
        <Kpi label={t('passengerSearch.kpiClosed')} value={stats.closed} />
        <Kpi label={t('passengerSearch.kpiFirst')} value={stats.first} />
        <Kpi label={t('passengerSearch.kpiLast')} value={stats.last} />
      </div>
      {stats.usual && (
        <p className="mt-3 text-sm text-muted-foreground">
          {t('passengerSearch.kpiUsual')}: <span className="font-medium text-foreground">{stats.usual}</span>
        </p>
      )}

      <div className="mt-5 space-y-3">
        <h2 className="text-sm font-semibold">{t('passengerSearch.ticketsTitle')}</h2>
        <ListToolbar
          search={list.search}
          onSearch={list.setSearch}
          searchPlaceholder={t('passengerSearch.searchTickets')}
          filters={filters}
          values={list.values}
          onFilter={list.setFilter}
          onClear={list.clear}
        />
        <DataTable
          columns={columns}
          rows={list.rows}
          rowKey={(op) => op.id}
          emptyMessage="passengerSearch.emptyTickets"
          actions={(op) => <TableActions detailTo={`/tickets/${op.id}`} />}
        />
        <ClientPagination list={list} />
      </div>
    </DialogContent>
  );
}
