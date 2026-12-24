import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AccessibilityInfo } from 'react-native';
import MatchesScreen from '@/app/(tabs)/matches';
import { loadMatches, type MatchSummary } from '@/lib/discovery';
import { useMyMatchSignals } from '@/lib/use-match-signals';
import { settleReads, trackRead } from '@/lib/read-sync';

let mockFocus: (() => void) | null = null;
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: jest.fn(), navigate: jest.fn() },
    useFocusEffect: (cb: () => void) => {
      mockFocus = cb;
      useEffect(() => cb(), [cb]);
    },
  };
});
jest.mock('@/lib/discovery', () => ({
  loadMatches: jest.fn(),
  photoUrl: jest.fn().mockResolvedValue(null),
}));
// M10-D: a lista assina os sinais sem conteúdo dos matches da pessoa. O hook (foco, debounce de
// 400 ms, blur) é testado em realtime.test.tsx; aqui só o que a tela faz com o aviso.
let mockOnSignals: ((kinds: readonly string[]) => void) | null = null;
jest.mock('@/lib/use-match-signals', () => ({
  useMyMatchSignals: jest.fn(
    (_me: string | undefined, onChange: (k: readonly string[]) => void) => {
      mockOnSignals = onChange;
      return 'live';
    },
  ),
}));
jest.mock('@/providers/session', () => ({
  useSession: () => ({ session: { user: { id: 'eu-sintetico' } } }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const matches = loadMatches as jest.Mock;
const push = router.push as jest.Mock;

// Fixtures sintéticas (regra 9). Campos do get_my_matches do M10-A.
const m = (id: string, name: string, over: Partial<MatchSummary> = {}): MatchSummary => ({
  match_id: id,
  other_id: `o-${id}`,
  display_name: name,
  photo_path: null,
  created_at: '2026-12-20T12:00:00Z',
  last_message_at: null,
  last_message_body: null,
  last_message_mine: false,
  unread_count: 0,
  has_unread: false,
  game_pending_for_me: false,
  ...over,
});
const said = (body: string, mine: boolean, unread = 0): Partial<MatchSummary> => ({
  last_message_at: new Date().toISOString(),
  last_message_body: body,
  last_message_mine: mine,
  unread_count: unread,
  has_unread: unread > 0,
});

beforeEach(() => {
  jest.clearAllMocks();
  mockFocus = null;
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
});

describe('Matches (UX-4)', () => {
  it('novos matches no carrossel e conversas com prévia; tocar abre o destino certo', async () => {
    matches.mockResolvedValue([
      m('m1', 'Ana Teste'),
      m('m2', 'Bia Teste', said('Bora no sábado?', true)),
    ]);
    await render(<MatchesScreen />);
    expect(await screen.findByRole('header', { name: 'Novos matches' })).toBeTruthy();
    expect(screen.getByText('Ana')).toBeTruthy();
    const convo = screen.getByRole('button', {
      name: /^Conversa com Bia Teste\. Você: Bora no sábado\?/,
    });
    // sem não lidas: nada de contador
    expect(screen.queryByLabelText(/não lida/)).toBeNull();
    expect(screen.queryByTestId('unread-m2')).toBeNull();

    await fireEvent.press(convo);
    expect(push).toHaveBeenCalledWith({
      pathname: '/chat/[id]',
      params: { id: 'm2', name: 'Bia Teste', other: 'o-m2' },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Ana Teste, match novo. Ver match' }));
    expect(push).toHaveBeenLastCalledWith({ pathname: '/match/[id]', params: { id: 'm1' } });
  });

  it('M13-15 (QA63-4): mesmo com bloco food na linha, Matches não mostra o rótulo', async () => {
    const food = {
      cuisines: [
        { key: 'nordestina', label: 'Nordestina', common: false },
        { key: 'japonesa', label: 'Japonesa', common: false },
      ],
      outing_styles: [{ key: 'boteco', label: 'Boteco descontraído', common: false }],
    };
    // o get_my_matches não traz food hoje; uma linha "com sobra" não pode virar rótulo
    matches.mockResolvedValue([
      { ...m('m1', 'Ana Teste'), food } as MatchSummary,
      { ...m('m2', 'Bia Teste', said('Oi!', false)), food } as MatchSummary,
    ]);
    await render(<MatchesScreen />);
    expect(await screen.findByRole('header', { name: 'Novos matches' })).toBeTruthy();
    expect(screen.getAllByText(/Bia Teste/).length).toBeGreaterThan(0);
    const label = /Paladar|Identidade gastronômica|Por que este rótulo/;
    expect(screen.queryAllByText(label, { includeHiddenElements: true })).toHaveLength(0);
    expect(screen.queryAllByLabelText(label, { includeHiddenElements: true })).toHaveLength(0);
  });

  it('uma consulta só: a última mensagem vem do get_my_matches (UX4-OQ-02)', async () => {
    matches.mockResolvedValue([m('m2', 'Bia Teste', said('Oi!', false))]);
    await render(<MatchesScreen />);
    expect(await screen.findByText('Oi!')).toBeTruthy();
    expect(matches).toHaveBeenCalledTimes(1);
  });

  it('só matches novos: convida a mandar a primeira mensagem', async () => {
    matches.mockResolvedValue([m('m1', 'Ana Teste')]);
    await render(<MatchesScreen />);
    expect(await screen.findByText(/mandar a primeira mensagem/)).toBeTruthy();
    expect(screen.queryByRole('header', { name: 'Conversas' })).toBeNull();
  });

  it('vazio: estado com CTA para Descobrir', async () => {
    matches.mockResolvedValue([]);
    await render(<MatchesScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Ir para Descobrir' }));
    expect(router.navigate).toHaveBeenCalledWith('/');
    // M12-A: ilustração de pratos da marca (decorativa), não um ícone solto
    expect(screen.getByTestId('plate-scene-matches', { includeHiddenElements: true })).toBeTruthy();
  });

  it('falha ao carregar matches: erro e "Tentar novamente"', async () => {
    matches.mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce([]);
    await render(<MatchesScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByText('Nenhum match ainda')).toBeTruthy();
  });
});

describe('M10-B: não lidas e jogo pendente na lista', () => {
  it('QA #49 P3-4: espera a marca de leitura em andamento antes de recarregar', async () => {
    let done!: () => void;
    trackRead(new Promise<void>((r) => (done = r)));
    matches.mockResolvedValue([m('m2', 'Bia Teste', said('Oi', false, 0))]);
    await render(<MatchesScreen />);
    await act(async () => {});
    expect(matches).not.toHaveBeenCalled();
    await act(async () => done());
    expect(await screen.findByText('Oi')).toBeTruthy();
    expect(matches).toHaveBeenCalledTimes(1);
  });

  it('contador de não lidas no visual e no nome acessível; jogo pendente anunciado', async () => {
    matches.mockResolvedValue([
      m('m2', 'Bia Teste', { ...said('Chegou?', false, 3), game_pending_for_me: true }),
      m('m3', 'Caio Teste', said('Tudo certo', false, 1)),
    ]);
    await render(<MatchesScreen />);
    expect(
      await screen.findByRole('button', {
        name: /^Conversa com Bia Teste\. 3 mensagens não lidas\. Pergunta do jogo esperando você\. Chegou\?/,
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /^Conversa com Caio Teste\. 1 mensagem não lida\./ }),
    ).toBeTruthy();
    expect(screen.getByTestId('unread-m2', { includeHiddenElements: true })).toHaveTextContent('3');
    expect(screen.getByTestId('game-pending-m2', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByTestId('game-pending-m3', { includeHiddenElements: true })).toBeNull();
  });

  it('teto do servidor (99) aparece como 99+', async () => {
    matches.mockResolvedValue([m('m2', 'Bia Teste', said('Oi', false, 99))]);
    await render(<MatchesScreen />);
    expect(
      await screen.findByRole('button', { name: /Mais de 99 mensagens não lidas/ }),
    ).toBeTruthy();
    expect(screen.getByTestId('unread-m2', { includeHiddenElements: true })).toHaveTextContent(
      '99+',
    );
  });

  it('match novo com pergunta do jogo esperando: aparece no rótulo do carrossel', async () => {
    matches.mockResolvedValue([m('m1', 'Ana Teste', { game_pending_for_me: true })]);
    await render(<MatchesScreen />);
    expect(
      await screen.findByRole('button', {
        name: 'Ana Teste, match novo, pergunta do jogo esperando você. Ver match',
      }),
    ).toBeTruthy();
  });

  it('GK29-3: recarga falha com dados na tela — lista fica e aparece aviso discreto', async () => {
    matches.mockResolvedValueOnce([m('m2', 'Bia Teste', said('Oi', false, 2))]);
    await render(<MatchesScreen />);
    expect(await screen.findByText('Oi')).toBeTruthy();
    matches.mockRejectedValueOnce(new Error('rede'));
    await act(async () => {
      mockFocus?.();
    });
    expect(
      await screen.findByText(
        'Não foi possível atualizar seus matches. Puxe para baixo para tentar de novo.',
      ),
    ).toBeTruthy();
    expect(screen.getByText('Oi')).toBeTruthy();
    // voltar à tela com rede: o aviso some e o contador vem do servidor de novo (já lida)
    matches.mockResolvedValueOnce([m('m2', 'Bia Teste', said('Oi', false, 0))]);
    await act(async () => {
      mockFocus?.();
    });
    expect(screen.queryByText(/Não foi possível atualizar seus matches/)).toBeNull();
    expect(screen.queryByTestId('unread-m2', { includeHiddenElements: true })).toBeNull();
  });
});

describe('M10-D: lista viva pelos sinais sem conteúdo', () => {
  it('assina com a própria conta; o aviso (só o tipo) recarrega get_my_matches e o contador muda', async () => {
    matches.mockResolvedValue([m('m2', 'Bia Teste', said('Oi', false, 1))]);
    await render(<MatchesScreen />);
    expect(await screen.findByText('Oi')).toBeTruthy();
    expect(useMyMatchSignals).toHaveBeenCalledWith('eu-sintetico', expect.any(Function));
    const before = matches.mock.calls.length;
    matches.mockResolvedValue([m('m2', 'Bia Teste', said('Tudo bem?', false, 2))]);
    await act(async () => mockOnSignals!(['mensagem', 'jogo']));
    expect(await screen.findByText('Tudo bem?')).toBeTruthy();
    expect(
      screen.getByRole('button', { name: /^Conversa com Bia Teste\. 2 mensagens não lidas\./ }),
    ).toBeTruthy();
    expect(matches.mock.calls.length - before).toBe(1); // um aviso agrupado = 1 leitura
  });
});

describe('read-sync', () => {
  it('settleReads: resolve na hora sem nada pendente, espera falhas e respeita o teto', async () => {
    await expect(settleReads()).resolves.toBeUndefined();
    const failing = trackRead(Promise.reject(new Error('rede')));
    failing.catch(() => undefined);
    await expect(settleReads()).resolves.toBeUndefined();
    trackRead(new Promise(() => undefined)); // nunca termina
    const t0 = Date.now();
    await settleReads(50);
    expect(Date.now() - t0).toBeLessThan(1000);
  });
});
