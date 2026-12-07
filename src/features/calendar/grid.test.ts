import { describe, expect, it } from 'vitest';
import type { CalendarEvent } from './api';
import { eventsOnDay, monthGrid, placeEvents, startOfWeek, visibleRange } from './grid';

function event(partial: Partial<CalendarEvent> & Pick<CalendarEvent, 'starts_at'>): CalendarEvent {
  return {
    id: partial.id ?? partial.starts_at,
    title: partial.title ?? 'Vuelo',
    ends_at: partial.ends_at ?? null,
    remind_minutes: null,
    notes: null,
    ticket_id: null,
    created_by_name: 'Operaciones',
    ...partial,
  };
}

describe('calendar grid', () => {
  it('abre diciembre 2026 en lunes 30 de noviembre y cierra en seis semanas', () => {
    const days = monthGrid(new Date(2026, 11, 4), 1);
    expect(days).toHaveLength(42);
    expect(days[0]).toEqual(new Date(2026, 10, 30));
    expect(days[41]).toEqual(new Date(2027, 0, 10));
    expect(days.filter((day) => day.getMonth() === 11)).toHaveLength(31);
  });

  it('la semana del viernes 4 de diciembre empieza el lunes 30', () => {
    expect(startOfWeek(new Date(2026, 11, 4), 1)).toEqual(new Date(2026, 10, 30));
    const range = visibleRange('week', new Date(2026, 11, 4), 1);
    expect(range.end).toEqual(new Date(2026, 11, 7));
  });

  it('muestra una actividad que cruza la medianoche en los dos días', () => {
    const item = event({
      starts_at: new Date(2026, 11, 4, 23, 0).toISOString(),
      ends_at: new Date(2026, 11, 5, 1, 0).toISOString(),
    });
    expect(eventsOnDay([item], new Date(2026, 11, 4))).toHaveLength(1);
    expect(eventsOnDay([item], new Date(2026, 11, 5))).toHaveLength(1);
    expect(eventsOnDay([item], new Date(2026, 11, 6))).toHaveLength(0);
  });

  it('pone en columnas distintas dos actividades a la misma hora', () => {
    const day = new Date(2026, 11, 4);
    const placed = placeEvents(
      [
        event({ id: 'a', starts_at: new Date(2026, 11, 4, 10, 0).toISOString(), ends_at: new Date(2026, 11, 4, 11, 0).toISOString() }),
        event({ id: 'b', starts_at: new Date(2026, 11, 4, 10, 30).toISOString(), ends_at: new Date(2026, 11, 4, 11, 30).toISOString() }),
      ],
      day,
    );
    expect(placed.map((item) => item.column).sort()).toEqual([0, 1]);
    expect(placed.every((item) => item.columns === 2)).toBe(true);
  });
});
