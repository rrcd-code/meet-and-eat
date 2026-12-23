// Capa do restaurante (M10-C): RPCs auditadas do M10-A e bucket privado, com supabase mockado.
// Sem fotos reais: arquivos sintéticos de bytes zerados (regra 9).
import { beforeEach, describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
const upload = vi.fn();
const remove = vi.fn();
const createSignedUrl = vi.fn();
const from = vi.fn((_bucket: string) => ({ upload, remove, createSignedUrl }));
vi.mock('./supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpc(...args),
    storage: { from: (bucket: string) => from(bucket) },
  },
}));
const reencodePhoto = vi.fn();
vi.mock('./photo', () => ({ reencodePhoto: (f: File) => reencodePhoto(f) }));

import {
  COVER_BUCKET,
  COVER_GENERIC_ERROR,
  COVER_URL_REFRESH_MS,
  COVER_URL_TTL_S,
  CoverError,
  canEditCover,
  coverErrorMessage,
  coverPath,
  hideCover,
  removeCover,
  signedCoverUrl,
  unhideCover,
  uploadCover,
  validateCoverFile,
} from './cover';

const R = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa0001';
const UUID = 'BBBBBBBB-BBBB-4BBB-8BBB-BBBBBBBB0002';
const OLD = `${R}/cccccccc-cccc-4ccc-8ccc-cccccccc0003.jpg`;
const fakeFile = (type: string, size: number) =>
  new File([new Uint8Array(size)], 'capa-sintetica', { type });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(crypto, 'randomUUID').mockReturnValue(
    UUID as `${string}-${string}-${string}-${string}-${string}`,
  );
  reencodePhoto.mockImplementation(async () => ({
    blob: new Blob([new Uint8Array(2048)], { type: 'image/webp' }),
    type: 'image/webp',
  }));
  upload.mockResolvedValue({ data: {}, error: null });
  remove.mockImplementation(async (paths: string[]) => ({
    data: paths.map((name) => ({ name })),
    error: null,
  }));
  rpc.mockResolvedValue({ data: null, error: null });
});

describe('regras puras', () => {
  it('confere tipo e tamanho iguais aos limites do bucket (JPEG/PNG/WebP, 1 KB a 5 MB)', () => {
    expect(validateCoverFile({ type: 'image/gif', size: 5000 })).toMatch(/JPEG, PNG ou WebP/);
    expect(validateCoverFile({ type: 'image/svg+xml', size: 5000 })).toMatch(/JPEG, PNG ou WebP/);
    expect(validateCoverFile({ type: 'image/png', size: 1023 })).toMatch(/mínimo de 1 KB/);
    expect(validateCoverFile({ type: 'image/webp', size: 5 * 1024 * 1024 + 1 })).toMatch(/5 MB/);
    expect(validateCoverFile({ type: 'image/jpeg', size: 5 * 1024 * 1024 })).toBeNull();
  });

  it('caminho <restaurante>/<uuid>.<ext> em minúsculas, como o check do banco', () => {
    expect(coverPath(R, UUID, 'image/jpeg')).toBe(`${R}/${UUID.toLowerCase()}.jpg`);
    expect(coverPath(R, UUID, 'image/webp')).toMatch(/\.webp$/);
    expect(() => coverPath(R, UUID, 'image/gif')).toThrow();
  });

  it('só dono, gerente e admin editam; funcionário vê', () => {
    expect(canEditCover('dono')).toBe(true);
    expect(canEditCover('gerente')).toBe(true);
    expect(canEditCover('admin')).toBe(true);
    expect(canEditCover('funcionario')).toBe(false);
    expect(canEditCover(null)).toBe(false);
  });

  it('mensagens neutras: código conhecido traduzido, texto cru do servidor nunca aparece', () => {
    expect(coverErrorMessage(new CoverError('cover_hidden'))).toMatch(/ocultada pela moderação/);
    expect(coverErrorMessage({ message: 'duplicate key value violates constraint x' })).toBe(
      COVER_GENERIC_ERROR,
    );
    expect(coverErrorMessage(new Error('Failed to fetch'))).toBe(COVER_GENERIC_ERROR);
  });
});

describe('uploadCover', () => {
  it('reencoda, envia ao bucket privado, grava pela RPC e apaga a capa anterior', async () => {
    rpc.mockResolvedValue({ data: OLD, error: null });
    await expect(uploadCover(R, fakeFile('image/png', 4096))).resolves.toBe(true);
    const path = `${R}/${UUID.toLowerCase()}.webp`;
    expect(from).toHaveBeenCalledWith(COVER_BUCKET);
    expect(upload).toHaveBeenCalledWith(path, expect.any(Blob), {
      contentType: 'image/webp',
      upsert: false,
      cacheControl: '60',
    });
    expect(rpc).toHaveBeenCalledWith('restaurant_set_cover', { p_restaurant_id: R, p_path: path });
    expect(remove).toHaveBeenCalledWith([OLD]);
  });

  it('arquivo inválido não chega ao Storage', async () => {
    await expect(uploadCover(R, fakeFile('image/gif', 4096))).rejects.toMatchObject({
      code: 'invalid_photo',
    });
    expect(reencodePhoto).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
  });

  it('falha no envio: erro neutro e nenhuma RPC', async () => {
    upload.mockResolvedValue({
      data: null,
      error: { message: 'new row violates row-level security' },
    });
    await expect(uploadCover(R, fakeFile('image/jpeg', 4096))).rejects.toMatchObject({
      code: 'photo_upload_failed',
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it('RPC recusa (capa oculta): apaga o arquivo recém-enviado e repassa o código', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'cover_hidden' } });
    await expect(uploadCover(R, fakeFile('image/jpeg', 4096))).rejects.toMatchObject({
      code: 'cover_hidden',
    });
    expect(remove).toHaveBeenCalledWith([`${R}/${UUID.toLowerCase()}.webp`]);
  });

  it('sem capa anterior: nada a apagar', async () => {
    await expect(uploadCover(R, fakeFile('image/jpeg', 4096))).resolves.toBe(true);
    expect(remove).not.toHaveBeenCalled();
  });
});

describe('remover, ocultar, liberar e URL assinada', () => {
  it('remover chama restaurant_set_cover com p_path null e apaga o arquivo devolvido', async () => {
    rpc.mockResolvedValue({ data: OLD, error: null });
    await expect(removeCover(R)).resolves.toBe(true);
    expect(rpc).toHaveBeenCalledWith('restaurant_set_cover', { p_restaurant_id: R, p_path: null });
    expect(remove).toHaveBeenCalledWith([OLD]);
  });

  it('remover devolve false se o arquivo não pôde ser apagado', async () => {
    rpc.mockResolvedValue({ data: OLD, error: null });
    remove.mockResolvedValue({ data: [], error: null });
    await expect(removeCover(R)).resolves.toBe(false);
  });

  it('admin oculta com motivo e apaga o arquivo retirado', async () => {
    rpc.mockResolvedValue({ data: OLD, error: null });
    await expect(hideCover(R, '  Imagem com pessoas  ')).resolves.toBe(true);
    expect(rpc).toHaveBeenCalledWith('admin_moderate_restaurant_cover', {
      p_restaurant_id: R,
      p_hidden: true,
      p_reason: 'Imagem com pessoas',
    });
    expect(remove).toHaveBeenCalledWith([OLD]);
  });

  it('admin libera nova capa', async () => {
    await unhideCover(R);
    expect(rpc).toHaveBeenCalledWith('admin_moderate_restaurant_cover', {
      p_restaurant_id: R,
      p_hidden: false,
      p_reason: null,
    });
  });

  it('URL assinada curta (≤ 60 s, M10A-03), renovada antes de vencer, e erro neutro', async () => {
    expect(COVER_URL_TTL_S).toBeLessThanOrEqual(60);
    expect(COVER_URL_REFRESH_MS).toBeLessThan(COVER_URL_TTL_S * 1000);
    expect(COVER_URL_REFRESH_MS).toBeGreaterThan(0);
    createSignedUrl.mockResolvedValueOnce({
      data: { signedUrl: 'https://example.test/s' },
      error: null,
    });
    await expect(signedCoverUrl(OLD)).resolves.toBe('https://example.test/s');
    expect(createSignedUrl).toHaveBeenCalledWith(OLD, COVER_URL_TTL_S);
    createSignedUrl.mockResolvedValueOnce({ data: null, error: { message: 'Object not found' } });
    await expect(signedCoverUrl(OLD)).rejects.toMatchObject({ code: 'cover_url_failed' });
  });
});
