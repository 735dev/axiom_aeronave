import { beforeAll, describe, expect, it, vi } from 'vitest';
import { dataUrlToBlob } from '@/shared/api/upload';
import { toAttachmentInput } from './prepareFile';

// Node no trae FileReader: el mismo contrato, sobre los bytes del archivo.
beforeAll(() => {
  vi.stubGlobal(
    'FileReader',
    class {
      result = '';
      onload?: () => void;
      readAsDataURL(file: Blob) {
        void file.arrayBuffer().then((data) => {
          this.result = `data:${file.type};base64,${Buffer.from(data).toString('base64')}`;
          this.onload?.();
        });
      }
    },
  );
});

const JPEG = [0xff, 0xd8, 0xff, 0xe1, 1, 2, 3, 250, 251];
const PNG = [0x89, 0x50, 0x4e, 0x47, 9, 8, 7];
const file = (bytes: number[], name: string, type: string) =>
  new File([new Uint8Array(bytes)], name, { type });
const stored = async (dataUrl: string) => [
  ...new Uint8Array(await dataUrlToBlob(dataUrl).arrayBuffer()),
];

describe('una foto se guarda en su estado original', () => {
  it('un JPG viaja con los mismos bytes y el mismo nombre', async () => {
    const out = await toAttachmentInput(file(JPEG, 'IMG_01.jpeg', 'image/jpeg'));
    expect(await stored(out.data_url)).toEqual(JPEG);
    expect([out.name, out.mime, out.size]).toEqual(['IMG_01.jpeg', 'image/jpeg', JPEG.length]);
  });

  it('un PNG sigue siendo PNG', async () => {
    const out = await toAttachmentInput(file(PNG, 'captura.png', 'image/png'));
    expect(await stored(out.data_url)).toEqual(PNG);
    expect([out.name, out.mime]).toEqual(['captura.png', 'image/png']);
  });

  it('el nombre y el tipo dicen lo que el archivo es, sin tocar sus bytes', async () => {
    const out = await toAttachmentInput(file(JPEG, 'foto.heic', 'image/heic'));
    expect([out.name, out.mime]).toEqual(['foto.jpg', 'image/jpeg']);
    expect(out.data_url).toMatch(/^data:image\/jpeg/);
    expect(await stored(out.data_url)).toEqual(JPEG);
  });

  it('un archivo vacío o de otro tipo se rechaza', async () => {
    await expect(toAttachmentInput(file([], 'a.jpg', 'image/jpeg'))).rejects.toThrow('emptyFile');
    await expect(toAttachmentInput(file([1], 'a.exe', 'application/x'))).rejects.toThrow('badType');
  });
});
