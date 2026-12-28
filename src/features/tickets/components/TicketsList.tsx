import { AlertTriangle, MessageSquare, Paperclip, Plane } from 'lucide-react';
import { Badge } from '@/shared/components/ui/badge';
import { Column, DataTable } from '@/shared/components/list/DataTable';
import { TableActions } from '@/shared/components/list/TableActions';
import { useT } from '@/shared/hooks/useT';
import { formatDateTime } from '@/shared/utils/formatters';
import { shownStatus } from '../utils/shownStatus';
import { Ticket } from '../types/ticket.types';

interface Props {
  items: Ticket[];
  isLoading: boolean;
  /** Listado dentro de un expediente: no repite a qué operación pertenece cada ticket. */
  compact?: boolean;
  financial?: boolean;
  expenseConcepts?: Array<{ value: string; label: string }>;
}

const isOverdue = (ticket: Ticket) =>
  Boolean(ticket.due_at && !ticket.status_is_final && new Date(ticket.due_at) < new Date());

const hasActivity = (ticket: Ticket) =>
  ticket.children_count > 0 || ticket.attachments > 0 || ticket.comments.length > 0 || isOverdue(ticket);

export function TicketsList({ items, isLoading, compact, financial, expenseConcepts = [] }: Props) {
  const t = useT();
  const expenseConcept = (ticket: Ticket) => ticket.type_code === 'expense'
    ? expenseConcepts.find((option) => option.value === ticket.payload.concept)?.label
    : undefined;
  const amountText = (ticket: Ticket) => ticket.type_code === 'expense' && ticket.money
    ? `${new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(ticket.money.amount)} ${ticket.money.currency}`
    : undefined;

  const activity = (ticket: Ticket) => (
    <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground md:justify-start">
      {ticket.children_count > 0 && (
        <span>
          {ticket.children_count} {t('tickets.childrenShort')}
        </span>
      )}
      {ticket.attachments > 0 && (
        <span className="flex items-center gap-1">
          <Paperclip className="h-3 w-3" />
          {ticket.attachments}
        </span>
      )}
      {ticket.comments.length > 0 && (
        <span className="flex items-center gap-1">
          <MessageSquare className="h-3 w-3" />
          {ticket.comments.length}
        </span>
      )}
      {isOverdue(ticket) && (
        <span className="flex items-center gap-1 text-red-600 dark:text-red-400">
          <AlertTriangle className="h-3 w-3" />
          {t('tickets.overdue')}
        </span>
      )}
    </span>
  );

  const columns: Column<Ticket>[] = [
    {
      key: 'code',
      header: 'list.col.code',
      primary: true,
      cell: (ticket) => <span className="data text-sm font-medium tracking-tight">{ticket.code}</span>,
    },
    {
      key: 'title',
      header: 'list.col.title',
      cell: (ticket) => {
        const concept = expenseConcept(ticket);
        return (
          <div className="min-w-0">
            <p>{concept || ticket.title}</p>
            {concept && ticket.title !== concept && !ticket.title.startsWith(`${ticket.type_name} · `) && (
              <p className="text-xs text-muted-foreground">{ticket.title}</p>
            )}
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
              <span className="font-medium">{ticket.type_name}</span>
              {!compact && ticket.parent_code && (
                <span className="flex items-center gap-1">
                  <Plane className="h-3 w-3" />
                  {ticket.parent_code}
                </span>
              )}
            </p>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'list.col.status',
      cell: (ticket) => {
        const status = shownStatus(ticket, t);
        return (
          <Badge variant={status.color} title={status.hint}>
            {status.name}
          </Badge>
        );
      },
    },
    ...(financial ? [{
      key: 'amount',
      header: 'list.col.amount',
      align: 'right' as const,
      cell: (ticket: Ticket) => ticket.type_code === 'expense' && ticket.money ? (
        <span className="data whitespace-nowrap text-sm font-medium">
          {amountText(ticket)}
        </span>
      ) : '—',
    }] : []),
    {
      key: 'assigned',
      header: financial ? 'tickets.admin.responsible' : 'list.col.assigned',
      cell: (ticket) => (
        <span className="text-muted-foreground">
          {financial && ticket.type_code === 'expense' ? (
            <><span className="block text-xs">{t('tickets.admin.registeredBy')}</span>{ticket.created_by}</>
          ) : ticket.assigned_user_name ?? ticket.assigned_role_name ?? '—'}
        </span>
      ),
    },
    {
      key: 'activity',
      header: 'list.col.activity',
      cell: activity,
    },
    {
      key: 'updated',
      header: 'list.col.updated',
      cell: (ticket) => (
        <span className="data whitespace-nowrap text-xs text-muted-foreground">
          {formatDateTime(ticket.updated_at)}
        </span>
      ),
    },
  ];

  return (
    <DataTable
      columns={financial ? columns.filter((column) => column.key !== 'activity' && column.key !== 'updated') : columns}
      rows={items}
      rowKey={(ticket) => ticket.id}
      isLoading={isLoading}
      emptyMessage="tickets.empty"
      rowHref={(ticket) => `/tickets/${ticket.id}`}
      renderMobileCard={(ticket) => {
        const status = shownStatus(ticket, t);
        return (
          <div className="space-y-2">
            <div className="flex items-start justify-between gap-2">
              <span className="data text-xs text-muted-foreground">{ticket.code}</span>
              <Badge variant={status.color} title={status.hint}>{status.name}</Badge>
            </div>
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 text-sm font-medium">{expenseConcept(ticket) || ticket.title}</p>
              {amountText(ticket) && <p className="data shrink-0 text-sm font-semibold">{amountText(ticket)}</p>}
            </div>
            <p className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
              {!expenseConcept(ticket) && !ticket.title.startsWith(ticket.type_name) && <span className="font-medium">{ticket.type_name}</span>}
              {ticket.type_code === 'expense' ? ticket.created_by : ticket.assigned_user_name ?? ticket.assigned_role_name}
              {!compact && ticket.parent_code && <span className="data">{ticket.parent_code}</span>}
            </p>
            {!financial && hasActivity(ticket) && activity(ticket)}
          </div>
        );
      }}
      rowClassName={(ticket) => (isOverdue(ticket) ? 'border-l-2 border-l-destructive' : undefined)}
      actions={(ticket) => <TableActions detailTo={`/tickets/${ticket.id}`} />}
    />
  );
}
