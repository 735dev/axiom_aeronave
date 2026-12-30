import { useEffect, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router-dom';
import { CloudOff } from 'lucide-react';
import { useT } from '@/shared/hooks/useT';
import { formatDateTime } from '@/shared/utils/formatters';
import { isOnline, onNetworkChange } from '@/shared/offline/network';
import { clearStale, onStaleChange, staleSince } from '@/shared/offline/staleRead';
import { emitSynced } from '@/shared/offline/syncEvents';

/** Con señal pero sin respuesta (hangar, 2G): cada cuánto se vuelve a intentar. */
const RETRY_MS = 30_000;

/**
 * Dice que no hay señal y de cuándo son los datos a la vista. Un dato viejo sin
 * fecha pasaría por actual. Al volver la red, las pantallas se releen solas.
 */
export function StaleNotice() {
  const t = useT();
  const { pathname } = useLocation();
  const since = useSyncExternalStore(onStaleChange, staleSince);
  const [online, setOnline] = useState(isOnline);

  useEffect(() => onNetworkChange(setOnline), []);
  // Cada pantalla responde por sus propios datos.
  useEffect(() => clearStale(), [pathname]);

  useEffect(() => {
    if (!since || !online) return;
    const refresh = () => {
      clearStale();
      emitSynced(0);
    };
    const timer = window.setTimeout(refresh, RETRY_MS);
    return () => window.clearTimeout(timer);
  }, [since, online]);

  useEffect(
    () =>
      onNetworkChange((next) => {
        if (!next || !staleSince()) return;
        clearStale();
        emitSynced(0);
      }),
    [],
  );

  if (online && !since) return null;
  return (
    <p
      role="status"
      className="flex items-center gap-2 border-b border-border bg-secondary px-4 py-2 text-xs text-foreground"
    >
      <CloudOff className="h-4 w-4 shrink-0" />
      {since ? t('offline.stale', { date: formatDateTime(since) }) : t('offline.noSignal')}
    </p>
  );
}
