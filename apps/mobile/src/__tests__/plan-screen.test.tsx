import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, Alert } from 'react-native';
import PlanScreen from '@/app/plan/[matchId]';
import {
  cancelReservation,
  loadMatches,
  loadMatchPlans,
  loadMatchRestaurants,
  loadRestaurantSlots,
  proposeDate,
  respondDateProposal,
  withdrawDateProposal,
} from '@/lib/plans';
import { formatTime, nextDays, type PlanRow } from '@/lib/plans-rules';

const mockPush = jest.fn();
let mockFocus: (() => void) | null = null;
let mockParams: Record<string, string> = { matchId: 'm1', name: 'Bia', other: 'u2' };
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: (...a: unknown[]) => mockPush(...a) },
    useLocalSearchParams: () => mockParams,
    // simula o foco: roda o callback quando ele muda
    useFocusEffect: (cb: () => void) => {
      mockFocus = cb;
      useEffect(() => cb(), [cb]);
    },
  };
});
jest.mock('@/lib/plans', () => {
  const actual = jest.requireActual('@/lib/plans');
  return {
    PLAN_ERROR_MESSAGES: actual.PLAN_ERROR_MESSAGES,
    planErrorMessage: actual.planErrorMessage,
    loadMatches: jest.fn(),
    loadMatchRestaurants: jest.fn(),
    loadMatchPlans: jest.fn(),
    loadRestaurantSlots: jest.fn(),
    proposeDate: jest.fn(),
    respondDateProposal: jest.fn(),
    withdrawDateProposal: jest.fn(),
    cancelReservation: jest.fn(),
  };
});
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
// M8-C: o card da surpresa carrega a própria linha; aqui não há surpresa
const mockLoadSurprise = jest.fn();
jest.mock('@/lib/surprise', () => ({
  loadReservationSurprise: (...a: unknown[]) => mockLoadSurprise(...a),
  respondSurprise: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const m = {
  matches: loadMatches as jest.Mock,
  restaurants: loadMatchRestaurants as jest.Mock,
  plans: loadMatchPlans as jest.Mock,
  slots: loadRestaurantSlots as jest.Mock,
  propose: proposeDate as jest.Mock,
  respond: respondDateProposal as jest.Mock,
  withdraw: withdrawDateProposal as jest.Mock,
  cancel: cancelReservation as jest.Mock,
};

const future = new Date(Date.now() + 3 * 24 * 3600_000);
future.setUTCMinutes(30, 0, 0);
const SLOT = future.toISOString();

const plan = (over: Partial<PlanRow> = {}): PlanRow => ({
  proposal_id: 'p1',
  proposed_by_me: false,
  restaurant_id: 'r1',
  restaurant_name: 'Cozinha Teste',
  restaurant_neighborhood: 'Boa Viagem',
  starts_at: SLOT,
  proposal_status: 'pending',
  reservation_id: null,
  reservation_status: null,
  decline_reason: null,
  updated_at: new Date().toISOString(),
  ...over,
});

/** Dois toques no mesmo quadro: o segundo chega antes de o estado `busy` re-renderizar o botão. */
async function doubleTap(el: { props: { onClick?: (e: unknown) => void } }) {
  const ev = { nativeEvent: {}, persist: () => {} };
  await act(async () => {
    el.props.onClick?.(ev);
    el.props.onClick?.(ev);
  });
}

describe('Planejar encontro (US-19, US-20, US-21, US-22, US-24)', () => {
  beforeEach(() => {
    Object.values(m).forEach((f) => f.mockReset());
    mockPush.mockReset();
    mockLoadSurprise.mockReset();
    mockLoadSurprise.mockResolvedValue(null);
    mockParams = { matchId: 'm1', name: 'Bia', other: 'u2' };
    m.matches.mockResolvedValue([
      { match_id: 'm1', other_id: 'u9', display_name: 'Bia', photo_path: null, created_at: '' },
    ]);
    m.restaurants.mockResolvedValue([
      {
        restaurant_id: 'r1',
        name: 'Cozinha Teste',
        neighborhood: 'Boa Viagem',
        address: 'Rua Fictícia, 1',
        reason: 'Vocês dois curtem Nordestina',
      },
    ]);
    m.plans.mockResolvedValue([]);
    m.slots.mockResolvedValue([SLOT]);
  });

  it('escolhe restaurante, dia e horário e envia a proposta (US-19)', async () => {
    m.propose.mockResolvedValue('p-new');
    await render(<PlanScreen />);
    const send = await screen.findByRole('button', { name: 'Enviar proposta' });
    expect(send).toBeDisabled();

    await fireEvent.press(screen.getByRole('radio', { name: 'Cozinha Teste · Boa Viagem' }));
    const day = nextDays(new Date())[1]!;
    await fireEvent.press(screen.getByRole('radio', { name: day.label }));
    expect(m.slots).toHaveBeenCalledWith('r1', day.date);

    await fireEvent.press(await screen.findByRole('radio', { name: formatTime(SLOT) }));
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar proposta' }));
    await waitFor(() => expect(m.propose).toHaveBeenCalledWith('m1', 'r1', SLOT));
    expect(m.plans).toHaveBeenCalledTimes(2);
  });

  it('mostra o erro traduzido quando a proposta é recusada pelo servidor', async () => {
    m.propose.mockRejectedValue({ code: 'P0001', message: 'open_plan_exists' });
    await render(<PlanScreen />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Cozinha Teste · Boa Viagem' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Amanhã' }));
    await fireEvent.press(await screen.findByRole('radio', { name: formatTime(SLOT) }));
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar proposta' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/encontro em aberto/);
  });

  it('avisa quando não há horários no dia', async () => {
    m.slots.mockResolvedValue([]);
    await render(<PlanScreen />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Cozinha Teste · Boa Viagem' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Hoje' }));
    expect(await screen.findByText(/Sem horários livres/)).toBeTruthy();
  });

  it('quem recebeu a proposta aceita (US-20)', async () => {
    m.plans.mockResolvedValue([plan()]);
    m.respond.mockResolvedValue('rq1');
    await render(<PlanScreen />);
    expect(await screen.findByText('Você recebeu uma proposta de encontro.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Enviar proposta' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Aceitar' }));
    await waitFor(() => expect(m.respond).toHaveBeenCalledWith('p1', true));
  });

  it('quem recebeu a proposta recusa (US-20)', async () => {
    m.plans.mockResolvedValue([plan()]);
    m.respond.mockResolvedValue(null);
    await render(<PlanScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Recusar' }));
    await waitFor(() => expect(m.respond).toHaveBeenCalledWith('p1', false));
  });

  it('quem propôs pode retirar', async () => {
    m.plans.mockResolvedValue([plan({ proposed_by_me: true })]);
    await render(<PlanScreen />);
    expect(await screen.findByText(/Aguardando resposta/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Aceitar' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Retirar proposta' }));
    await waitFor(() => expect(m.withdraw).toHaveBeenCalledWith('p1'));
  });

  it.each([
    [
      'pending',
      'timeline-restaurant-current',
      'Passo 3 de 3, Restaurante vai confirmar, em andamento',
    ],
    ['confirmed', 'timeline-restaurant-done', 'Passo 3 de 3, Reserva confirmada, concluído'],
    ['declined', 'timeline-restaurant-failed', 'Passo 3 de 3, Restaurante recusou, não aconteceu'],
  ] as const)('UX-4: linha do tempo com reserva %s', async (status, testId, label) => {
    m.plans.mockResolvedValue([
      plan({ proposal_status: 'accepted', reservation_id: 'rq1', reservation_status: status }),
    ]);
    await render(<PlanScreen />);
    expect(await screen.findByTestId(testId)).toBeTruthy();
    expect(screen.getByLabelText('Passo 2 de 3, Aceita, concluído')).toBeTruthy();
    expect(screen.getByLabelText(label)).toBeTruthy();
  });

  it('UX-4: restaurante em cartão (radio) e resumo fixo com a escolha', async () => {
    await render(<PlanScreen />);
    expect(await screen.findByText('Escolha restaurante, dia e horário.')).toBeTruthy();
    const card = screen.getByRole('radio', { name: 'Cozinha Teste · Boa Viagem' });
    expect(card.props.accessibilityHint).toBe('Vocês dois curtem Nordestina');
    await fireEvent.press(card);
    expect(screen.getByRole('radio', { name: 'Cozinha Teste · Boa Viagem' })).toBeSelected();
    await fireEvent.press(screen.getByRole('radio', { name: 'Amanhã' }));
    await fireEvent.press(await screen.findByRole('radio', { name: formatTime(SLOT) }));
    expect(screen.getByText(/^Cozinha Teste · .* · 2 pessoas$/)).toBeTruthy();
  });

  it('confirmada: mostra dicas de segurança e cancela com confirmação (US-21, US-22, US-24)', async () => {
    m.plans.mockResolvedValue([
      plan({ proposal_status: 'accepted', reservation_id: 'rq1', reservation_status: 'confirmed' }),
    ]);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await render(<PlanScreen />);
    expect(await screen.findByText('Reserva confirmada pelo restaurante!')).toBeTruthy();
    expect(screen.getByText('Dicas para um encontro seguro')).toBeTruthy();
    expect(screen.getByText(/lugar público/)).toBeTruthy();
    expect(screen.getByText(/denuncie pelo app/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar reserva' }));
    expect(m.cancel).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0]![2]!;
    await act(async () => {
      buttons.find((b) => b.text === 'Cancelar reserva')!.onPress!();
    });
    await waitFor(() => expect(m.cancel).toHaveBeenCalledWith('rq1'));

    await fireEvent.press(screen.getByRole('button', { name: 'Denunciar' }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/report',
      params: { target: 'u2', context: 'encontro' },
    });
    alert.mockRestore();
  });

  it('confirmada: mostra a entrada da surpresa da reserva (M8-C, US-42)', async () => {
    m.plans.mockResolvedValue([
      plan({ proposal_status: 'accepted', reservation_id: 'rq1', reservation_status: 'confirmed' }),
    ]);
    await render(<PlanScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Planejar uma surpresa' }));
    expect(mockLoadSurprise).toHaveBeenCalledWith('rq1');
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/surprise/plan',
      params: {
        reservationId: 'rq1',
        name: 'Bia',
        other: 'u2',
        startsAt: SLOT,
        restaurantId: 'r1',
      },
    });
  });

  it('pedido pendente não mostra a surpresa', async () => {
    m.plans.mockResolvedValue([
      plan({ proposal_status: 'accepted', reservation_id: 'rq1', reservation_status: 'pending' }),
    ]);
    await render(<PlanScreen />);
    expect(await screen.findByLabelText('Plano atual')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Planejar uma surpresa' })).toBeNull();
    expect(mockLoadSurprise).not.toHaveBeenCalled();
  });

  it('pós-encontro: reserva confirmada que já passou mantém a surpresa acessível (QA #35 P2-1)', async () => {
    const past = new Date(Date.now() - 2 * 3600_000).toISOString();
    m.plans.mockResolvedValue([
      plan({
        proposal_status: 'accepted',
        reservation_id: 'rq1',
        reservation_status: 'confirmed',
        starts_at: past,
      }),
    ]);
    mockLoadSurprise.mockResolvedValue({
      surprise_id: 's1',
      reservation_id: 'rq1',
      my_role: 'criador',
      status: 'realizada',
      surprise_type: 'aniversario',
      creator_note: null,
      creator_note_hidden: false,
      menu_item_id: null,
      menu_item_name: null,
      invitee_limits: [],
      invitee_note: null,
      decline_reason: null,
      decline_text: null,
      starts_at: past,
      invitee_deadline: past,
      can_respond: false,
      can_edit: false,
      can_revoke: false,
      can_cancel: false,
      created_at: past,
      updated_at: past,
    });
    await render(<PlanScreen />);
    expect(await screen.findByText('Realizada')).toBeTruthy();
    expect(mockLoadSurprise).toHaveBeenCalledWith('rq1');
    await fireEvent.press(screen.getByRole('button', { name: 'Denunciar a surpresa' }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/report',
      params: { target: 'u2', context: 'surpresa', surprise: 's1' },
    });
  });

  it('pós-encontro sem surpresa não oferece planejar', async () => {
    const past = new Date(Date.now() - 2 * 3600_000).toISOString();
    m.plans.mockResolvedValue([
      plan({
        proposal_status: 'accepted',
        reservation_id: 'rq1',
        reservation_status: 'confirmed',
        starts_at: past,
      }),
    ]);
    await render(<PlanScreen />);
    await waitFor(() => expect(mockLoadSurprise).toHaveBeenCalledWith('rq1'));
    expect(screen.queryByText('Quer fazer uma surpresa?')).toBeNull();
  });

  it('pós-encontro de pedido nunca confirmado não mostra a surpresa', async () => {
    const past = new Date(Date.now() - 2 * 3600_000).toISOString();
    m.plans.mockResolvedValue([
      plan({
        proposal_status: 'accepted',
        reservation_id: 'rq1',
        reservation_status: 'pending',
        starts_at: past,
      }),
    ]);
    await render(<PlanScreen />);
    expect(await screen.findByLabelText('Plano atual')).toBeTruthy();
    expect(mockLoadSurprise).not.toHaveBeenCalled();
  });

  it('pedido pendente no restaurante não mostra as dicas ainda', async () => {
    m.plans.mockResolvedValue([
      plan({ proposal_status: 'accepted', reservation_id: 'rq1', reservation_status: 'pending' }),
    ]);
    await render(<PlanScreen />);
    expect(await screen.findByText(/Aguardando o restaurante/)).toBeTruthy();
    expect(screen.queryByText('Dicas para um encontro seguro')).toBeNull();
  });

  it('recusa do restaurante mostra o motivo e libera nova proposta', async () => {
    m.plans.mockResolvedValue([
      plan({
        proposal_status: 'accepted',
        reservation_id: 'rq1',
        reservation_status: 'declined',
        decline_reason: 'Casa lotada',
      }),
    ]);
    await render(<PlanScreen />);
    expect(await screen.findByText('Motivo: Casa lotada')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enviar proposta' })).toBeTruthy();
  });

  it('erro em ação mostra mensagem traduzida', async () => {
    m.plans.mockResolvedValue([plan()]);
    m.respond.mockRejectedValue({ code: 'P0001', message: 'proposal_unavailable' });
    await render(<PlanScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Aceitar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/não está mais disponível/);
  });
  it('toque duplo em Aceitar dispara só uma chamada (QA P3)', async () => {
    m.plans.mockResolvedValue([plan()]);
    let resolve!: (v: string) => void;
    m.respond.mockReturnValue(new Promise<string>((r) => (resolve = r)));
    await render(<PlanScreen />);
    const accept = await screen.findByRole('button', { name: 'Aceitar' });
    await doubleTap(accept);
    expect(m.respond).toHaveBeenCalledTimes(1);
    resolve('rq1');
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('toque duplo em Enviar proposta dispara só uma chamada (QA P3)', async () => {
    let resolve!: (v: string) => void;
    m.propose.mockReturnValue(new Promise<string>((r) => (resolve = r)));
    await render(<PlanScreen />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Cozinha Teste · Boa Viagem' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Amanhã' }));
    await fireEvent.press(await screen.findByRole('radio', { name: formatTime(SLOT) }));
    const send = screen.getByRole('button', { name: 'Enviar proposta' });
    await doubleTap(send);
    expect(m.propose).toHaveBeenCalledTimes(1);
    resolve('p2');
    await waitFor(() => expect(m.plans).toHaveBeenCalledTimes(2));
  });

  it('Denunciar na confirmação funciona sem o parâmetro other (id vem do match)', async () => {
    mockParams = { matchId: 'm1', name: 'Bia' };
    m.plans.mockResolvedValue([
      plan({ proposal_status: 'accepted', reservation_id: 'rq1', reservation_status: 'confirmed' }),
    ]);
    await render(<PlanScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Denunciar' }));
    expect(m.matches).toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/report',
      params: { target: 'u9', context: 'encontro' },
    });
  });

  it('não busca os matches de novo a cada foco (GK10-3)', async () => {
    mockParams = { matchId: 'm1', name: 'Bia' };
    await render(<PlanScreen />);
    await screen.findByRole('button', { name: 'Enviar proposta' });
    await act(async () => mockFocus!());
    await act(async () => mockFocus!());
    await waitFor(() => expect(m.plans).toHaveBeenCalledTimes(3));
    expect(m.matches).toHaveBeenCalledTimes(1);
  });

  it('com o parâmetro other, nunca busca os matches (GK10-3)', async () => {
    await render(<PlanScreen />);
    await screen.findByRole('button', { name: 'Enviar proposta' });
    await act(async () => mockFocus!());
    expect(m.matches).not.toHaveBeenCalled();
  });

  it('falha em get_my_matches mostra os planos e só esconde o Denunciar (GK10-4)', async () => {
    mockParams = { matchId: 'm1', name: 'Bia' };
    m.matches.mockRejectedValueOnce(new Error('rede'));
    m.plans.mockResolvedValue([
      plan({ proposal_status: 'accepted', reservation_id: 'rq1', reservation_status: 'confirmed' }),
    ]);
    await render(<PlanScreen />);
    expect(await screen.findByText('Reserva confirmada pelo restaurante!')).toBeTruthy();
    expect(await screen.findByText(/atalho de denúncia/)).toBeTruthy();
    expect(screen.queryByText(/Não foi possível carregar o planejamento/)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Denunciar' })).toBeNull();

    // nova tentativa no próximo foco/atualização
    await act(async () => mockFocus!());
    expect(await screen.findByRole('button', { name: 'Denunciar' })).toBeTruthy();
    expect(screen.queryByText(/atalho de denúncia/)).toBeNull();
    expect(m.matches).toHaveBeenCalledTimes(2);
  });

  it('anuncia ao leitor de tela quando o status do plano muda (GK10-2)', async () => {
    const announce = jest
      .spyOn(AccessibilityInfo, 'announceForAccessibility')
      .mockImplementation(() => {});
    m.plans.mockResolvedValueOnce([plan()]);
    m.plans.mockResolvedValue([
      plan({ proposal_status: 'accepted', reservation_id: 'rq1', reservation_status: 'pending' }),
    ]);
    m.respond.mockResolvedValue('rq1');
    await render(<PlanScreen />);
    await screen.findByText('Você recebeu uma proposta de encontro.');
    expect(announce).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Aceitar' }));
    await waitFor(() =>
      expect(announce).toHaveBeenCalledWith('Pedido de reserva enviado. Aguardando o restaurante.'),
    );
    expect(announce).toHaveBeenCalledTimes(1);
    announce.mockRestore();
  });

  it('trocar o dia descarta o horário escolhido e recarrega os horários', async () => {
    await render(<PlanScreen />);
    await fireEvent.press(await screen.findByRole('radio', { name: 'Cozinha Teste · Boa Viagem' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Amanhã' }));
    await fireEvent.press(await screen.findByRole('radio', { name: formatTime(SLOT) }));
    expect(screen.getByRole('button', { name: 'Enviar proposta' })).toBeEnabled();
    m.slots.mockRejectedValueOnce({ code: 'P0001', message: 'x' });
    await fireEvent.press(screen.getByRole('radio', { name: 'Hoje' }));
    expect(screen.getByRole('button', { name: 'Enviar proposta' })).toBeDisabled();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('radio', { name: formatTime(SLOT) })).toBeNull();
    expect(m.slots).toHaveBeenCalledTimes(2);
  });
  it('"Ver cardápio" em cada restaurante abre o cardápio sem selecionar o card (US-35)', async () => {
    await render(<PlanScreen />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Ver cardápio de Cozinha Teste' }),
    );
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/menu/[restaurantId]',
      params: { restaurantId: 'r1', name: 'Cozinha Teste' },
    });
    expect(screen.getByRole('radio', { name: 'Cozinha Teste · Boa Viagem' })).not.toBeSelected();
    expect(m.slots).not.toHaveBeenCalled();
  });

  it('"Ver cardápio" também no plano atual (resposta e reserva — US-35)', async () => {
    m.plans.mockResolvedValue([
      plan({ proposal_status: 'accepted', reservation_id: 'rq1', reservation_status: 'confirmed' }),
    ]);
    await render(<PlanScreen />);
    await fireEvent.press(
      await screen.findByRole('button', { name: 'Ver cardápio de Cozinha Teste' }),
    );
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/menu/[restaurantId]',
      params: { restaurantId: 'r1', name: 'Cozinha Teste' },
    });
  });
});
