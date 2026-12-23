// D-20 no app: prato opcional do cardápio (D20-03), "Planejar outra ideia" depois da recusa do restaurante
// (D20-04/05), conflito pedido de namoro × nada em público (D20-01), convidado sem mudança visível e trava de
// push duplo (nit GK PR #35). Dados fictícios.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import PlanSurpriseScreen from '@/app/surprise/plan';
import SurpriseStatusScreen from '@/app/surprise/[reservationId]';
import { loadRestaurantMenu } from '@/lib/menu';
import { createSurprise, loadReservationSurprise, updateSurprise } from '@/lib/surprise';
import type { MenuRow } from '@/lib/menu-rules';
import type { SurpriseRow } from '@/lib/surprise-rules';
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
jest.mock('@/lib/menu', () => ({ loadRestaurantMenu: jest.fn() }));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const m = {
  load: loadReservationSurprise as jest.Mock,
  create: createSurprise as jest.Mock,
  update: updateSurprise as jest.Mock,
  menu: loadRestaurantMenu as jest.Mock,
};

const STARTS = '2027-01-15T22:00:00.000Z';
const DEADLINE = '2027-01-14T22:00:00.000Z';

const creatorRow = (over: Partial<SurpriseRow> = {}): SurpriseRow => ({
  surprise_id: 's1',
  reservation_id: 'rq1',
  my_role: 'criador',
  status: 'aguardando_convidado',
  surprise_type: 'aniversario',
  creator_note: null,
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
  can_cancel: false,
  created_at: '2027-01-13T22:00:00.000Z',
  updated_at: '2027-01-13T22:00:00.000Z',
  can_create_again: false,
  ...over,
});

const declined = (over: Partial<SurpriseRow> = {}) =>
  creatorRow({
    status: 'recusada_restaurante',
    decline_reason: 'sem_estrutura_no_horario',
    invitee_limits: ['nada_em_publico', 'sem_musica_ao_vivo'],
    can_create_again: true,
    ...over,
  });

const menuRow = (id: string, name: string, cents: number, cat = 'Sobremesas'): MenuRow => ({
  category_id: `c-${cat}`,
  category_name: cat,
  category_position: 1,
  item_id: id,
  item_name: name,
  description: '',
  price_cents: cents,
  tags: [],
  photo_path: null,
  item_position: 1,
  updated_at: '2027-01-10T12:00:00.000Z',
});

beforeEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  mockPush.mockReset();
  mockBack.mockReset();
  m.menu.mockResolvedValue([
    menuRow('i1', 'Cartola fictícia', 2490),
    menuRow('i2', 'Bolo de rolo fictício', 1800),
  ]);
});

async function pickFood() {
  await fireEvent.press(screen.getByRole('radio', { name: 'Comida especial' }));
  return screen.findByRole('radio', { name: /Cartola fictícia/ });
}

describe('Prato opcional do cardápio (D20-03)', () => {
  beforeEach(() => {
    mockParams = { reservationId: 'rq1', name: 'Bia', other: 'u2', restaurantId: 'r1' };
  });

  it('só aparece em comida especial e lista os itens do restaurante da reserva', async () => {
    await render(<PlanSurpriseScreen />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Aniversário' }));
    expect(screen.queryByText('Escolher um prato do cardápio (opcional)')).toBeNull();
    expect(m.menu).not.toHaveBeenCalled();

    await pickFood();
    expect(m.menu).toHaveBeenCalledWith('r1');
    expect(screen.getByText('Escolher um prato do cardápio (opcional)')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Sem prato' })).toBeSelected();
    expect(screen.getByRole('radio', { name: /Bolo de rolo fictício, 18 reais/ })).toBeTruthy();
    expect(screen.getByText('R$ 24,90')).toBeTruthy();
  });

  it('prato escolhido aparece na revisão e vai para create_surprise', async () => {
    m.create.mockResolvedValue('s1');
    await render(<PlanSurpriseScreen />);
    await fireEvent.press(await pickFood());
    expect(screen.getByRole('radio', { name: /Cartola fictícia/ })).toBeSelected();
    await fireEvent.press(screen.getByRole('button', { name: 'Revisar' }));
    expect(screen.getByText('Prato do cardápio')).toBeTruthy();
    expect(screen.getByText('Cartola fictícia')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar convite de surpresa' }));
    expect(m.create).toHaveBeenCalledWith({
      reservationId: 'rq1',
      type: 'comida_especifica',
      note: '',
      menuItemId: 'i1',
    });
  });

  it('trocar para outro tipo não envia o prato', async () => {
    m.create.mockResolvedValue('s1');
    await render(<PlanSurpriseScreen />);
    await fireEvent.press(await pickFood());
    await fireEvent.press(screen.getByRole('radio', { name: 'Aniversário' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Revisar' }));
    expect(screen.queryByText('Prato do cardápio')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar convite de surpresa' }));
    expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ menuItemId: null }));
  });

  it('sem escolher prato: revisão diz "Sem prato escolhido" e envia null', async () => {
    m.create.mockResolvedValue('s1');
    await render(<PlanSurpriseScreen />);
    await pickFood();
    await fireEvent.press(screen.getByRole('button', { name: 'Revisar' }));
    expect(screen.getByText('Sem prato escolhido')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar convite de surpresa' }));
    expect(m.create).toHaveBeenCalledWith(expect.objectContaining({ menuItemId: null }));
  });

  it('invalid_item: aviso neutro, volta à escolha, tira o prato e recarrega o cardápio', async () => {
    m.create.mockRejectedValueOnce({ message: 'invalid_item' });
    await render(<PlanSurpriseScreen />);
    await fireEvent.press(await pickFood());
    await fireEvent.press(screen.getByRole('button', { name: 'Revisar' }));
    m.menu.mockResolvedValue([menuRow('i2', 'Bolo de rolo fictício', 1800)]);
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar convite de surpresa' }));
    expect(await screen.findByText(/Esse prato não está mais disponível no cardápio/)).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
    await waitFor(() => expect(m.menu).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('radio', { name: 'Sem prato' })).toBeSelected();
    expect(screen.queryByRole('radio', { name: /Cartola fictícia/ })).toBeNull();
  });

  it('falha ao carregar o cardápio não impede seguir sem prato', async () => {
    m.menu.mockRejectedValueOnce(new Error('rede'));
    await render(<PlanSurpriseScreen />);
    await fireEvent.press(screen.getByRole('radio', { name: 'Comida especial' }));
    expect(await screen.findByText(/Você pode continuar sem prato/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Revisar' })).toBeEnabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByRole('radio', { name: /Cartola fictícia/ })).toBeTruthy();
  });

  it('ajuste mantém o prato escolhido antes e permite trocar', async () => {
    mockParams = { ...mockParams, edit: '1' };
    m.load.mockResolvedValue(
      creatorRow({
        status: 'ajuste_necessario',
        can_edit: true,
        surprise_type: 'comida_especifica',
        menu_item_id: 'i1',
        menu_item_name: 'Cartola fictícia',
        invitee_limits: ['sem_alcool'],
      }),
    );
    m.update.mockResolvedValue(undefined);
    await render(<PlanSurpriseScreen />);
    expect(await screen.findByRole('radio', { name: /Cartola fictícia/ })).toBeSelected();
    await fireEvent.press(screen.getByRole('radio', { name: /Bolo de rolo fictício/ }));
    await fireEvent.press(screen.getByRole('button', { name: 'Revisar' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar ajuste' }));
    expect(m.update).toHaveBeenCalledWith({
      surpriseId: 's1',
      type: 'comida_especifica',
      note: '',
      menuItemId: 'i2',
    });
  });

  it('nota ocultada pela moderação: o ajuste avisa que ela não será reenviada (nit GK #35)', async () => {
    mockParams = { ...mockParams, edit: '1' };
    m.load.mockResolvedValue(
      creatorRow({ status: 'ajuste_necessario', can_edit: true, creator_note_hidden: true }),
    );
    await render(<PlanSurpriseScreen />);
    expect(await screen.findByText(/ocultada pela moderação e não será reenviada/)).toBeTruthy();
  });
});

describe('Planejar outra ideia (D20-04/05)', () => {
  beforeEach(() => {
    mockParams = { reservationId: 'rq1', name: 'Bia', other: 'u2', restaurantId: 'r1' };
  });

  it('status: botão só depois de recusa do restaurante com can_create_again', async () => {
    m.load.mockResolvedValue(declined());
    await render(<SurpriseStatusScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Planejar outra ideia' }));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/surprise/plan',
      params: {
        reservationId: 'rq1',
        name: 'Bia',
        other: 'u2',
        restaurantId: 'r1',
        startsAt: STARTS,
        again: '1',
      },
    });
    expect(screen.getByText(/não recebe um novo convite/)).toBeTruthy();
  });

  it.each([
    ['servidor diz que não dá', declined({ can_create_again: false })],
    ['campo ausente (resposta antiga)', declined({ can_create_again: undefined })],
    ['cancelada pelo criador', declined({ status: 'cancelada' })],
    ['recusada pelo convidado', declined({ status: 'recusada_convidado' })],
  ])('sem botão: %s', async (_label, row) => {
    m.load.mockResolvedValue(row);
    await render(<SurpriseStatusScreen />);
    await screen.findByText('Sua surpresa');
    expect(screen.queryByRole('button', { name: 'Planejar outra ideia' })).toBeNull();
  });

  it('card do encontro também oferece a nova ideia; toque duplo abre uma tela só', async () => {
    m.load.mockResolvedValue(declined());
    await render(
      <SurpriseEntry
        reservationId="rq1"
        startsAt={STARTS}
        person="Bia"
        otherId="u2"
        refreshKey={0}
        restaurantId="r1"
      />,
    );
    const btn = await screen.findByRole('button', { name: 'Planejar outra ideia' });
    await act(async () => {
      fireEvent.press(btn);
      fireEvent.press(btn);
    });
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith({
      pathname: '/surprise/plan',
      params: expect.objectContaining({ again: '1', restaurantId: 'r1' }),
    });
  });

  it('mostra os limites herdados e desativa os tipos em conflito com explicação', async () => {
    mockParams = { ...mockParams, again: '1' };
    m.load.mockResolvedValue(declined());
    await render(<PlanSurpriseScreen />);
    expect(await screen.findByText('Planejar outra ideia')).toBeTruthy();
    expect(screen.getByText('Limites de Bia')).toBeTruthy();
    expect(screen.getByText(/• Nada em público/)).toBeTruthy();
    // D20-01: pedido de namoro × nada em público; e música × sem música ao vivo
    expect(screen.getByRole('radio', { name: 'Pedido de namoro' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Música' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'Decoração' })).toBeEnabled();
    expect(
      screen.getByText(/"Pedido de namoro" está desativado: Bia marcou "Nada em público/),
    ).toBeTruthy();
    expect(
      screen.getByText(/"Música" está desativado: Bia marcou "Sem música ao vivo"/),
    ).toBeTruthy();
  });

  it('envia a nova ideia por create_surprise (com prato) e avisa que vai direto ao restaurante', async () => {
    mockParams = { ...mockParams, again: '1' };
    m.load.mockResolvedValue(declined());
    m.create.mockResolvedValue('s2');
    await render(<PlanSurpriseScreen />);
    await screen.findByText('Limites de Bia');
    await fireEvent.press(await pickFood());
    await fireEvent.press(screen.getByRole('button', { name: 'Revisar' }));
    expect(screen.getByText(/não recebe um novo convite/)).toBeTruthy();
    expect(screen.getByText(/Esta é a última tentativa/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar nova ideia ao restaurante' }));
    expect(m.create).toHaveBeenCalledWith({
      reservationId: 'rq1',
      type: 'comida_especifica',
      note: '',
      menuItemId: 'i1',
    });
    expect(mockBack).toHaveBeenCalled();
  });

  it.each([
    ['surprise_exists', /Não dá para planejar outra ideia para este encontro/],
    ['conflicts_with_limits', /não combina com os limites que já foram marcados/],
    ['too_late', /até 12 horas antes/],
    ['rate_limited', /limite de surpresas/],
    ['erro_desconhecido', /Não foi possível concluir/],
  ])('erro %s → mensagem neutra', async (code, text) => {
    mockParams = { ...mockParams, again: '1' };
    m.load.mockResolvedValue(declined());
    m.create.mockRejectedValue({ message: code });
    await render(<PlanSurpriseScreen />);
    await screen.findByText('Limites de Bia');
    await fireEvent.press(screen.getByRole('radio', { name: 'Aniversário' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Revisar' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar nova ideia ao restaurante' }));
    expect(await screen.findByText(text)).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it.each([
    ['sem can_create_again', declined({ can_create_again: false })],
    ['convidado abrindo a rota', { ...declined(), my_role: 'convidado' as const }],
    ['sem surpresa', null],
  ])('again=1 %s → mensagem neutra, sem formulário', async (_l, row) => {
    mockParams = { ...mockParams, again: '1' };
    m.load.mockResolvedValue(row);
    await render(<PlanSurpriseScreen />);
    expect(
      await screen.findByText('Não dá para planejar outra ideia para este encontro.'),
    ).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'Aniversário' })).toBeNull();
  });
});

describe('Convidado: nada muda com a nova ideia (D20-05)', () => {
  /** Linha do convidado como a RPC devolve: id e criação da tentativa 1, campos do criador nulos. */
  const inviteeRow = (over: Partial<SurpriseRow> = {}): SurpriseRow => ({
    ...creatorRow(),
    my_role: 'convidado',
    status: 'aguardando_confirmacao',
    surprise_type: null,
    creator_note: null,
    creator_note_hidden: null,
    updated_at: null,
    can_cancel: false,
    can_respond: false,
    can_revoke: true,
    invitee_limits: ['nada_em_publico'],
    invitee_note: 'Mesa discreta',
    can_create_again: null,
    ...over,
  });

  beforeEach(() => {
    mockParams = { reservationId: 'rq1', name: 'Rafa', other: 'u1', restaurantId: 'r1' };
  });

  /** Árvore renderizada sem elementos React em props (ex.: RefreshControl) e sem funções. */
  function serialize(tree: unknown): string {
    return JSON.stringify(tree, (k, v: unknown) =>
      k === 'refreshControl' || k.startsWith('_') || typeof v === 'function' ? undefined : v,
    );
  }

  async function snapshotEntry(row: SurpriseRow) {
    m.load.mockResolvedValue(row);
    const r = await render(
      <SurpriseEntry
        reservationId="rq1"
        startsAt={STARTS}
        person="Rafa"
        otherId="u1"
        refreshKey={0}
        restaurantId="r1"
      />,
    );
    await screen.findByText('Há uma surpresa para você');
    const json = serialize(r.toJSON());
    await r.unmount();
    return json;
  }

  async function snapshotStatus(row: SurpriseRow) {
    m.load.mockResolvedValue(row);
    const r = await render(<SurpriseStatusScreen />);
    await screen.findByText('Há uma surpresa para você');
    const json = serialize(r.toJSON());
    await r.unmount();
    return json;
  }

  // Antes (tentativa 1 aceita, esperando o restaurante), depois da recusa do restaurante e depois da
  // tentativa 2: a RPC devolve a mesma linha. Mesmo com campos do criador vazando por engano, nada muda.
  // GK39-3: `before` e `afterRetry` são a MESMA fixture de propósito. Quem garante que a RPC
  // devolve a mesma linha ao convidado antes e depois da nova tentativa é o servidor (pgTAP 13,
  // supabase/tests/database/13_m8_d20_surprise_adjustments.test.sql); aqui o app só prova que,
  // recebendo a mesma linha (ou uma com campos do criador vazados), renderiza igual.
  const before = inviteeRow();
  const afterRetry = inviteeRow();
  const leaked = inviteeRow({
    surprise_type: 'comida_especifica',
    menu_item_id: 'i1',
    menu_item_name: 'Cartola fictícia',
    decline_reason: 'sem_estrutura_no_horario',
    can_create_again: true,
    updated_at: '2027-01-14T10:00:00.000Z',
  });

  it('card do encontro renderiza idêntico antes e depois da nova ideia', async () => {
    const a = await snapshotEntry(before);
    const b = await snapshotEntry(afterRetry);
    const c = await snapshotEntry(leaked);
    expect(b).toBe(a);
    expect(c).toBe(a);
  });

  it('tela de status renderiza idêntica; sem aviso de novo convite nem botão de nova ideia', async () => {
    const a = await snapshotStatus(before);
    const c = await snapshotStatus(leaked);
    expect(c).toBe(a);
    m.load.mockResolvedValue(leaked);
    await render(<SurpriseStatusScreen />);
    await screen.findByText('Há uma surpresa para você');
    expect(screen.queryByText(/nova ideia|novo convite|outra ideia/i)).toBeNull();
    expect(screen.queryByText(/Cartola/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Aceitar' })).toBeNull();
    // mesma ação, mesmo id estável (s1) para revogar
    expect(screen.getByRole('button', { name: 'Não quero mais a surpresa' })).toBeTruthy();
  });
});
