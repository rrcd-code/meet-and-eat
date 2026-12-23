import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import {
  signalKind,
  subscribeMatchSignals,
  subscribeMyMatchSignals,
  type SignalStatus,
} from '@/lib/realtime';
import { SIGNAL_DEBOUNCE_MS, useMatchSignals, useMyMatchSignals } from '@/lib/use-match-signals';

// M10-B: sinal "mudou" SEM conteúdo (match_signals, M10A-02). Canal do Supabase falso.
type Handler = (payload: { new?: unknown }) => void;
const mockChannel = {
  name: '',
  binding: null as null | { event: string; opts: Record<string, string>; handler: Handler },
  status: null as null | ((s: string) => void),
};
const mockRemove = jest.fn();
let mockThrow = false;
jest.mock('@/lib/supabase', () => ({
  supabase: {
    channel: (name: string) => {
      if (mockThrow) throw new Error('sem realtime');
      mockChannel.name = name;
      const ch = {
        on: (event: string, opts: Record<string, string>, handler: Handler) => {
          mockChannel.binding = { event, opts, handler };
          return ch;
        },
        subscribe: (cb: (s: string) => void) => {
          mockChannel.status = cb;
          return ch;
        },
      };
      return ch;
    },
    removeChannel: (...a: unknown[]) => mockRemove(...a),
  },
}));

let mockFocusCb: (() => void | (() => void)) | null = null;
jest.mock('expo-router', () => ({
  useFocusEffect: (cb: () => void | (() => void)) => {
    mockFocusCb = cb;
  },
}));

beforeEach(() => {
  mockChannel.binding = null;
  mockChannel.status = null;
  mockRemove.mockReset().mockResolvedValue('ok');
  mockThrow = false;
  mockFocusCb = null;
});

describe('subscribeMatchSignals', () => {
  it('assina só match_signals do match, e repassa só o tipo (nada de conteúdo)', () => {
    const onSignal = jest.fn();
    const onStatus = jest.fn();
    subscribeMatchSignals('m1', onSignal, onStatus);
    expect(mockChannel.name).toBe('match-signals:m1');
    expect(mockChannel.binding?.event).toBe('postgres_changes');
    expect(mockChannel.binding?.opts).toEqual({
      event: '*',
      schema: 'public',
      table: 'match_signals',
      filter: 'match_id=eq.m1',
    });
    // mesmo que viesse algo a mais na linha, só o tipo sai daqui
    mockChannel.binding!.handler({ new: { kind: 'mensagem', body: 'segredo', seq: 3 } });
    mockChannel.binding!.handler({ new: { kind: 'jogo' } });
    mockChannel.binding!.handler({ new: {} }); // DELETE em cascata: vazio
    mockChannel.binding!.handler({ new: { kind: 'outro' } });
    expect(onSignal.mock.calls).toEqual([['mensagem'], ['jogo']]);
    mockChannel.status!('SUBSCRIBED');
    mockChannel.status!('CHANNEL_ERROR');
    expect(onStatus.mock.calls).toEqual([['live'], ['offline']]);
  });

  it('cancelar remove o canal e silencia avisos atrasados (inclusive o CLOSED)', () => {
    const onSignal = jest.fn();
    const onStatus = jest.fn();
    const stop = subscribeMatchSignals('m1', onSignal, onStatus);
    stop();
    expect(mockRemove).toHaveBeenCalledTimes(1);
    mockChannel.status!('CLOSED');
    mockChannel.binding!.handler({ new: { kind: 'mensagem' } });
    expect(onSignal).not.toHaveBeenCalled();
    expect(onStatus).not.toHaveBeenCalled();
  });

  it('Realtime indisponível: não lança, avisa offline', () => {
    mockThrow = true;
    const onStatus = jest.fn();
    const stop = subscribeMatchSignals('m1', jest.fn(), onStatus);
    expect(onStatus).toHaveBeenCalledWith('offline');
    expect(() => stop()).not.toThrow();
  });

  it('signalKind aceita só os dois tipos', () => {
    expect(signalKind({ kind: 'mensagem' })).toBe('mensagem');
    expect(signalKind({ kind: 'jogo' })).toBe('jogo');
    expect(signalKind({ kind: 'x' })).toBeNull();
    expect(signalKind(null)).toBeNull();
    expect(signalKind('mensagem')).toBeNull();
  });
});

describe('useMatchSignals (foco, debounce, fallback)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  async function setup() {
    const onChange = jest.fn();
    const hook = await renderHook(() => useMatchSignals('m1', onChange));
    let blur: (() => void) | void = undefined;
    const focus = async () => {
      await act(async () => {
        blur = mockFocusCb!();
      });
    };
    const leave = async () => {
      await act(async () => {
        if (blur) blur();
      });
    };
    const tick = async (ms = SIGNAL_DEBOUNCE_MS) => {
      await act(async () => {
        jest.advanceTimersByTime(ms);
      });
    };
    return { onChange, hook, focus, leave, tick };
  }

  it('rajada de sinais vira UMA recarga com os tipos juntos', async () => {
    const { onChange, focus, tick } = await setup();
    await focus();
    for (let i = 0; i < 5; i++) mockChannel.binding!.handler({ new: { kind: 'mensagem' } });
    mockChannel.binding!.handler({ new: { kind: 'jogo' } });
    expect(onChange).not.toHaveBeenCalled();
    await tick();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect([...onChange.mock.calls[0]![0]].sort()).toEqual(['jogo', 'mensagem']);
  });

  it('canal confirmado: status live e recarga de tudo (cobre o intervalo até assinar)', async () => {
    const { onChange, hook, focus, tick } = await setup();
    await focus();
    expect(hook.result.current).toBe<SignalStatus>('connecting');
    await act(async () => mockChannel.status!('SUBSCRIBED'));
    expect(hook.result.current).toBe('live');
    await tick();
    expect(onChange).toHaveBeenCalledWith(['mensagem', 'jogo']);
  });

  it('falha do Realtime: status offline (a tela mostra "Atualizar")', async () => {
    const { hook, focus } = await setup();
    await focus();
    await act(async () => mockChannel.status!('TIMED_OUT'));
    expect(hook.result.current).toBe('offline');
  });

  it('blur cancela a assinatura e o debounce; voltar ao foco assina de novo e recarrega', async () => {
    const { onChange, focus, leave, tick } = await setup();
    await focus();
    mockChannel.binding!.handler({ new: { kind: 'mensagem' } });
    await leave();
    expect(mockRemove).toHaveBeenCalledTimes(1);
    await tick();
    expect(onChange).not.toHaveBeenCalled(); // nada depois do blur
    await focus();
    await tick();
    expect(onChange).toHaveBeenCalledWith(['mensagem', 'jogo']);
  });

  it('app volta do segundo plano com a tela em foco: recarrega tudo', async () => {
    let handler: ((s: AppStateStatus) => void) | null = null;
    const remove = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_t, h) => {
      handler = h as (s: AppStateStatus) => void;
      return { remove } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    const { onChange, focus, leave, tick } = await setup();
    await focus();
    await act(async () => handler?.('active'));
    await tick();
    expect(onChange).toHaveBeenCalledWith(['mensagem', 'jogo']);
    await leave();
    expect(remove).toHaveBeenCalled();
  });
});

describe('M10-D: sinais de todos os matches da pessoa (lista de Matches viva)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('assina match_signals sem filtro (a RLS limita aos matches da pessoa) e repassa só o tipo', () => {
    const onSignal = jest.fn();
    const onStatus = jest.fn();
    const stop = subscribeMyMatchSignals('eu', onSignal, onStatus);
    expect(mockChannel.name).toBe('match-signals:mine:eu');
    expect(mockChannel.binding?.opts).toEqual({
      event: '*',
      schema: 'public',
      table: 'match_signals',
    });
    mockChannel.binding!.handler({ new: { kind: 'mensagem', match_id: 'm9', body: 'segredo' } });
    mockChannel.binding!.handler({ new: {} });
    expect(onSignal.mock.calls).toEqual([['mensagem']]);
    stop();
    expect(mockRemove).toHaveBeenCalledTimes(1);
  });

  it('debounce numa recarga só; sem recarga própria ao voltar o foco (a tela já recarrega); blur cancela', async () => {
    const onChange = jest.fn();
    await renderHook(() => useMyMatchSignals('eu', onChange));
    let blur: (() => void) | void = undefined;
    await act(async () => {
      blur = mockFocusCb!();
    });
    for (let i = 0; i < 4; i++) mockChannel.binding!.handler({ new: { kind: 'mensagem' } });
    await act(async () => {
      jest.advanceTimersByTime(SIGNAL_DEBOUNCE_MS);
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    // blur: assinatura sai e sinais atrasados não recarregam
    mockChannel.binding!.handler({ new: { kind: 'mensagem' } });
    await act(async () => {
      if (blur) blur();
    });
    expect(mockRemove).toHaveBeenCalledTimes(1);
    await act(async () => {
      jest.advanceTimersByTime(SIGNAL_DEBOUNCE_MS);
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    // volta ao foco: assina de novo, mas não agenda recarga extra
    await act(async () => {
      blur = mockFocusCb!();
    });
    await act(async () => {
      jest.advanceTimersByTime(SIGNAL_DEBOUNCE_MS * 2);
    });
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(mockChannel.name).toBe('match-signals:mine:eu');
  });

  it('sem conta (sessão ainda carregando): não assina nada', async () => {
    mockChannel.name = '';
    await renderHook(() => useMyMatchSignals(undefined, jest.fn()));
    await act(async () => {
      mockFocusCb!();
    });
    expect(mockChannel.name).toBe('');
  });
});
