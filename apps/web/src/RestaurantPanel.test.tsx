import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RestaurantRequest } from './lib/reservation-view';

vi.mock('./lib/reservations', async () => ({
  ...(await vi.importActual<typeof import('./lib/reservation-view')>('./lib/reservation-view')),
  getOperatorRestaurants: vi.fn(),
  getRestaurantRequests: vi.fn(),
  decideReservation: vi.fn(),
  getRequestHistory: vi.fn(),
}));

vi.mock('./lib/team', async () => ({
  ...(await vi.importActual<typeof import('./lib/team-view')>('./lib/team-view')),
  getMyInvitations: vi.fn().mockResolvedValue([]),
  acceptInvitation: vi.fn(),
  listMembers: vi.fn().mockResolvedValue([]),
  listInvitations: vi.fn().mockResolvedValue([]),
  removeMember: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('./lib/surprises', async () => (await import('./panel/surprise-mocks')).surpriseLibMock());
vi.mock('./lib/cover', async () => ({
  ...(await vi.importActual<typeof import('./lib/cover-view')>('./lib/cover-view')),
  signedCoverUrl: vi.fn(async (p: string) => `https://example.test/${p}`),
}));
vi.mock('./lib/menu', async () => ({
  ...(await vi.importActual<typeof import('./lib/menu-view')>('./lib/menu-view')),
  getMenu: vi.fn().mockResolvedValue([]),
  getMenuTags: vi.fn().mockResolvedValue([]),
}));

import * as api from './lib/reservations';
import { removeMember } from './lib/team';
import * as surpriseApi from './lib/surprises';
import type { RestaurantSurprise } from './lib/surprise-view';
import { ReservationError } from './lib/reservation-view';
import { RestaurantPanel } from './RestaurantPanel';

const mocked = vi.mocked(api);
const HOUR = 3_600_000;

function request(overrides: Partial<RestaurantRequest> = {}): RestaurantRequest {
  return {
    request_id: 'q-futuro',
    contact_first_name: 'Ana',
    party_size: 2,
    starts_at: new Date(Date.now() + 48 * HOUR).toISOString(),
    status: 'pending',
    decline_reason: null,
    created_at: new Date(Date.now() - HOUR).toISOString(),
    decided_at: null,
    ...overrides,
  };
}

const future = request();
const past = request({
  request_id: 'q-passado',
  contact_first_name: 'Bruno',
  starts_at: new Date(Date.now() - 2 * HOUR).toISOString(),
});

beforeEach(() => {
  vi.clearAllMocks();
  mocked.getOperatorRestaurants.mockResolvedValue([
    { restaurant_id: 'r1', name: 'Cozinha Mar', member_role: 'dono' },
  ]);
  mocked.getRestaurantRequests.mockResolvedValue([future, past]);
  mocked.decideReservation.mockResolvedValue(undefined);
  mocked.getRequestHistory.mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
});

async function renderPanel() {
  render(<RestaurantPanel onSignOut={vi.fn()} />);
  await screen.findByRole('table');
  return userEvent.setup();
}

describe('Painel do restaurante', () => {
  it('mostra só os campos do contrato (US-23)', async () => {
    const leaky = {
      ...future,
      user_id: 'uuid-secreto',
      email: 'ana@segredo.com',
      phone: '+5581999990000',
      photo_path: 'fotos/ana.jpg',
      dietary: 'vegana',
    } as unknown as RestaurantRequest;
    mocked.getRestaurantRequests.mockResolvedValue([leaky]);
    const { container } = render(<RestaurantPanel onSignOut={vi.fn()} />);
    await screen.findByRole('table');
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Nome', 'Pessoas', 'Data e horário', 'Status', 'Ações']);
    const row = screen.getAllByRole('row')[1]!;
    expect(within(row).getByText('Ana')).toBeInTheDocument();
    expect(within(row).getByText('2')).toBeInTheDocument();
    expect(within(row).getByText('Pendente')).toBeInTheDocument();
    const html = container.innerHTML;
    for (const secret of [
      'uuid-secreto',
      'segredo.com',
      '99999',
      'ana.jpg',
      'vegana',
      'q-futuro',
    ]) {
      expect(html).not.toContain(secret);
    }
  });

  it('marca pendente vencido como "horário passou" e não oferece ações', async () => {
    await renderPanel();
    const [, futureRow, pastRow] = screen.getAllByRole('row');
    expect(within(pastRow!).getByText('horário passou')).toBeInTheDocument();
    expect(within(pastRow!).queryByRole('button', { name: /Confirmar/ })).toBeNull();
    expect(within(futureRow!).queryByText('horário passou')).toBeNull();
    expect(within(futureRow!).getByRole('button', { name: /Confirmar/ })).toBeInTheDocument();
  });

  it('confirma chamando decide_reservation(id, true) e recarrega', async () => {
    const user = await renderPanel();
    await user.click(screen.getByRole('button', { name: 'Confirmar pedido de Ana' }));
    expect(mocked.decideReservation).toHaveBeenCalledWith('q-futuro', true, undefined);
    expect(await screen.findByText('Pedido de Ana confirmado.')).toBeInTheDocument();
    await waitFor(() => expect(mocked.getRestaurantRequests).toHaveBeenCalledTimes(2));
  });

  it('ignora clique duplo em Confirmar', async () => {
    let resolve!: () => void;
    mocked.decideReservation.mockReturnValue(new Promise<void>((r) => (resolve = r)));
    await renderPanel();
    const button = screen.getByRole('button', { name: 'Confirmar pedido de Ana' });
    act(() => {
      button.click();
      button.click();
    });
    fireEvent.click(button);
    expect(mocked.decideReservation).toHaveBeenCalledTimes(1);
    await act(async () => resolve());
  });

  it('recusa com motivo pelo diálogo', async () => {
    const user = await renderPanel();
    await user.click(screen.getByRole('button', { name: 'Recusar pedido de Ana' }));
    const dialog = screen.getByRole('dialog', { name: 'Recusar pedido de Ana' });
    const reason = within(dialog).getByLabelText('Motivo (opcional)');
    expect(reason).toHaveFocus();
    await user.type(reason, 'Casa lotada');
    expect(within(dialog).getByText('11/200')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Recusar pedido' }));
    expect(mocked.decideReservation).toHaveBeenCalledWith('q-futuro', false, 'Casa lotada');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('Pedido de Ana recusado.')).toBeInTheDocument();
  });

  it('limita o motivo a 200 caracteres', async () => {
    const user = await renderPanel();
    await user.click(screen.getByRole('button', { name: 'Recusar pedido de Ana' }));
    const reason = screen.getByLabelText('Motivo (opcional)');
    expect(reason).toHaveAttribute('maxLength', '200');
    fireEvent.change(reason, { target: { value: 'x'.repeat(250) } });
    expect(reason).toHaveValue('x'.repeat(200));
    expect(screen.getByText('200/200')).toBeInTheDocument();
  });

  it('fecha o diálogo com Esc sem decidir', async () => {
    const user = await renderPanel();
    await user.click(screen.getByRole('button', { name: 'Recusar pedido de Ana' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(mocked.decideReservation).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Recusar pedido de Ana' })).toHaveFocus();
  });

  it('mantém o foco preso no diálogo de recusa (Tab e Shift+Tab)', async () => {
    const user = await renderPanel();
    const trigger = screen.getByRole('button', { name: 'Recusar pedido de Ana' });
    await user.click(trigger);
    const dialog = screen.getByRole('dialog');
    const reason = within(dialog).getByLabelText('Motivo (opcional)');
    const back = within(dialog).getByRole('button', { name: 'Voltar' });
    const submit = within(dialog).getByRole('button', { name: 'Recusar pedido' });
    expect(reason).toHaveFocus();
    await user.tab();
    expect(back).toHaveFocus();
    await user.tab();
    expect(submit).toHaveFocus();
    await user.tab();
    expect(reason).toHaveFocus();
    await user.tab({ shift: true });
    expect(submit).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('mostra o erro da recusa dentro do diálogo e o mantém aberto', async () => {
    mocked.decideReservation.mockRejectedValue(new ReservationError('reservation_unavailable'));
    const user = await renderPanel();
    await user.click(screen.getByRole('button', { name: 'Recusar pedido de Ana' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('Motivo (opcional)'), 'Sem mesa');
    await user.click(within(dialog).getByRole('button', { name: 'Recusar pedido' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      /não pode mais ser decidido/,
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Motivo (opcional)')).toHaveValue('Sem mesa');
    expect(screen.queryByText(/Pedido de Ana recusado/)).toBeNull();
  });

  it('recusa que falha não recarrega a lista; a que dá certo recarrega (GK11-2)', async () => {
    mocked.decideReservation.mockRejectedValueOnce(new ReservationError('reservation_unavailable'));
    const user = await renderPanel();
    expect(mocked.getRestaurantRequests).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Recusar pedido de Ana' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Recusar pedido' }));
    await within(dialog).findByRole('alert');
    expect(mocked.getRestaurantRequests).toHaveBeenCalledTimes(1);

    await user.click(within(dialog).getByRole('button', { name: 'Recusar pedido' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(mocked.getRestaurantRequests).toHaveBeenCalledTimes(2));
  });

  it('clicar no fundo fecha o diálogo e devolve o foco (GK11-3)', async () => {
    const user = await renderPanel();
    const trigger = screen.getByRole('button', { name: 'Recusar pedido de Ana' });
    await user.click(trigger);
    const dialog = screen.getByRole('dialog');
    // clique dentro do diálogo não fecha
    await user.click(within(dialog).getByText('Motivo (opcional)'));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await user.click(dialog.parentElement!);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(mocked.decideReservation).not.toHaveBeenCalled();
    expect(trigger).toHaveFocus();
  });

  it('clicar no fundo durante o envio não fecha (GK11-3)', async () => {
    let resolve!: () => void;
    mocked.decideReservation.mockReturnValue(new Promise<void>((r) => (resolve = r)));
    const user = await renderPanel();
    await user.click(screen.getByRole('button', { name: 'Recusar pedido de Ana' }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Recusar pedido' }));
    await user.click(dialog.parentElement!);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    await act(async () => resolve());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('falha ao atualizar mantém a última lista e mostra aviso', async () => {
    const user = await renderPanel();
    mocked.getRestaurantRequests.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await user.click(screen.getByRole('button', { name: 'Atualizar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /Não foi possível atualizar a lista; mostrando a última carregada/,
    );
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByText('Ana')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    expect(screen.getByRole('table')).toBeInTheDocument();
  });

  it('mostra erro traduzido quando o pedido já foi decidido', async () => {
    mocked.decideReservation.mockRejectedValue(new ReservationError('reservation_unavailable'));
    const user = await renderPanel();
    await user.click(screen.getByRole('button', { name: 'Confirmar pedido de Ana' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/não pode mais ser decidido/);
  });

  it('mostra erro de carregamento e permite tentar de novo', async () => {
    mocked.getRestaurantRequests.mockRejectedValueOnce(new ReservationError('not_allowed'));
    render(<RestaurantPanel onSignOut={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/não tem acesso/);
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('mostra estado vazio', async () => {
    mocked.getRestaurantRequests.mockResolvedValue([]);
    render(<RestaurantPanel onSignOut={vi.fn()} />);
    expect(await screen.findByText('Nenhum pedido neste filtro.')).toBeInTheDocument();
  });

  it('mostra o histórico do pedido (de → para, ator, data)', async () => {
    mocked.getRequestHistory.mockResolvedValue([
      { from_status: null, to_status: 'pending', actor: 'cliente', at: '2026-12-10T13:00:00Z' },
      {
        from_status: 'pending',
        to_status: 'declined',
        actor: 'Operador Local',
        at: '2026-12-10T15:05:00Z',
      },
    ]);
    const user = await renderPanel();
    const [, futureRow] = screen.getAllByRole('row');
    await user.click(within(futureRow!).getByRole('button', { name: 'Histórico' }));
    const list = await screen.findByRole('list', { name: 'Histórico do pedido' });
    const items = within(list).getAllByRole('listitem');
    expect(mocked.getRequestHistory).toHaveBeenCalledWith('q-futuro');
    expect(items[0]).toHaveTextContent(/Criado: Pendente · Cliente · .*10\/12\/2026.*10:00/);
    expect(items[1]).toHaveTextContent(/Pendente → Recusada · Operador Local · .*12:05/);
  });

  it('filtra por status', async () => {
    const user = await renderPanel();
    expect(mocked.getRestaurantRequests).toHaveBeenLastCalledWith('r1', 'pending');
    expect(screen.getByRole('button', { name: 'Pendentes' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    mocked.getRestaurantRequests.mockResolvedValue([
      request({ status: 'declined', decline_reason: 'Sem mesa' }),
    ]);
    await user.click(screen.getByRole('button', { name: 'Recusadas' }));
    expect(mocked.getRestaurantRequests).toHaveBeenLastCalledWith('r1', 'declined');
    expect(await screen.findByText('Motivo: Sem mesa')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recusadas' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(screen.getByRole('button', { name: 'Todas' }));
    expect(mocked.getRestaurantRequests).toHaveBeenLastCalledWith('r1', 'all');
  });

  it('mostra seletor quando há mais de um restaurante', async () => {
    mocked.getOperatorRestaurants.mockResolvedValue([
      { restaurant_id: 'r1', name: 'Cozinha Mar' },
      { restaurant_id: 'r2', name: 'Sushi Teste' },
    ]);
    const user = await renderPanel();
    await user.selectOptions(screen.getByLabelText('Restaurante'), 'r2');
    await waitFor(() =>
      expect(mocked.getRestaurantRequests).toHaveBeenLastCalledWith('r2', 'pending'),
    );
  });

  it('sem seletor e sem restaurante vinculado mostra aviso', async () => {
    mocked.getOperatorRestaurants.mockResolvedValue([]);
    render(<RestaurantPanel onSignOut={vi.fn()} />);
    expect(await screen.findByText(/Nenhum restaurante vinculado/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Restaurante')).toBeNull();
  });

  it('atualiza a cada 30 s só com a aba visível e pelo botão', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    render(<RestaurantPanel onSignOut={vi.fn()} />);
    await screen.findByRole('table');
    expect(mocked.getRestaurantRequests).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(mocked.getRestaurantRequests).toHaveBeenCalledTimes(2);
    visibility.mockReturnValue('hidden');
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(mocked.getRestaurantRequests).toHaveBeenCalledTimes(2);
    visibility.mockReturnValue('visible');
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(mocked.getRestaurantRequests).toHaveBeenCalledTimes(3);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar' }));
    expect(mocked.getRestaurantRequests).toHaveBeenCalledTimes(4);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Atualizar' })).toBeEnabled());
    visibility.mockRestore();
  });
});

describe('Papéis no painel (M8A-10)', () => {
  it('funcionário vê os pedidos, sem Confirmar/Recusar, e sem a aba Equipe', async () => {
    mocked.getOperatorRestaurants.mockResolvedValue([
      { restaurant_id: 'r1', name: 'Cozinha Mar', member_role: 'funcionario' },
    ]);
    render(<RestaurantPanel onSignOut={vi.fn()} />);
    await screen.findByRole('table');
    expect(screen.getByText('Funcionário')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Confirmar pedido/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Recusar pedido/ })).not.toBeInTheDocument();
    expect(
      screen.getByText(/Confirmar ou recusar fica com o dono e o gerente/),
    ).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'Seções do restaurante' });
    expect(
      within(nav)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Pedidos', 'Surpresas', 'Cardápio', 'Capa']);
  });

  it('sem papel na resposta: menor privilégio (só leitura)', async () => {
    mocked.getOperatorRestaurants.mockResolvedValue([{ restaurant_id: 'r1', name: 'Cozinha Mar' }]);
    render(<RestaurantPanel onSignOut={vi.fn()} />);
    await screen.findByRole('table');
    expect(screen.queryByRole('button', { name: /Confirmar pedido/ })).not.toBeInTheDocument();
  });

  it.each(['dono', 'gerente'] as const)(
    '%s decide pedidos e vê Cardápio e Equipe',
    async (role) => {
      mocked.getOperatorRestaurants.mockResolvedValue([
        { restaurant_id: 'r1', name: 'Cozinha Mar', member_role: role },
      ]);
      render(<RestaurantPanel onSignOut={vi.fn()} />);
      await screen.findByRole('table');
      expect(screen.getByRole('button', { name: 'Confirmar pedido de Ana' })).toBeInTheDocument();
      const nav = screen.getByRole('navigation', { name: 'Seções do restaurante' });
      expect(
        within(nav)
          .getAllByRole('button')
          .map((b) => b.textContent),
      ).toEqual(['Pedidos', 'Surpresas', 'Cardápio', 'Capa', 'Equipe']);
      await userEvent.setup().click(within(nav).getByRole('button', { name: 'Cardápio' }));
      expect(await screen.findByText(/cardápio está vazio/)).toBeInTheDocument();
      expect(within(nav).getByRole('button', { name: 'Cardápio' })).toHaveAttribute(
        'aria-current',
        'page',
      );
    },
  );

  it.each(['funcionario', 'gerente'] as const)(
    '%s sai do restaurante pela tela (M8A-04)',
    async (role) => {
      mocked.getOperatorRestaurants.mockResolvedValue([
        { restaurant_id: 'r1', name: 'Cozinha Mar', member_role: role },
      ]);
      render(<RestaurantPanel onSignOut={vi.fn()} currentUserId="me" />);
      await screen.findByRole('table');
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: 'Sair deste restaurante' }));
      const dialog = screen.getByRole('dialog', { name: 'Sair de Cozinha Mar' });
      mocked.getOperatorRestaurants.mockResolvedValue([]);
      await user.click(within(dialog).getByRole('button', { name: 'Sair do restaurante' }));
      expect(vi.mocked(removeMember)).toHaveBeenCalledWith('r1', 'me');
      expect(await screen.findByText(/Nenhum restaurante vinculado/)).toBeInTheDocument();
    },
  );

  it('GK32-1: depois de sair, aviso de sucesso recebe o foco e some ao trocar de seção', async () => {
    mocked.getOperatorRestaurants.mockResolvedValue([
      { restaurant_id: 'r1', name: 'Cozinha Mar', member_role: 'gerente' },
      { restaurant_id: 'r2', name: 'Forno Fictício', member_role: 'dono' },
    ]);
    render(<RestaurantPanel onSignOut={vi.fn()} currentUserId="me" />);
    await screen.findByRole('table');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Sair deste restaurante' }));
    mocked.getOperatorRestaurants.mockResolvedValue([
      { restaurant_id: 'r2', name: 'Forno Fictício', member_role: 'dono' },
    ]);
    await user.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Sair do restaurante' }),
    );
    const notice = await screen.findByText('Você saiu de Cozinha Mar.');
    expect(notice).toHaveAttribute('role', 'status');
    await waitFor(() => expect(notice).toHaveFocus());
    await user.click(screen.getByRole('button', { name: 'Cardápio' }));
    expect(screen.queryByText('Você saiu de Cozinha Mar.')).toBeNull();
  });

  it('seção Capa (M10-C): dono vê a capa atual e o campo de troca; funcionário só vê', async () => {
    const PATH = 'r1/cccccccc-cccc-4ccc-8ccc-cccccccc0003.jpg';
    mocked.getOperatorRestaurants.mockResolvedValue([
      { restaurant_id: 'r1', name: 'Cozinha Mar', member_role: 'dono', cover_path: PATH },
    ]);
    const { unmount } = render(<RestaurantPanel onSignOut={vi.fn()} />);
    await screen.findByRole('table');
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Capa' }));
    expect(await screen.findByRole('img', { name: 'Capa de Cozinha Mar' })).toHaveAttribute(
      'src',
      `https://example.test/${PATH}`,
    );
    expect(screen.getByLabelText('Trocar a capa')).toBeInTheDocument();
    unmount();

    mocked.getOperatorRestaurants.mockResolvedValue([
      { restaurant_id: 'r1', name: 'Cozinha Mar', member_role: 'funcionario', cover_path: PATH },
    ]);
    render(<RestaurantPanel onSignOut={vi.fn()} />);
    await screen.findByRole('table');
    await user.click(screen.getByRole('button', { name: 'Capa' }));
    expect(await screen.findByRole('img', { name: 'Capa de Cozinha Mar' })).toBeInTheDocument();
    expect(screen.queryByLabelText('Trocar a capa')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remover capa' })).toBeNull();
  });

  it('dono não vê "Sair deste restaurante" no cabeçalho (sai pela Equipe, com a trava do último dono)', async () => {
    render(<RestaurantPanel onSignOut={vi.fn()} currentUserId="me" />);
    await screen.findByRole('table');
    expect(
      screen.queryByRole('button', { name: 'Sair deste restaurante' }),
    ).not.toBeInTheDocument();
  });

  it('não usa mais o rótulo "operador"', async () => {
    const { container } = render(<RestaurantPanel onSignOut={vi.fn()} />);
    await screen.findByRole('table');
    expect(container.textContent).not.toMatch(/operador/i);
  });
});

describe('Painel do restaurante aberto pelo admin (M4-11)', () => {
  it('mostra o seletor mesmo com um restaurante e não tem cabeçalho próprio nem "Sair"', async () => {
    render(<RestaurantPanel mode="admin" />);
    await screen.findByRole('table');
    expect(screen.getByRole('combobox', { name: 'Restaurante' })).toHaveValue('r1');
    expect(
      screen.queryByRole('heading', { name: 'Painel do restaurante' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sair' })).not.toBeInTheDocument();
    expect(mocked.getRestaurantRequests).toHaveBeenCalledWith('r1', 'pending');
  });

  it('troca de restaurante pelo seletor', async () => {
    mocked.getOperatorRestaurants.mockResolvedValue([
      { restaurant_id: 'r1', name: 'Cozinha Mar' },
      { restaurant_id: 'r2', name: 'Sushi Teste' },
    ]);
    const user = userEvent.setup();
    render(<RestaurantPanel mode="admin" />);
    await screen.findByRole('table');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Restaurante' }), 'r2');
    await waitFor(() =>
      expect(mocked.getRestaurantRequests).toHaveBeenLastCalledWith('r2', 'pending'),
    );
  });

  it('sem restaurantes ativos', async () => {
    mocked.getOperatorRestaurants.mockResolvedValue([]);
    render(<RestaurantPanel mode="admin" />);
    expect(await screen.findByText('Nenhum restaurante ativo.')).toBeInTheDocument();
  });
});

describe('Surpresas no painel (M8-C painel)', () => {
  const pendingSurprise: RestaurantSurprise = {
    surprise_id: 's-1',
    request_id: 'q-futuro',
    recipient: 'titular',
    recipient_label: 'Surpresa para o titular da reserva',
    status: 'aguardando_restaurante',
    surprise_type: 'decoracao',
    menu_item_id: null,
    menu_item_name: null,
    creator_note: null,
    invitee_limits: [],
    invitee_note: null,
    starts_at: new Date(Date.now() + 48 * HOUR).toISOString(),
    decline_reason: null,
    decline_text: null,
    decided_at: null,
    can_decide: true,
    updated_at: new Date().toISOString(),
  };

  it('badge na seção e no pedido; o link abre a lista de surpresas', async () => {
    vi.mocked(surpriseApi.listSurprises).mockResolvedValue([pendingSurprise]);
    const user = await renderPanel();
    const nav = screen.getByRole('navigation', { name: 'Seções do restaurante' });
    expect(
      await within(nav).findByRole('button', { name: 'Surpresas, 1 aguardando decisão' }),
    ).toBeInTheDocument();
    const link = await screen.findByRole('button', {
      name: 'Ver surpresa deste pedido (Aguardando sua decisão)',
    });
    await user.click(link);
    expect(await screen.findByText('Surpresa para o titular da reserva')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Aceitar:/ })).toBeInTheDocument();
    expect(surpriseApi.listSurprises).toHaveBeenCalledWith('r1');
  });

  it('funcionário abre Surpresas e não vê botões de decisão', async () => {
    mocked.getOperatorRestaurants.mockResolvedValue([
      { restaurant_id: 'r1', name: 'Cozinha Mar', member_role: 'funcionario' },
    ]);
    vi.mocked(surpriseApi.listSurprises).mockResolvedValue([pendingSurprise]);
    const user = await renderPanel();
    const nav = screen.getByRole('navigation', { name: 'Seções do restaurante' });
    await user.click(within(nav).getByRole('button', { name: /Surpresas/ }));
    expect(await screen.findByText('Surpresa para o titular da reserva')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Aceitar|Recusar/ })).not.toBeInTheDocument();
  });

  it('admin só lê a lista (auditada) ao abrir a seção e modera pela tela própria', async () => {
    mocked.getOperatorRestaurants.mockResolvedValue([
      { restaurant_id: 'r1', name: 'Cozinha Mar', member_role: 'admin' },
    ]);
    vi.mocked(surpriseApi.listSurprises).mockResolvedValue([
      { ...pendingSurprise, can_decide: false },
    ]);
    vi.mocked(surpriseApi.adminGetSurprise).mockResolvedValue({
      surprise_id: 's-1',
      status: 'aguardando_restaurante',
      type: 'decoracao',
      menu_item_id: null,
      creator_note: null,
      creator_note_hidden: false,
      invitee_limits: [],
      invitee_note: null,
      invitee_note_hidden: false,
      decline_reason: null,
      decline_text: null,
      decline_text_hidden: false,
      starts_at: pendingSurprise.starts_at,
      history: [],
    });
    render(<RestaurantPanel mode="admin" />);
    await screen.findByRole('table');
    expect(surpriseApi.listSurprises).not.toHaveBeenCalled();
    const user = userEvent.setup();
    const nav = screen.getByRole('navigation', { name: 'Seções do restaurante' });
    await user.click(within(nav).getByRole('button', { name: 'Surpresas' }));
    await screen.findByText('Surpresa para o titular da reserva');
    expect(surpriseApi.listSurprises).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /Aceitar:/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Moderar:/ }));
    expect(await screen.findByRole('heading', { name: 'Moderação da surpresa' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Voltar às surpresas' }));
    expect(await screen.findByText('Surpresa para o titular da reserva')).toBeInTheDocument();
  });

  it('QA #36 P3-1: a marca do pedido mostra a tentativa mais nova, não a recusada', async () => {
    vi.mocked(surpriseApi.listSurprises).mockResolvedValue([
      // a recusada vem primeiro na lista (ordem do servidor por status/horário)
      {
        ...pendingSurprise,
        surprise_id: 's-old',
        status: 'recusada_restaurante',
        can_decide: false,
        attempt: 1,
        updated_at: new Date(Date.now() + 1000).toISOString(),
      },
      { ...pendingSurprise, surprise_id: 's-new', attempt: 2 },
    ]);
    await renderPanel();
    expect(
      await screen.findByRole('button', {
        name: 'Ver surpresa deste pedido (Aguardando sua decisão)',
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Ver surpresa deste pedido \(Recusada/ }),
    ).not.toBeInTheDocument();
  });
});
