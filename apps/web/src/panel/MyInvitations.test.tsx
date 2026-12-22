import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/team', async () => ({
  ...(await vi.importActual<typeof import('../lib/team-view')>('../lib/team-view')),
  getMyInvitations: vi.fn(),
  acceptInvitation: vi.fn(),
}));

import * as api from '../lib/team';
import { TeamError, type MyInvitation } from '../lib/team-view';
import { MyInvitations } from './MyInvitations';

const mocked = vi.mocked(api);
const invite: MyInvitation = {
  invitation_id: 'v1',
  restaurant_id: 'r1',
  restaurant_name: 'Cozinha Fictícia',
  member_role: 'gerente',
  expires_at: '2026-12-29T15:00:00Z',
};

beforeEach(() => {
  vi.clearAllMocks();
  mocked.getMyInvitations.mockResolvedValue([invite]);
  mocked.acceptInvitation.mockResolvedValue(undefined);
});

describe('Aceite do convite de equipe (M8A-03)', () => {
  it('mostra o convite com restaurante, papel e validade; aceitar chama o servidor e avisa quem usa', async () => {
    const onAccepted = vi.fn();
    render(<MyInvitations onAccepted={onAccepted} />);
    expect(await screen.findByText('Cozinha Fictícia')).toBeInTheDocument();
    expect(screen.getByText('gerente')).toBeInTheDocument();
    mocked.getMyInvitations.mockResolvedValue([]);
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Aceitar convite de Cozinha Fictícia' }));
    expect(mocked.acceptInvitation).toHaveBeenCalledWith('v1');
    expect(onAccepted).toHaveBeenCalledWith(invite);
    expect(
      await screen.findByText(/Convite aceito: você agora é gerente em Cozinha Fictícia/),
    ).toBeInTheDocument();
  });

  it('"Agora não" só esconde nesta sessão (não chama o servidor)', async () => {
    render(<MyInvitations onAccepted={vi.fn()} emptyText="Sem acesso." />);
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Agora não: convite de Cozinha Fictícia' }));
    expect(screen.queryByText('Cozinha Fictícia')).not.toBeInTheDocument();
    expect(screen.getByText('Sem acesso.')).toBeInTheDocument();
    expect(mocked.acceptInvitation).not.toHaveBeenCalled();
  });

  it('erro no aceite (ex.: conta já usada no app) aparece como alerta, sem dar acesso', async () => {
    mocked.acceptInvitation.mockRejectedValue(new TeamError('account_in_use'));
    const onAccepted = vi.fn();
    render(<MyInvitations onAccepted={onAccepted} />);
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Aceitar convite de Cozinha Fictícia' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/e-mail dedicado/);
    expect(onAccepted).not.toHaveBeenCalled();
  });

  it('sem convites e sem texto vazio: não mostra nada', async () => {
    mocked.getMyInvitations.mockResolvedValue([]);
    const { container } = render(<MyInvitations onAccepted={vi.fn()} />);
    await vi.waitFor(() => expect(mocked.getMyInvitations).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('P2-1: dentro do painel (sem texto vazio), erro do aceite aparece mesmo com a lista recarregada vazia', async () => {
    mocked.acceptInvitation.mockRejectedValue(new TeamError('invitation_unavailable'));
    render(<MyInvitations onAccepted={vi.fn()} />);
    const button = await screen.findByRole('button', {
      name: 'Aceitar convite de Cozinha Fictícia',
    });
    mocked.getMyInvitations.mockResolvedValue([]); // revogado/vencido: some da lista
    await userEvent.setup().click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent(/não está mais disponível/);
    await vi.waitFor(() => expect(mocked.getMyInvitations).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('alert')).toHaveTextContent(/não está mais disponível/);
  });

  it('P3-3: "Agora não" no último convite leva o foco ao aviso (não ao body)', async () => {
    render(<MyInvitations onAccepted={vi.fn()} />);
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Agora não: convite de Cozinha Fictícia' }));
    const status = screen.getByText(/Convite escondido nesta sessão/);
    expect(status.parentElement).toHaveFocus();
    expect(document.activeElement).not.toBe(document.body);
  });

  it('"Agora não" com outros convites leva o foco ao título da seção', async () => {
    mocked.getMyInvitations.mockResolvedValue([
      invite,
      { ...invite, invitation_id: 'v2', restaurant_name: 'Outro Fictício' },
    ]);
    render(<MyInvitations onAccepted={vi.fn()} />);
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: 'Agora não: convite de Cozinha Fictícia' }));
    expect(screen.getByRole('heading', { name: 'Você tem um convite de equipe' })).toHaveFocus();
  });
});
