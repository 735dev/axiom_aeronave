import { describe, expect, it } from 'vitest';
import type { CalendarEvent } from './api';
import { dutyLine } from './dutyLine';

function event(partial: Partial<CalendarEvent>): CalendarEvent {
  return {
    id: '1',
    title: 'Vuelo YV2323',
    starts_at: '2026-12-09T13:00:00',
    created_by_name: 'Operaciones',
    ...partial,
  };
}

const count = (n: number) => `${n} pendientes`;

describe('duty line', () => {
  it('names the person and the thing still to load', () => {
    const line = dutyLine(
      event({
        duties: [
          {
            step_code: 'ground',
            step_name: 'Apoyo en tierra',
            role_code: 'ground',
            role_name: 'Tierra',
            full_name: 'Apoyo en Tierra',
            pending: ['Vale de combustible'],
          },
        ],
      }),
      'Sin usuario',
      count,
    );
    expect(line).toBe('Apoyo en Tierra · Vale de combustible');
  });

  it('counts several open steps and keeps two names', () => {
    const line = dutyLine(
      event({
        duties: [
          {
            step_code: 'planning',
            step_name: 'Planificación',
            role_code: 'operations',
            role_name: 'Operaciones',
            full_name: null,
            pending: ['Planificación'],
          },
          {
            step_code: 'requirements',
            step_name: 'Requerimientos',
            role_code: 'pilot',
            role_name: 'Piloto',
            full_name: 'Cap. Rodríguez',
            pending: ['Requerimientos'],
          },
          {
            step_code: 'ground',
            step_name: 'Apoyo en tierra',
            role_code: 'ground',
            role_name: 'Tierra',
            full_name: 'Apoyo en Tierra',
            pending: ['Apoyo en tierra'],
          },
        ],
      }),
      'Sin usuario',
      count,
    );
    expect(line).toBe('Sin usuario, Cap. Rodríguez · 3 pendientes');
  });

  it('falls back to the people saved on a reminder', () => {
    const line = dutyLine(
      event({ assignees: [{ id: 'a', full_name: 'Ana' }] }),
      'Sin usuario',
      count,
    );
    expect(line).toBe('Ana');
  });
});
