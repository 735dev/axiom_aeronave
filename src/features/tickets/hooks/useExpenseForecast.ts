import { useEffect, useState } from 'react';
import { getExpenseForecast } from '../api/ticketsApi';
import { ExpenseForecast } from '../types/forecast.types';

/** Gastos previstos de un vuelo. Sin señal o sin permiso la pantalla sigue igual, sin el resumen. */
export function useExpenseForecast(ticketId: string | undefined, revision: number) {
  const [forecast, setForecast] = useState<ExpenseForecast | null>(null);
  useEffect(() => {
    setForecast(null);
  }, [ticketId]);
  useEffect(() => {
    if (!ticketId) return;
    let alive = true;
    void getExpenseForecast(ticketId).then((res) => {
      if (alive && res.ok) setForecast(res.data);
    });
    return () => {
      alive = false;
    };
  }, [ticketId, revision]);
  return ticketId ? forecast : null;
}
