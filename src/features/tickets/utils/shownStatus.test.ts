import { describe, expect, it } from 'vitest';
import { shownStatus } from './shownStatus';

const t = (key: string) => key;
const base = { status_name: 'Reportada', status_color: 'info' as const, status_is_final: false };

describe('estado mostrado', () => {
  it('el trabajo abierto de una operación expirada se ve expirado', () => {
    expect(shownStatus({ ...base, parent_status_code: 'expired' }, t)).toMatchObject({
      name: 'tickets.expired.status',
      color: 'danger',
    });
  });

  it('un ticket cerrado conserva su estado aunque la operación expire', () => {
    const closed = { ...base, status_name: 'Verificado', status_is_final: true, parent_status_code: 'expired' };
    expect(shownStatus(closed, t).name).toBe('Verificado');
  });

  it('con la operación reprogramada vuelve su estado propio', () => {
    expect(shownStatus({ ...base, parent_status_code: 'planned' }, t).name).toBe('Reportada');
  });
});
