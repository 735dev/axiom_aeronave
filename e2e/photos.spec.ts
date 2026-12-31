import { expect, test } from '@playwright/test';
import { REAL, createWorld, login, type World } from './support/world';
import { deflateSync } from 'zlib';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** PNG RGB de 8 bits sin dependencias: lo justo para fabricar la foto de prueba. */
function encodePng(width: number, height: number, rgba: Uint8ClampedArray): Buffer {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    raw[row] = 0;
    for (let x = 0; x < width; x++) {
      const s = (y * width + x) * 4;
      raw[row + 1 + x * 3] = rgba[s]!;
      raw[row + 2 + x * 3] = rgba[s + 1]!;
      raw[row + 3 + x * 3] = rgba[s + 2]!;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Foto en color con un papel claro en medio: lo que antes se recortaba y pasaba a gris. */
const WIDTH = 900;
const HEIGHT = 1200;
const pixels = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
for (let y = 0; y < HEIGHT; y++) {
  for (let x = 0; x < WIDTH; x++) {
    const paper = x > 200 && x < 700 && y > 150 && y < 1000;
    pixels.set(paper ? [245, 240, 225, 255] : [180, 40, (x + y) % 256, 255], (y * WIDTH + x) * 4);
  }
}
const PHOTO = encodePng(WIDTH, HEIGHT, pixels);

let w: World;
test.beforeAll(async () => {
  w = await createWorld();
});

test('la foto de un gasto se guarda original: mismos bytes, sin recorte ni gris', async ({ page }) => {
  await login(page, 'super@transvalor.com');
  await page.goto(`/tickets/${w.openExpenseId}`);
  await expect(page.getByText(w.openExpenseCode).first()).toBeVisible();
  await page
    .getByRole('complementary')
    .getByTestId('attach-file-input')
    .setInputFiles({ name: 'recibo-color.png', mimeType: 'image/png', buffer: PHOTO });
  const thumb = page.locator('img[alt="recibo-color.png"]').first();
  await expect(thumb).toBeVisible();
  const src = (await thumb.getAttribute('src')) ?? '';
  if (REAL) {
    const saved = await page.request.get(src);
    expect(Buffer.compare(await saved.body(), PHOTO)).toBe(0);
  } else {
    expect(src).toBe(`data:image/png;base64,${PHOTO.toString('base64')}`);
  }
});

test('varias capturas seguidas sin volver al menú', async ({ page }) => {
  await login(page, 'super@transvalor.com');
  await page.goto(`/tickets/${w.openExpenseId}`);
  await expect(page.getByText(w.openExpenseCode).first()).toBeVisible();
  const camera = page.getByRole('complementary').getByTestId('attach-camera-input');
  await camera.setInputFiles({ name: 'uno.png', mimeType: 'image/png', buffer: PHOTO });
  const bar = page.getByTestId('capture-chain');
  await expect(bar).toBeVisible();
  await expect(bar).toContainText('1 fotos tomadas');
  await camera.setInputFiles({ name: 'dos.png', mimeType: 'image/png', buffer: PHOTO });
  await expect(bar).toContainText('2 fotos tomadas');
  await expect(bar.getByRole('button', { name: 'Otra foto' })).toBeEnabled();
  await bar.getByRole('button', { name: 'Listo' }).click();
  await expect(bar).toHaveCount(0);
});
