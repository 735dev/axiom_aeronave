import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('../api/ticketsApi', () => ({ getTicketTypes: vi.fn() }));

import { getTicketTypes } from '../api/ticketsApi';
import { loadTicketTypes } from './useTickets';

const types = [{ code: 'expense', name: 'Gasto' }];
const answer = (value: unknown) => vi.mocked(getTicketTypes).mockResolvedValue(value as never);
const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  });
});

it('sin señal usa los tipos guardados', async () => {
  answer({ ok: true, data: types });
  await loadTicketTypes('{}');
  answer({ ok: false, status: 0 });
  expect(await loadTicketTypes('{}')).toEqual({ ok: true, data: types });
});

it('un rechazo del servidor no se tapa con lo guardado', async () => {
  answer({ ok: true, data: types });
  await loadTicketTypes('{}');
  answer({ ok: false, status: 403 });
  expect((await loadTicketTypes('{}')).ok).toBe(false);
});
