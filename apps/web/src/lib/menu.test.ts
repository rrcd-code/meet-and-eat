import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  rpc: vi.fn(),
  upload: vi.fn(),
  remove: vi.fn(),
  getPublicUrl: vi.fn(),
  select: vi.fn(),
  reencode: vi.fn(),
}));

vi.mock('./supabase', () => ({
  supabase: {
    rpc: h.rpc,
    from: () => ({ select: h.select }),
    storage: { from: () => ({ upload: h.upload, remove: h.remove, getPublicUrl: h.getPublicUrl }) },
  },
}));
vi.mock('./photo', () => ({ reencodePhoto: h.reencode }));

import * as menu from './menu';

const RID = 'b9100000-0000-4000-8000-000000000001';
const IID = 'b9300000-0000-4000-8000-000000000001';
const ok = (data: unknown = null) => ({ data, error: null });
const err = (message: string) => ({ data: null, error: { message } });

beforeEach(() => {
  vi.clearAllMocks();
  h.remove.mockImplementation(async (paths: string[]) => ({
    data: paths.map((name) => ({ name })),
    error: null,
  }));
  h.upload.mockResolvedValue({ data: {}, error: null });
  h.reencode.mockResolvedValue({
    blob: new Blob(['x'.repeat(2048)], { type: 'image/webp' }),
    type: 'image/webp',
  });
});

describe('lib/menu (chamadas do cardápio)', () => {
  it('saveItem converte o preço para centavos e manda os parâmetros da RPC', async () => {
    h.rpc.mockResolvedValue(ok('novo-id'));
    const id = await menu.saveItem(RID, null, {
      name: '  Cartola  ',
      description: ' doce ',
      price: '1.234,56',
      categoryId: 'c1',
      tags: ['vegano'],
      isAvailable: false,
    });
    expect(id).toBe('novo-id');
    expect(h.rpc).toHaveBeenCalledWith('menu_save_item', {
      p_restaurant_id: RID,
      p_item_id: null,
      p_category_id: 'c1',
      p_name: 'Cartola',
      p_description: 'doce',
      p_price_cents: 123456,
      p_tags: ['vegano'],
      p_is_available: false,
      p_position: null,
    });
  });

  it('saveItem com preço inválido não chama o servidor', async () => {
    await expect(
      menu.saveItem(RID, null, {
        name: 'x',
        description: '',
        price: 'dez',
        categoryId: 'c1',
        tags: [],
        isAvailable: true,
      }),
    ).rejects.toMatchObject({ code: 'invalid_price' });
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('erro do servidor vira MenuError com o código', async () => {
    h.rpc.mockResolvedValue(err('category_not_empty'));
    await expect(menu.deleteCategory('c1')).rejects.toMatchObject({ code: 'category_not_empty' });
    h.rpc.mockResolvedValue(err('not_allowed'));
    await expect(menu.setAvailability(IID, true)).rejects.toMatchObject({ code: 'not_allowed' });
    expect(h.rpc).toHaveBeenLastCalledWith('menu_set_item_availability', {
      p_item_id: IID,
      p_available: true,
    });
  });

  it('deleteItem apaga o arquivo devolvido; false se o Storage não apagou', async () => {
    h.rpc.mockResolvedValue(ok('r/i/velha.jpg'));
    expect(await menu.deleteItem(IID)).toBe(true);
    expect(h.remove).toHaveBeenCalledWith(['r/i/velha.jpg']);
    // política que bloqueia não gera erro: o Storage devolve lista vazia
    h.remove.mockResolvedValue({ data: [], error: null });
    expect(await menu.deleteItem(IID)).toBe(false);
    h.rpc.mockResolvedValue(ok(null));
    h.remove.mockClear();
    expect(await menu.deleteItem(IID)).toBe(true);
    expect(h.remove).not.toHaveBeenCalled();
  });

  it('uploadItemPhoto: reencoda, envia no caminho do servidor, grava no item e apaga a antiga', async () => {
    h.rpc.mockResolvedValue(ok('antiga.jpg'));
    const file = new File([new Uint8Array(4096)], 'f.webp', { type: 'image/webp' });
    expect(await menu.uploadItemPhoto(RID, IID, file)).toBe(true);
    expect(h.reencode).toHaveBeenCalledWith(file);
    const [path, blob, opts] = h.upload.mock.calls[0]!;
    expect(path).toMatch(new RegExp(`^${RID}/${IID}/[0-9a-f-]{36}\\.webp$`));
    expect(blob).not.toBe(file); // envia o reencodado (sem EXIF), nunca o original
    expect(opts).toMatchObject({ contentType: 'image/webp', upsert: false });
    expect(h.rpc).toHaveBeenCalledWith('menu_set_item_photo', {
      p_item_id: IID,
      p_photo_path: path,
    });
    expect(h.remove).toHaveBeenCalledWith(['antiga.jpg']);
  });

  it('uploadItemPhoto: se gravar no item falhar, apaga o arquivo recém-enviado e repassa o erro', async () => {
    h.rpc.mockResolvedValue(err('item_hidden'));
    const file = new File([new Uint8Array(4096)], 'f.webp', { type: 'image/webp' });
    await expect(menu.uploadItemPhoto(RID, IID, file)).rejects.toMatchObject({
      code: 'item_hidden',
    });
    const path = h.upload.mock.calls[0]![0];
    expect(h.remove).toHaveBeenCalledWith([path]);
  });

  it('uploadItemPhoto: falha no Storage não grava no item', async () => {
    h.upload.mockResolvedValue({ data: null, error: { message: 'Payload too large' } });
    const file = new File([new Uint8Array(4096)], 'f.webp', { type: 'image/webp' });
    await expect(menu.uploadItemPhoto(RID, IID, file)).rejects.toMatchObject({
      code: 'photo_upload_failed',
    });
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it('removeItemPhoto grava null e apaga o arquivo antigo', async () => {
    h.rpc.mockResolvedValue(ok('antiga.png'));
    expect(await menu.removeItemPhoto(IID)).toBe(true);
    expect(h.rpc).toHaveBeenCalledWith('menu_set_item_photo', {
      p_item_id: IID,
      p_photo_path: null,
    });
    h.remove.mockResolvedValue({ data: null, error: { message: 'x' } });
    expect(await menu.removeItemPhoto(IID)).toBe(false);
  });

  it('getMenuTags lê só etiquetas ativas, na ordem', async () => {
    const order = vi
      .fn()
      .mockResolvedValue({ data: [{ key: 'vegano', label: 'Vegano' }], error: null });
    const eq = vi.fn(() => ({ order }));
    h.select.mockReturnValue({ eq });
    expect(await menu.getMenuTags()).toEqual([{ key: 'vegano', label: 'Vegano' }]);
    expect(h.select).toHaveBeenCalledWith('key, label');
    expect(eq).toHaveBeenCalledWith('active', true);
    expect(order).toHaveBeenCalledWith('position');
  });
});
