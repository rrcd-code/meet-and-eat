import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AccessibilityInfo, FlatList, Keyboard } from 'react-native';
import ChatScreen from '@/app/chat/[id]';
import { loadIcebreakers, loadMessages } from '@/lib/chat';
import {
  answerGame,
  loadGameCatalog,
  loadGames,
  loadMatchLikeComments,
  sendGame,
  type MatchLikeComment,
} from '@/lib/game';
import type { Game } from '@/lib/game-rules';
import { subscribeMatchSignals } from '@/lib/realtime';
import { loadProfileCard, type PublicCard } from '@/lib/profile-extras';
import { GameCard } from '@/ui/GameCard';

// Marco 9-E: jogo de perguntas com revelação no chat e "Comentário da curtida" (US-65).
// Fixtures sintéticas (regra 9): pessoas, ids e textos fictícios.
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: jest.fn(), back: jest.fn() },
    useLocalSearchParams: () => ({ id: 'm1', name: 'Bia Teste', other: 'u2' }),
    useFocusEffect: (cb: () => void) => useEffect(() => cb(), [cb]),
  };
});
// tempo real fora deste arquivo (ver chat-live.test.tsx): canal que nunca confirma
jest.mock('@/lib/realtime', () => ({
  ...jest.requireActual('@/lib/realtime'),
  subscribeMatchSignals: jest.fn(() => () => undefined),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/chat', () => {
  const actual = jest.requireActual('@/lib/chat');
  return {
    MAX_MESSAGE: actual.MAX_MESSAGE,
    mergeMessages: actual.mergeMessages,
    loadMessages: jest.fn(),
    loadIcebreakers: jest.fn(),
    sendMessage: jest.fn(),
    markMatchRead: jest.fn().mockResolvedValue(0),
  };
});
jest.mock('@/lib/game', () => ({
  loadGames: jest.fn(),
  loadGameCatalog: jest.fn(),
  sendGame: jest.fn(),
  answerGame: jest.fn(),
  loadMatchLikeComments: jest.fn(),
}));
jest.mock('@/lib/profile-extras', () => ({ loadProfileCard: jest.fn() }));
jest.mock('@/lib/discovery', () => ({
  unmatch: jest.fn().mockResolvedValue(undefined),
  blockUser: jest.fn().mockResolvedValue(undefined),
  isRateLimited: (e: { code?: string }) => e?.code === '53400',
  photoUrl: jest.fn((p: string) => Promise.resolve(`https://signed.test/${p}`)),
}));
jest.mock('@/providers/session', () => ({
  useSession: () => ({ session: { user: { id: 'eu-sintetico' } } }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const m = {
  messages: jest.mocked(loadMessages),
  ice: jest.mocked(loadIcebreakers),
  games: jest.mocked(loadGames),
  catalog: jest.mocked(loadGameCatalog),
  send: jest.mocked(sendGame),
  answer: jest.mocked(answerGame),
  comments: jest.mocked(loadMatchLikeComments),
  card: jest.mocked(loadProfileCard),
};
const biz = (message: string) => ({ message, code: 'P0001' });

const nowIso = new Date().toISOString();
const game = (over: Partial<Game> = {}): Game => ({
  game_id: 'g1',
  question_key: 'cafe',
  question: 'Como você toma seu café?',
  sent_by_me: false,
  status: 'aguardando',
  my_answer: null,
  other_answer: null,
  pending_for_me: true,
  created_at: nowIso,
  expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
  revealed_at: null,
  ...over,
});
const catalog = [
  { key: 'cafe', label: 'Como você toma seu café?' },
  { key: 'pimenta', label: 'Pimenta: até onde você vai?' },
  { key: 'domingo', label: 'Qual é o seu prato de domingo?' },
];

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  // uma mensagem já trocada: os quebra-gelos da conversa vazia (também "radio") não aparecem
  m.messages.mockResolvedValue([
    { id: 1, match_id: 'm1', sender_id: 'u2', body: 'Oi!', created_at: nowIso },
  ]);
  m.ice.mockResolvedValue([]);
  m.games.mockResolvedValue([]);
  m.catalog.mockResolvedValue(catalog);
  m.comments.mockResolvedValue([]);
});

/** Botão do jogo ao lado do campo de mensagem (US-88). */
async function openPicker() {
  await render(<ChatScreen />);
  const btn = await screen.findByTestId('composer-game');
  await waitFor(() => expect(btn.props.accessibilityState?.disabled).toBe(false));
  await fireEvent.press(btn);
  expect(await screen.findByText('Escolha uma pergunta')).toBeTruthy();
}

/** Renderiza o chat e espera o card do jogo aparecer na conversa. */
async function renderChat() {
  await render(<ChatScreen />);
  await waitFor(() => expect(m.games).toHaveBeenCalled());
  await waitFor(() => expect(screen.getByText('Oi!')).toBeTruthy());
}

describe('M11-J: o jogo vive dentro da conversa (US-88)', () => {
  it('não há mais ícone do jogo no topo nem a tela separada', async () => {
    m.games.mockResolvedValue([game()]);
    await renderChat();
    expect(screen.queryByTestId('open-game')).toBeNull();
    expect(screen.queryByLabelText(/^Jogo de perguntas, /)).toBeNull();
    expect(screen.queryByText(/Abrir o jogo de perguntas/)).toBeNull();
    // a folha separada (GameSheet) foi removida do app
    expect(() => jest.requireActual('@/ui/GameSheet')).toThrow(
      /Could not locate module @\/ui\/GameSheet/,
    );
    // o card já está na conversa, sem abrir nada
    expect(screen.getByTestId('game-responder')).toBeTruthy();
  });

  it('o botão fica ao lado do campo de mensagem, com rótulo para o TalkBack', async () => {
    await render(<ChatScreen />);
    const btn = await screen.findByTestId('composer-game');
    expect(btn.props.accessibilityLabel).toBe('Jogo de perguntas');
    expect(btn.props.accessibilityRole).toBe('button');
  });

  it('escolher da lista fechada e enviar: o card aparece na conversa', async () => {
    m.send.mockImplementation(async () => {
      m.games.mockResolvedValue([
        game({
          game_id: 'g9',
          question_key: 'pimenta',
          question: 'Pimenta: até onde você vai?',
          sent_by_me: true,
        }),
      ]);
      return 'g9';
    });
    await openPicker();
    const radios = screen.getAllByRole('radio');
    expect(radios.map((r) => r.props.accessibilityLabel)).toEqual(catalog.map((c) => c.label));
    await fireEvent.press(screen.getByRole('radio', { name: 'Pimenta: até onde você vai?' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar pergunta' }));
    await waitFor(() => expect(m.send).toHaveBeenCalledWith('m1', 'pimenta'));
    await waitFor(() => expect(screen.queryByText('Escolha uma pergunta')).toBeNull());
    const card = await screen.findByTestId('game-responder');
    expect(within(card).getByText('Pimenta: até onde você vai?')).toBeTruthy();
    expect(within(card).getByText('Você perguntou')).toBeTruthy();
  });

  it('"Surpreenda-me" deixa o servidor sortear (chave nula)', async () => {
    m.send.mockResolvedValue('g9');
    await openPicker();
    await fireEvent.press(screen.getByRole('button', { name: 'Surpreenda-me' }));
    await waitFor(() => expect(m.send).toHaveBeenCalledWith('m1', null));
  });

  it('perguntas já usadas na conversa não aparecem na lista', async () => {
    m.games.mockResolvedValue([
      game({
        status: 'revelada',
        my_answer: 'a',
        other_answer: 'b',
        pending_for_me: false,
        revealed_at: nowIso,
      }),
    ]);
    await openPicker();
    expect(screen.queryByRole('radio', { name: 'Como você toma seu café?' })).toBeNull();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
  });

  it('duplo toque em "Enviar pergunta": uma chamada só', async () => {
    let done!: (v: string) => void;
    m.send.mockReturnValue(new Promise((r) => (done = r)));
    await openPicker();
    await fireEvent.press(screen.getByRole('radio', { name: 'Pimenta: até onde você vai?' }));
    const btn = screen.getByRole('button', { name: 'Enviar pergunta' });
    await fireEvent.press(btn);
    await fireEvent.press(btn);
    expect(m.send).toHaveBeenCalledTimes(1);
    done('g9');
    await waitFor(() => expect(screen.queryByText('Escolha uma pergunta')).toBeNull());
  });
});

describe('Limite: botão indisponível com frase neutra visível (US-88, QA #54 P2)', () => {
  const NEUTRAL =
    'Por agora não dá para mandar outra pergunta nesta conversa. Tente de novo mais tarde.';

  it('pergunta minha ainda em jogo (1 aberta): tocar mostra a frase neutra na tela, sem abrir a escolha', async () => {
    m.games.mockResolvedValue([
      game({ sent_by_me: true, my_answer: 'Puro', pending_for_me: false }),
    ]);
    await renderChat();
    const btn = screen.getByTestId('composer-game');
    await waitFor(() =>
      expect(btn.props.accessibilityLabel).toBe('Jogo de perguntas, indisponível agora'),
    );
    expect(btn.props.accessibilityHint).toBe(NEUTRAL);
    // antes do toque, a frase não polui a conversa
    expect(screen.queryByTestId('game-limit-note')).toBeNull();
    await fireEvent.press(btn);
    // visível para quem enxerga (não só no hint do TalkBack)
    const note = await screen.findByTestId('game-limit-note');
    expect(within(note).getByText(NEUTRAL)).toBeTruthy();
    expect(note.props.accessibilityLiveRegion).toBe('polite');
    expect(m.catalog).not.toHaveBeenCalled();
    expect(screen.queryByText('Escolha uma pergunta')).toBeNull();
    expect(screen.queryByText(/ainda está em jogo|Amanhã tem mais|3 perguntas/)).toBeNull();
  });

  it('3 perguntas minhas hoje: mesmo botão desativado e mesma frase', async () => {
    const done = (id: string, key: string) =>
      game({
        game_id: id,
        question_key: key,
        sent_by_me: true,
        status: 'revelada',
        my_answer: 'a',
        other_answer: 'b',
        pending_for_me: false,
        revealed_at: nowIso,
      });
    m.games.mockResolvedValue([done('a', 'k1'), done('b', 'k2'), done('c', 'k3')]);
    await renderChat();
    const btn = screen.getByTestId('composer-game');
    await waitFor(() =>
      expect(btn.props.accessibilityLabel).toBe('Jogo de perguntas, indisponível agora'),
    );
    expect(btn.props.accessibilityHint).toBe(NEUTRAL);
    await fireEvent.press(btn);
    expect(within(await screen.findByTestId('game-limit-note')).getByText(NEUTRAL)).toBeTruthy();
    expect(screen.queryByText('Escolha uma pergunta')).toBeNull();
  });

  it('pergunta da outra pessoa em aberto não bloqueia o meu botão', async () => {
    m.games.mockResolvedValue([game()]);
    await renderChat();
    const btn = screen.getByTestId('composer-game');
    await waitFor(() => expect(btn.props.accessibilityState).toEqual({ disabled: false }));
    expect(btn.props.accessibilityLabel).toBe('Jogo de perguntas');
    await fireEvent.press(btn);
    expect(await screen.findByText('Escolha uma pergunta')).toBeTruthy();
    expect(screen.queryByTestId('game-limit-note')).toBeNull();
  });

  it('enquanto os jogos carregam, o botão fica desativado de verdade (QA #54 P3-2)', async () => {
    let finish!: (g: Game[]) => void;
    m.games.mockReturnValue(new Promise<Game[]>((r) => (finish = r)));
    await render(<ChatScreen />);
    const btn = await screen.findByTestId('composer-game');
    expect(btn.props.accessibilityState).toEqual({ disabled: true });
    await fireEvent.press(btn);
    expect(screen.queryByText('Escolha uma pergunta')).toBeNull();
    expect(screen.queryByTestId('game-limit-note')).toBeNull();
    expect(m.catalog).not.toHaveBeenCalled();
    await act(async () => finish([]));
    await waitFor(() => expect(btn.props.accessibilityState).toEqual({ disabled: false }));
  });

  it('o servidor recusa com game_limit: frase neutra, sem detalhe técnico', async () => {
    m.send.mockRejectedValue(biz('game_limit'));
    await openPicker();
    await fireEvent.press(screen.getByRole('button', { name: 'Surpreenda-me' }));
    expect(await screen.findByText(NEUTRAL)).toBeTruthy();
    expect(screen.queryByText(/game_limit/)).toBeNull();
  });
});

describe('Responder no card (US-90) e revelar (US-92)', () => {
  it('o card de quem precisa responder diz "Aguardando você"; título é header', async () => {
    m.games.mockResolvedValue([game()]);
    await renderChat();
    const card = screen.getByTestId('game-responder');
    expect(within(card).getByRole('header', { name: 'Jogo de perguntas' })).toBeTruthy();
    expect(within(card).getByText('Aguardando você')).toBeTruthy();
    expect(within(card).getByText('Bia Teste perguntou')).toBeTruthy();
  });

  it('responde no card com o texto aparado; o card vira "Aguardando" e o foco vai para o estado', async () => {
    const focus = jest
      .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
      .mockImplementation(() => undefined);
    m.games.mockResolvedValue([game()]);
    m.answer.mockImplementation(async () => {
      m.games.mockResolvedValue([game({ my_answer: 'Com leite.', pending_for_me: false })]);
      return 'aberta';
    });
    await renderChat();
    const field = screen.getByLabelText('Sua resposta');
    await fireEvent.changeText(field, '  Com   leite.  ');
    expect(screen.getByLabelText('10 de 200 caracteres')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar resposta' }));
    await waitFor(() => expect(m.answer).toHaveBeenCalledWith('g1', 'Com leite.'));
    const card = await screen.findByTestId('game-aguardando');
    expect(within(card).getByLabelText('Sua resposta (enviada): Com leite.')).toBeTruthy();
    expect(within(card).getByText(/Aguardando Bia Teste/)).toBeTruthy();
    expect(screen.queryByLabelText('Sua resposta')).toBeNull();
    await waitFor(() => expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus'));
  });

  it('duplo toque em "Enviar resposta": uma chamada só', async () => {
    let done!: (v: string) => void;
    m.games.mockResolvedValue([game()]);
    m.answer.mockReturnValue(new Promise((r) => (done = r)));
    await renderChat();
    await fireEvent.changeText(screen.getByLabelText('Sua resposta'), 'Puro');
    const btn = screen.getByRole('button', { name: 'Enviar resposta' });
    await fireEvent.press(btn);
    await fireEvent.press(btn);
    expect(m.answer).toHaveBeenCalledTimes(1);
    done('aberta');
    await waitFor(() => expect(m.games).toHaveBeenCalledTimes(2));
  });

  it('o "Enviar" do card não envia mensagem e o da mensagem não responde o jogo', async () => {
    const { sendMessage } = jest.requireMock('@/lib/chat') as { sendMessage: jest.Mock };
    m.games.mockResolvedValue([game()]);
    m.answer.mockResolvedValue('aberta');
    await renderChat();
    await fireEvent.changeText(screen.getByLabelText('Sua resposta'), 'Puro');
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar resposta' }));
    await waitFor(() => expect(m.answer).toHaveBeenCalled());
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('revelada: as duas respostas juntas no card, com nomes', async () => {
    m.games.mockResolvedValue([
      game({
        status: 'revelada',
        my_answer: 'Puro.',
        other_answer: 'Com canela.',
        pending_for_me: false,
        revealed_at: nowIso,
      }),
    ]);
    await renderChat();
    const card = screen.getByTestId('game-revelada');
    expect(within(card).getByText('Respostas reveladas')).toBeTruthy();
    expect(within(card).getByLabelText('Você: Puro.')).toBeTruthy();
    expect(within(card).getByLabelText('Bia Teste: Com canela.')).toBeTruthy();
  });

  it('erro de contato na resposta: mensagem pt-BR e o texto continua no card', async () => {
    m.games.mockResolvedValue([game()]);
    m.answer.mockRejectedValue(biz('answer_not_allowed'));
    await renderChat();
    await fireEvent.changeText(screen.getByLabelText('Sua resposta'), 'me chama no insta');
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar resposta' }));
    expect(
      await screen.findByText(
        'Não use contatos, links, @ ou nomes de redes sociais. Combine pelo chat.',
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText('Sua resposta').props.value).toBe('me chama no insta');
  });

  it('vencida sem revelação: "Jogo encerrado", sem campo e sem a resposta do outro', async () => {
    m.games.mockResolvedValue([
      game({ status: 'expirada', pending_for_me: false, my_answer: 'Puro', other_answer: 'Vazou' }),
    ]);
    await renderChat();
    const card = screen.getByTestId('game-expirada');
    expect(within(card).getByText(/Jogo encerrado/)).toBeTruthy();
    expect(within(card).getByLabelText('Sua resposta: Puro')).toBeTruthy();
    expect(screen.queryByText('Vazou')).toBeNull();
    expect(screen.queryByLabelText('Sua resposta')).toBeNull();
  });
});

describe('Sem vazamento antes da revelação (§8.3-1)', () => {
  it('linha "maliciosa" com other_answer e sem revealed_at: nada da resposta do outro aparece', async () => {
    m.games.mockResolvedValue([
      game({ my_answer: 'Puro.', other_answer: 'SEGREDO-DO-OUTRO', pending_for_me: false }),
      game({
        game_id: 'g2',
        question_key: 'pimenta',
        status: 'revelada', // diz revelada mas sem revealed_at
        my_answer: 'Muita.',
        other_answer: 'OUTRO-SEGREDO',
        pending_for_me: false,
        revealed_at: null,
      }),
    ]);
    await renderChat();
    expect(screen.getAllByTestId('game-aguardando')).toHaveLength(2);
    expect(screen.queryByTestId('game-revelada')).toBeNull();
    expect(screen.queryByText(/SEGREDO/)).toBeNull();
    expect(screen.queryByLabelText(/SEGREDO/)).toBeNull();
  });
});

/** Textos visíveis na ordem em que aparecem na tela. */
function visibleTexts(): string[] {
  const out: string[] = [];
  const walk = (n: unknown) => {
    if (n == null) return;
    if (typeof n === 'string') return void out.push(n);
    if (Array.isArray(n)) return n.forEach(walk);
    ((n as { children?: unknown[] }).children ?? []).forEach(walk);
  };
  walk(screen.toJSON());
  return out;
}
const pos = (texts: string[], t: string) => {
  const i = texts.indexOf(t);
  expect(i).toBeGreaterThan(-1);
  return i;
};

describe('Linha do tempo (US-89, D-28)', () => {
  const at = (min: number) => new Date(Date.now() - (60 - min) * 60_000).toISOString();

  it('mensagem, jogo, mensagem: o card fica entre as duas, pelo created_at', async () => {
    m.messages.mockResolvedValue([
      { id: 1, match_id: 'm1', sender_id: 'u2', body: 'Oi!', created_at: at(1) },
      { id: 2, match_id: 'm1', sender_id: 'eu-sintetico', body: 'Tudo bem?', created_at: at(3) },
    ]);
    m.games.mockResolvedValue([game({ created_at: at(2) })]);
    await renderChat();
    const t = visibleTexts();
    expect(pos(t, 'Oi!')).toBeLessThan(pos(t, 'Como você toma seu café?'));
    expect(pos(t, 'Como você toma seu café?')).toBeLessThan(pos(t, 'Tudo bem?'));
  });

  it('a revelação atualiza o card no lugar: mesma posição, sem duplicar', async () => {
    m.messages.mockResolvedValue([
      { id: 1, match_id: 'm1', sender_id: 'u2', body: 'Oi!', created_at: at(1) },
      { id: 2, match_id: 'm1', sender_id: 'eu-sintetico', body: 'Tudo bem?', created_at: at(3) },
    ]);
    m.games.mockResolvedValue([
      game({ created_at: at(2), my_answer: 'Puro.', pending_for_me: false }),
    ]);
    m.answer.mockResolvedValue('aberta');
    await renderChat();
    expect(screen.getByTestId('game-aguardando')).toBeTruthy();
    m.games.mockResolvedValue([
      game({
        created_at: at(2),
        status: 'revelada',
        my_answer: 'Puro.',
        other_answer: 'Com canela.',
        pending_for_me: false,
        revealed_at: at(10),
      }),
    ]);
    // sinal "jogo" (sem conteúdo) → recarrega pela RPC; duas vezes, para provar que não duplica
    const onSignal = jest.mocked(subscribeMatchSignals).mock.calls.at(-1)![1];
    await act(async () => onSignal('jogo'));
    await act(async () => onSignal('jogo'));
    await screen.findByTestId('game-revelada');
    expect(screen.getAllByText('Como você toma seu café?')).toHaveLength(1);
    const t = visibleTexts();
    expect(pos(t, 'Oi!')).toBeLessThan(pos(t, 'Com canela.'));
    expect(pos(t, 'Com canela.')).toBeLessThan(pos(t, 'Tudo bem?'));
  });
});

describe('Teclado e rolagem ao responder um card (QA #54 P3)', () => {
  const at = (min: number) => new Date(Date.now() - (60 - min) * 60_000).toISOString();
  let toEnd: jest.SpyInstance;
  let toIndex: jest.SpyInstance;
  beforeEach(() => {
    toEnd = jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(() => undefined);
    toIndex = jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => undefined);
  });
  afterEach(() => {
    toEnd.mockRestore();
    toIndex.mockRestore();
  });

  async function chatWithCardInTheMiddle() {
    m.messages.mockResolvedValue([
      { id: 1, match_id: 'm1', sender_id: 'u2', body: 'Oi!', created_at: at(1) },
      { id: 2, match_id: 'm1', sender_id: 'u2', body: 'Bora?', created_at: at(3) },
    ]);
    m.games.mockResolvedValue([game({ created_at: at(2) })]);
    await renderChat();
    // [Hoje, Oi!, card, Bora?] → o card é o índice 2
    return screen.getByTestId('chat-list');
  }

  it('mensagem nova enquanto a pessoa digita no card: não desce para o fim, mantém o card', async () => {
    const listEl = await chatWithCardInTheMiddle();
    await fireEvent(screen.getByLabelText('Sua resposta'), 'focus');
    toEnd.mockClear();
    toIndex.mockClear();
    m.messages.mockResolvedValue([
      { id: 1, match_id: 'm1', sender_id: 'u2', body: 'Oi!', created_at: at(1) },
      { id: 2, match_id: 'm1', sender_id: 'u2', body: 'Bora?', created_at: at(3) },
      { id: 3, match_id: 'm1', sender_id: 'u2', body: 'Chegou', created_at: at(4) },
    ]);
    const onSignal = jest.mocked(subscribeMatchSignals).mock.calls.at(-1)![1];
    await act(async () => onSignal('mensagem'));
    await screen.findByText('Chegou');
    await fireEvent(listEl, 'contentSizeChange', 360, 2000);
    expect(toEnd).not.toHaveBeenCalled();
    expect(toIndex).toHaveBeenLastCalledWith(expect.objectContaining({ index: 2 }));
  });

  it('o teclado abre com o campo do card em foco: o card volta à vista', async () => {
    const listeners: Record<string, () => void> = {};
    const add = jest.spyOn(Keyboard, 'addListener').mockImplementation(((
      ev: string,
      cb: () => void,
    ) => {
      listeners[ev] = cb;
      return { remove: () => undefined };
    }) as never);
    await chatWithCardInTheMiddle();
    await fireEvent(screen.getByLabelText('Sua resposta'), 'focus');
    toIndex.mockClear();
    await act(async () => listeners.keyboardDidShow?.());
    expect(toIndex).toHaveBeenCalledWith(expect.objectContaining({ index: 2 }));
    add.mockRestore();
  });

  it('depois de sair do campo, mensagem nova volta a descer para o fim', async () => {
    const listEl = await chatWithCardInTheMiddle();
    const field = screen.getByLabelText('Sua resposta');
    await fireEvent(field, 'focus');
    await fireEvent(field, 'blur');
    m.messages.mockResolvedValue([
      { id: 1, match_id: 'm1', sender_id: 'u2', body: 'Oi!', created_at: at(1) },
      { id: 2, match_id: 'm1', sender_id: 'u2', body: 'Bora?', created_at: at(3) },
      { id: 3, match_id: 'm1', sender_id: 'u2', body: 'Chegou', created_at: at(4) },
    ]);
    const onSignal = jest.mocked(subscribeMatchSignals).mock.calls.at(-1)![1];
    await act(async () => onSignal('mensagem'));
    await screen.findByText('Chegou');
    toEnd.mockClear();
    await fireEvent(listEl, 'contentSizeChange', 360, 2100);
    expect(toEnd).toHaveBeenCalled();
  });
});

describe('Indicador discreto (US-68) e segurança (US-69)', () => {
  it('"1 pergunta para você" rola até o card na conversa', async () => {
    m.games.mockResolvedValue([game()]);
    await renderChat();
    const pending = await screen.findByTestId('game-pending');
    expect(pending.props.accessibilityLabel).toBe(
      '1 pergunta para você. Ir para a pergunta na conversa',
    );
    const spy = jest.spyOn(FlatList.prototype, 'scrollToIndex').mockImplementation(() => undefined);
    await fireEvent.press(pending);
    // linha do tempo: [Hoje, "Oi!", card do jogo] → índice 2
    expect(spy).toHaveBeenCalledWith(expect.objectContaining({ index: 2 }));
    spy.mockRestore();
  });

  it('sem pergunta pendente, nenhum indicador', async () => {
    await render(<ChatScreen />);
    await waitFor(() => expect(m.games).toHaveBeenCalled());
    expect(screen.queryByTestId('game-pending')).toBeNull();
  });

  it('denunciar/bloquear a um toque pelo menu do card', async () => {
    m.games.mockResolvedValue([game()]);
    await renderChat();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Opções do jogo: denunciar ou bloquear' }),
    );
    expect(await screen.findByText('Segurança')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Denunciar' }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/report',
      params: { target: 'u2', context: 'chat' },
    });
  });

  it('falha ao carregar: frase neutra na conversa', async () => {
    m.games.mockRejectedValue(new Error('network'));
    await render(<ChatScreen />);
    expect(await screen.findByText('Não foi possível carregar as perguntas agora.')).toBeTruthy();
  });
});

describe('GameCard sozinho (QA #54: travas próprias do componente)', () => {
  it('dois toques no mesmo quadro, antes de qualquer re-render: uma chamada só (sendingRef)', async () => {
    let done!: (v: string | null) => void;
    const onAnswer = jest.fn(() => new Promise<string | null>((r) => (done = r)));
    await render(<GameCard game={game()} otherName="Bia Teste" onAnswer={onAnswer} />);
    await fireEvent.changeText(screen.getByLabelText('Sua resposta'), 'Puro');
    // o clique do Pressable (o mesmo do TalkBack), duas vezes de forma síncrona: o "loading" do
    // Button ainda não chegou, então só a trava sendingRef do card segura o segundo
    const host = screen.getByRole('button', { name: 'Enviar resposta' });
    const click = (host.props as { onClick?: (e: unknown) => void }).onClick;
    expect(typeof click).toBe('function');
    const ev = { nativeEvent: {}, persist: () => undefined };
    await act(async () => {
      click!(ev);
      click!(ev);
    });
    expect(onAnswer).toHaveBeenCalledTimes(1);
    await act(async () => done(null));
  });

  it('linha "maliciosa" renderizada direto no card: nada da resposta do outro aparece', async () => {
    await render(
      <GameCard
        game={game({
          status: 'revelada',
          my_answer: 'Puro.',
          other_answer: 'SEGREDO-DO-OUTRO',
          pending_for_me: false,
          revealed_at: null,
        })}
        otherName="Bia Teste"
      />,
    );
    expect(screen.getByTestId('game-aguardando')).toBeTruthy();
    expect(screen.queryByText(/SEGREDO/)).toBeNull();
    expect(screen.queryByLabelText(/SEGREDO/)).toBeNull();
  });
});

/**
 * Espelho, só para o teste, da projeção que get_icebreaker_games faz no servidor
 * (20261223010000_m9a2_icebreaker_game.sql). A linha do banco tem os estados internos de
 * moderação; a RPC devolve só o que está em `Game`.
 */
interface DbGame {
  sent_by_a: boolean;
  answer_a: string | null;
  answer_b: string | null;
  answer_a_pending: boolean;
  answer_b_pending: boolean;
  answer_a_hidden_at: string | null;
  answer_b_hidden_at: string | null;
  revealed_at: string | null;
}
// Espelha a projeção SQL de get_icebreaker_games em supabase/migrations/20261223010000_m9a2_icebreaker_game.sql
// (GK #45 P3-4): se a RPC mudar, atualize aqui também.
function projectFor(viewer: 'a' | 'b', row: DbGame): Game {
  const mine = viewer === 'a' ? row.answer_a : row.answer_b;
  const theirs = viewer === 'a' ? row.answer_b : row.answer_a;
  const status = row.revealed_at ? 'revelada' : 'aguardando';
  return game({
    sent_by_me: (viewer === 'a') === row.sent_by_a,
    status,
    my_answer: mine,
    other_answer: row.revealed_at ? theirs : null,
    pending_for_me: status === 'aguardando' && mine === null,
    revealed_at: row.revealed_at,
  });
}

describe('Espera idêntica: não respondeu × em revisão × oculta (GK #41 P2)', () => {
  const answered: DbGame = {
    sent_by_a: true,
    answer_a: 'Puro, sem açúcar.',
    answer_b: null,
    answer_a_pending: false,
    answer_b_pending: false,
    answer_a_hidden_at: null,
    answer_b_hidden_at: null,
    revealed_at: null, // game_try_reveal não revela com resposta pendente/oculta
  };
  const states: Record<string, DbGame> = {
    'ainda não respondeu': answered,
    'resposta em revisão': { ...answered, answer_b: 'Texto do outro.', answer_b_pending: true },
    'resposta oculta': {
      ...answered,
      answer_b: 'Texto do outro.',
      answer_b_hidden_at: '2026-12-23T10:00:00Z',
    },
  };

  function renderFor(viewer: 'a' | 'b', row: DbGame) {
    return render(<GameCard game={projectFor(viewer, row)} otherName="Bia Teste" />);
  }

  it('quem espera vê exatamente a mesma tela nos três casos', async () => {
    const trees: unknown[] = [];
    for (const row of Object.values(states)) {
      const r = await renderFor('a', row);
      trees.push(r.toJSON());
      await r.unmount();
    }
    expect(trees[1]).toEqual(trees[0]);
    expect(trees[2]).toEqual(trees[0]);
    expect(trees[0]).toMatchSnapshot();
  });

  it('a tela de espera não menciona moderação e não traz a resposta do outro', async () => {
    await renderFor('a', states['resposta oculta']!);
    expect(screen.getByTestId('game-aguardando')).toBeTruthy();
    expect(screen.queryByText(/Texto do outro/)).toBeNull();
    expect(screen.queryByText(/moder|revis|ocult|análise|pendente/i)).toBeNull();
  });

  it('o autor de uma resposta em revisão a vê como "enviada", igual a uma liberada', async () => {
    const free: DbGame = { ...answered, answer_b: 'Com leite.' };
    const pending: DbGame = { ...free, answer_b_pending: true };
    const hidden: DbGame = { ...free, answer_b_hidden_at: '2026-12-23T10:00:00Z' };
    // do lado b: a própria resposta enviada e a do outro (a) já existe, mas nada é revelado
    const trees: unknown[] = [];
    for (const row of [free, pending, hidden]) {
      const r = await renderFor('b', { ...row, revealed_at: null });
      trees.push(r.toJSON());
      await r.unmount();
    }
    expect(trees[1]).toEqual(trees[0]);
    expect(trees[2]).toEqual(trees[0]);
    await renderFor('b', pending);
    expect(screen.getByLabelText('Sua resposta (enviada): Com leite.')).toBeTruthy();
    expect(screen.queryByText(/moder|revis|ocult|análise|pendente/i)).toBeNull();
  });

  it('campos extras (se um dia vierem) não mudam a tela', async () => {
    const base = projectFor('a', answered);
    const a = await render(<GameCard game={base} otherName="Bia Teste" />);
    const t1 = a.toJSON();
    await a.unmount();
    const leaky = { ...base, answer_b_pending: true, hidden: true } as Game;
    const b = await render(<GameCard game={leaky} otherName="Bia Teste" />);
    expect(b.toJSON()).toEqual(t1);
  });
});

describe('Comentário da curtida no topo do chat (US-65)', () => {
  const myCard: PublicCard = {
    profile_id: 'eu-sintetico',
    display_name: 'Eu',
    intent: 'casual',
    details: {},
    photos: [],
    prompts: [
      {
        id: 'r1',
        prompt_key: 'k',
        prompt: 'Comida de rua que eu defendo:',
        position: 1,
        kind: 'texto',
      },
    ],
  };
  const herCard: PublicCard = {
    ...myCard,
    profile_id: 'u2',
    prompts: [],
    photos: [
      { id: 'f1', path: 'u2/1.jpg', position: 0 },
      { id: 'f2', path: 'u2/2.jpg', position: 1 },
    ],
  };
  const c = (over: Partial<MatchLikeComment>): MatchLikeComment => ({
    from_me: false,
    target_kind: 'resposta',
    target_ref: 'r1',
    target_removed: false,
    comment: 'Também defendo esse acarajé!',
    created_at: '2026-12-23T12:00:00Z',
    ...over,
  });

  it('mostra o comentário recebido com o que foi curtido, antes da conversa', async () => {
    m.comments.mockResolvedValue([c({})]);
    m.card.mockImplementation(async (id) => (id === 'u2' ? herCard : myCard));
    await render(<ChatScreen />);
    const box = await screen.findByTestId('like-context');
    expect(
      await within(box).findByLabelText(
        'Comentário da curtida. Bia Teste curtiu sua resposta “Comida de rua que eu defendo:” e comentou: Também defendo esse acarajé!',
      ),
    ).toBeTruthy();
    expect(m.card).toHaveBeenCalledWith('eu-sintetico');
    expect(m.card).not.toHaveBeenCalledWith('u2');
    // denúncia do comentário: contexto card (o servidor copia o comentário)
    await fireEvent.press(within(box).getByRole('button', { name: 'Denunciar comentário' }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/report',
      params: { target: 'u2', context: 'card' },
    });
  });

  it('M13-15 (QA63-4): o card vem com bloco food que gera rótulo, e o chat não mostra o rótulo', async () => {
    const food = {
      cuisines: [
        { key: 'nordestina', label: 'Nordestina', common: true },
        { key: 'japonesa', label: 'Japonesa', common: false },
        { key: 'italiana', label: 'Italiana', common: false },
      ],
      outing_styles: [{ key: 'boteco', label: 'Boteco descontraído', common: true }],
    };
    m.comments.mockResolvedValue([c({})]);
    m.card.mockImplementation(async (id) => ({ ...(id === 'u2' ? herCard : myCard), food }));
    await render(<ChatScreen />);
    await screen.findByTestId('like-context');
    await waitFor(() => expect(m.card).toHaveBeenCalled());
    const label = /Paladar|Identidade gastronômica|Por que este rótulo/;
    expect(screen.queryAllByText(label, { includeHiddenElements: true })).toHaveLength(0);
    expect(screen.queryAllByLabelText(label, { includeHiddenElements: true })).toHaveLength(0);
    expect(screen.queryByTestId('food-identity')).toBeNull();
  });

  it('comentário que eu mandei: foto dela, sem botão de denunciar', async () => {
    m.comments.mockResolvedValue([
      c({ from_me: true, target_kind: 'foto', target_ref: 'f2', comment: 'Que lugar é esse?' }),
    ]);
    m.card.mockImplementation(async (id) => (id === 'u2' ? herCard : myCard));
    await render(<ChatScreen />);
    const box = await screen.findByTestId('like-context');
    expect(
      await within(box).findByLabelText(
        'Comentário da curtida. Você curtiu a foto 2 de Bia Teste e comentou: Que lugar é esse?',
      ),
    ).toBeTruthy();
    expect(within(box).queryByRole('button', { name: 'Denunciar comentário' })).toBeNull();
  });

  it('alvo removido: frase genérica, sem buscar card', async () => {
    m.comments.mockResolvedValue([c({ target_removed: true })]);
    await render(<ChatScreen />);
    expect(
      await screen.findByText('Bia Teste curtiu algo que não está mais no seu perfil'),
    ).toBeTruthy();
    expect(m.card).not.toHaveBeenCalled();
  });

  it('sem comentários: nada no topo', async () => {
    await render(<ChatScreen />);
    await waitFor(() => expect(m.comments).toHaveBeenCalledWith('m1'));
    expect(screen.queryByTestId('like-context')).toBeNull();
  });
});
