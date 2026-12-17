import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Invoice,
  InvoiceCandidate,
  addInvoiceTicket,
  createInvoice,
  getInvoiceCandidates,
  getInvoiceForTicket,
  removeInvoiceTicket,
} from '../api';
import { Button } from '@/shared/components/ui/button';
import { Input } from '@/shared/components/ui/input';
import { useT } from '@/shared/hooks/useT';
import { notify } from '@/shared/utils/notify';

interface Props {
  ticketId: string;
  clientId?: string | null;
  canManage: boolean;
  operatedLine?: string | null;
}

export function InvoicePanel({ ticketId, clientId, canManage, operatedLine }: Props) {
  const t = useT();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [candidates, setCandidates] = useState<InvoiceCandidate[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [extra, setExtra] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const current = await getInvoiceForTicket(ticketId);
    if (!current.ok) {
      notify.fromApiError(current);
      return;
    }
    setInvoice(current.data);
    if (!canManage || !clientId) {
      setCandidates([]);
      return;
    }
    const open = await getInvoiceCandidates(clientId);
    if (open.ok) setCandidates(open.data.filter((row) => row.id !== ticketId));
  }

  useEffect(() => {
    void load();
    // The ticket id is the scope of this panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ticketId, clientId, canManage]);

  async function onCreate() {
    if (!clientId) return;
    setBusy(true);
    const res = await createInvoice([ticketId, ...picked], note);
    setBusy(false);
    if (!res.ok) {
      notify.fromApiError(res);
      return;
    }
    notify.success(t('invoices.created', { number: res.data.number }));
    setPicked([]);
    setNote('');
    await load();
  }

  async function onAdd() {
    if (!invoice || !extra) return;
    setBusy(true);
    const res = await addInvoiceTicket(invoice.id, extra);
    setBusy(false);
    if (!res.ok) {
      notify.fromApiError(res);
      return;
    }
    setExtra('');
    setInvoice(res.data);
    await load();
  }

  async function onRemove(id: string) {
    if (!invoice) return;
    setBusy(true);
    const res = await removeInvoiceTicket(invoice.id, id);
    setBusy(false);
    if (!res.ok) {
      notify.fromApiError(res);
      return;
    }
    setInvoice(res.data);
    await load();
  }

  const flown = operatedLine ? (
    <p className="text-sm" data-testid="invoice-actt">
      <span className="text-muted-foreground">{t('tickets.actt.title')}: </span>
      <span className="data font-medium">{operatedLine}</span>
    </p>
  ) : null;

  if (!clientId) {
    return (
      <div className="space-y-2">
        {flown}
        <p className="text-sm text-muted-foreground">{t('invoices.needClient')}</p>
      </div>
    );
  }

  if (!invoice) {
    return (
      <div className="space-y-3">
        {flown}
        <p className="text-sm text-muted-foreground">{t('invoices.empty')}</p>
        <p className="text-xs text-muted-foreground">{t('invoices.hint')}</p>
        {canManage && (
          <>
            <p className="text-sm font-medium">{t('invoices.others')}</p>
            {candidates.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t('invoices.none')}</p>
            ) : (
              <ul className="space-y-1">
                {candidates.map((row) => (
                  <li key={row.id}>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={picked.includes(row.id)}
                        onChange={(event) =>
                          setPicked((current) =>
                            event.target.checked
                              ? [...current, row.id]
                              : current.filter((id) => id !== row.id),
                          )
                        }
                      />
                      <span className="data">{row.code}</span>
                      <span className="text-muted-foreground">{row.title}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
            <Input
              value={note}
              placeholder={t('invoices.notePlaceholder')}
              aria-label={t('invoices.note')}
              onChange={(event) => setNote(event.target.value)}
            />
            <Button type="button" size="sm" disabled={busy} onClick={() => void onCreate()}>
              {t('invoices.create')}
            </Button>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {flown}
      <p className="text-sm">
        <span className="text-muted-foreground">{t('invoices.number')} </span>
        <span className="data font-medium">{invoice.number}</span>
      </p>
      {invoice.note && <p className="text-sm text-muted-foreground">{invoice.note}</p>}
      <p className="text-xs text-muted-foreground">{t('invoices.hint')}</p>
      <ul className="space-y-1">
        {invoice.tickets.map((row) => (
          <li key={row.ticket_id} className="flex flex-wrap items-center gap-2 text-sm">
            <Link to={`/tickets/${row.ticket_id}`} className="data text-primary hover:underline">
              {row.code}
            </Link>
            <span className="text-muted-foreground">{row.title}</span>
            {canManage && invoice.tickets.length > 1 && row.ticket_id !== ticketId && (
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void onRemove(row.ticket_id)}>
                {t('invoices.remove')}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {canManage && candidates.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <select
            className="h-9 rounded-md border border-border bg-background px-2 text-sm"
            value={extra}
            aria-label={t('invoices.others')}
            onChange={(event) => setExtra(event.target.value)}
          >
            <option value="">{t('invoices.others')}</option>
            {candidates.map((row) => (
              <option key={row.id} value={row.id}>
                {row.code} · {row.title}
              </option>
            ))}
          </select>
          <Button type="button" size="sm" disabled={busy || !extra} onClick={() => void onAdd()}>
            {t('invoices.add')}
          </Button>
        </div>
      )}
    </div>
  );
}
