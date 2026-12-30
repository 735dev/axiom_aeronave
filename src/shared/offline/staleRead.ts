/**
 * Fecha del dato guardado más viejo que hay a la vista, o `null` si todo vino
 * del servidor. La barra de "sin conexión" la muestra.
 */
let oldest: string | null = null;
const listeners = new Set<() => void>();

function set(next: string | null) {
  if (next === oldest) return;
  oldest = next;
  listeners.forEach((l) => l());
}

export const staleSince = () => oldest;

export function markStale(savedAt: string) {
  if (!oldest || savedAt < oldest) set(savedAt);
}

export const clearStale = () => set(null);

export function onStaleChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
