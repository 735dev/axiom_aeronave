import { describe, expect, it } from 'vitest';
import { createMemoryResponses, isCacheable, ResponseCache } from './responseCache';

const DAY = 24 * 60 * 60 * 1000;

describe('qué se guarda', () => {
  it('guarda tickets y calendario', () => {
    for (const url of ['/tickets/?page=1', '/tickets/abc/', '/tickets/abc/history/?page=1', '/calendar/?start=x'])
      expect(isCacheable(url), url).toBe(true);
  });

  it('no guarda personas, pasajeros, clientes, archivos ni totales', () => {
    for (const url of [
      '/tickets/abc/passengers/', '/tickets/abc/client-people/', '/tickets/abc/attachments/f/download/',
      '/tickets/abc/closing/', '/tickets/totals/?x=1', '/tickets/activity/', '/tickets/availability/?d=1',
      '/persons/', '/clients/', '/passengers/search/?q=a', '/users/', '/auth/me/', '/auth/me/signature/', '/audit/',
    ])
      expect(isCacheable(url), url).toBe(false);
  });
});

describe('lecturas guardadas', () => {
  it('devuelve la misma consulta aunque cambie el orden de los parámetros', async () => {
    const cache = new ResponseCache(createMemoryResponses());
    await cache.save('ana', '/tickets/?page=1&limit=25', { data: [] });
    expect((await cache.read('ana', '/tickets/?limit=25&page=1'))?.body).toEqual({ data: [] });
    expect(await cache.read('ana', '/tickets/?limit=25&page=2')).toBeUndefined();
  });

  it('un ticket de la lista se abre aunque nunca se haya visitado', async () => {
    const cache = new ResponseCache(createMemoryResponses());
    await cache.save('ana', '/tickets/?page=1', { data: [{ id: 't1', code: 'TK-1' }] });
    expect((await cache.read('ana', '/tickets/t1/'))?.body).toEqual({ id: 't1', code: 'TK-1' });
  });

  it('otra cuenta en el mismo teléfono no las ve, y al entrar se borran', async () => {
    const store = createMemoryResponses();
    const cache = new ResponseCache(store);
    await cache.save('ana', '/tickets/t1/', { id: 't1' });
    expect(await cache.read('luis', '/tickets/t1/')).toBeUndefined();
    await cache.save('luis', '/tickets/t2/', { id: 't2' });
    expect(await cache.read('ana', '/tickets/t1/')).toBeUndefined();
    expect(await cache.read('luis', '/tickets/t2/')).toBeDefined();
  });

  it('cerrar la sesión no deja nada', async () => {
    const cache = new ResponseCache(createMemoryResponses());
    await cache.save('ana', '/tickets/t1/', { id: 't1' });
    await cache.clear();
    expect(await cache.read('ana', '/tickets/t1/')).toBeUndefined();
  });

  it('borra lo que tiene más de 30 días', async () => {
    const store = createMemoryResponses();
    await new ResponseCache(store, () => 0).save('ana', '/tickets/t1/', { id: 't1' });
    const later = new ResponseCache(store, () => 31 * DAY);
    await later.save('ana', '/tickets/t2/', { id: 't2' });
    expect(await later.read('ana', '/tickets/t1/')).toBeUndefined();
    expect(await later.read('ana', '/tickets/t2/')).toBeDefined();
  });
});
