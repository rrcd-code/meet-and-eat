import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminRestaurant } from '../lib/admin-view';

vi.mock('../lib/admin', async () => (await import('./test-mocks')).adminLibMock());

import * as api from '../lib/admin';
import { AdminError } from '../lib/admin-view';
import { RestaurantsTab } from './RestaurantsTab';

const mocked = vi.mocked(api);

const mar: AdminRestaurant = {
  restaurant_id: 'r-mar',
  name: 'Cozinha Mar',
  neighborhood: 'Boa Viagem',
  address: 'Rua Exemplo, 10',
  cuisines: ['frutos_do_mar'],
  price_range: 3,
  dietary_options: [],
  lat: null,
  lng: null,
  status: 'active',
  operators_count: 1,
  hours: [{ weekday: 1, opens: '11:30', closes: '15:00' }],
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

beforeEach(() => {
  vi.clearAllMocks();
  mocked.listRestaurants.mockResolvedValue([
    mar,
    { ...mar, restaurant_id: 'r-off', name: 'Café Off', status: 'inactive', hours: [] },
  ]);
  mocked.loadCatalogs.mockResolvedValue({
    cuisines: [
      { key: 'frutos_do_mar', label: 'Frutos do mar' },
      { key: 'japonesa', label: 'Japonesa' },
    ],
    dietary: [{ key: 'vegano', label: 'Vegano' }],
  });
  mocked.upsertRestaurant.mockResolvedValue('novo-id');
  mocked.setRestaurantStatus.mockResolvedValue(undefined);
  mocked.setRestaurantHours.mockResolvedValue(undefined);
});

async function renderTab() {
  const user = userEvent.setup();
  render(<RestaurantsTab />);
  await screen.findByRole('table');
  return user;
}

describe('Restaurantes (US-30)', () => {
  it('lista com status, operadores e resumo dos horários', async () => {
    await renderTab();
    const rows = screen.getAllByRole('row');
    expect(within(rows[1]!).getByText('Ativo')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('1 dia com horário')).toBeInTheDocument();
    expect(within(rows[2]!).getByText('Inativo')).toBeInTheDocument();
    expect(within(rows[2]!).getByText('Sem horários')).toBeInTheDocument();
  });

  it('cria restaurante: valida antes de enviar e manda os dados certos', async () => {
    const user = await renderTab();
    await user.click(screen.getByRole('button', { name: 'Novo restaurante' }));
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(screen.getByText('Informe o nome (até 80 caracteres).')).toBeInTheDocument();
    expect(mocked.upsertRestaurant).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('Nome'), 'Sushi Novo');
    await user.type(screen.getByLabelText('Bairro'), 'Casa Forte');
    await user.type(screen.getByLabelText('Endereço'), 'Av. Teste, 5');
    await user.click(await screen.findByRole('checkbox', { name: 'Japonesa' }));
    await user.type(screen.getByLabelText('Latitude'), '-8.03');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(screen.getByText(/latitude e longitude juntas/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Longitude'), '-34.9');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(mocked.upsertRestaurant).toHaveBeenCalledWith(null, {
        name: 'Sushi Novo',
        neighborhood: 'Casa Forte',
        address: 'Av. Teste, 5',
        cuisines: ['japonesa'],
        price_range: 2,
        dietary_options: [],
        lat: -8.03,
        lng: -34.9,
      }),
    );
    expect(await screen.findByText('Sushi Novo criado.')).toBeInTheDocument();
  });

  it('edição envia o id e mostra erro do servidor em português', async () => {
    mocked.upsertRestaurant.mockRejectedValue(new AdminError('invalid_restaurant'));
    const user = await renderTab();
    await user.click(screen.getByRole('button', { name: 'Editar Cozinha Mar' }));
    expect(screen.getByLabelText('Nome')).toHaveValue('Cozinha Mar');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(mocked.upsertRestaurant).toHaveBeenCalledWith(
        'r-mar',
        expect.objectContaining({ price_range: 3 }),
      ),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(/Dados do restaurante inválidos/);
  });

  it('desativar pede confirmação e avisa que planos abertos são cancelados', async () => {
    const user = await renderTab();
    const button = screen.getByRole('button', { name: 'Desativar Cozinha Mar' });
    await user.click(button);
    const dialog = screen.getByRole('dialog', { name: 'Desativar Cozinha Mar' });
    expect(dialog).toHaveTextContent(/serão cancelados/);
    await user.click(within(dialog).getByRole('button', { name: 'Voltar' }));
    expect(mocked.setRestaurantStatus).not.toHaveBeenCalled();
    expect(button).toHaveFocus();
    await user.click(button);
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Desativar' }));
    await waitFor(() => expect(mocked.setRestaurantStatus).toHaveBeenCalledWith('r-mar', false));
  });

  it('ativar restaurante inativo', async () => {
    const user = await renderTab();
    await user.click(screen.getByRole('button', { name: 'Ativar Café Off' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ativar' }));
    await waitFor(() => expect(mocked.setRestaurantStatus).toHaveBeenCalledWith('r-off', true));
  });

  it('horários: recusa sobreposição sem chamar o servidor e salva faixas válidas', async () => {
    const user = await renderTab();
    await user.click(screen.getByRole('button', { name: 'Horários de Cozinha Mar' }));
    await user.click(screen.getByRole('button', { name: 'Adicionar faixa em Segunda' }));
    // nova faixa 11:00–15:00 sobrepõe 11:30–15:00
    await user.click(screen.getByRole('button', { name: 'Salvar horários' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Faixas se sobrepõem neste dia.');
    expect(mocked.setRestaurantHours).not.toHaveBeenCalled();

    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Segunda, faixa 2: abre' }),
      '18:00',
    );
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Segunda, faixa 2: fecha' }),
      '23:00',
    );
    await user.click(screen.getByRole('button', { name: 'Salvar horários' }));
    await waitFor(() =>
      expect(mocked.setRestaurantHours).toHaveBeenCalledWith('r-mar', [
        { weekday: 1, opens: '11:30', closes: '15:00' },
        { weekday: 1, opens: '18:00', closes: '23:00' },
      ]),
    );
  });

  it('horários: abertura depois do fechamento é recusada', async () => {
    const user = await renderTab();
    await user.click(screen.getByRole('button', { name: 'Horários de Café Off' }));
    expect(screen.getAllByText('Fechado')).toHaveLength(7);
    await user.click(screen.getByRole('button', { name: 'Adicionar faixa em Domingo' }));
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Domingo, faixa 1: abre' }),
      '16:00',
    );
    await user.click(screen.getByRole('button', { name: 'Salvar horários' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/abertura precisa ser antes/);
    expect(mocked.setRestaurantHours).not.toHaveBeenCalled();
  });
});
