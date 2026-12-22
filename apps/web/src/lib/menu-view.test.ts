import { describe, expect, it } from 'vitest';
import {
  MenuError,
  canDecideReservations,
  canEditMenu,
  canToggleAvailability,
  centsToInput,
  formatBRL,
  groupMenu,
  menuErrorMessage,
  parsePrice,
  photoPath,
  roleLabel,
  validateCategoryName,
  validateItem,
  validatePhotoFile,
  type ItemForm,
  type MenuItem,
  type MenuRow,
} from './menu-view';

const item: MenuItem = {
  id: 'i1',
  categoryId: 'c1',
  name: 'Prato fictício',
  description: '',
  priceCents: 1000,
  tags: [],
  photoPath: null,
  isAvailable: true,
  hiddenByAdmin: false,
  hiddenReason: null,
};

describe('papéis (C-6 / D19-03)', () => {
  it('rótulos em português, sem "operador"', () => {
    expect(['dono', 'gerente', 'funcionario', 'admin'].map(roleLabel)).toEqual([
      'Dono',
      'Gerente',
      'Funcionário',
      'Admin da plataforma',
    ]);
  });
  it('dono, gerente e admin editam o cardápio; funcionário não', () => {
    expect(canEditMenu('dono')).toBe(true);
    expect(canEditMenu('gerente')).toBe(true);
    expect(canEditMenu('admin')).toBe(true);
    expect(canEditMenu('funcionario')).toBe(false);
    expect(canEditMenu(null)).toBe(false);
  });
  it('todos mudam a disponibilidade; funcionário não mexe em item oculto', () => {
    for (const r of ['dono', 'gerente', 'admin', 'funcionario'] as const)
      expect(canToggleAvailability(r, item)).toBe(true);
    const hidden = { ...item, hiddenByAdmin: true };
    expect(canToggleAvailability('funcionario', hidden)).toBe(false);
    expect(canToggleAvailability('gerente', hidden)).toBe(true);
  });
  it('funcionário não decide pedidos de reserva', () => {
    expect(canDecideReservations('funcionario')).toBe(false);
    expect(canDecideReservations('gerente')).toBe(true);
    expect(canDecideReservations('dono')).toBe(true);
    expect(canDecideReservations('admin')).toBe(true);
  });
});

describe('preço em R$', () => {
  it('formata centavos', () => {
    expect(formatBRL(1250)).toBe('R$ 12,50');
    expect(formatBRL(999999)).toBe('R$ 9.999,99');
    expect(centsToInput(1250)).toBe('12,50');
    expect(centsToInput(1)).toBe('0,01');
  });
  it.each([
    ['12,50', 1250],
    ['12.50', 1250],
    ['12', 1200],
    ['12,5', 1250],
    ['R$ 1.234,56', 123456],
    ['0,01', 1],
    [' 9.999,99 ', 999999],
  ])('lê %s', (input, cents) => expect(parsePrice(input)).toBe(cents));
  it.each(['', 'abc', '12,345', '1,2,3', '-5', '12.5.0', '1.23,4,5'])('recusa %j', (input) =>
    expect(parsePrice(input)).toBeNull(),
  );
});

describe('validação do item (limites do servidor)', () => {
  const ok: ItemForm = {
    name: 'Moqueca fictícia',
    description: '',
    price: '89,90',
    categoryId: 'c1',
    tags: [],
    isAvailable: true,
  };
  it('formulário válido não tem erros', () => expect(validateItem(ok)).toEqual({}));
  it('nome obrigatório e até 80', () => {
    expect(validateItem({ ...ok, name: '   ' }).name).toBe('Informe o nome do item.');
    expect(validateItem({ ...ok, name: 'x'.repeat(81) }).name).toMatch(/80/);
    expect(validateItem({ ...ok, name: 'x'.repeat(80) }).name).toBeUndefined();
  });
  it('descrição até 300', () => {
    expect(validateItem({ ...ok, description: 'x'.repeat(301) }).description).toMatch(/300/);
  });
  it('preço obrigatório, formato e faixa', () => {
    expect(validateItem({ ...ok, price: '' }).price).toBe('Informe o preço.');
    expect(validateItem({ ...ok, price: 'dez' }).price).toMatch(/formato/);
    expect(validateItem({ ...ok, price: '0' }).price).toMatch(/entre/);
    expect(validateItem({ ...ok, price: '10000' }).price).toMatch(/entre/);
    expect(validateItem({ ...ok, price: '9.999,99' }).price).toBeUndefined();
  });
  it('categoria obrigatória', () => {
    expect(validateItem({ ...ok, categoryId: '' }).categoryId).toBe('Escolha a categoria.');
  });
  it('categoria: nome 1–40', () => {
    expect(validateCategoryName(' ')).toMatch(/Informe/);
    expect(validateCategoryName('x'.repeat(41))).toMatch(/40/);
    expect(validateCategoryName('Bebidas')).toBeNull();
  });
});

describe('foto (US-39)', () => {
  it('aceita JPEG/PNG/WebP de 1 KB a 5 MB', () => {
    expect(validatePhotoFile({ type: 'image/jpeg', size: 2048 })).toBeNull();
    expect(validatePhotoFile({ type: 'image/png', size: 1024 })).toBeNull();
    expect(validatePhotoFile({ type: 'image/webp', size: 5 * 1024 * 1024 })).toBeNull();
  });
  it('recusa tipo, pequeno e grande', () => {
    expect(validatePhotoFile({ type: 'image/gif', size: 2048 })).toMatch(/JPEG, PNG ou WebP/);
    expect(validatePhotoFile({ type: 'image/heic', size: 2048 })).toMatch(/JPEG, PNG ou WebP/);
    expect(validatePhotoFile({ type: 'image/jpeg', size: 1023 })).toMatch(/1 KB/);
    expect(validatePhotoFile({ type: 'image/jpeg', size: 5 * 1024 * 1024 + 1 })).toMatch(/5 MB/);
  });
  it('caminho no formato que o servidor exige', () => {
    expect(photoPath('r', 'i', 'ABCDEF00-0000-4000-8000-000000000001', 'image/webp')).toBe(
      'r/i/abcdef00-0000-4000-8000-000000000001.webp',
    );
    expect(photoPath('r', 'i', 'u', 'image/jpeg')).toBe('r/i/u.jpg');
    expect(() => photoPath('r', 'i', 'u', 'image/gif')).toThrow();
  });
});

describe('agrupamento e erros', () => {
  const row = (o: Partial<MenuRow>): MenuRow => ({
    category_id: 'c1',
    category_name: 'Pratos',
    category_position: 0,
    item_id: null,
    item_name: null,
    description: null,
    price_cents: null,
    tags: null,
    photo_path: null,
    item_position: null,
    is_available: null,
    hidden_by_admin: null,
    hidden_reason: null,
    updated_at: null,
    ...o,
  });
  it('agrupa na ordem do servidor e mantém categoria vazia', () => {
    const menu = groupMenu([
      row({
        item_id: 'i1',
        item_name: 'A',
        price_cents: 100,
        is_available: true,
        hidden_by_admin: false,
      }),
      row({
        item_id: 'i2',
        item_name: 'B',
        price_cents: 200,
        is_available: false,
        hidden_by_admin: true,
        hidden_reason: 'imprópria',
      }),
      row({ category_id: 'c2', category_name: 'Vazia', category_position: 1 }),
    ]);
    expect(menu.map((c) => [c.name, c.items.length])).toEqual([
      ['Pratos', 2],
      ['Vazia', 0],
    ]);
    expect(menu[0]!.items[1]).toMatchObject({
      isAvailable: false,
      hiddenByAdmin: true,
      hiddenReason: 'imprópria',
    });
  });
  it('códigos do servidor viram texto em português', () => {
    expect(new MenuError('category_not_empty').message).toMatch(/Mova ou exclua/);
    expect(menuErrorMessage({ message: 'not_allowed' })).toMatch(/papel/);
    expect(menuErrorMessage(new Error('x'))).toMatch(/Verifique a conexão/);
  });
});
