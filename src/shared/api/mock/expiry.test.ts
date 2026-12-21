import { describe, expect, it } from 'vitest';
import { USERS, loginAs } from '@/test/mockApi';
import { ticketState } from './routes/ticketsRoutes';

type Sess = ReturnType<typeof loginAs>;

const PAST = '2020-01-15';
const NEW_DAY = '2099-10-01';

function expiredOp(s: Sess) {
  const op = s.post('/tickets/', {
    type_code: 'operation',
    title: 'Vuelo vencido',
    payload: { date: '2099-09-10', origin: 'CCS', destination: 'PZO', aircraft: 'YV2323' },
  }).data;
  const row = ticketState.tickets.find((t) => t.id === op.id)!;
  row.payload = { ...row.payload, date: PAST };
  return s.get(`/tickets/${op.id}/`).data;
}

describe('operación expirada', () => {
  it('una operación programada con la fecha vencida pasa a Expirada y queda en la bitácora', () => {
    const s = loginAs(USERS.superuser);
    const op = expiredOp(s);
    expect(op.status_code).toBe('expired');
    const events = s.get('/audit/', { limit: '200', action: 'status_change' }).data.data as any[];
    expect(events.some((e) => e.entity_id === op.id && /expiró/.test(e.summary))).toBe(true);
  });

  it('el trabajo de la operación expirada lo indica en la lista', () => {
    const s = loginAs(USERS.superuser);
    const op = expiredOp(s);
    const rows = s.get('/tickets/', { parent_id: op.id, limit: '50' }).data.data as any[];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.parent_status_code === 'expired')).toBe(true);
  });

  it('el piloto no la edita ni registra pasos', () => {
    const op = expiredOp(loginAs(USERS.superuser));
    const pilot = loginAs(USERS.pilot);
    expect(pilot.patch(`/tickets/${op.id}/`, { payload: { route_note: 'x' } }).status).toBe(403);
    expect(pilot.post(`/tickets/${op.id}/decisions/`, { step_code: 'planning' }).status).toBe(409);
  });

  it('Gerencia la reprograma con una fecha nueva y vuelve a Programada', () => {
    const op = expiredOp(loginAs(USERS.superuser));
    const r = loginAs(USERS.director).patch(`/tickets/${op.id}/`, { payload: { date: NEW_DAY } });
    expect(r.status).toBe(200);
    expect(r.data.status_code).toBe('planned');
  });

  it('una fecha pasada no la reactiva', () => {
    const op = expiredOp(loginAs(USERS.superuser));
    const r = loginAs(USERS.director).patch(`/tickets/${op.id}/`, { payload: { date: '2020-02-01' } });
    expect(r.status).toBe(422);
  });

  it('Gerencia la anula, pero no la pasa a En curso', () => {
    const director = loginAs(USERS.director);
    const op = expiredOp(loginAs(USERS.superuser));
    expect(director.patch(`/tickets/${op.id}/`, { status_code: 'in_progress' }).status).toBe(422);
    expect(director.patch(`/tickets/${op.id}/`, { status_code: 'cancelled' }).data.status_code).toBe('cancelled');
  });

  it('nadie la marca Expirada a mano', () => {
    const s = loginAs(USERS.superuser);
    const op = s.post('/tickets/', {
      type_code: 'operation',
      title: 'Vuelo',
      payload: { date: '2099-09-11', origin: 'CCS', destination: 'PZO', aircraft: 'YV2323' },
    }).data;
    expect(s.patch(`/tickets/${op.id}/`, { status_code: 'expired' }).status).toBe(422);
  });
});
