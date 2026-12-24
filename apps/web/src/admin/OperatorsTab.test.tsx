import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminRestaurant, OperatorRow } from '../lib/admin-view';

vi.mock('../lib/admin', async () => (await import('./test-mocks')).adminLibMock());

import * as api from '../lib/admin';
import { AdminError } from '../lib/admin-view';
import { OperatorsTab } from './OperatorsTab';

const mocked = vi.mocked(api);

const op: OperatorRow = {
  user_id: 'u-op',
  email: 'operador@exemplo.test',
  display_name: 'Operador Exemplo',
  restaurant_id: 'r-mar',
  restaurant_name: 'Cozinha Mar',
  linked_at: '2026-12-01T10:00:00Z',
  member_role: 'dono',
};

const restaurant = {
  restaurant_id: 'r-mar',
  name: 'Cozinha Mar',
  status: 'active',
} as AdminRestaurant;

beforeEach(() => {
  vi.clearAllMocks();
  mocked.listOperators.mockResolvedValue([op]);
  mocked.listRestaurants.mockResolvedValue([restaurant]);
  mocked.inviteOperator.mockResolvedValue('invited');
  mocked.unlinkOperator.mockResolvedValue(undefined);
});

async function renderTab() {
  const user = userEvent.setup();
  render(<OperatorsTab />);
  await screen.findByRole('table');
  await screen.findByRole('option', { name: 'Cozinha Mar' });
  return user;
}

async function invite(user: ReturnType<typeof userEvent.setup>, email: string) {
  await user.type(screen.getByLabelText('E-mail'), email);
  await user.selectOptions(screen.getByLabelText('Restaurante'), 'r-mar');
  await user.click(screen.getByRole('button', { name: 'Convidar' }));
}

describe('Acessos dos restaurantes (US-31)', () => {
  it('lista os operadores', async () => {
    await renderTab();
    const row = within(screen.getAllByRole('row')[1]!);
    expect(row.getByText('Operador Exemplo')).toBeInTheDocument();
    expect(row.getByText('operador@exemplo.test')).toBeInTheDocument();
    expect(row.getByText('Cozinha Mar')).toBeInTheDocument();
    expect(mocked.listOperators).toHaveBeenCalled();
  });

  it('valida o e-mail antes de chamar a função e liga o erro ao campo', async () => {
    const user = await renderTab();
    await invite(user, 'sem-arroba');
    expect(screen.getByRole('alert')).toHaveTextContent('Informe um e-mail válido.');
    expect(mocked.inviteOperator).not.toHaveBeenCalled();
    const field = screen.getByLabelText('E-mail');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription('Informe um e-mail válido.');
  });

  it('sem restaurante: erro ligado ao seletor', async () => {
    const user = await renderTab();
    await user.type(screen.getByLabelText('E-mail'), 'ok@exemplo.com');
    await user.click(screen.getByRole('button', { name: 'Convidar' }));
    const select = screen.getByLabelText('Restaurante');
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect(select).toHaveAccessibleDescription('Escolha o restaurante.');
    expect(screen.getByLabelText('E-mail')).not.toHaveAttribute('aria-invalid');
    expect(mocked.inviteOperator).not.toHaveBeenCalled();
  });

  it('convite de conta nova mostra "convite enviado"', async () => {
    const user = await renderTab();
    await invite(user, 'Novo@Exemplo.com');
    await waitFor(() =>
      expect(mocked.inviteOperator).toHaveBeenCalledWith('Novo@Exemplo.com', 'r-mar'),
    );
    expect(await screen.findByText(/Convite enviado para novo@exemplo.com/)).toBeInTheDocument();
    expect(mocked.listOperators).toHaveBeenCalledTimes(2);
  });

  it('conta existente: "vinculada"', async () => {
    mocked.inviteOperator.mockResolvedValue('linked');
    const user = await renderTab();
    await invite(user, 'ja@exemplo.com');
    expect(
      await screen.findByText('Conta existente vinculada como dono de Cozinha Mar.'),
    ).toBeInTheDocument();
  });

  it.each([
    ['account_in_use', /usuário comum/],
    ['account_not_eligible', /não pode receber acesso ao painel/],
    ['user_not_found', /Nenhuma conta/],
    ['not_allowed', /não tem permissão/],
    ['invite_failed', /Não foi possível enviar o convite/],
  ])('mapeia o erro %s', async (code, text) => {
    mocked.inviteOperator.mockRejectedValue(new AdminError(code));
    const user = await renderTab();
    await invite(user, 'x@exemplo.com');
    expect(await screen.findByRole('alert')).toHaveTextContent(text);
  });

  it('desvincular pede confirmação e chama a RPC com usuário e restaurante', async () => {
    const user = await renderTab();
    await user.click(
      screen.getByRole('button', { name: 'Desvincular operador@exemplo.test de Cozinha Mar' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Desvincular acesso' });
    expect(dialog).toHaveTextContent(/perde o acesso/);
    await user.click(within(dialog).getByRole('button', { name: 'Desvincular' }));
    await waitFor(() => expect(mocked.unlinkOperator).toHaveBeenCalledWith('u-op', 'r-mar'));
    expect(await screen.findByText('Acesso removido de Cozinha Mar.')).toBeInTheDocument();
  });
});
