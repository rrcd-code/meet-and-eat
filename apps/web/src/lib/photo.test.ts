import { describe, expect, it, vi } from 'vitest';
import { MenuError } from './menu-view';
import {
  fitWithin,
  orientationTransform,
  readWebpOrientation,
  reencodePhoto,
  type ReencodeDeps,
} from './photo';

function file(type: string, size: number) {
  return new File([new Uint8Array(size)], 'foto', { type });
}

function deps(
  outs: ({ type: string; size: number } | null)[],
  opts: { decodeFails?: boolean; bytes?: ArrayBuffer; width?: number; height?: number } = {},
) {
  const close = vi.fn();
  let call = 0;
  const d: ReencodeDeps = {
    decode: vi.fn(async () => {
      if (opts.decodeFails) throw new Error('bad');
      return { width: opts.width ?? 4000, height: opts.height ?? 3000, close };
    }),
    encode: vi.fn(async () => {
      const out = outs[Math.min(call++, outs.length - 1)];
      return out ? new Blob([new Uint8Array(out.size)], { type: out.type }) : null;
    }),
    readBytes: vi.fn(async () => opts.bytes ?? new ArrayBuffer(0)),
  };
  return { d, close };
}

/** WebP sintético: RIFF/WEBP com um chunk EXIF (TIFF little ou big endian) com Orientation. */
function webpWithOrientation(
  orientation: number,
  opts: { bigEndian?: boolean; exifPrefix?: boolean } = {},
) {
  const le = !opts.bigEndian;
  const tiff = new DataView(new ArrayBuffer(26));
  tiff.setUint16(0, le ? 0x4949 : 0x4d4d);
  tiff.setUint16(2, 42, le);
  tiff.setUint32(4, 8, le);
  tiff.setUint16(8, 1, le); // 1 entrada
  tiff.setUint16(10, 0x0112, le);
  tiff.setUint16(12, 3, le); // SHORT
  tiff.setUint32(14, 1, le);
  tiff.setUint16(18, orientation, le);
  const prefix = opts.exifPrefix ? [0x45, 0x78, 0x69, 0x66, 0, 0] : [];
  const exif = new Uint8Array([...prefix, ...new Uint8Array(tiff.buffer)]);
  const vp8 = new Uint8Array(10); // chunk qualquer antes do EXIF
  const chunks = [
    ...ascii('VP8 '),
    ...u32(vp8.length),
    ...vp8,
    ...ascii('EXIF'),
    ...u32(exif.length),
    ...exif,
    ...(exif.length % 2 ? [0] : []),
  ];
  return new Uint8Array([...ascii('RIFF'), ...u32(chunks.length + 4), ...ascii('WEBP'), ...chunks])
    .buffer;
}
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u32 = (n: number) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255];

describe('reencode da foto (sem EXIF)', () => {
  it('sempre passa pelo canvas: o arquivo enviado é o reencodado, não o original', async () => {
    const original = file('image/jpeg', 50_000);
    const { d, close } = deps([{ type: 'image/jpeg', size: 20_000 }]);
    const { blob, type } = await reencodePhoto(original, d);
    expect(blob).not.toBe(original);
    expect(blob.size).toBe(20_000);
    expect(type).toBe('image/jpeg');
    // JPEG: o navegador aplica a orientação; reduz para no máximo 1600 px mantendo a proporção
    expect(d.decode).toHaveBeenCalledWith(original, true);
    expect(d.encode).toHaveBeenCalledWith(expect.anything(), 1600, 1200, 'image/jpeg', 0.85, 1);
    expect(d.readBytes).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });
  it('checa tipo e tamanho antes de abrir o arquivo', async () => {
    const { d } = deps([{ type: 'image/jpeg', size: 20_000 }]);
    await expect(reencodePhoto(file('image/gif', 5000), d)).rejects.toThrow(/JPEG, PNG ou WebP/);
    await expect(reencodePhoto(file('image/png', 10), d)).rejects.toThrow(/1 KB/);
    await expect(reencodePhoto(file('image/png', 5 * 1024 * 1024 + 1), d)).rejects.toThrow(/5 MB/);
    expect(d.decode).not.toHaveBeenCalled();
  });
  it('imagem que não abre vira erro legível', async () => {
    const { d } = deps([null], { decodeFails: true });
    await expect(reencodePhoto(file('image/jpeg', 5000), d)).rejects.toBeInstanceOf(MenuError);
  });
  it('resultado pequeno demais ou de tipo não aceito é recusado', async () => {
    await expect(
      reencodePhoto(file('image/jpeg', 5000), deps([{ type: 'image/jpeg', size: 100 }]).d),
    ).rejects.toThrow(/1 KB/);
    await expect(
      reencodePhoto(file('image/webp', 5000), deps([{ type: 'image/bmp', size: 5000 }]).d),
    ).rejects.toThrow(/enviar a foto/);
    await expect(reencodePhoto(file('image/webp', 5000), deps([null]).d)).rejects.toThrow(
      /ler esta imagem/,
    );
  });
  it('navegador sem WebP devolve PNG: usa o tipo devolvido', async () => {
    const { type } = await reencodePhoto(
      file('image/webp', 5000),
      deps([{ type: 'image/png', size: 4000 }]).d,
    );
    expect(type).toBe('image/png');
  });
  it('acima de 5 MB depois do reencode: reduz e comprime de novo (PNG vira WebP)', async () => {
    const big = { type: 'image/png', size: 6 * 1024 * 1024 };
    const { d } = deps([big, { type: 'image/webp', size: 900_000 }]);
    const { blob, type } = await reencodePhoto(file('image/png', 2_000_000), d);
    expect(type).toBe('image/webp');
    expect(blob.size).toBe(900_000);
    expect(d.encode).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      1600,
      1200,
      'image/png',
      0.85,
      1,
    );
    expect(d.encode).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      1280,
      960,
      'image/webp',
      0.75,
      1,
    );
  });
  it('se nenhuma tentativa couber em 5 MB, recusa com mensagem clara (nada é enviado)', async () => {
    const { d } = deps([{ type: 'image/jpeg', size: 6 * 1024 * 1024 }]);
    await expect(reencodePhoto(file('image/jpeg', 4_000_000), d)).rejects.toThrow(/passou de 5 MB/);
    expect(d.encode).toHaveBeenCalledTimes(4);
  });
  it('WebP: lê a orientação do EXIF, decodifica sem girar e gira no canvas (troca largura/altura)', async () => {
    const { d } = deps([{ type: 'image/webp', size: 50_000 }], { bytes: webpWithOrientation(6) });
    const original = file('image/webp', 5000);
    await reencodePhoto(original, d);
    expect(d.decode).toHaveBeenCalledWith(original, false);
    // 4000×3000 deitada (Orientation=6) → 1200×1600 em pé
    expect(d.encode).toHaveBeenCalledWith(expect.anything(), 1200, 1600, 'image/webp', 0.85, 6);
  });
  it('fitWithin não aumenta imagem pequena', () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(1000, 3200)).toEqual({ width: 500, height: 1600 });
  });
});

describe('orientação EXIF do WebP', () => {
  it.each([1, 3, 6, 8])('lê Orientation=%i (little endian)', (o) => {
    expect(readWebpOrientation(webpWithOrientation(o))).toBe(o);
  });
  it('lê big endian e com prefixo "Exif\\0\\0"', () => {
    expect(readWebpOrientation(webpWithOrientation(8, { bigEndian: true }))).toBe(8);
    expect(readWebpOrientation(webpWithOrientation(6, { exifPrefix: true }))).toBe(6);
  });
  it('arquivo sem EXIF, truncado ou que não é WebP: 1', () => {
    expect(readWebpOrientation(new ArrayBuffer(0))).toBe(1);
    expect(readWebpOrientation(webpWithOrientation(6).slice(0, 30))).toBe(1);
    expect(readWebpOrientation(new Uint8Array(ascii('GIF89a......')).buffer)).toBe(1);
    expect(readWebpOrientation(webpWithOrientation(42))).toBe(1);
  });
  it('transformações do canvas giram 90° nas orientações 5–8', () => {
    // ponto (x, y) → (a·x + c·y + e, b·x + d·y + f); orientação 6, imagem 4×3: canto (0,0) vai para (3,0)
    const [a, b, c, d, e, f] = orientationTransform(6, 4, 3);
    const apply = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f];
    expect(apply(0, 0)).toEqual([3, 0]);
    expect(apply(4, 3)).toEqual([0, 4]);
    expect(orientationTransform(1, 4, 3)).toEqual([1, 0, 0, 1, 0, 0]);
  });
});
