import { useEffect } from 'react';
import { warmCatalog } from '@/features/catalogs/hooks/useCatalog';
import { loadTicketTypes } from '@/features/tickets/hooks/useTickets';
import { CatalogKey } from '@/features/catalogs/types/catalog.types';
import { useAppSelector } from '@/shared/store/hooks';
import { isOnline, onNetworkChange } from '@/shared/offline/network';

/** Las dos consultas de tipos que hacen la lista y el detalle. */
const TYPE_QUERIES = ['{"is_active":true}', '{}'];
/** Con qué se leen la ruta y la aeronave, aunque ningún formulario las pida. */
const ALWAYS: CatalogKey[] = ['airports', 'aircrafts'];

/** Guarda lo que un formulario necesita para abrirse sin señal. Falso si algo no llegó. */
async function warmUp(alive: () => boolean): Promise<boolean> {
  const catalogs = new Set<CatalogKey>(ALWAYS);
  for (const query of TYPE_QUERIES) {
    const res = await loadTicketTypes(query);
    if (!res.ok) return false;
    // El vuelo lo abre la oficina; lo que se registra sin señal es el trabajo.
    for (const type of res.data.filter((x) => !x.is_root)) {
      for (const field of type.fields) if (field.catalog) catalogs.add(field.catalog);
    }
  }
  let complete = true;
  // De una en una: no le quita la señal a lo que la persona está mirando.
  for (const catalog of catalogs) {
    if (!alive()) return false;
    if (!(await warmCatalog(catalog))) complete = false;
  }
  return complete;
}

/**
 * Prepara el teléfono para quedarse sin señal, en cualquier pantalla y no solo
 * en la lista. Lo que no llegó se vuelve a pedir cuando regresa la red.
 */
export function useOfflineWarmup() {
  const userId = useAppSelector((s) => s.auth.user?.id);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    let state: 'idle' | 'running' | 'done' = 'idle';
    const run = async () => {
      if (state !== 'idle' || !isOnline()) return;
      state = 'running';
      state = (await warmUp(() => alive)) ? 'done' : 'idle';
    };
    void run();
    const stop = onNetworkChange((online) => {
      if (online) void run();
    });
    return () => {
      alive = false;
      stop();
    };
  }, [userId]);
}
