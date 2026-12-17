import { useEffect, useState } from 'react';
import { getClients } from '@/features/clients/api';
import { Client } from '@/features/clients/types';
import { updateTicket } from '../api/ticketsApi';
import { Select } from '@/shared/components/ui/select';
import { useT } from '@/shared/hooks/useT';
import { notify } from '@/shared/utils/notify';

interface Props {
  ticketId: string;
  clientId?: string;
  clientName?: string;
  clientCode?: string;
  readOnly?: boolean;
  onSaved: () => void;
}

/** Optional client of a root operation. Creating clients is another screen. */
export function ClientSelect({ ticketId, clientId, clientName, clientCode, readOnly, onSaved }: Props) {
  const t = useT();
  const [clients, setClients] = useState<Client[]>([]);

  useEffect(() => {
    void getClients({ is_active: true, limit: 100 }).then((res) => {
      if (res.ok) setClients(res.data.data);
    });
  }, []);

  if (readOnly) {
    return (
      <p className="text-sm">
        <span className="text-muted-foreground">{t('passengers.client')}: </span>
        {[clientCode, clientName].filter(Boolean).join(' · ') || t('passengers.noClient')}
      </p>
    );
  }

  return (
    <label className="block space-y-1 text-sm">
      <span className="text-muted-foreground">{t('passengers.client')}</span>
      <Select
        value={clientId ?? ''}
        onChange={async (e) => {
          const next = e.target.value || null;
          const res = await updateTicket(ticketId, { client_id: next });
          if (!res.ok) {
            notify.fromApiError(res);
            return;
          }
          onSaved();
        }}
      >
        <option value="">{t('passengers.noClient')}</option>
        {clients.map((c) => (
          <option key={c.id} value={c.id}>
            {c.code ? `${c.code} · ${c.full_name}` : c.full_name}
          </option>
        ))}
      </Select>
    </label>
  );
}
