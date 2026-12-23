import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo, AppState, type AppStateStatus } from 'react-native';
import ChatScreen from '@/app/chat/[id]';
import { loadIcebreakers, loadMessages, markMatchRead, type Message } from '@/lib/chat';
import { loadGames, loadMatchLikeComments } from '@/lib/game';
import { subscribeMatchSignals, type SignalKind, type SignalStatus } from '@/lib/realtime';

// M10-B: chat "mais vivo" — lidas sem confirmação de leitura e tempo real pelo sinal sem conteúdo.
// Fixtures sintéticas (regra 9).
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: jest.fn(), back: jest.fn() },
    useLocalSearchParams: () => ({ id: 'm1', name: 'Bia Teste', other: 'u2' }),
    // foco no mount; `mockBlurAll` simula a tela empilhada perder o foco (QA #49 P3-1)
    useFocusEffect: (cb: () => void | (() => void)) =>
      useEffect(() => {
        const cleanup = cb();
        if (typeof cleanup === 'function') mockBlurs.add(cleanup);
        return () => {
          if (typeof cleanup === 'function' && mockBlurs.delete(cleanup)) cleanup();
        };
      }, [cb]),
  };
});
const mockBlurs = new Set<() => void>();
function blurAll() {
  for (const b of [...mockBlurs]) {
    mockBlurs.delete(b);
    b();
  }
}
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/chat', () => {
  const actual = jest.requireActual('@/lib/chat');
  return {
    MAX_MESSAGE: actual.MAX_MESSAGE,
    mergeMessages: actual.mergeMessages,
    loadMessages: jest.fn(),
    loadIcebreakers: jest.fn(),
    sendMessage: jest.fn(),
    markMatchRead: jest.fn(),
  };
});
jest.mock('@/lib/game', () => ({
  loadGames: jest.fn(),
  loadGameCatalog: jest.fn(),
  sendGame: jest.fn(),
  answerGame: jest.fn(),
  loadMatchLikeComments: jest.fn(),
}));
jest.mock('@/lib/realtime', () => ({
  ...jest.requireActual('@/lib/realtime'),
  subscribeMatchSignals: jest.fn(),
}));
jest.mock('@/lib/profile-extras', () => ({ loadProfileCard: jest.fn() }));
jest.mock('@/lib/discovery', () => ({
  unmatch: jest.fn(),
  blockUser: jest.fn(),
  isRateLimited: () => false,
}));
jest.mock('@/providers/session', () => ({
  useSession: () => ({ session: { user: { id: 'eu' } } }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const m = {
  messages: jest.mocked(loadMessages),
  mark: jest.mocked(markMatchRead),
  games: jest.mocked(loadGames),
  subscribe: jest.mocked(subscribeMatchSignals),
};
const at = new Date().toISOString();
const msg = (id: number, sender: string, body = `msg ${id}`): Message => ({
  id,
  match_id: 'm1',
  sender_id: sender,
  body,
  created_at: at,
});

let signal: (kind: SignalKind) => void = () => undefined;
let status: (s: SignalStatus) => void = () => undefined;
const unsubscribe = jest.fn();

// AppState falso: guarda os ouvintes para o teste simular segundo plano/volta (GK49-2)
const mockAppListeners = new Set<(s: AppStateStatus) => void>();

beforeEach(() => {
  jest.clearAllMocks();
  mockAppListeners.clear();
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_t, l) => {
    mockAppListeners.add(l);
    return { remove: () => mockAppListeners.delete(l) } as ReturnType<
      typeof AppState.addEventListener
    >;
  });
  mockBlurs.clear();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.mocked(loadIcebreakers).mockResolvedValue([]);
  jest.mocked(loadMatchLikeComments).mockResolvedValue([]);
  m.games.mockResolvedValue([]);
  m.mark.mockResolvedValue(0);
  m.subscribe.mockImplementation((_id, onSignal, onStatus) => {
    signal = onSignal;
    status = onStatus;
    return unsubscribe;
  });
});

describe('lidas (M10-A mark_match_read), sem confirmação de leitura', () => {
  it('abrir a conversa marca como lida até a última mensagem mostrada', async () => {
    m.messages.mockResolvedValue([msg(1, 'u2'), msg(2, 'eu'), msg(3, 'u2')]);
    await render(<ChatScreen />);
    await waitFor(() => expect(m.mark).toHaveBeenCalledWith('m1', 3));
    expect(m.mark).toHaveBeenCalledTimes(1);
    // nada de "visto"/"lida" mostrado na tela (a outra pessoa também não recebe nada)
    expect(screen.queryByText(/visto|lida/i)).toBeNull();
  });

  it('QA #49 P3-1: recarga que termina com a tela sem foco não marca como lida', async () => {
    m.messages.mockResolvedValue([msg(1, 'u2')]);
    await render(<ChatScreen />);
    await waitFor(() => expect(m.mark).toHaveBeenCalledWith('m1', 1));
    let finish!: (v: Message[]) => void;
    m.messages.mockReturnValue(new Promise<Message[]>((r) => (finish = r)));
    const loads = m.messages.mock.calls.length;
    await act(async () => signal('mensagem'));
    await waitFor(() => expect(m.messages.mock.calls.length).toBe(loads + 1));
    // a pessoa abriu outra tela por cima do chat (blur) antes da leitura terminar
    await act(async () => blurAll());
    expect(unsubscribe).toHaveBeenCalled();
    await act(async () => finish([msg(1, 'u2'), msg(2, 'u2', 'Chegou no blur')]));
    expect(await screen.findByLabelText(/: Chegou no blur$/)).toBeTruthy();
    expect(m.mark).toHaveBeenCalledTimes(1); // nada marcado sem a pessoa ver
  });

  it('GK49-2: com o app em segundo plano não marca; ao voltar para o app, marca', async () => {
    const emit = (s: AppStateStatus) => mockAppListeners.forEach((l) => l(s));
    m.messages.mockResolvedValue([msg(1, 'u2')]);
    await render(<ChatScreen />);
    await waitFor(() => expect(m.mark).toHaveBeenCalledWith('m1', 1));
    // a pessoa foi para outro app com o chat aberto; um sinal ainda chega
    await act(async () => emit('background'));
    m.messages.mockResolvedValue([msg(1, 'u2'), msg(2, 'u2', 'Chegou em segundo plano')]);
    await act(async () => signal('mensagem'));
    expect(await screen.findByLabelText(/: Chegou em segundo plano$/)).toBeTruthy();
    expect(m.mark).toHaveBeenCalledTimes(1); // não zera o contador sem a pessoa ver
    // voltou para o app: agora a mensagem está na tela e é marcada
    await act(async () => emit('active'));
    await waitFor(() => expect(m.mark).toHaveBeenLastCalledWith('m1', 2));
  });

  it('conversa só com mensagens minhas: nada a marcar', async () => {
    m.messages.mockResolvedValue([msg(1, 'eu')]);
    await render(<ChatScreen />);
    await screen.findByLabelText(/^Você, /);
    expect(m.mark).not.toHaveBeenCalled();
  });

  it('falha ao marcar não quebra o chat e tenta de novo com a próxima mensagem', async () => {
    m.messages.mockResolvedValue([msg(1, 'u2')]);
    m.mark.mockRejectedValueOnce(new Error('rede'));
    await render(<ChatScreen />);
    await waitFor(() => expect(m.mark).toHaveBeenCalledWith('m1', 1));
    m.messages.mockResolvedValue([msg(1, 'u2'), msg(2, 'u2')]);
    await act(async () => signal('mensagem'));
    await waitFor(() => expect(m.mark).toHaveBeenLastCalledWith('m1', 2));
  });
});

describe('tempo real pelo sinal sem conteúdo', () => {
  it('sinal de mensagem: recarrega pela leitura de sempre, mostra a nova e marca como lida', async () => {
    m.messages.mockResolvedValue([msg(1, 'u2', 'Oi!')]);
    await render(<ChatScreen />);
    await screen.findByLabelText(/: Oi!$/);
    expect(m.subscribe).toHaveBeenCalledWith('m1', expect.any(Function), expect.any(Function));
    m.messages.mockResolvedValue([msg(1, 'u2', 'Oi!'), msg(2, 'u2', 'Chegou agora')]);
    const loadsBefore = m.messages.mock.calls.length;
    // rajada: um único recarregamento
    await act(async () => {
      signal('mensagem');
      signal('mensagem');
      signal('mensagem');
    });
    expect(await screen.findByLabelText(/^Bia Teste, \d\d:\d\d: Chegou agora$/)).toBeTruthy();
    expect(m.messages.mock.calls.length - loadsBefore).toBe(1);
    await waitFor(() => expect(m.mark).toHaveBeenLastCalledWith('m1', 2));
    expect(m.games).toHaveBeenCalledTimes(1); // jogo não recarrega por sinal de mensagem
  });

  it('sinal do jogo: recarrega só o jogo (pergunta nova aparece no indicador)', async () => {
    m.messages.mockResolvedValue([]);
    await render(<ChatScreen />);
    await waitFor(() => expect(m.games).toHaveBeenCalledTimes(1));
    const loads = m.messages.mock.calls.length;
    m.games.mockResolvedValue([
      {
        game_id: 'g1',
        question_key: 'q1',
        question: 'Prato preferido?',
        sent_by_me: false,
        status: 'aguardando',
        my_answer: null,
        other_answer: null,
        pending_for_me: true,
        created_at: at,
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        revealed_at: null,
      },
    ]);
    await act(async () => signal('jogo'));
    await waitFor(() => expect(m.games).toHaveBeenCalledTimes(2));
    expect(await screen.findByTestId('game-pending')).toBeTruthy();
    expect(m.messages.mock.calls.length).toBe(loads);
    // M11-J: o jogo novo entra na conversa como card; outro sinal não duplica
    expect(screen.getAllByTestId('game-responder')).toHaveLength(1);
    await act(async () => signal('jogo'));
    await waitFor(() => expect(m.games).toHaveBeenCalledTimes(3));
    expect(screen.getAllByTestId('game-responder')).toHaveLength(1);
    expect(screen.getAllByText('Prato preferido?')).toHaveLength(1);
  });

  it('canal confirmado recarrega tudo uma vez (cobre o intervalo até assinar)', async () => {
    m.messages.mockResolvedValue([]);
    await render(<ChatScreen />);
    await waitFor(() => expect(m.games).toHaveBeenCalledTimes(1));
    const loads = m.messages.mock.calls.length;
    await act(async () => status('live'));
    await waitFor(() => expect(m.games).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(m.messages.mock.calls.length).toBe(loads + 1));
    expect(screen.queryByTestId('chat-offline')).toBeNull();
  });

  it('Realtime falhou: aviso discreto com "Atualizar", que recarrega chat e jogo', async () => {
    m.messages.mockResolvedValue([msg(1, 'u2', 'Oi!')]);
    await render(<ChatScreen />);
    await screen.findByLabelText(/: Oi!$/);
    await act(async () => status('offline'));
    expect(await screen.findByText('A conversa não está atualizando sozinha agora.')).toBeTruthy();
    const loads = m.messages.mock.calls.length;
    const games = m.games.mock.calls.length;
    await fireEvent.press(screen.getByRole('button', { name: 'Atualizar conversa' }));
    await waitFor(() => expect(m.messages.mock.calls.length).toBe(loads + 1));
    expect(m.games.mock.calls.length).toBe(games + 1);
  });

  it('sair da conversa cancela a assinatura', async () => {
    m.messages.mockResolvedValue([]);
    const r = await render(<ChatScreen />);
    await waitFor(() => expect(m.subscribe).toHaveBeenCalled());
    await r.unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
