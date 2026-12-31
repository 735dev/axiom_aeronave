import { AttachmentInput } from '../api/ticketsApi';

/** Lado de la copia que se manda a leer. Lo que se guarda es siempre la foto original. */
const READING_SIDE = 1600;
/** Hasta este peso se manda a leer la misma foto: copiarla no ahorra señal. */
const READING_BYTES = 1024 * 1024;

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onerror = () => reject(new Error('decode'));
    image.onload = () => resolve(image);
    image.src = dataUrl;
  });
}

async function toJpeg(dataUrl: string, maxSide: number, quality: number): Promise<string> {
  const image = await loadImage(dataUrl);
  const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas');
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

/** Copia liviana para la lectura automática. No se guarda en ninguna parte. */
export async function readingCopy(file: AttachmentInput): Promise<AttachmentInput> {
  if (dataUrlBytes(file.data_url) <= READING_BYTES) return file;
  try {
    const dataUrl = await toJpeg(file.data_url, READING_SIDE, 0.85);
    return { ...file, name: withExtension(file.name, 'jpg'), mime: 'image/jpeg', data_url: dataUrl };
  } catch {
    return file;
  }
}

export function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('read'));
    reader.onload = () => resolve(String(reader.result));
    reader.readAsDataURL(file);
  });
}

/** Lo que Blackbox acepta. Se valida acá para avisar antes de gastar señal. */
export const ALLOWED_EXTENSIONS = ['pdf', 'doc', 'docx', 'png', 'jpg', 'jpeg'] as const;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
/** Tope por registro: una cola con decenas de fotos no sale con señal pobre. */
export const MAX_FILES_PER_RECORD = 10;

/** El archivo no cumple lo que acepta el archivo documental. */
export class AttachmentRejected extends Error {
  constructor(
    readonly messageKey: string,
    readonly vars?: Record<string, string | number>,
  ) {
    super(messageKey);
  }
}

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
}

/** Bytes reales de un `data:` URL en base64. */
export function dataUrlBytes(dataUrl: string): number {
  const payload = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((payload.length * 3) / 4) - padding);
}

/** El nombre dice lo que el archivo es: hay teléfonos que llaman `.heic` a un JPEG. */
function withExtension(name: string, extension: 'jpg' | 'png'): string {
  const current = extensionOf(name);
  if (current === extension || (extension === 'jpg' && current === 'jpeg')) return name;
  const dot = name.lastIndexOf('.');
  return `${dot > 0 ? name.slice(0, dot) : name || 'foto'}.${extension}`;
}

/** Qué imagen es según sus primeros bytes, no según su nombre. */
async function imageKind(file: File): Promise<'jpg' | 'png' | null> {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff) return 'jpg';
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) return 'png';
  return null;
}

/**
 * Deja un archivo listo para enviar. Una foto JPG o PNG viaja con sus mismos bytes: sin recorte,
 * sin filtro, sin reducir y con su color. Solo se convierte, a tamaño completo, un formato que
 * el archivo documental no recibe (WEBP, HEIC).
 */
export async function toAttachmentInput(file: File): Promise<AttachmentInput> {
  if (file.size === 0) throw new AttachmentRejected('attachments.emptyFile');
  const isImage = file.type.startsWith('image/');
  const kind = isImage ? await imageKind(file) : null;
  const name = isImage ? withExtension(file.name, kind ?? 'jpg') : file.name;
  if (!(ALLOWED_EXTENSIONS as readonly string[]).includes(extensionOf(name))) {
    throw new AttachmentRejected('attachments.badType');
  }
  if (file.size > MAX_FILE_BYTES) throw new AttachmentRejected('attachments.tooBig', { mb: 20 });
  const mime = !isImage ? file.type : kind === 'png' ? 'image/png' : 'image/jpeg';
  // El tipo se fija aquí: `readAsDataURL` copia el que trae el archivo, que puede no ser el real.
  let dataUrl = await readAsDataUrl(isImage && kind ? new File([file], name, { type: mime }) : file);
  if (isImage && !kind) dataUrl = await toJpeg(dataUrl, Number.POSITIVE_INFINITY, 0.95);
  const bytes = dataUrlBytes(dataUrl);
  if (bytes === 0) throw new AttachmentRejected('attachments.emptyFile');
  if (bytes > MAX_FILE_BYTES) throw new AttachmentRejected('attachments.tooBig', { mb: 20 });
  return { name, mime, size: file.size, data_url: dataUrl };
}
