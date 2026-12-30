/**
 * Última respuesta buena de tickets y calendario, para poder consultarlos sin señal.
 *
 * Solo se leen cuando la petición no llegó al servidor, y la pantalla avisa de
 * cuándo son (`staleRead`). Cada respuesta es de quien la pidió: otra cuenta en
 * el mismo teléfono no la ve, y al cerrar la sesión se borran. Las
 * listas de pasajeros, las fichas de clientes y los archivos no se guardan.
 */
export interface SavedResponse {
  /** `<usuario>|<url>`. */
  key: string;
  owner: string;
  body: unknown;
  savedAt: string;
}

export interface ResponseStore {
  get(key: string): Promise<SavedResponse | undefined>;
  putAll(entries: SavedResponse[]): Promise<void>;
  /** Borra lo que no cumpla la condición. */
  keep(rule: (entry: SavedResponse) => boolean): Promise<void>;
}

const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const CACHEABLE = [
  /^\/tickets\/$/,
  /^\/tickets\/(?!activity\/|totals\/|availability\/)[^/]+\/$/,
  /^\/tickets\/[^/]+\/history\/$/,
  /^\/calendar\/$/,
];

export function isCacheable(url: string): boolean {
  const path = url.split('?')[0] ?? '';
  return CACHEABLE.some((rule) => rule.test(path));
}

/** El orden de los parámetros no cambia la consulta. */
function normalize(url: string): string {
  const [path = '', search = ''] = url.split('?');
  const params = new URLSearchParams(search);
  params.sort();
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

export const responseKey = (owner: string, url: string) => `${owner}|${normalize(url)}`;

/** Una página de tickets trae cada ticket completo: con ella se puede abrir cualquiera de la lista. */
function ticketsInside(url: string, body: unknown): { id: string }[] {
  if (url.split('?')[0] !== '/tickets/') return [];
  const rows = (body as { data?: unknown } | null)?.data;
  return Array.isArray(rows) ? rows.filter((row) => typeof row?.id === 'string') : [];
}

export class ResponseCache {
  private cleanedFor: string | null = null;

  constructor(
    private readonly store: ResponseStore,
    private readonly now: () => number = Date.now,
  ) {}

  async save(owner: string, url: string, body: unknown): Promise<void> {
    if (this.cleanedFor !== owner) {
      this.cleanedFor = owner;
      const oldest = new Date(this.now() - MAX_AGE_MS).toISOString();
      await this.store.keep((entry) => entry.owner === owner && entry.savedAt >= oldest);
    }
    const savedAt = new Date(this.now()).toISOString();
    const entry = (to: string, value: unknown): SavedResponse => ({
      key: responseKey(owner, to),
      owner,
      body: value,
      savedAt,
    });
    await this.store.putAll([
      entry(url, body),
      ...ticketsInside(url, body).map((ticket) => entry(`/tickets/${ticket.id}/`, ticket)),
    ]);
  }

  read(owner: string, url: string): Promise<SavedResponse | undefined> {
    return this.store.get(responseKey(owner, url));
  }

  async clear(): Promise<void> {
    this.cleanedFor = null;
    await this.store.keep(() => false);
  }
}

// ---------------------------------------------
//                Almacenamiento
// ---------------------------------------------

const DB_NAME = 'aeronaves-lecturas';
const STORE = 'responses';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'key' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function createIdbResponses(): ResponseStore {
  let db: Promise<IDBDatabase> | null = null;
  const run = async <T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => T): Promise<T> => {
    const tx = (await (db ??= openDb())).transaction(STORE, mode);
    const out = work(tx.objectStore(STORE));
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    return out;
  };
  return {
    get: async (key) =>
      (await run('readonly', (s) => s.get(key) as IDBRequest<SavedResponse | undefined>)).result,
    putAll: async (entries) => {
      await run('readwrite', (s) => entries.forEach((entry) => s.put(entry)));
    },
    keep: async (rule) => {
      await run('readwrite', (s) => {
        const cursor = s.openCursor();
        cursor.onsuccess = () => {
          const at = cursor.result;
          if (!at) return;
          if (!rule(at.value as SavedResponse)) at.delete();
          at.continue();
        };
      });
    },
  };
}

export function createMemoryResponses(): ResponseStore {
  const entries = new Map<string, SavedResponse>();
  return {
    get: async (key) => entries.get(key),
    putAll: async (list) => list.forEach((entry) => entries.set(entry.key, entry)),
    keep: async (rule) => {
      for (const [key, entry] of entries) if (!rule(entry)) entries.delete(key);
    },
  };
}

export const responseCache = new ResponseCache(
  typeof indexedDB === 'undefined' ? createMemoryResponses() : createIdbResponses(),
);
