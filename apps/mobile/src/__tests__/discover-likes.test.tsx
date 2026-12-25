import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AccessibilityInfo } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import DiscoverScreen from '@/app/(tabs)/index';
import { interact, loadFeed, updateApproxLocation, type Candidate } from '@/lib/discovery';
import { loadLikeQuota, loadMyExtras, type MyProfileExtras } from '@/lib/profile-extras';
import { UNAVAILABLE_MESSAGE } from '@/lib/profile-extras-rules';
import { ProfileDetail } from '@/ui/ProfileDetail';

// Fixtures sintéticas (regra 9): pessoas, ids e textos fictícios.
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a) },
  useFocusEffect: jest.fn(),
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

const quota = (remaining: number) => ({
  limit: 25,
  used: 25 - remaining,
  remaining,
  resets_at: '2026-12-24T03:00:00Z',
});
const extras = (remaining: number): MyProfileExtras => ({
  intent: 'namoro_serio',
  intent_confirm_needed: false,
  details: {},
  children_review: null,
  hidden_fields: [],
  profession_hidden_by_moderation: false,
  bio_hidden_by_moderation: false,
  prompts: [
    {
      id: 'meu-p1',
      prompt_key: 'comida_rua',
      prompt: 'Comida de rua que eu defendo:',
      prompt_active: true,
      position: 1,
      kind: 'texto',
      answer: 'Acarajé da praça.',
      hidden_by_moderation: false,
    },
  ],
  intent_filter: [],
  like_quota: quota(remaining),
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
  details: { exercise: 'frequente', sign: 'leao' },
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
const caio: Candidate = { ...bia, profile_id: 'c', display_name: 'Caio', liked_me: null };
const duda: Candidate = {
  ...bia,
  profile_id: 'd',
  display_name: 'Duda',
  liked_me: {
    comment: 'Também defendo esse acarajé!',
    target_kind: 'resposta',
    target_ref: 'meu-p1',
    target_removed: false,
    created_at: '2026-12-23T12:00:00Z',
  },
};

const m = {
  interact: jest.mocked(interact),
  loadFeed: jest.mocked(loadFeed),
  location: jest.mocked(updateApproxLocation),
  extras: jest.mocked(loadMyExtras),
  quota: jest.mocked(loadLikeQuota),
};
const biz = (message: string) => ({ message, code: 'P0001' });
const wrapper = ({ children }: { children: ReactNode }) => (
  <GestureHandlerRootView>{children}</GestureHandlerRootView>
);
const renderScreen = () => render(<DiscoverScreen />, { wrapper });

beforeEach(() => {
  jest.clearAllMocks();
  m.interact.mockReset();
  m.location.mockResolvedValue('ok');
  m.loadFeed.mockResolvedValue([bia, caio]);
  m.extras.mockResolvedValue(extras(18));
  m.quota.mockResolvedValue(quota(17));
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
});

/** Feed e cota carregados (D-34: sem contador, espera o cartão e os extras do servidor). */
async function waitForLoaded() {
  await screen.findByTestId('candidate-card');
  await waitFor(() => expect(m.extras).toHaveBeenCalled());
  await act(async () => {});
}

describe('Limite diário de curtidas (US-63)', () => {
  it('D-34: nenhum contador de curtidas na tela (métrica interna); curtir recarrega a cota', async () => {
    m.interact.mockResolvedValue(null);
    await renderScreen();
    await waitForLoaded();
    expect(screen.queryByTestId('like-quota')).toBeNull();
    expect(screen.queryByText(/curtidas? hoje|\b18\b|\b25\b/)).toBeNull();
    expect(screen.queryByLabelText(/curtidas? hoje|Restam/)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Curtir' }));
    await waitFor(() => expect(m.quota).toHaveBeenCalled());
    expect(screen.queryByText(/curtidas? hoje|\b17\b/)).toBeNull();
  });

  it('esgotado: estado amigável, curtir desativado e passar segue ilimitado', async () => {
    m.extras.mockResolvedValue(extras(0));
    m.quota.mockResolvedValue(quota(0));
    m.interact.mockResolvedValue(null);
    await renderScreen();
    expect(await screen.findByText('Você chegou ao limite de curtidas por hoje.')).toBeTruthy();
    expect(screen.getByText('Volte amanhã. Passar continua liberado.')).toBeTruthy();
    // D-34: a mensagem de limite não traz número nenhum
    expect(screen.getByTestId('like-limit')).not.toHaveTextContent(/\d/);
    expect(screen.queryByTestId('like-quota')).toBeNull();
    const like = screen.getByRole('button', { name: 'Curtir' });
    expect(like.props.accessibilityState.disabled).toBe(true);
    await fireEvent.press(screen.getByRole('button', { name: 'Passar' }));
    await waitFor(() => expect(m.interact).toHaveBeenCalledWith('b', 'pass'));
    expect(m.interact).not.toHaveBeenCalledWith('b', 'like');
  });

  it('o servidor recusa com daily_like_limit: vira o estado de limite, sem erro técnico', async () => {
    m.interact.mockRejectedValue(biz('daily_like_limit'));
    m.quota.mockResolvedValue(quota(0));
    await renderScreen();
    await waitForLoaded();
    await fireEvent.press(screen.getByRole('button', { name: 'Curtir' }));
    expect(await screen.findByTestId('like-limit')).toBeTruthy();
    expect(screen.queryByText(/daily_like_limit/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Curtir' }).props.accessibilityState.disabled).toBe(
      true,
    );
  });
});

describe('Erro neutro de elegibilidade', () => {
  it('"target not available" vira uma única mensagem pt-BR e o cartão sai', async () => {
    m.interact.mockRejectedValue({ message: 'target not available', code: '42501' });
    await renderScreen();
    await waitForLoaded();
    await fireEvent.press(screen.getByRole('button', { name: 'Curtir' }));
    expect(await screen.findByText(UNAVAILABLE_MESSAGE)).toBeTruthy();
    expect(screen.queryByText(/target not available|amizade|raio/i)).toBeNull();
    await waitFor(() =>
      expect(screen.getByTestId('candidate-card').props.accessibilityLabel).toMatch(/^Caio/),
    );
  });
});

describe('Curtida com comentário recebida (US-65)', () => {
  it('vem primeiro (ordem do servidor) com o comentário e a minha resposta destacada', async () => {
    m.loadFeed.mockResolvedValue([duda, bia]);
    await renderScreen();
    const card = await screen.findByTestId('candidate-card');
    await waitFor(() =>
      expect(card.props.accessibilityLabel).toMatch(
        /^Duda curtiu sua resposta “Comida de rua que eu defendo:” e comentou: Também defendo esse acarajé!\. Duda, 29 anos\. procura casual/,
      ),
    );
    expect(
      within(card).getByText('“Também defendo esse acarajé!”', { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  it('conteúdo meu que saiu do perfil aparece como removido', async () => {
    m.loadFeed.mockResolvedValue([
      { ...duda, liked_me: { ...duda.liked_me!, target_kind: 'foto', target_removed: true } },
    ]);
    await renderScreen();
    const card = await screen.findByTestId('candidate-card');
    expect(card.props.accessibilityLabel).toMatch(
      /^Duda curtiu um conteúdo que não está mais no seu perfil e comentou/,
    );
  });
});

describe('Curtir isto + comentário (US-64)', () => {
  async function openDetail() {
    await renderScreen();
    await waitForLoaded();
    await fireEvent.press(screen.getByTestId('card-info'));
    return screen.findByRole('button', {
      name: 'Curtir a resposta: Um prato que eu cozinho bem de verdade:',
    });
  }

  it('curte uma resposta com comentário: 1 chamada com alvo e texto aparado', async () => {
    m.interact.mockResolvedValue(null);
    await fireEvent.press(await openDetail());
    expect(
      screen.getByText(
        'Você está curtindo a resposta “Um prato que eu cozinho bem de verdade:” de Bia.',
      ),
    ).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Comentário (opcional)'), '  Me ensina?  ');
    expect(screen.getByLabelText('10 de 140 caracteres')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Curtir e comentar' }));
    await waitFor(() =>
      expect(m.interact).toHaveBeenCalledWith('b', 'like', {
        kind: 'resposta',
        ref: 'p1',
        comment: 'Me ensina?',
      }),
    );
    // o perfil fecha e a próxima pessoa aparece
    await waitFor(() =>
      expect(screen.getByTestId('candidate-card').props.accessibilityLabel).toMatch(/^Caio/),
    );
  });

  it('curte uma foto sem comentário', async () => {
    m.interact.mockResolvedValue(null);
    await openDetail();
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

  it('comentário com contato ou longo demais: erro neutro no formulário, nada some', async () => {
    m.interact.mockRejectedValue(biz('answer_not_allowed'));
    await fireEvent.press(await openDetail());
    await fireEvent.changeText(screen.getByLabelText('Comentário (opcional)'), 'me chama no zap');
    await fireEvent.press(screen.getByRole('button', { name: 'Curtir e comentar' }));
    expect(
      await screen.findByText(
        'Não use contatos, links, @ ou nomes de redes sociais. Combine pelo chat.',
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText('Comentário (opcional)')).toBeTruthy();

    m.interact.mockClear();
    await fireEvent.changeText(screen.getByLabelText('Comentário (opcional)'), 'x'.repeat(141));
    await fireEvent.press(screen.getByRole('button', { name: 'Curtir e comentar' }));
    expect(await screen.findByText('O comentário pode ter até 140 caracteres.')).toBeTruthy();
    expect(m.interact).not.toHaveBeenCalled();
  });
});

describe('Perfil detalhado: visibilidade (US-60, US-61)', () => {
  it('mostra intenção, só os campos que vieram e as respostas; nada de moderação', async () => {
    await render(
      <ProfileDetail candidate={bia} onClose={jest.fn()} onLike={jest.fn()} onPass={jest.fn()} />,
    );
    expect(screen.getByLabelText('Procura: casual')).toBeTruthy();
    expect(screen.getByLabelText('Atividade física: com frequência')).toBeTruthy();
    expect(screen.getByLabelText('Leão')).toBeTruthy();
    expect(screen.queryByLabelText(/Bebida|Cigarro|Profissão|filhos/)).toBeNull();
    expect(screen.getByText('Moqueca de caju.')).toBeTruthy();
    expect(screen.queryByText(/análise|oculto|modera/i)).toBeNull();
  });

  it('D-34: fotos no carrossel → intenção/campos → resposta', async () => {
    await render(<ProfileDetail candidate={bia} onClose={jest.fn()} />);
    const order = screen
      .getAllByLabelText(/^(Foto \d de 2|Procura: casual|Curtir a resposta.*)$/)
      .map((n) => n.props.accessibilityLabel as string);
    expect(order).toEqual(['Foto 1 de 2', 'Foto 2 de 2', 'Procura: casual']);
    expect(screen.getAllByTestId('public-prompt')).toHaveLength(1);
  });

  it('pré-visualização: sem "Curtir isto" e com o aviso de conteúdo em análise', async () => {
    await render(
      <ProfileDetail
        candidate={bia}
        preview
        previewHint="O que está em análise só aparece para os outros depois de liberado."
        onClose={jest.fn()}
        onLikeTarget={jest.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: /Curtir a/ })).toBeNull();
    expect(screen.getByText(/só aparece para os outros depois de liberado/)).toBeTruthy();
  });

  it('limite esgotado no perfil: "Curtir isto" desativado e aviso', async () => {
    await render(
      <ProfileDetail
        candidate={bia}
        likesExhausted
        onClose={jest.fn()}
        onLike={jest.fn()}
        onPass={jest.fn()}
        onLikeTarget={jest.fn()}
      />,
    );
    expect(
      screen.getByRole('button', { name: 'Curtir a foto 1' }).props.accessibilityState.disabled,
    ).toBe(true);
    expect(screen.getByRole('button', { name: 'Curtir' }).props.accessibilityState.disabled).toBe(
      true,
    );
    expect(screen.getByRole('button', { name: 'Passar' }).props.accessibilityState.disabled).toBe(
      false,
    );
    expect(screen.getByTestId('detail-like-limit')).toHaveTextContent(
      /Você chegou ao limite de curtidas por hoje\. Volte amanhã\. Passar continua liberado\./,
    );
    expect(screen.getByTestId('detail-like-limit')).not.toHaveTextContent(/\d/);
  });
});
