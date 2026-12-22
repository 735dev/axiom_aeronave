import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Link2 } from 'lucide-react';
import { Ticket } from '../types/ticket.types';
import { linkOperationReceipt } from '../api/ticketsApi';
import { OpenAttachment } from './OpenAttachment';
import { Button } from '@/shared/components/ui/button';
import { useT } from '@/shared/hooks/useT';
import { notify } from '@/shared/utils/notify';

const RECEIPT_CONCEPTS: Record<string, string[]> = {
  pago_dosa: ['dosa'],
  soporte_combustible: ['fuel'],
  soporte_combustible_foraneo: ['fuel'],
  factura_viaticos: ['per_diem'],
  factura_suministros: ['supplies', 'catering', 'ice', 'other', 'ramp', 'transfer'],
};

export function OperationReceiptPanel({ ticket, operation, siblings, canLink, onLinked }: {
  ticket: Ticket;
  operation: Ticket;
  siblings: Ticket[];
  canLink: boolean;
  onLinked: () => void;
}) {
  const t = useT();
  const [linking, setLinking] = useState<string | null>(null);
  const concept = String(ticket.payload.concept ?? '');
  const candidates = operation.files.filter((file) => file.document_type === 'adjunto' || RECEIPT_CONCEPTS[file.document_type]?.includes(concept));
  if (!candidates.length) return null;

  const associate = async (id: string) => {
    setLinking(id);
    const result = await linkOperationReceipt(ticket.id, id);
    setLinking(null);
    if (!result.ok) {
      notify.fromApiError(result);
      return;
    }
    notify.toast.success(t('tickets.expenseReceipt.linked'));
    onLinked();
  };

  return (
    <div className="space-y-2 border-t border-border pt-3" data-testid="operation-receipts">
      <p className="text-sm font-medium">{t('tickets.expenseReceipt.title')}</p>
      <ul className="space-y-2">
        {candidates.map((file) => {
          const owner = [ticket, ...siblings].find((expense) => expense.type_code === 'expense' && expense.status_code !== 'rejected' && expense.files.some((attached) => attached.storage.document_id === file.storage.document_id));
          return (
            <li key={file.id} className="space-y-2 rounded-md border border-border p-2">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm" title={file.name}>{file.name}</span>
                <OpenAttachment ticketId={operation.id} fileId={file.id} name={file.name} />
              </div>
              {owner ? (
                <p className="text-xs text-muted-foreground">
                  {t('tickets.expenseReceipt.linkedTo')} <Link className="font-medium text-primary hover:underline" to={`/tickets/${owner.id}`}>{owner.code}</Link>
                </p>
              ) : canLink ? (
                <Button size="sm" variant="outline" disabled={linking !== null} onClick={() => void associate(file.id)}>
                  <Link2 className="h-4 w-4" /> {t('tickets.expenseReceipt.link')}
                </Button>
              ) : <p className="text-xs text-muted-foreground">{t('tickets.expenseReceipt.pending')}</p>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
