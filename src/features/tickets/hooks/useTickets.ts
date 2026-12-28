import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { usePagination } from '@/shared/hooks/usePagination';
import { useDebounce } from '@/shared/hooks/useDebounce';
import { ApiResult } from '@/shared/api/types';
import { isNetworkFailure } from '@/shared/offline/network';
import { notify } from '@/shared/utils/notify';
import { useReloadOnSync } from '@/shared/offline/syncEvents';
import {
  ActivityQuery,
  getTicket,
  getTicketActivity,
  getTicketTotals,
  getTicketTypes,
  getTickets,
  TicketsQuery,
  TotalsQuery,
} from '../api/ticketsApi';
import { ExpenseTotals, Ticket, TicketActivity, TicketType } from '../types/ticket.types';

export interface TicketFilterState {
  status_code?: string;
  type_code?: string;
  assigned_role_id?: string;
  open?: boolean;
  /** Lo asignado a quien consulta, a su rol o a su tripulación. */
  mine?: boolean;
  aircraft?: string;
  /** Rango de creación, `YYYY-MM-DD`. */
  from?: string;
  to?: string;
}

/**
 * Los filtros viven en la URL, no en estado local: así volver desde un
 * expediente conserva lo que el usuario había filtrado, y la lista se puede
 * pasar por enlace ("los gastos abiertos de agosto").
 */
export function useTickets(fixed: TicketsQuery = {}) {
  const [params, setParams] = useSearchParams();
  const [search, setSearchValue] = useState(() => params.get('q') ?? '');
  const q = useDebounce(search, 300);
  const fixedKey = JSON.stringify(fixed);

  const filters = useMemo<TicketFilterState>(() => {
    const open = params.get('abierto');
    return {
      status_code: params.get('estado') ?? undefined,
      type_code: params.get('tipo') ?? undefined,
      assigned_role_id: params.get('rol') ?? undefined,
      open: open === null ? undefined : open === 'true',
      mine: params.get('mio') === 'true' ? true : undefined,
      aircraft: params.get('aeronave') ?? undefined,
      from: params.get('desde') ?? undefined,
      to: params.get('hasta') ?? undefined,
    };
  }, [params]);

  const setFilters = useCallback(
    (next: TicketFilterState) => {
      setParams(
        (prev) => {
          const draft = new URLSearchParams(prev);
          const write = (key: string, value: string | undefined) => {
            if (value === undefined || value === '') draft.delete(key);
            else draft.set(key, value);
          };
          write('estado', next.status_code);
          write('tipo', next.type_code);
          write('rol', next.assigned_role_id);
          write('abierto', next.open === undefined ? undefined : String(next.open));
          write('mio', next.mine ? 'true' : undefined);
          write('aeronave', next.aircraft);
          write('desde', next.from);
          write('hasta', next.to);
          return draft;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  // El texto se escribe sin rebote en la URL: reemplazar la entrada en cada
  // tecla llenaría el historial y haría inútil el botón de volver.
  const setSearch = useCallback(
    (value: string) => {
      setSearchValue(value);
    },
    [],
  );

  useEffect(() => {
    setParams(
      (prev) => {
        const draft = new URLSearchParams(prev);
        if (q) draft.set('q', q);
        else draft.delete('q');
        return draft;
      },
      { replace: true },
    );
  }, [q, setParams]);

  const initialParams = useMemo<TicketsQuery>(
    () => ({ q, ...(JSON.parse(fixedKey) as TicketsQuery), ...filters }),
    [q, filters, fixedKey],
  );

  const pagination = usePagination<Ticket, TicketsQuery>({
    fetcher: getTickets,
    initialParams,
    initialLimit: 25,
  });

  const clear = useCallback(() => {
    setSearchValue('');
    setFilters({});
  }, [setFilters]);

  // `query` = lo que se consulta sin página ni límite; es lo que se exporta.
  return { ...pagination, search, setSearch, filters, setFilters, clear, query: initialParams };
}

const TYPES_CACHE_PREFIX = 'ticket-types:';

function readCachedTypes(key: string): TicketType[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(TYPES_CACHE_PREFIX + key) ?? '[]');
    return Array.isArray(parsed) ? (parsed as TicketType[]) : [];
  } catch {
    return [];
  }
}

function writeCachedTypes(key: string, types: TicketType[]) {
  try {
    localStorage.setItem(TYPES_CACHE_PREFIX + key, JSON.stringify(types));
  } catch {
    // Sin almacenamiento disponible: se pierde solo el respaldo sin conexión.
  }
}

/** Guarda la última lista buena: la app que arranca sin señal todavía puede abrir un formulario. */
export async function loadTicketTypes(key: string): Promise<ApiResult<TicketType[]>> {
  const res = await getTicketTypes(JSON.parse(key));
  if (res.ok) {
    writeCachedTypes(key, res.data);
    return res;
  }
  const saved = isNetworkFailure(res) ? readCachedTypes(key) : [];
  return saved.length ? { ok: true, data: saved } : res;
}

export function useTicketTypes(params: { is_active?: boolean; is_root?: boolean } = {}) {
  const [types, setTypes] = useState<TicketType[]>([]);
  const [isLoading, setLoading] = useState(false);
  const key = JSON.stringify(params);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await loadTicketTypes(key);
    if (res.ok) setTypes(res.data);
    else notify.fromApiError(res);
    setLoading(false);
  }, [key]);

  useEffect(() => {
    void load();
  }, [load]);

  return { types, isLoading, reload: load };
}

export function useTicketDetail(id: string | undefined) {
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [children, setChildren] = useState<Ticket[]>([]);
  const [isLoading, setLoading] = useState(false);
  const [failedId, setFailedId] = useState<string>();
  const request = useRef(0);

  const load = useCallback(async () => {
    const revision = ++request.current;
    if (!id) {
      setTicket(null);
      setChildren([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setFailedId(undefined);
    const res = await getTicket(id);
    if (revision !== request.current) return;
    if (res.ok) {
      const members: Ticket[] = [];
      if (res.data.type_is_root) {
        let page = 1;
        while (true) {
          const kids = await getTickets({ parent_id: id, limit: 100, page });
          if (revision !== request.current) return;
          if (!kids.ok) {
            notify.fromApiError(kids);
            break;
          }
          members.push(...kids.data.data);
          if (!kids.data.links.next || kids.data.data.length === 0) break;
          page += 1;
        }
      }
      setTicket(res.data);
      setChildren(members);
    } else {
      setTicket(null);
      setChildren([]);
      setFailedId(id);
      notify.fromApiError(res);
    }
    setLoading(false);
  }, [id]);

  useEffect(() => {
    void load();
    return () => { request.current += 1; };
  }, [load]);
  useReloadOnSync(() => void load(), Boolean(id));

  const current = ticket?.id === id ? ticket : null;
  return { ticket: current, children: current ? children : [], isLoading, loadFailed: Boolean(id && failedId === id), reload: load };
}

/**
 * Totales de una consulta. `revision` fuerza una relectura tras una escritura
 * sin ensuciar la consulta con parámetros que el backend no entiende.
 */
export function useTicketTotals(params: TotalsQuery, enabled = true, revision = 0) {
  const [totals, setTotals] = useState<ExpenseTotals | null>(null);
  const [isLoading, setLoading] = useState(false);
  const [synced, setSynced] = useState(0);
  const key = JSON.stringify(params);
  useReloadOnSync(() => setSynced((n) => n + 1), enabled);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    setLoading(true);
    void getTicketTotals(JSON.parse(key) as TotalsQuery).then((res) => {
      if (!active) return;
      if (res.ok) setTotals(res.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [key, enabled, revision, synced]);

  return { totals, isLoading };
}

/** Conteos de operaciones o de trabajo. Misma relectura que los totales de gasto. */
export function useTicketActivity(params: ActivityQuery, enabled = true) {
  const [activity, setActivity] = useState<TicketActivity | null>(null);
  const [isLoading, setLoading] = useState(false);
  const [synced, setSynced] = useState(0);
  const key = JSON.stringify(params);
  useReloadOnSync(() => setSynced((n) => n + 1), enabled);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    setLoading(true);
    void getTicketActivity(JSON.parse(key) as ActivityQuery).then((res) => {
      if (!active) return;
      if (res.ok) setActivity(res.data);
      else notify.fromApiError(res);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [key, enabled, synced]);

  return { activity, isLoading };
}
