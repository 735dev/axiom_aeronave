import { describe, expect, it } from 'vitest';
import { loginAs } from '@/test/mockApi';

const base = { date: '2026-12-10', origin: 'CCS', destination: 'PZO' };

describe('coherencia de marca, modelo y matrícula (simulador)', () => {
  const ops = () => loginAs('operaciones@transvalor.com');
  const create = (payload: Record<string, unknown>) =>
    ops().post('/tickets/', { type_code: 'operation', title: 'Operación', payload: { ...base, ...payload } });

  it('acepta una combinación coherente', () => {
    const res = create({ aircraft: 'YV2323', aircraft_brand: 'beechcraft', aircraft_model: 'king_air_200' });
    expect(res.status).toBe(201);
  });

  it('acepta marca, modelo y matrícula vacíos salvo la matrícula obligatoria', () => {
    expect(create({ aircraft: 'YV2323' }).status).toBe(201);
  });

  it('la matrícula reemplaza una marca escrita a mano', () => {
    const res = create({ aircraft: 'YV2528', aircraft_brand: 'beechcraft', aircraft_model: 'king_air_200' });
    expect(res.status).toBe(201);
    expect(res.data.payload.aircraft_brand).toBe('piper');
    expect(res.data.payload.aircraft_model).toBe('cheyenne');
    expect(res.data.payload.regime).toBe('rav_135');
  });

  it('no acepta un régimen distinto al de la ficha', () => {
    const res = create({ aircraft: 'YV2323', regime: 'rav_135' });
    expect(res.status).toBe(422);
    expect(res.data.errors.regime).toBe('Esta matrícula no está habilitada para ese régimen.');
  });

  it('editar otro campo no suelta la marca de la matrícula', () => {
    const s = ops();
    const created = s.post('/tickets/', {
      type_code: 'operation',
      title: 'Operación',
      payload: { ...base, aircraft: 'YV2323' },
    });
    expect(created.status).toBe(201);
    expect(created.data.payload.aircraft_brand).toBe('beechcraft');
    const ignored = s.patch(`/tickets/${created.data.id}/`, { payload: { aircraft_model: 'cheyenne' } });
    expect(ignored.status).toBe(200);
    expect(ignored.data.payload.aircraft_model).toBe('king_air_200');
    expect(ignored.data.payload.regime).toBe('rav_91');
  });
});
