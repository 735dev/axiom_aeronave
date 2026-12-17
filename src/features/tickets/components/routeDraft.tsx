import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { StopRow } from '../utils/operationRules';

interface RouteDraft {
  /** Filas de la escala tal como están en pantalla, aunque el aeropuerto siga vacío. */
  stops: StopRow[] | null;
  setStops: (stops: StopRow[] | null) => void;
}

const RouteDraftContext = createContext<RouteDraft>({
  stops: null,
  setStops: () => undefined,
});

export function RouteDraftProvider({ children }: { children: ReactNode }) {
  const [stops, setStops] = useState<StopRow[] | null>(null);
  const value = useMemo(() => ({ stops, setStops }), [stops]);
  return <RouteDraftContext.Provider value={value}>{children}</RouteDraftContext.Provider>;
}

export function useRouteDraft(): RouteDraft {
  return useContext(RouteDraftContext);
}
