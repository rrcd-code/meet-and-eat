import { describe, expect, it, vi } from 'vitest';
import { MenuError } from './menu-view';
import { fitWithin, reencodePhoto, type ReencodeDeps } from './photo';

function file(type: string, size: number) {
  return new File([new Uint8Array(size)], 'foto', { type });
}

function deps(out: { type: string; size: number } | null, decodeFails = false) {
  const close = vi.fn();
  const d: ReencodeDeps = {
    decode: vi.fn(async () => {
      if (decodeFails) throw new Error('bad');
      return { width: 4000, height: 3000, close };
    }),
    encode: vi.fn(async () =>
      out ? new Blob([new Uint8Array(out.size)], { type: out.type }) : null,
    ),
  };
  return { d, close };
}

describe('reencode da foto (sem EXIF)', () => {
  it('sempre passa pelo canvas: o arquivo enviado é o reencodado, não o original', async () => {
    const original = file('image/jpeg', 50_000);
    const { d, close } = deps({ type: 'image/jpeg', size: 20_000 });
    const { blob, type } = await reencodePhoto(original, d);
    expect(blob).not.toBe(original);
    expect(blob.size).toBe(20_000);
    expect(type).toBe('image/jpeg');
    // reduz para no máximo 1600 px no maior lado, mantendo a proporção
    expect(d.encode).toHaveBeenCalledWith(expect.anything(), 1600, 1200, 'image/jpeg');
    expect(close).toHaveBeenCalled();
  });
  it('checa tipo e tamanho antes de abrir o arquivo', async () => {
    const { d } = deps({ type: 'image/jpeg', size: 20_000 });
    await expect(reencodePhoto(file('image/gif', 5000), d)).rejects.toThrow(/JPEG, PNG ou WebP/);
    await expect(reencodePhoto(file('image/png', 10), d)).rejects.toThrow(/1 KB/);
    await expect(reencodePhoto(file('image/png', 5 * 1024 * 1024 + 1), d)).rejects.toThrow(/5 MB/);
    expect(d.decode).not.toHaveBeenCalled();
  });
  it('imagem que não abre vira erro legível', async () => {
    const { d } = deps(null, true);
    await expect(reencodePhoto(file('image/jpeg', 5000), d)).rejects.toBeInstanceOf(MenuError);
  });
  it('resultado fora dos limites ou de tipo não aceito é recusado', async () => {
    await expect(
      reencodePhoto(file('image/jpeg', 5000), deps({ type: 'image/jpeg', size: 100 }).d),
    ).rejects.toThrow(/1 KB/);
    await expect(
      reencodePhoto(file('image/webp', 5000), deps({ type: 'image/bmp', size: 5000 }).d),
    ).rejects.toThrow(/enviar a foto/);
    await expect(reencodePhoto(file('image/webp', 5000), deps(null).d)).rejects.toThrow(
      /ler esta imagem/,
    );
  });
  it('navegador sem WebP devolve PNG: usa o tipo devolvido', async () => {
    const { type } = await reencodePhoto(
      file('image/webp', 5000),
      deps({ type: 'image/png', size: 4000 }).d,
    );
    expect(type).toBe('image/png');
  });
  it('fitWithin não aumenta imagem pequena', () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(1000, 3200)).toEqual({ width: 500, height: 1600 });
  });
});
