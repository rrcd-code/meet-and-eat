import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RestaurantSurprise } from '../lib/surprise-view';

vi.mock('../lib/surprises', async () => (await import('./surprise-mocks')).surpriseLibMock());

import * as api from '../lib/surprises';
import { SurpriseError } from '../lib/surprise-view';
import { SurpriseBoard } from './SurpriseBoard';
import type { PanelRole } from '../lib/menu-view';

const mocked = vi.mocked(api);
const HOUR = 3_600_000;
const NOW = Date.now();

function surprise(over: Partial<RestaurantSurprise> = {}): RestaurantSurprise {
  return {
    surprise_id: 'sid-0001-sintetico',
    request_id: 'rid-0001-sintetico',
    recipient: 'acompanhante',
    recipient_label: 'Surpresa para o acompanhante',
    status: 'aguardando_restaurante',
    surprise_type: 'aniversario',
    menu_item_id: null,
    menu_item_name: 'Bolo fictício',
    creator_note: 'Vela no bolo, por favor',
    invitee_limits: ['sem_alcool', 'nada_em_publico'],
    invitee_note: 'Prefiro discreto',
    starts_at: new Date(NOW + 24 * HOUR).toISOString(),
    decline_reason: null,
    decline_text: null,
    decided_at: null,
    can_decide: true,
    updated_at: new Date(NOW).toISOString(),
    ...over,
  };
}

function renderBoard(role: PanelRole, list: RestaurantSurprise[], extra = {}) {
  const onRefresh = vi.fn();
  const utils = render(
    <SurpriseBoard
      load={{ state: 'ok', data: list }}
      role={role}
      refreshing={false}
      onRefresh={onRefresh}
      {...extra}
    />,
  );
  return { ...utils, onRefresh };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('papéis (D19-03)', () => {
  it('funcionário vê os detalhes para executar, sem botões de decisão', () => {
    renderBoard('funcionario', [surprise(), surprise({ surprise_id: 's2', status: 'confirmada' })]);
    expect(screen.getAllByText('Surpresa para o acompanhante')).toHaveLength(2);
    expect(screen.getAllByText('Aniversário').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Sem álcool').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: /Aceitar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Recusar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cancelar/ })).not.toBeInTheDocument();
    expect(screen.getByText(/fica com o dono e o gerente/)).toBeInTheDocument();
  });

  it('admin não decide pelo restaurante; só modera', async () => {
    const onModerate = vi.fn();
    renderBoard('admin', [surprise({ can_decide: false })], { onModerate });
    expect(screen.queryByRole('button', { name: /Aceitar/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Recusar/ })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: /Moderar/ }));
    expect(onModerate).toHaveBeenCalledWith('sid-0001-sintetico', expect.anything());
  });

  it.each(['dono', 'gerente'] as const)('%s vê aceitar/recusar e o prazo', (role) => {
    renderBoard(role, [surprise()]);
    expect(
      screen.getByRole('button', { name: 'Aceitar: Surpresa para o acompanhante' }),
    ).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Recusar: Surpresa para o acompanhante' }),
    ).toBeVisible();
    expect(screen.getByText('Decidir até')).toBeInTheDocument();
  });

  it('sem can_decide do servidor, dono não vê botões', () => {
    renderBoard('dono', [surprise({ can_decide: false })]);
    expect(screen.queryByRole('button', { name: /Aceitar/ })).not.toBeInTheDocument();
  });
});

describe('sem nome nem id (US-46)', () => {
  it('não exibe ids nem campos extras inesperados', () => {
    const leaky = {
      ...surprise(),
      creator_name: 'Anabela Teste',
      invitee_id: 'c1000000-0000-4000-8000-000000000001',
    } as RestaurantSurprise;
    const { container } = renderBoard('dono', [
      leaky,
      surprise({ surprise_id: 's2', recipient: 'titular' }),
    ]);
    const text = container.textContent ?? '';
    expect(text).not.toContain('sid-0001-sintetico');
    expect(text).not.toContain('rid-0001-sintetico');
    expect(text).not.toContain('Anabela');
    expect(text).not.toContain('c1000000');
    expect(screen.getByText('Surpresa para o titular da reserva')).toBeInTheDocument();
  });

  it('fora de aguardando/confirmada/realizada mostra só status (o servidor manda nulos)', () => {
    renderBoard('dono', [
      surprise({
        status: 'revogada',
        surprise_type: null,
        creator_note: null,
        invitee_limits: null,
        invitee_note: null,
        menu_item_name: null,
        can_decide: false,
      }),
    ]);
    expect(screen.getByText('Cancelada pelo convidado')).toBeInTheDocument();
    expect(screen.queryByText('Limites do convidado')).not.toBeInTheDocument();
    expect(screen.queryByText('Tipo')).not.toBeInTheDocument();
  });
});

describe('decisões', () => {
  it('aceitar pede confirmação e chama a RPC uma vez', async () => {
    mocked.acceptSurprise.mockResolvedValue(undefined);
    const user = userEvent.setup();
    const { onRefresh } = renderBoard('dono', [surprise()]);
    await user.click(screen.getByRole('button', { name: /Aceitar:/ }));
    const dialog = screen.getByRole('dialog', { name: 'Aceitar a surpresa' });
    expect(dialog).toContainElement(document.activeElement as HTMLElement);
    const confirm = within(dialog).getByRole('button', { name: 'Aceitar surpresa' });
    await user.dblClick(confirm);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mocked.acceptSurprise).toHaveBeenCalledTimes(1);
    expect(mocked.acceptSurprise).toHaveBeenCalledWith('sid-0001-sintetico');
    expect(screen.getByText(/Surpresa aceita/)).toBeInTheDocument();
    expect(onRefresh).toHaveBeenCalled();
  });

  it('recusar exige motivo da lista fechada; texto opcional', async () => {
    mocked.declineSurprise.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderBoard('gerente', [surprise()]);
    await user.click(screen.getByRole('button', { name: /Recusar:/ }));
    const dialog = screen.getByRole('dialog', { name: 'Recusar a surpresa' });
    const select = within(dialog).getByLabelText('Motivo (obrigatório)');
    expect(select).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Recusar surpresa' }));
    expect(within(dialog).getByText('Escolha um motivo para continuar.')).toBeInTheDocument();
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect(mocked.declineSurprise).not.toHaveBeenCalled();
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.getAttribute('value')),
    ).toEqual(['', 'nao_oferecemos', 'sem_estrutura_no_horario', 'item_indisponivel', 'outro']);
    await user.selectOptions(select, 'sem_estrutura_no_horario');
    await user.type(within(dialog).getByLabelText(/Explicação/), 'Salão lotado nesse horário');
    await user.click(within(dialog).getByRole('button', { name: 'Recusar surpresa' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mocked.declineSurprise).toHaveBeenCalledWith(
      'sid-0001-sintetico',
      'sem_estrutura_no_horario',
      'Salão lotado nesse horário',
    );
  });

  it('erro do servidor aparece no diálogo, que segue aberto, e atualiza a lista', async () => {
    mocked.declineSurprise.mockRejectedValue(new SurpriseError('note_not_allowed'));
    const user = userEvent.setup();
    const { onRefresh } = renderBoard('dono', [surprise()]);
    await user.click(screen.getByRole('button', { name: /Recusar:/ }));
    const dialog = screen.getByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('Motivo (obrigatório)'), 'outro');
    await user.click(within(dialog).getByRole('button', { name: 'Recusar surpresa' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/sem esses dados/);
    expect(onRefresh).toHaveBeenCalled();
  });

  it('erro de prazo vira texto neutro', async () => {
    mocked.acceptSurprise.mockRejectedValue(new SurpriseError('surprise_unavailable'));
    const user = userEvent.setup();
    renderBoard('dono', [surprise()]);
    await user.click(screen.getByRole('button', { name: /Aceitar:/ }));
    await user.click(screen.getByRole('button', { name: 'Aceitar surpresa' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/não pode mais ser alterada/);
  });

  it('Esc fecha o diálogo e devolve o foco ao botão', async () => {
    const user = userEvent.setup();
    renderBoard('dono', [surprise()]);
    const button = screen.getByRole('button', { name: /Recusar:/ });
    await user.click(button);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
  });

  it('cancelar confirmada exige motivo', async () => {
    mocked.cancelSurpriseByRestaurant.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderBoard('dono', [surprise({ status: 'confirmada', can_decide: false })]);
    expect(screen.queryByRole('button', { name: /Aceitar/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Cancelar:/ }));
    const dialog = screen.getByRole('dialog', { name: 'Cancelar a surpresa confirmada' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar surpresa' }));
    expect(mocked.cancelSurpriseByRestaurant).not.toHaveBeenCalled();
    await user.selectOptions(
      within(dialog).getByLabelText('Motivo (obrigatório)'),
      'item_indisponivel',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar surpresa' }));
    await waitFor(() =>
      expect(mocked.cancelSurpriseByRestaurant).toHaveBeenCalledWith(
        'sid-0001-sintetico',
        'item_indisponivel',
        '',
      ),
    );
  });
});

describe('estados de carga', () => {
  it('carregando, erro com nova tentativa e vazio', async () => {
    const onRefresh = vi.fn();
    const { rerender } = render(
      <SurpriseBoard
        load={{ state: 'loading' }}
        role="dono"
        refreshing={false}
        onRefresh={onRefresh}
      />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Carregando surpresas');
    rerender(
      <SurpriseBoard
        load={{ state: 'error', message: 'Falhou' }}
        role="dono"
        refreshing={false}
        onRefresh={onRefresh}
      />,
    );
    await userEvent.setup().click(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(onRefresh).toHaveBeenCalled();
    rerender(
      <SurpriseBoard
        load={{ state: 'ok', data: [] }}
        role="dono"
        refreshing={false}
        onRefresh={onRefresh}
      />,
    );
    expect(screen.getByText('Nenhuma surpresa para este restaurante.')).toBeInTheDocument();
  });
});

describe('D-20 no painel do restaurante', () => {
  it('prato escolhido com marca de indisponível (esgotado/oculto depois da escolha)', () => {
    renderBoard('dono', [
      surprise({
        surprise_type: 'comida_especifica',
        menu_item_name: 'Cartola fictícia',
        menu_item_unavailable: true,
      }),
    ]);
    const card = screen.getByRole('listitem', { name: 'Surpresa para o acompanhante' });
    expect(within(card).getByText('Cartola fictícia')).toBeInTheDocument();
    expect(within(card).getByText('item indisponível')).toBeInTheDocument();
    // continua decidível: a surpresa não muda de estado (D20-03)
    expect(
      within(card).getByRole('button', { name: 'Aceitar: Surpresa para o acompanhante' }),
    ).toBeEnabled();
  });

  it('item excluído: marca sem nome', () => {
    renderBoard('gerente', [
      surprise({
        surprise_type: 'comida_especifica',
        menu_item_name: null,
        menu_item_unavailable: true,
      }),
    ]);
    expect(screen.getByText('item excluído')).toBeInTheDocument();
    expect(screen.getByText('Item escolhido')).toBeInTheDocument();
  });

  it('prato disponível: só o nome, sem marca', () => {
    renderBoard('dono', [
      surprise({ menu_item_name: 'Cartola fictícia', menu_item_unavailable: false }),
    ]);
    expect(screen.getByText('Cartola fictícia')).toBeInTheDocument();
    expect(screen.queryByText(/item indisponível|item excluído/)).toBeNull();
  });

  it('tentativa 2 aparece como qualquer surpresa, sem nome nem id de usuário', () => {
    const leaky = {
      ...surprise({ surprise_id: 'sid-2', attempt: 2 }),
      creator_name: 'NOME-SECRETO',
      invitee_id: 'uid-secreto',
    } as RestaurantSurprise;
    const { container } = renderBoard('dono', [
      leaky,
      surprise({
        surprise_id: 'sid-1',
        attempt: 1,
        status: 'recusada_restaurante',
        can_decide: false,
        decline_reason: 'sem_estrutura_no_horario',
      }),
    ]);
    expect(screen.getByText(/Nova ideia de quem preparou/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Aceitar:/ })).toHaveLength(1);
    expect(container.textContent).not.toMatch(/NOME-SECRETO|uid-secreto/);
  });

  it('"Decidir até" usa decide_until do servidor (QA #36 P3-2)', () => {
    const starts = new Date('2027-01-15T22:00:00.000Z');
    const until = new Date('2027-01-15T17:00:00.000Z'); // 5 h antes (config diferente de 3 h)
    renderBoard(
      'dono',
      [surprise({ starts_at: starts.toISOString(), decide_until: until.toISOString() })],
      { now: until.getTime() - HOUR },
    );
    const time = screen.getByText(
      (_, el) => el?.tagName === 'TIME' && el.getAttribute('datetime') === until.toISOString(),
    );
    expect(time).toBeInTheDocument();
  });

  it('decide_until vencido esconde Aceitar/Recusar mesmo faltando mais de 3 h', () => {
    const starts = NOW + 10 * HOUR;
    renderBoard(
      'dono',
      [
        surprise({
          starts_at: new Date(starts).toISOString(),
          decide_until: new Date(NOW - 1000).toISOString(),
        }),
      ],
      { now: NOW },
    );
    expect(screen.queryByRole('button', { name: /^Aceitar:/ })).toBeNull();
  });
});
