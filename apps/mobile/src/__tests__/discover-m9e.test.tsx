import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AccessibilityInfo, AppState, type AppStateStatus } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import DiscoverScreen from '@/app/(tabs)/index';
import { interact, loadFeed, updateApproxLocation, type Candidate } from '@/lib/discovery';
import type { Intent } from '@/lib/onboarding-rules';
import {
  loadLikeQuota,
  loadMyExtras,
  saveIntentFilter,
  type MyProfileExtras,
} from '@/lib/profile-extras';
import { BUSY_MESSAGE, QUOTA_RETRY_DELAYS_MS, quotaRefreshDelay } from '@/lib/profile-extras-rules';
import { ProfileDetail } from '@/ui/ProfileDetail';

// Follow-ups do M9-B (GK/QA PR #43: P3-2, P3-3, P3-4, P3-5) e US-62. Fixtures sintéticas (regra 9).
const mockPush = jest.fn();
let mockFocus: (() => void) | null = null;
jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a) },
  useFocusEffect: (cb: () => void) => {
    mockFocus = cb;
  },
}));
jest.mock('@/lib/discovery', () => ({
  interact: jest.fn(),
  isRateLimited: (e: { code?: string }) => e?.code === '53400',
  loadFeed: jest.fn(),
  undoLastPass: jest.fn(),
  updateApproxLocation: jest.fn(),
  photoUrl: jest.fn((p: string) => Promise.resolve(`https://signed.test/${p}`)),
}));
jest.mock('@/lib/profile-extras', () => ({
  loadMyExtras: jest.fn(),
  loadLikeQuota: jest.fn(),
  saveIntentFilter: jest.fn(),
}));
// M14-A1: a faixa do botão "Minha faixa" (coberta em discover-price-m14.test.tsx)
jest.mock('@/lib/price-ranges', () => ({
  loadMyPriceState: jest.fn().mockRejectedValue(new Error('sem rede')),
  setMyPriceRanges: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const quota = (remaining: number, resets_at = '2026-12-24T03:00:00Z') => ({
  limit: 25,
  used: 25 - remaining,
  remaining,
  resets_at,
});
const extras = (over: Partial<MyProfileExtras> = {}): MyProfileExtras => ({
  intent: 'namoro_serio',
  intent_confirm_needed: false,
  details: {},
  children_review: null,
  hidden_fields: [],
  profession_hidden_by_moderation: false,
  bio_hidden_by_moderation: false,
  prompts: [],
  intent_filter: [],
  like_quota: quota(18),
  ...over,
});

const bia: Candidate = {
  profile_id: 'b',
  display_name: 'Bia',
  age: 29,
  bio: null,
  distance_km: 3,
  score: 87,
  reasons: [],
  has_common_slot: true,
  photo_paths: ['b/1.jpg', 'b/2.jpg'],
  photos: [
    { id: 'ph1', path: 'b/1.jpg', position: 0 },
    { id: 'ph2', path: 'b/2.jpg', position: 1 },
  ],
  intent: 'casual',
  details: {},
  prompts: [
    {
      id: 'p1',
      prompt_key: 'cozinho_bem',
      prompt: 'Um prato que eu cozinho bem de verdade:',
      position: 1,
      kind: 'texto',
      answer: 'Moqueca de caju.',
    },
  ],
  liked_me: null,
};
const caio: Candidate = { ...bia, profile_id: 'c', display_name: 'Caio' };

const m = {
  interact: jest.mocked(interact),
  loadFeed: jest.mocked(loadFeed),
  location: jest.mocked(updateApproxLocation),
  extras: jest.mocked(loadMyExtras),
  quota: jest.mocked(loadLikeQuota),
  saveFilter: jest.mocked(saveIntentFilter),
};
const wrapper = ({ children }: { children: ReactNode }) => (
  <GestureHandlerRootView>{children}</GestureHandlerRootView>
);
const renderScreen = () => render(<DiscoverScreen />, { wrapper });

/** Promessa controlada pelo teste (ação "em voo"). */
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

/**
 * Feed e cota carregados (D-34: sem contador na tela, a espera é pelo cartão + extras do servidor).
 */
async function waitForLoaded() {
  await screen.findByTestId('candidate-card');
  await waitFor(() => expect(m.extras).toHaveBeenCalled());
  await act(async () => {});
}

/** Simula o foco da aba (a 1ª chamada é ignorada pela tela; a 2ª recarrega o feed). */
async function refocus() {
  await act(async () => {
    mockFocus?.();
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  m.interact.mockReset();
  mockFocus = null;
  m.location.mockResolvedValue('ok');
  m.loadFeed.mockResolvedValue([bia, caio]);
  m.extras.mockResolvedValue(extras());
  m.quota.mockResolvedValue(quota(17));
  m.saveFilter.mockResolvedValue();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
});

describe('P3-4: a ação vai para o perfil aberto, não para feed[0]', () => {
  async function openBiaThenReloadFeed() {
    await renderScreen();
    await waitForLoaded();
    await fireEvent.press(screen.getByTestId('card-info'));
    expect(await screen.findByRole('button', { name: 'Fechar perfil' })).toBeTruthy();
    // o feed recarrega com o perfil aberto e outra pessoa passa a ser a primeira
    m.loadFeed.mockResolvedValue([caio, bia]);
    await refocus(); // 1º foco (ignorado)
    await refocus(); // volta à aba: recarrega
    await waitFor(() => expect(m.loadFeed).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByTestId('candidate-card').props.accessibilityLabel).toMatch(/^Caio/),
    );
  }

  it('curtida simples pelo perfil aberto vai para quem estava aberto', async () => {
    m.interact.mockResolvedValue(null);
    await openBiaThenReloadFeed();
    const likes = screen.getAllByRole('button', { name: 'Curtir' });
    // o último "Curtir" é o do perfil aberto (o modal vem depois na árvore)
    await fireEvent.press(likes[likes.length - 1]!);
    await waitFor(() => expect(m.interact).toHaveBeenCalledTimes(1));
    expect(m.interact).toHaveBeenCalledWith('b', 'like');
    expect(m.interact).not.toHaveBeenCalledWith('c', 'like');
  });

  it('passar pelo perfil aberto também fica preso ao perfil aberto', async () => {
    m.interact.mockResolvedValue(null);
    await openBiaThenReloadFeed();
    const pass = screen.getAllByRole('button', { name: 'Passar' });
    // o último "Passar" é o do perfil aberto (o modal vem depois na árvore)
    await fireEvent.press(pass[pass.length - 1]!);
    await waitFor(() => expect(m.interact).toHaveBeenCalledWith('b', 'pass'));
    expect(m.interact).not.toHaveBeenCalledWith('c', 'pass');
  });

  it('"Curtir isto" depois da recarga usa o perfil aberto', async () => {
    m.interact.mockResolvedValue(null);
    await openBiaThenReloadFeed();
    await fireEvent.press(screen.getByRole('button', { name: 'Curtir a foto 2' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar curtida' }));
    await waitFor(() =>
      expect(m.interact).toHaveBeenCalledWith('b', 'like', {
        kind: 'foto',
        ref: 'ph2',
        comment: null,
      }),
    );
  });
});

describe('GK45-1: feed esvazia com o perfil aberto', () => {
  it('o perfil segue aberto no ramo vazio; fechado, não reaparece sozinho na próxima carga', async () => {
    m.interact.mockResolvedValue(null);
    await renderScreen();
    await waitForLoaded();
    await fireEvent.press(screen.getByTestId('card-info'));
    expect(await screen.findByRole('button', { name: 'Fechar perfil' })).toBeTruthy();
    m.loadFeed.mockResolvedValue([]);
    await refocus(); // 1º foco (ignorado)
    await refocus(); // recarrega: feed vazio
    expect(await screen.findByText('Ninguém por perto agora')).toBeTruthy();
    // M12-A: vazio do Descobrir com a cena de pratos da marca
    expect(
      screen.getByTestId('plate-scene-descobrir', { includeHiddenElements: true }),
    ).toBeTruthy();
    // o perfil aberto continua visível e a ação vai para ele
    expect(screen.getByRole('button', { name: 'Fechar perfil' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Fechar perfil' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Fechar perfil' })).toBeNull());
    // nova carga com a mesma pessoa: o perfil NÃO abre sozinho
    m.loadFeed.mockResolvedValue([bia]);
    await refocus();
    await waitFor(() => expect(screen.getByTestId('candidate-card')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Fechar perfil' })).toBeNull();
  });

  it('agir no perfil aberto com o feed vazio vai para quem estava aberto', async () => {
    m.interact.mockResolvedValue(null);
    await renderScreen();
    await waitForLoaded();
    await fireEvent.press(screen.getByTestId('card-info'));
    await screen.findByRole('button', { name: 'Fechar perfil' });
    m.loadFeed.mockResolvedValue([]);
    await refocus();
    await refocus();
    await screen.findByText('Ninguém por perto agora');
    await fireEvent.press(screen.getByRole('button', { name: 'Passar' }));
    await waitFor(() => expect(m.interact).toHaveBeenCalledWith('b', 'pass'));
  });
});

describe('P3-3/P3-5: folha "Curtir com comentário" com ação em voo', () => {
  async function openSheet() {
    await renderScreen();
    await waitForLoaded();
    await fireEvent.press(screen.getByTestId('card-info'));
    await fireEvent.press(
      await screen.findByRole('button', {
        name: 'Curtir a resposta: Um prato que eu cozinho bem de verdade:',
      }),
    );
  }

  it('duplo toque em "Enviar curtida": uma chamada só', async () => {
    const d = deferred<string | null>();
    m.interact.mockReturnValue(d.promise);
    await openSheet();
    const send = screen.getByRole('button', { name: 'Enviar curtida' });
    await fireEvent.press(send);
    await fireEvent.press(send);
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar curtida' }));
    expect(m.interact).toHaveBeenCalledTimes(1);
    await act(async () => d.resolve(null));
    await waitFor(() => expect(screen.queryByText('Curtir com comentário')).toBeNull());
    expect(m.interact).toHaveBeenCalledTimes(1);
  });

  it('com o envio em andamento, fechar a folha não a fecha sem resposta', async () => {
    const d = deferred<string | null>();
    m.interact.mockReturnValue(d.promise);
    await openSheet();
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar curtida' }));
    const closes = screen.getAllByRole('button', { name: 'Fechar' });
    await fireEvent.press(closes[closes.length - 1]!);
    expect(screen.getByText('Curtir com comentário')).toBeTruthy();
    await act(async () => d.resolve(null));
    await waitFor(() => expect(screen.queryByText('Curtir com comentário')).toBeNull());
  });

  it('resultado "busy" não fecha a folha e mostra aviso', async () => {
    const onLikeTarget = jest.fn().mockResolvedValue({ status: 'busy' });
    await render(
      <ProfileDetail
        candidate={bia}
        onClose={jest.fn()}
        onLike={jest.fn()}
        onPass={jest.fn()}
        onLikeTarget={onLikeTarget}
      />,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Curtir a foto 1' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar curtida' }));
    expect(await screen.findByText(BUSY_MESSAGE)).toBeTruthy();
    expect(screen.getByText('Curtir com comentário')).toBeTruthy();
  });

  it('erro do servidor fica na folha; ok fecha', async () => {
    const onLikeTarget = jest
      .fn()
      .mockResolvedValueOnce({ status: 'error', message: 'Erro neutro de teste.' })
      .mockResolvedValueOnce({ status: 'ok' });
    await render(<ProfileDetail candidate={bia} onClose={jest.fn()} onLikeTarget={onLikeTarget} />);
    await fireEvent.press(screen.getByRole('button', { name: 'Curtir a foto 1' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar curtida' }));
    expect(await screen.findByText('Erro neutro de teste.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar curtida' }));
    await waitFor(() => expect(screen.queryByText('Curtir com comentário')).toBeNull());
  });
});

describe('P3-2: a cota vira à meia-noite com a tela aberta', () => {
  it('quotaRefreshDelay: até resets_at + 1 s; nada para datas passadas ou inválidas', () => {
    const now = Date.parse('2026-12-23T23:59:00-03:00');
    expect(quotaRefreshDelay('2026-12-24T00:00:00-03:00', now)).toBe(61_000);
    expect(quotaRefreshDelay('2026-12-23T23:00:00-03:00', now)).toBeNull();
    expect(quotaRefreshDelay('', now)).toBeNull();
    expect(quotaRefreshDelay('não é data', now)).toBeNull();
    expect(quotaRefreshDelay(null, now)).toBeNull();
  });

  it('esgotada às 23:59: quando chega o resets_at, recarrega do servidor e libera curtir', async () => {
    const soon = new Date(Date.now() + 150).toISOString();
    m.extras.mockResolvedValue(extras({ like_quota: quota(0, soon) }));
    m.quota.mockResolvedValue(quota(25, '2026-12-25T03:00:00Z'));
    await renderScreen();
    expect(await screen.findByTestId('like-limit')).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId('like-limit')).toBeNull(), { timeout: 4000 });
    expect(m.quota).toHaveBeenCalled();
    // D-34: liberar de novo não mostra quantas curtidas restam
    expect(screen.queryByText(/curtidas? hoje|\b25\b/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Curtir' }).props.accessibilityState.disabled).toBe(
      false,
    );
  });

  it('GK45-3: recarga no resets_at falha → tenta de novo e libera curtir', async () => {
    jest.useFakeTimers();
    try {
      const soon = new Date(Date.now() + 100).toISOString();
      m.extras.mockResolvedValue(extras({ like_quota: quota(0, soon) }));
      m.quota
        .mockRejectedValueOnce(new Error('sem rede'))
        .mockResolvedValueOnce(quota(25, '2026-12-25T03:00:00Z'));
      await renderScreen();
      await act(async () => {
        jest.advanceTimersByTime(1_200); // resets_at + 1 s: 1ª tentativa falha
      });
      expect(m.quota).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('like-limit')).toBeTruthy();
      await act(async () => {
        jest.advanceTimersByTime(QUOTA_RETRY_DELAYS_MS[0]!);
      });
      expect(m.quota).toHaveBeenCalledTimes(2);
      expect(screen.queryByTestId('like-limit')).toBeNull();
      expect(screen.queryByText(/curtidas? hoje/)).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('voltar do segundo plano recarrega a cota', async () => {
    let handler: ((s: AppStateStatus) => void) | null = null;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_t, h) => {
      handler = h as (s: AppStateStatus) => void;
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    await renderScreen();
    await waitForLoaded();
    m.quota.mockClear();
    await act(async () => handler?.('active'));
    expect(m.quota).toHaveBeenCalledTimes(1);
  });
});

describe('US-62: filtro opcional por intenção', () => {
  it('desligado por padrão; aplica no servidor e recarrega o feed', async () => {
    await renderScreen();
    const btn = await screen.findByTestId('intent-filter');
    expect(btn.props.accessibilityLabel).toBe('Filtrar por intenção. Desligado');
    await fireEvent.press(btn);
    const options = screen.getAllByRole('checkbox');
    expect(options.map((o) => o.props.accessibilityLabel)).toEqual([
      'Namoro sério',
      'Casual',
      'Ainda descobrindo',
    ]);
    expect(options.every((o) => o.props.accessibilityState.checked === false)).toBe(true);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Casual' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Aplicar filtro' }));
    await waitFor(() => expect(m.saveFilter).toHaveBeenCalledWith(['casual']));
    await waitFor(() => expect(m.loadFeed).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByTestId('intent-filter').props.accessibilityLabel).toBe(
        'Filtrar por intenção. Ligado: 1 de 3',
      ),
    );
  });

  it('feed vazio com filtro ligado: "Amplie seus filtros" e desligar volta a mostrar todos', async () => {
    m.extras.mockResolvedValue(extras({ intent_filter: ['casual'] }));
    m.loadFeed.mockResolvedValue([]);
    await renderScreen();
    expect(await screen.findByText('Amplie seus filtros')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Ajustar filtro' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Desligar filtro' }));
    await waitFor(() => expect(m.saveFilter).toHaveBeenCalledWith([]));
    await waitFor(() => expect(screen.getByText('Ninguém por perto agora')).toBeTruthy());
  });

  it('erro ao salvar fica na folha, em pt-BR', async () => {
    m.saveFilter.mockRejectedValue(new Error('network'));
    await renderScreen();
    await fireEvent.press(await screen.findByTestId('intent-filter'));
    await fireEvent.press(screen.getByRole('button', { name: 'Aplicar filtro' }));
    expect(
      await screen.findByText('Não foi possível salvar o filtro. Tente novamente.'),
    ).toBeTruthy();
  });

  it.each<Intent>(['amizade'])('quem é %s não vê o filtro', async (intent) => {
    m.extras.mockResolvedValue(extras({ intent }));
    await renderScreen();
    await waitForLoaded();
    expect(screen.queryByTestId('intent-filter')).toBeNull();
  });
});
