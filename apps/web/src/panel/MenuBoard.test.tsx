import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MenuRow } from '../lib/menu-view';

vi.mock('../lib/menu', async () => ({
  ...(await vi.importActual<typeof import('../lib/menu-view')>('../lib/menu-view')),
  getMenu: vi.fn(),
  getMenuTags: vi.fn(),
  saveCategory: vi.fn(),
  deleteCategory: vi.fn(),
  saveItem: vi.fn(),
  deleteItem: vi.fn(),
  setAvailability: vi.fn(),
  uploadItemPhoto: vi.fn(),
  removeItemPhoto: vi.fn(),
  photoUrl: (path: string) => `https://example.test/${path}`,
}));

import * as api from '../lib/menu';
import { MenuError } from '../lib/menu-view';
import { MenuBoard } from './MenuBoard';

const mocked = vi.mocked(api);

const base: Omit<MenuRow, 'item_id'> = {
  category_id: 'c1',
  category_name: 'Pratos',
  category_position: 0,
  item_name: 'Moqueca fictícia',
  description: 'Prato de teste',
  price_cents: 8990,
  tags: ['sem_gluten'],
  photo_path: null,
  item_position: 0,
  is_available: true,
  hidden_by_admin: false,
  hidden_reason: null,
  updated_at: '2026-12-20T12:00:00Z',
};
const rows: MenuRow[] = [
  { ...base, item_id: 'i1' },
  {
    ...base,
    item_id: 'i2',
    item_name: 'Item oculto',
    tags: [],
    hidden_by_admin: true,
    hidden_reason: 'Foto imprópria',
    photo_path: null,
  },
  {
    ...base,
    category_id: 'c2',
    category_name: 'Bebidas',
    category_position: 1,
    item_id: null,
    item_name: null,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  mocked.getMenu.mockResolvedValue(rows);
  mocked.getMenuTags.mockResolvedValue([
    { key: 'vegano', label: 'Vegano' },
    { key: 'sem_gluten', label: 'Sem glúten' },
  ]);
  mocked.saveItem.mockResolvedValue('novo');
  mocked.saveCategory.mockResolvedValue('c3');
  mocked.setAvailability.mockResolvedValue(undefined);
  mocked.uploadItemPhoto.mockResolvedValue(true);
});

async function renderBoard(role: 'dono' | 'gerente' | 'funcionario' | 'admin') {
  render(<MenuBoard restaurantId="r1" role={role} />);
  await screen.findByRole('heading', { name: 'Pratos' });
  return userEvent.setup();
}

describe('Cardápio no painel (US-38..41)', () => {
  it('lista por categoria com preço em R$, etiquetas e estado de moderação (somente leitura)', async () => {
    await renderBoard('dono');
    expect(screen.getAllByText('R$ 89,90')).toHaveLength(2);
    expect(screen.getByText('Sem glúten')).toBeInTheDocument();
    expect(screen.getByText('Ocultado pela moderação.')).toBeInTheDocument();
    expect(screen.getByText(/Motivo: Foto imprópria/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Bebidas' })).toBeInTheDocument();
    expect(screen.getByText('Nenhum item nesta categoria.')).toBeInTheDocument();
    // não existe controle para reexibir item oculto, nem foto para item oculto
    expect(screen.queryByRole('button', { name: /reexibir/i })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Enviar foto de Item oculto' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Enviar foto de Moqueca fictícia' }),
    ).toBeInTheDocument();
  });

  it.each(['dono', 'gerente', 'admin'] as const)('%s vê os controles de edição', async (role) => {
    await renderBoard(role);
    expect(screen.getByRole('button', { name: 'Nova categoria' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Novo item em Pratos' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar Moqueca fictícia' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Excluir Moqueca fictícia' })).toBeInTheDocument();
  });

  it('funcionário só liga/desliga a disponibilidade (e não mexe em item oculto)', async () => {
    const user = await renderBoard('funcionario');
    expect(screen.queryByRole('button', { name: 'Nova categoria' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Editar|Excluir|foto|Novo item|Renomear/ }),
    ).not.toBeInTheDocument();
    const moqueca = screen.getByRole('checkbox', { name: 'Disponível: Moqueca fictícia' });
    expect(moqueca).toBeEnabled();
    // item oculto pela moderação
    expect(screen.getByRole('checkbox', { name: 'Disponível: Item oculto' })).toBeDisabled();
    await user.click(moqueca);
    expect(mocked.setAvailability).toHaveBeenCalledWith('i1', false);
    expect(await screen.findByText('Moqueca fictícia: esgotado.')).toBeInTheDocument();
  });

  it('erro do servidor na disponibilidade aparece como alerta e recarrega a lista', async () => {
    mocked.setAvailability.mockRejectedValue(new MenuError('not_allowed'));
    const user = await renderBoard('funcionario');
    await user.click(screen.getByRole('checkbox', { name: 'Disponível: Moqueca fictícia' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/não permite esta ação/);
    await waitFor(() => expect(mocked.getMenu).toHaveBeenCalledTimes(2));
  });

  it('formulário do item valida antes de enviar (nome, preço) e marca os campos com aria-invalid', async () => {
    const user = await renderBoard('gerente');
    await user.click(screen.getByRole('button', { name: 'Novo item em Pratos' }));
    const dialog = screen.getByRole('dialog', { name: 'Novo item' });
    const name = within(dialog).getByLabelText('Nome');
    expect(name).toHaveFocus();
    await user.type(within(dialog).getByLabelText('Preço (R$)'), '0,001');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    expect(mocked.saveItem).not.toHaveBeenCalled();
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(within(dialog).getByText('Informe o nome do item.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Preço (R$)')).toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveFocus();
  });

  it('cria item com preço em centavos, categoria e etiquetas', async () => {
    const user = await renderBoard('dono');
    const opener = screen.getByRole('button', { name: 'Novo item em Pratos' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Novo item' });
    await user.type(within(dialog).getByLabelText('Nome'), '  Cartola fictícia ');
    await user.type(within(dialog).getByLabelText('Preço (R$)'), '15,5');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Vegano' }));
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    expect(mocked.saveItem).toHaveBeenCalledWith('r1', null, {
      name: '  Cartola fictícia ',
      description: '',
      price: '15,5',
      categoryId: 'c1',
      tags: ['vegano'],
      isAvailable: true,
    });
    expect(await screen.findByText('Cartola fictícia criado.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('erro do servidor no item fica dentro do diálogo, que segue aberto', async () => {
    mocked.saveCategory.mockRejectedValue(new MenuError('category_exists'));
    const user = await renderBoard('dono');
    await user.click(screen.getByRole('button', { name: 'Nova categoria' }));
    const dialog = screen.getByRole('dialog', { name: 'Nova categoria' });
    await user.type(within(dialog).getByLabelText('Nome da categoria'), 'Pratos');
    await user.click(within(dialog).getByRole('button', { name: 'Salvar' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Já existe uma categoria com esse nome.',
    );
  });

  it('Esc fecha o diálogo e devolve o foco a quem abriu', async () => {
    const user = await renderBoard('dono');
    const opener = screen.getByRole('button', { name: 'Editar Moqueca fictícia' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Editar Moqueca fictícia' });
    expect(within(dialog).getByLabelText('Preço (R$)')).toHaveValue('89,90');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it('foto: recusa tipo inválido antes do envio; envia a válida', async () => {
    const user = userEvent.setup({ applyAccept: false });
    render(<MenuBoard restaurantId="r1" role="dono" />);
    await screen.findByRole('heading', { name: 'Pratos' });
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.click(screen.getByRole('button', { name: 'Enviar foto de Moqueca fictícia' }));
    await user.upload(input, new File([new Uint8Array(4096)], 'a.gif', { type: 'image/gif' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Use uma foto JPEG, PNG ou WebP.');
    expect(mocked.uploadItemPhoto).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Enviar foto de Moqueca fictícia' }));
    const good = new File([new Uint8Array(4096)], 'a.jpg', { type: 'image/jpeg' });
    await user.upload(input, good);
    await waitFor(() => expect(mocked.uploadItemPhoto).toHaveBeenCalledWith('r1', 'i1', good));
    expect(await screen.findByText('Foto de Moqueca fictícia salva.')).toBeInTheDocument();
  });
});
