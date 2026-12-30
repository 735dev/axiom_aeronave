// Service worker mínimo: da el arranque sin señal. La cola de envíos pendientes
// no vive acá sino en la aplicación (IndexedDB), porque necesita la sesión.
//
// No cachea respuestas de la API: las lecturas guardadas también son de la
// aplicación, que sabe de quién son y avisa de cuándo son.
//
// VERSION y FILES los escribe el build (vite.config.ts) con todos los archivos
// publicados: así una pantalla que nunca se abrió también funciona sin señal.
// Cada publicación cambia este archivo, y con eso el teléfono baja la nueva.
const VERSION = 'dev';
const FILES = [];

const SHELL = `shell-${VERSION}`;
/** Con señal débil no se espera más que esto para abrir con lo guardado. */
const NAVIGATION_TIMEOUT_MS = 4000;

self.addEventListener('install', (event) => {
  // `reload`: el índice no puede salir de la caché HTTP, porque apuntaría a archivos viejos.
  const requests = ['/index.html', ...FILES].map((url) =>
    url.startsWith('/assets/') ? url : new Request(url, { cache: 'reload' }),
  );
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(requests)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  // Se conserva la versión anterior: una pestaña abierta todavía puede pedir sus archivos.
  event.waitUntil(
    caches
      .keys()
      .then((keys) => keys.filter((k) => k.startsWith('shell-') && k !== SHELL).slice(0, -1))
      .then((old) => Promise.all(old.map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/**
 * Los archivos son iguales para todos. Sin `ignoreVary`, un `Vary: Origin` del
 * servidor hace que no se encuentre un archivo que sí está guardado.
 */
const MATCH = { ignoreVary: true };

const savedIndex = () => caches.open(SHELL).then((c) => c.match('/index.html', MATCH));

/** La red manda; sin ella, o si tarda demasiado, abre lo guardado. */
async function openApp(request) {
  const network = fetch(request);
  const late = new Promise((resolve) => setTimeout(resolve, NAVIGATION_TIMEOUT_MS));
  const first = await Promise.race([network, late]).catch(() => undefined);
  if (first) return first;
  return (await savedIndex()) || network;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith(openApp(request));
    return;
  }

  event.respondWith(
    caches
      .open(SHELL)
      .then((c) => c.match(request, MATCH))
      .then((hit) => hit || caches.match(request, MATCH))
      .then((hit) => hit || fetch(request)),
  );
});
