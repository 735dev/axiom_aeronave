import { useCallback, useEffect, useState } from 'react';
import { AuditEvent } from '@/features/audit/types/audit.types';
import { getTicketHistory } from '../api/ticketsApi';

const MAX_PAGES = 20;

/** Bitácora de un ticket. No pide el permiso de auditoría: basta con ver el ticket. */
export function useTicketHistory(ticketId?: string) {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [isLoading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!ticketId) return;
    let active = true;
    setLoading(true);
    void (async () => {
      const collected: AuditEvent[] = [];
      for (let page = 1; active && page <= MAX_PAGES; page += 1) {
        const res = await getTicketHistory(ticketId, page);
        if (!active) return;
        if (!res.ok) break;
        collected.push(...res.data.data);
        if (collected.length >= res.data.total || res.data.data.length === 0) break;
      }
      if (!active) return;
      setEvents(collected);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [ticketId, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);

  return { events, isLoading, reload };
}
