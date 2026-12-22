import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/team', async () => ({
  ...(await vi.importActual<typeof import('../lib/team-view')>('../lib/team-view')),
  listMembers: vi.fn(),
  listInvitations: vi.fn(),
  inviteMember: vi.fn(),
  revokeInvitation: vi.fn(),
  removeMember: vi.fn(),
}));

import * as api from '../lib/team';
import { TeamError } from '../lib/team-view';
import { TeamBoard } from './TeamBoard';

const mocked = vi.mocked(api);
const FUTURE = '2026-12-29T12:00:00Z';

beforeEach(() => {
  vi.clearAllMocks();
  mocked.listMembers.mockResolvedValue([
    {
      user_id: 'me',
      email: 'dono@example.test',
      display_name: 'Dona Teste',
      member_role: 'dono',
      linked_at: FUTURE,
    },
    {
      user_id: 'g1',
      email: 'gerente@example.test',
      display_name: 'Gerente Teste',
      member_role: 'gerente',
      linked_at: FUTURE,
    },
    {
      user_id: 'd2',
      email: 'dono2@example.test',
      display_name: 'Outro Dono',
      member_role: 'dono',
      linked_at: FUTURE,
    },
  ]);
  mocked.listInvitations.mockResolvedValue([
    {
      invitation_id: 'v1',
      email: 'novo@example.test',
      member_role: 'funcionario',
      status: 'pending',
      invited_at: FUTURE,
      expires_at: FUTURE,
    },
    {
      invitation_id: 'v2',
      email: 'velho@example.test',
      member_role: 'gerente',
      status: 'expired',
      invited_at: FUTURE,
      expires_at: FUTURE,
    },
  ]);
  mocked.inviteMember.mockResolvedValue(undefined);
  mocked.revokeInvitation.mockResolvedValue(undefined);
  mocked.removeMember.mockResolvedValue(undefined);
});

describe('Equipe do restaurante (M8A-03/04)', () => {
  it('dono vê membros com papel e convites com status e validade', async () => {
    render(<TeamBoard restaurantId="r1" role="dono" currentUserId="me" />);
    const members = (await screen.findAllByRole('table'))[0]!;
    expect(within(members).getByText('Gerente Teste')).toBeInTheDocument();
    expect(within(members).getAllByText('Dono')).toHaveLength(2);
    expect(within(members).getByText('Gerente')).toBeInTheDocument();
    // não remove outro dono; remove gerente; "Sair" na própria linha
    expect(screen.queryByRole('button', { name: /Remover Outro Dono/ })).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Remover Gerente Teste da equipe' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sair do restaurante' })).toBeInTheDocument();
    const invites = (await screen.findAllByRole('table'))[1]!;
    expect(within(invites).getByText('Pendente')).toBeInTheDocument();
    expect(within(invites).getByText('Expirado')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Revogar convite de novo@example.test' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Revogar convite de velho@example.test' }),
    ).not.toBeInTheDocument();
  });

  it('convite: mostra sempre a mensagem neutra (não revela se o e-mail tem conta)', async () => {
    render(<TeamBoard restaurantId="r1" role="dono" currentUserId="me" />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('E-mail'), ' Nova@Example.test ');
    await user.selectOptions(screen.getByLabelText('Papel'), 'gerente');
    await user.click(screen.getByRole('button', { name: 'Convidar' }));
    expect(mocked.inviteMember).toHaveBeenCalledWith(
      'r1',
      expect.stringMatching(/^\s*Nova@Example\.test\s*$/),
      'gerente',
    );
    expect(await screen.findByText('Convite enviado se o e-mail for válido.')).toBeInTheDocument();
    expect(screen.queryByText(/conta existente|vinculad|já tem conta/i)).not.toBeInTheDocument();
    expect(mocked.listInvitations).toHaveBeenCalledTimes(2);
  });

  it('convite: e-mail inválido não chama o servidor e marca o campo', async () => {
    render(<TeamBoard restaurantId="r1" role="dono" currentUserId="me" />);
    const user = userEvent.setup();
    const email = await screen.findByLabelText('E-mail');
    await user.type(email, 'sem-arroba');
    await user.click(screen.getByRole('button', { name: 'Convidar' }));
    expect(mocked.inviteMember).not.toHaveBeenCalled();
    expect(email).toHaveAttribute('aria-invalid', 'true');
    expect(email).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent('Informe um e-mail válido.');
  });

  it('convite: limite de tentativas vira mensagem clara', async () => {
    mocked.inviteMember.mockRejectedValue(new TeamError('rate_limited'));
    render(<TeamBoard restaurantId="r1" role="dono" currentUserId="me" />);
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText('E-mail'), 'a@example.test');
    await user.click(screen.getByRole('button', { name: 'Convidar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Muitos convites/);
  });

  it('gerente: vê e revoga convites, sem formulário de convite nem lista de membros', async () => {
    render(<TeamBoard restaurantId="r1" role="gerente" currentUserId="g1" />);
    const user = userEvent.setup();
    await screen.findByRole('table');
    expect(screen.queryByRole('button', { name: 'Convidar' })).not.toBeInTheDocument();
    expect(mocked.listMembers).not.toHaveBeenCalled();
    const opener = screen.getByRole('button', { name: 'Revogar convite de novo@example.test' });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Revogar convite' });
    await user.click(within(dialog).getByRole('button', { name: 'Revogar' }));
    expect(mocked.revokeInvitation).toHaveBeenCalledWith('v1');
    expect(await screen.findByText('Convite de novo@example.test revogado.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Equipe' })).toHaveFocus();
  });

  it('admin: só leitura da equipe (o dono é convidado na aba Acessos)', async () => {
    render(<TeamBoard restaurantId="r1" role="admin" currentUserId={null} />);
    await screen.findAllByRole('table');
    expect(screen.queryByRole('button', { name: 'Convidar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remover|Sair/ })).not.toBeInTheDocument();
    expect(screen.getByText(/O dono é convidado na aba “Acessos”/)).toBeInTheDocument();
  });

  it('último dono: a saída é recusada e o diálogo explica o motivo', async () => {
    mocked.removeMember.mockRejectedValue(new TeamError('last_owner'));
    const onLeft = vi.fn();
    render(<TeamBoard restaurantId="r1" role="dono" currentUserId="me" onLeft={onLeft} />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Sair do restaurante' }));
    const dialog = screen.getByRole('dialog', { name: 'Sair do restaurante' });
    await user.click(within(dialog).getByRole('button', { name: 'Sair' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/último dono ativo/);
    expect(onLeft).not.toHaveBeenCalled();
  });

  it('último dono na lista: sem "Sair", com explicação (GK PR #32/#36); o servidor também recusa', async () => {
    mocked.listMembers.mockResolvedValue([
      {
        user_id: 'me',
        email: 'dono@example.test',
        display_name: 'Dona Teste',
        member_role: 'dono',
        linked_at: FUTURE,
      },
      {
        user_id: 'g1',
        email: 'gerente@example.test',
        display_name: 'Gerente Teste',
        member_role: 'gerente',
        linked_at: FUTURE,
      },
    ]);
    render(<TeamBoard restaurantId="r1" role="dono" currentUserId="me" />);
    expect(await screen.findByText(/Único dono: para sair/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sair do restaurante' })).toBeNull();
    // remover o gerente continua possível
    expect(screen.getByRole('button', { name: 'Remover Gerente Teste da equipe' })).toBeEnabled();
  });

  it('com outro dono na lista, "Sair" aparece (a regra de dono ativo fica no servidor)', async () => {
    render(<TeamBoard restaurantId="r1" role="dono" currentUserId="me" />);
    expect(await screen.findByRole('button', { name: 'Sair do restaurante' })).toBeInTheDocument();
    expect(screen.queryByText(/Único dono/)).toBeNull();
  });
});
