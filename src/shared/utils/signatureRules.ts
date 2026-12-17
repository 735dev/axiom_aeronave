/**
 * Reglas de la firma digital. Las comparten la pantalla (para avisar antes de
 * enviar) y el servidor simulado (que es quien de verdad las hace cumplir):
 * validar solo en el cliente no protege nada.
 */
export const SIGNATURE_MAX_BYTES = 300 * 1024;
export const SIGNATURE_MIME_TYPES = ['image/png', 'image/jpeg'] as const;

export type SignatureProblem = 'type' | 'size' | 'empty';

/** `null` si la imagen sirve; si no, el motivo. */
export function signatureProblem(mime: string, bytes: number): SignatureProblem | null {
  if (!(SIGNATURE_MIME_TYPES as readonly string[]).includes(mime)) return 'type';
  if (bytes <= 0) return 'empty';
  if (bytes > SIGNATURE_MAX_BYTES) return 'size';
  return null;
}

/** Bytes of a `data:` URL. Padding is not payload. */
export function dataUrlByteLength(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  const payload = comma < 0 ? '' : dataUrl.slice(comma + 1);
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((payload.length * 3) / 4) - padding);
}

/** Same rules as an uploaded file, applied to a PNG the pad just exported. */
export function drawnSignatureProblem(dataUrl: string): SignatureProblem | null {
  const match = /^data:([^;,]+);base64,/.exec(dataUrl);
  if (!match?.[1]) return 'type';
  return signatureProblem(match[1], dataUrlByteLength(dataUrl));
}

/**
 * True when the bitmap has a dark, opaque pixel. A blank white pad is not a
 * signature. Near-white (250–255) is the paper, so a faint guide stays out.
 */
export function hasInk(pixels: Uint8ClampedArray): boolean {
  for (let i = 0; i < pixels.length; i += 4) {
    const alpha = pixels[i + 3] ?? 0;
    if (alpha < 16) continue;
    const red = pixels[i] ?? 255;
    const green = pixels[i + 1] ?? 255;
    const blue = pixels[i + 2] ?? 255;
    if (red < 250 || green < 250 || blue < 250) return true;
  }
  return false;
}
