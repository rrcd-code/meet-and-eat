import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';
import ReportScreen from '@/app/report';
import AcceptSurpriseScreen from '@/app/surprise/accept';
import PlanSurpriseScreen from '@/app/surprise/plan';
import SurpriseStatusScreen from '@/app/surprise/[reservationId]';
import { reportUser } from '@/lib/discovery';
import {
  cancelSurprise,
  createSurprise,
  loadReservationSurprise,
  reportSurprise,
  respondSurprise,
  revokeSurprise,
  updateSurprise,
} from '@/lib/surprise';
import { SURPRISE_TYPE_LABEL, SURPRISE_TYPES, type SurpriseRow } from '@/lib/surprise-rules';
import { SurpriseEntry } from '@/ui/SurpriseEntry';

const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: Record<string, string> = {};
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: {
      push: (...a: unknown[]) => mockPush(...a),
      back: (...a: unknown[]) => mockBack(...a),
    },
    useLocalSearchParams: () => mockParams,
    useFocusEffect: (cb: () => void) => {
      useEffect(() => cb(), [cb]);
    },
  };
});
jest.mock('@/lib/surprise', () => ({
  loadReservationSurprise: jest.fn(),
  createSurprise: jest.fn(),
  updateSurprise: jest.fn(),
  respondSurprise: jest.fn(),
  revokeSurprise: jest.fn(),
  cancelSurprise: jest.fn(),
  reportSurprise: jest.fn(),
}));
jest.mock('@/lib/discovery', () => {
  const actual = jest.requireActual('@/lib/discovery');
  return { REPORT_LABEL: actual.REPORT_LABEL, reportUser: jest.fn(), blockUser: jest.fn() };
});
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const m = {
  load: loadReservationSurprise as jest.Mock,
  create: createSurprise as jest.Mock,
  update: updateSurprise as jest.Mock,
  respond: respondSurprise as jest.Mock,
  revoke: revokeSurprise as jest.Mock,
  cancel: cancelSurprise as jest.Mock,
  report: reportSurprise as jest.Mock,
  reportUser: reportUser as jest.Mock,
};

const STARTS = '2027-01-15T22:00:00.000Z';
const DEADLINE = '2027-01-14T22:00:00.000Z';

const creatorRow = (over: Partial<SurpriseRow> = {}): SurpriseRow => ({
  surprise_id: 's1',
  reservation_id: 'rq1',
  my_role: 'criador',
  status: 'aguardando_convidado',
  surprise_type: 'aniversario',
  creator_note: 'Bolo de rolo no fim',
  creator_note_hidden: false,
  menu_item_id: null,
  menu_item_name: null,
  invitee_limits: [],
  invitee_note: null,
  decline_reason: null,
  decline_text: null,
  starts_at: STARTS,
  invitee_deadline: DEADLINE,
  can_respond: false,
  can_edit: false,
  can_revoke: false,
  can_cancel: true,
  created_at: '2027-01-13T22:00:00.000Z',
  updated_at: '2027-01-13T22:00:00.000Z',
  ...over,
});

/** Linha do convidado como a RPC devolve (campos do criador nulos). */
const inviteeRow = (over: Partial<SurpriseRow> = {}): SurpriseRow => ({
  ...creatorRow(),
  my_role: 'convidado',
  status: 'aguardando_resposta',
  surprise_type: null,
  creator_note: null,
  creator_note_hidden: null,
  updated_at: null,
  can_cancel: false,
  can_respond: true,
  ...over,
});

let alertSpy: jest.SpyInstance;
function alertButton(text: string): AlertButton {
  const call = alertSpy.mock.calls.at(-1)!;
  return (call[2] as AlertButton[]).find((b) => b.text === text)!;
}

/** Dois toques no mesmo quadro (o segundo chega antes do re-render). */
async function doubleTap(el: { props: { onClick?: (e: unknown) => void } }) {
  const ev = { nativeEvent: {}, persist: () => {} };
  await act(async () => {
    el.props.onClick?.(ev);
    el.props.onClick?.(ev);
  });
}

/** Todo o texto renderizado, na ordem da árvore. */
function allText(): string[] {
  const out: string[] = [];
  const walk = (n: unknown) => {
    if (n == null) return;
    if (typeof n === 'string') return void out.push(n);
    if (Array.isArray(n)) return n.forEach(walk);
    const node = n as { children?: unknown[]; props?: Record<string, unknown> };
    for (const k of ['accessibilityLabel', 'accessibilityHint']) {
      if (typeof node.props?.[k] === 'string') out.push(`[${k}] ${node.props[k] as string}`);
    }
    (node.children ?? []).forEach(walk);
  };
  walk(screen.toJSON());
  return out;
}

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  mockPush.mockReset();
  mockBack.mockReset();
  alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
});
afterEach(() => alertSpy.mockRestore());

describe('Criador (US-42, US-44, US-48)', () => {
  beforeEach(() => {
    mockParams = { reservationId: 'rq1', name: 'Bia', other: 'u2', startsAt: STARTS };
  });

  it('sem surpresa: card convida a planejar; perto do horário só orienta', async () => {
    m.load.mockResolvedValue(null);
    await render(
      <SurpriseEntry
        reservationId="rq1"
        startsAt={STARTS}
        person="Bia"
        otherId="u2"
        refreshKey={0}
      />,
    );
    await fireEvent.press(await screen.findByRole('button', { name: 'Planejar uma surpresa' }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/surprise/plan',
      params: {
        reservationId: 'rq1',
        name: 'Bia',
        other: 'u2',
        startsAt: STARTS,
        restaurantId: '',
      },
    });

    const soon = new Date(Date.now() + 2 * 3600_000).toISOString();
    await render(
      <SurpriseEntry
        reservationId="rq1"
        startsAt={soon}
        person="Bia"
        otherId="u2"
        refreshKey={0}
      />,
    );
    expect(await screen.findByText(/até 12 horas antes/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Planejar uma surpresa' })).toBeNull();
  });

  it('cria: tipo, observação com contador, revisão e envio único', async () => {
    let resolve: (v: string) => void = () => {};
    m.create.mockReturnValue(new Promise<string>((r) => (resolve = r)));
    await render(<PlanSurpriseScreen />);

    const review = screen.getByRole('button', { name: 'Revisar' });
    expect(review).toBeDisabled();
    // todos os tipos da lista fechada, inclusive `outro` (aceito pela RPC; PROPOSTA)
    for (const t of SURPRISE_TYPES) {
      expect(screen.getByRole('radio', { name: SURPRISE_TYPE_LABEL[t] })).toBeTruthy();
    }
    await fireEvent.press(screen.getByRole('radio', { name: 'Aniversário' }));
    await fireEvent.changeText(
      screen.getByLabelText('Observação para o restaurante (opcional)'),
      'Vela no bolo',
    );
    expect(screen.getByText('12/200')).toBeTruthy();
    expect(screen.getByLabelText('188 caracteres restantes')).toBeTruthy();
    expect(screen.getByText(/Não inclua telefone, e-mail, @, links/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Revisar' }));
    expect(screen.getByText('Revise antes de enviar')).toBeTruthy();
    expect(screen.getByText(/só vai saber que existe uma surpresa/)).toBeTruthy();
    expect(screen.getByText(/o restaurante também precisa aceitar/)).toBeTruthy();
    expect(screen.getByText('Custos combinados e pagos no restaurante.')).toBeTruthy();

    await doubleTap(screen.getByRole('button', { name: 'Enviar convite de surpresa' }));
    expect(m.create).toHaveBeenCalledTimes(1);
    expect(m.create).toHaveBeenCalledWith({
      reservationId: 'rq1',
      type: 'aniversario',
      note: 'Vela no bolo',
      menuItemId: null,
    });
    await act(async () => resolve('s1'));
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it('`Outra ideia` exige observação antes de revisar', async () => {
    await render(<PlanSurpriseScreen />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Outra ideia' }));
    expect(screen.getByRole('button', { name: 'Revisar' })).toBeDisabled();
    await fireEvent.changeText(
      screen.getByLabelText('Observação para o restaurante'),
      'Flores na mesa',
    );
    expect(screen.getByRole('button', { name: 'Revisar' })).toBeEnabled();
  });

  it('erro de moderação aparece em pt-BR e não sai da tela', async () => {
    m.create.mockRejectedValue({ message: 'note_not_allowed' });
    await render(<PlanSurpriseScreen />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Música' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Revisar' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar convite de surpresa' }));
    expect(await screen.findByText(/não pode ter contatos/)).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it.each([
    ['too_late', /até 12 horas antes/],
    ['surprise_exists', /Já existe uma surpresa/],
    ['rate_limited', /limite de surpresas/],
    ['surprise_blocked', /não pode preparar surpresas/],
    ['reservation_unavailable', /não aceita surpresa agora/],
    ['qualquer', /Verifique a conexão/],
  ])('erro %s na criação', async (code, text) => {
    m.create.mockRejectedValue({ message: code });
    await render(<PlanSurpriseScreen />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Aniversário' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Revisar' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar convite de surpresa' }));
    expect(await screen.findByText(text)).toBeTruthy();
  });

  it('ajuste depois do conflito: tipos incompatíveis desativados e envio do ajuste', async () => {
    mockParams = { ...mockParams, edit: '1' };
    m.load.mockResolvedValue(
      creatorRow({
        status: 'ajuste_necessario',
        surprise_type: 'musica',
        creator_note: 'Parabéns',
        invitee_limits: ['sem_musica_ao_vivo'],
        can_edit: true,
      }),
    );
    m.update.mockResolvedValue(undefined);
    await render(<PlanSurpriseScreen />);
    expect(await screen.findByText('Limites de Bia')).toBeTruthy();
    expect(screen.getByText('• Sem música ao vivo')).toBeTruthy();
    const music = screen.getByRole('radio', { name: 'Música' });
    expect(music).toBeDisabled();
    // QA #35 P3-3: o tipo anterior em conflito não fica selecionado e desativado ao mesmo tempo
    expect(music).not.toBeSelected();
    expect(screen.getByText(/"Música" não combina com os limites de Bia/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Revisar' })).toBeDisabled();

    await fireEvent.press(screen.getByRole('radio', { name: 'Aniversário' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Revisar' }));
    expect(screen.getByText(/vai direto para o restaurante/)).toBeTruthy();
    await doubleTap(screen.getByRole('button', { name: 'Enviar ajuste' }));
    expect(m.update).toHaveBeenCalledTimes(1);
    expect(m.update).toHaveBeenCalledWith({
      surpriseId: 's1',
      type: 'aniversario',
      note: 'Parabéns',
      menuItemId: null,
    });
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it('ajuste sem conflito mantém o tipo anterior selecionado e sem aviso', async () => {
    mockParams = { ...mockParams, edit: '1' };
    m.load.mockResolvedValue(
      creatorRow({
        status: 'ajuste_necessario',
        surprise_type: 'aniversario',
        invitee_limits: ['sem_musica_ao_vivo'],
        can_edit: true,
      }),
    );
    await render(<PlanSurpriseScreen />);
    expect(await screen.findByRole('radio', { name: 'Aniversário' })).toBeSelected();
    expect(screen.queryByText(/não combina com os limites de Bia/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Revisar' })).toBeEnabled();
  });

  it.each([
    ['sem surpresa', null],
    ['aberto pelo convidado', inviteeRow({ status: 'aguardando_confirmacao' })],
  ])('`edit=1` %s mostra mensagem neutra e volta (QA #35 P3-2)', async (_label, row) => {
    mockParams = { ...mockParams, edit: '1' };
    m.load.mockResolvedValue(row);
    await render(<PlanSurpriseScreen />);
    expect(await screen.findByText('Não há surpresa para ajustar neste encontro.')).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Revisar' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Voltar ao encontro' }));
    expect(mockBack).toHaveBeenCalled();
    expect(m.update).not.toHaveBeenCalled();
  });

  it('ajuste recusado pelo servidor mostra a mensagem do conflito', async () => {
    mockParams = { ...mockParams, edit: '1' };
    m.load.mockResolvedValue(creatorRow({ status: 'ajuste_necessario', can_edit: true }));
    m.update.mockRejectedValue({ message: 'conflicts_with_limits' });
    await render(<PlanSurpriseScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Revisar' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar ajuste' }));
    expect(await screen.findByText(/não combina com os limites/)).toBeTruthy();
  });

  it.each([
    ['aguardando_convidado', /Esperando Bia responder/],
    ['ajuste_necessario', /Ajuste para enviar ao restaurante/],
    ['aguardando_restaurante', /Bia aceitou. Esperando o restaurante/],
    ['confirmada', /O restaurante confirmou/],
    ['recusada_convidado', /A surpresa não foi aceita/],
    ['expirada', /O prazo terminou/],
    ['cancelada', /A surpresa foi cancelada/],
    ['revogada', /Bia não quer mais a surpresa/],
    ['realizada', /A surpresa já aconteceu/],
  ])('status do criador: %s', async (status, text) => {
    m.load.mockResolvedValue(creatorRow({ status }));
    await render(<SurpriseStatusScreen />);
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.getByText('Aniversário')).toBeTruthy();
  });

  it('recusa do restaurante mostra o motivo ao criador', async () => {
    m.load.mockResolvedValue(
      creatorRow({
        status: 'recusada_restaurante',
        decline_reason: 'sem_estrutura_no_horario',
        decline_text: 'Salão cheio nesse dia',
        invitee_limits: ['sem_alcool'],
        can_cancel: false,
      }),
    );
    await render(<SurpriseStatusScreen />);
    expect(await screen.findByText(/não pode fazer a surpresa/)).toBeTruthy();
    expect(screen.getByText('Sem estrutura nesse horário')).toBeTruthy();
    expect(screen.getByText('Salão cheio nesse dia')).toBeTruthy();
    expect(screen.getByText('• Sem bebida alcoólica')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancelar a surpresa' })).toBeNull();
  });

  it('ajuste necessário leva à edição', async () => {
    m.load.mockResolvedValue(creatorRow({ status: 'ajuste_necessario', can_edit: true }));
    await render(<SurpriseStatusScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Ajustar a surpresa' }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/surprise/plan',
      params: {
        reservationId: 'rq1',
        name: 'Bia',
        other: 'u2',
        startsAt: STARTS,
        edit: '1',
        restaurantId: '',
      },
    });
  });

  it('cancela com confirmação, uma vez só', async () => {
    m.load.mockResolvedValue(creatorRow());
    let resolve: () => void = () => {};
    m.cancel.mockReturnValue(new Promise<void>((r) => (resolve = r)));
    await render(<SurpriseStatusScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Cancelar a surpresa' }));
    expect(m.cancel).not.toHaveBeenCalled();
    const ok = alertButton('Cancelar a surpresa');
    await act(async () => {
      ok.onPress!();
      ok.onPress!();
    });
    expect(m.cancel).toHaveBeenCalledTimes(1);
    expect(m.cancel).toHaveBeenCalledWith('s1');
    m.load.mockResolvedValue(creatorRow({ status: 'cancelada', can_cancel: false }));
    await act(async () => resolve());
    expect(await screen.findByText('A surpresa foi cancelada.')).toBeTruthy();
  });

  it('erro ao cancelar aparece neutro', async () => {
    m.load.mockResolvedValue(creatorRow());
    m.cancel.mockRejectedValue({ message: 'surprise_unavailable' });
    await render(<SurpriseStatusScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Cancelar a surpresa' }));
    await act(async () => alertButton('Cancelar a surpresa').onPress!());
    expect(await screen.findByText(/não está mais disponível/)).toBeTruthy();
  });

  it('falha ao carregar mostra erro', async () => {
    m.load.mockRejectedValue(new Error('rede'));
    await render(<SurpriseStatusScreen />);
    expect(await screen.findByText(/Não foi possível carregar a surpresa/)).toBeTruthy();
  });
});

describe('Convidado (US-43, US-47)', () => {
  beforeEach(() => {
    mockParams = { reservationId: 'rq1', name: 'Rafa', other: 'u1', surpriseId: 's1' };
  });

  it('card do encontro: "Há uma surpresa para você" com Aceitar e Recusar', async () => {
    m.load.mockResolvedValue(inviteeRow());
    m.respond.mockResolvedValue(undefined);
    await render(
      <SurpriseEntry
        reservationId="rq1"
        startsAt={STARTS}
        person="Rafa"
        otherId="u1"
        refreshKey={0}
      />,
    );
    expect(await screen.findByText('Há uma surpresa para você')).toBeTruthy();
    expect(
      screen.getByText('Rafa preparou uma surpresa para o encontro. Você aceita?'),
    ).toBeTruthy();
    expect(screen.getByText(/Recusar é normal/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Aceitar' }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/surprise/accept',
      params: {
        reservationId: 'rq1',
        name: 'Rafa',
        other: 'u1',
        startsAt: STARTS,
        restaurantId: '',
        surpriseId: 's1',
      },
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Recusar' }));
    expect(m.respond).not.toHaveBeenCalled();
    m.load.mockResolvedValue(inviteeRow({ status: 'recusada', can_respond: false }));
    const ok = alertButton('Recusar');
    await act(async () => {
      ok.onPress!();
      ok.onPress!();
    });
    expect(m.respond).toHaveBeenCalledTimes(1);
    expect(m.respond).toHaveBeenCalledWith({ surpriseId: 's1', accept: false });
    expect(await screen.findByText(/Você recusou a surpresa/)).toBeTruthy();
  });

  it('aceita com limites (várias escolhas) e observação, uma vez só', async () => {
    let resolve: () => void = () => {};
    m.respond.mockReturnValue(new Promise<void>((r) => (resolve = r)));
    await render(<AcceptSurpriseScreen />);
    expect(screen.getByText(/Você não vai saber o que é a surpresa/)).toBeTruthy();
    const noLive = screen.getByRole('checkbox', { name: 'Sem música ao vivo' });
    await fireEvent.press(noLive);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Sem fotos ou vídeo' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Sem bebida alcoólica' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Sem bebida alcoólica' }));
    expect(screen.getByRole('checkbox', { name: 'Sem música ao vivo' })).toBeChecked();
    await fireEvent.changeText(
      screen.getByLabelText('Observação para o restaurante (opcional)'),
      'Mesa discreta',
    );
    expect(screen.getByText('13/140')).toBeTruthy();
    expect(screen.getByText(/O restaurante e Rafa vão ler/)).toBeTruthy();

    await doubleTap(screen.getByRole('button', { name: 'Aceitar a surpresa' }));
    expect(m.respond).toHaveBeenCalledTimes(1);
    expect(m.respond).toHaveBeenCalledWith({
      surpriseId: 's1',
      accept: true,
      limits: ['sem_musica_ao_vivo', 'sem_fotos_ou_video'],
      note: 'Mesa discreta',
    });
    await act(async () => resolve());
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it.each([
    ['surprise_unavailable', /não está mais disponível/],
    ['note_not_allowed', /não pode ter contatos/],
    ['invalid_limit', /Escolha limites da lista/],
    ['falha', /Verifique a conexão/],
  ])('erro %s ao aceitar', async (code, text) => {
    m.respond.mockRejectedValue({ message: code });
    await render(<AcceptSurpriseScreen />);
    await fireEvent.press(screen.getByRole('button', { name: 'Aceitar a surpresa' }));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('revoga com confirmação neutra quando can_revoke', async () => {
    m.load.mockResolvedValue(
      inviteeRow({ status: 'aguardando_confirmacao', can_respond: false, can_revoke: true }),
    );
    m.revoke.mockResolvedValue(undefined);
    await render(<SurpriseStatusScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Não quero mais a surpresa' }));
    expect(alertSpy.mock.calls.at(-1)![1]).toMatch(/Ninguém recebe um motivo/);
    m.load.mockResolvedValue(inviteeRow({ status: 'revogada', can_respond: false }));
    const ok = alertButton('Não quero mais');
    await act(async () => {
      ok.onPress!();
      ok.onPress!();
    });
    expect(m.revoke).toHaveBeenCalledTimes(1);
    expect(m.revoke).toHaveBeenCalledWith('s1');
    expect(await screen.findByText(/Você não quer mais a surpresa/)).toBeTruthy();
  });

  it('sem can_revoke (≤ 2 h): sem botão, orienta a falar com a equipe', async () => {
    m.load.mockResolvedValue(
      inviteeRow({ status: 'confirmada', can_respond: false, can_revoke: false }),
    );
    await render(<SurpriseStatusScreen />);
    expect(await screen.findByText('A surpresa está confirmada.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Não quero mais a surpresa' })).toBeNull();
    expect(screen.getByText(/avise a equipe no restaurante/)).toBeTruthy();
  });

  it('revogar tarde demais mostra a orientação do servidor', async () => {
    m.load.mockResolvedValue(
      inviteeRow({ status: 'aguardando_confirmacao', can_respond: false, can_revoke: true }),
    );
    m.revoke.mockRejectedValue({ message: 'too_late' });
    await render(<SurpriseStatusScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Não quero mais a surpresa' }));
    await act(async () => alertButton('Não quero mais').onPress!());
    expect(await screen.findByText(/Faltam 2 horas ou menos/)).toBeTruthy();
  });

  it('a visão do convidado é idêntica para todo estado interno resumido em "aguardando_confirmacao"', async () => {
    // O que a RPC devolve ao convidado depois do aceite e antes de T (M8C-09), para cada estado interno.
    // As variantes "com vazamento" simulam campos do criador vindos por engano: a UI não pode usá-los.
    const internal = [
      'ajuste_necessario',
      'aguardando_restaurante',
      'confirmada_antes_de_T',
      'recusada_restaurante',
      'cancelada_pelo_criador',
      'expirada_interna',
    ];
    const leaks: Partial<SurpriseRow>[] = [
      {},
      {
        surprise_type: 'pedido_de_namoro',
        creator_note: 'SEGREDO-NOTA',
        menu_item_id: 'mi1',
        menu_item_name: 'SEGREDO-ITEM',
        decline_reason: 'nao_oferecemos',
        decline_text: 'SEGREDO-MOTIVO',
        updated_at: '2027-01-14T10:00:00.000Z',
        can_edit: true,
        can_cancel: true,
      },
    ];
    const renders: string[][] = [];
    for (const state of internal) {
      for (const leak of leaks) {
        m.load.mockResolvedValue(
          inviteeRow({
            status: 'aguardando_confirmacao',
            invitee_limits: ['nada_em_publico'],
            invitee_note: 'Sem plateia, por favor',
            can_respond: false,
            can_revoke: true,
            ...leak,
          }),
        );
        const r = await render(<SurpriseStatusScreen />);
        await screen.findByText(/Você aceitou a surpresa/);
        const text = allText();
        renders.push(text);
        const joined = text.join('\n');
        expect(joined).not.toMatch(
          /SEGREDO|nao_oferecemos|Motivo|Tipo|Ajustar|Cancelar a surpresa/,
        );
        for (const t of SURPRISE_TYPES) expect(text).not.toContain(SURPRISE_TYPE_LABEL[t]);
        await r.unmount();
        expect(state).toBeTruthy();
      }
    }
    for (const t of renders) expect(t).toEqual(renders[0]);
    expect(renders[0]).toMatchSnapshot();
  });

  it.each([
    'aguardando_resposta',
    'recusada',
    'expirada',
    'confirmada',
    'nao_vai_acontecer',
    'revogada',
    'realizada',
  ])('status do convidado %s não cita tipo nem conteúdo', async (status) => {
    m.load.mockResolvedValue(
      inviteeRow({
        status,
        can_respond: status === 'aguardando_resposta',
        surprise_type: 'musica',
        creator_note: 'SEGREDO',
      }),
    );
    await render(<SurpriseStatusScreen />);
    await screen.findByText('Há uma surpresa para você');
    const text = allText();
    expect(text.join('\n')).not.toMatch(/SEGREDO/);
    for (const t of SURPRISE_TYPES) expect(text).not.toContain(SURPRISE_TYPE_LABEL[t]);
  });
});

describe('Denúncia da surpresa (US-50)', () => {
  it('usa report_surprise e não report_user', async () => {
    mockParams = { target: 'u2', context: 'surpresa', surprise: 's1' };
    m.report.mockResolvedValue(undefined);
    await render(<ReportScreen />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Assédio ou ofensa' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Também bloquear esta pessoa' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar denúncia' }));
    await waitFor(() =>
      expect(m.report).toHaveBeenCalledWith({
        surpriseId: 's1',
        category: 'assedio',
        description: '',
      }),
    );
    expect(m.reportUser).not.toHaveBeenCalled();
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it('toque duplo em Enviar denúncia cria uma denúncia só (QA #35 P3-1)', async () => {
    mockParams = { target: 'u2', context: 'surpresa', surprise: 's1' };
    let resolve: () => void = () => {};
    m.report.mockReturnValue(new Promise<void>((r) => (resolve = r)));
    await render(<ReportScreen />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Assédio ou ofensa' }));
    await doubleTap(screen.getByRole('button', { name: 'Enviar denúncia' }));
    expect(m.report).toHaveBeenCalledTimes(1);
    await act(async () => resolve());
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it('toque duplo também protege a denúncia comum (report_user)', async () => {
    mockParams = { target: 'u2', context: 'encontro' };
    let resolve: () => void = () => {};
    m.reportUser.mockReturnValue(new Promise<void>((r) => (resolve = r)));
    await render(<ReportScreen />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Assédio ou ofensa' }));
    await doubleTap(screen.getByRole('button', { name: 'Enviar denúncia' }));
    expect(m.reportUser).toHaveBeenCalledTimes(1);
    await act(async () => resolve());
  });

  it('o card da surpresa abre a denúncia com o contexto', async () => {
    mockParams = { reservationId: 'rq1', name: 'Rafa', other: 'u1' };
    m.load.mockResolvedValue(inviteeRow({ status: 'confirmada', can_respond: false }));
    await render(<SurpriseStatusScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Denunciar a surpresa' }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/report',
      params: { target: 'u1', context: 'surpresa', surprise: 's1' },
    });
  });
});

describe('Pós-encontro (QA #35 P2-1, US-50)', () => {
  const PAST = '2026-01-10T22:00:00.000Z';
  const entry = () => (
    <SurpriseEntry
      reservationId="rq1"
      startsAt={PAST}
      person="Bia"
      otherId="u2"
      refreshKey={0}
      past
    />
  );

  it('sem surpresa: nada para planejar', async () => {
    m.load.mockResolvedValue(null);
    await render(entry());
    await waitFor(() => expect(m.load).toHaveBeenCalledWith('rq1'));
    expect(screen.queryByText('Quer fazer uma surpresa?')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Planejar uma surpresa' })).toBeNull();
  });

  it('criador vê o status final e denuncia a partir da surpresa', async () => {
    m.load.mockResolvedValue(
      creatorRow({ status: 'realizada', starts_at: PAST, can_cancel: false }),
    );
    await render(entry());
    expect(await screen.findByText('Realizada')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Ver surpresa' }));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/surprise/[reservationId]',
      params: { reservationId: 'rq1', name: 'Bia', other: 'u2', startsAt: PAST, restaurantId: '' },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Denunciar a surpresa' }));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/report',
      params: { target: 'u2', context: 'surpresa', surprise: 's1' },
    });
  });

  it('convidado denuncia sem ver tipo nem observação, mesmo se vierem por engano', async () => {
    m.load.mockResolvedValue(
      inviteeRow({
        status: 'realizada',
        starts_at: PAST,
        can_respond: false,
        surprise_type: 'musica',
        creator_note: 'SEGREDO',
      }),
    );
    await render(entry());
    expect(await screen.findByText('O encontro com a surpresa já aconteceu.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Aceitar' })).toBeNull();
    const text = allText().join('\n');
    expect(text).not.toMatch(/SEGREDO/);
    for (const t of SURPRISE_TYPES) expect(text).not.toContain(SURPRISE_TYPE_LABEL[t]);
    await fireEvent.press(screen.getByRole('button', { name: 'Denunciar a surpresa' }));
    expect(mockPush).toHaveBeenLastCalledWith({
      pathname: '/report',
      params: { target: 'u2', context: 'surpresa', surprise: 's1' },
    });
  });

  it('antes do horário o card do encontro não traz o atalho de denúncia', async () => {
    m.load.mockResolvedValue(creatorRow({ status: 'confirmada' }));
    await render(
      <SurpriseEntry
        reservationId="rq1"
        startsAt={STARTS}
        person="Bia"
        otherId="u2"
        refreshKey={0}
      />,
    );
    expect(await screen.findByText('Confirmada')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Denunciar a surpresa' })).toBeNull();
  });
});
