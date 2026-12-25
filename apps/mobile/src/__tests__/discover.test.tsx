import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AccessibilityInfo } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { createGestureController } from 'react-native-gesture-handler/jest-utils';
import DiscoverScreen from '@/app/(tabs)/index';
import {
  interact,
  loadFeed,
  undoLastPass,
  updateApproxLocation,
  type Candidate,
} from '@/lib/discovery';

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
  loadMyExtras: jest.fn().mockRejectedValue(new Error('sem rede')),
  loadLikeQuota: jest.fn().mockRejectedValue(new Error('sem rede')),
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

const bia: Candidate = {
  profile_id: 'b',
  display_name: 'Bia',
  age: 29,
  bio: 'Caço tapioca boa em Olinda.',
  distance_km: 3,
  score: 87,
  reasons: [
    'Vocês dois curtem Japonesa e Nordestina',
    'Ambos livres sexta à noite',
    'Mesmo estilo de saída: boteco descontraído',
  ],
  has_common_slot: true,
  photo_paths: ['b/1.jpg', 'b/2.jpg', 'b/3.jpg'],
};
const caio: Candidate = {
  ...bia,
  profile_id: 'c',
  display_name: 'Caio',
  age: 31,
  photo_paths: [],
  reasons: [],
};

const mocked = {
  interact: interact as jest.MockedFunction<typeof interact>,
  loadFeed: loadFeed as jest.MockedFunction<typeof loadFeed>,
  undo: undoLastPass as jest.MockedFunction<typeof undoLastPass>,
  location: updateApproxLocation as jest.MockedFunction<typeof updateApproxLocation>,
};

const wrapper = ({ children }: { children: ReactNode }) => (
  <GestureHandlerRootView>{children}</GestureHandlerRootView>
);
const H = { includeHiddenElements: true } as const;
const renderScreen = () => render(<DiscoverScreen />, { wrapper });

describe('Descoberta (US-11, US-12, US-14)', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mocked.interact.mockReset();
    mocked.undo.mockReset();
    mocked.location.mockResolvedValue('ok');
    mocked.loadFeed.mockReset();
    mocked.loadFeed.mockResolvedValue([bia, caio]);
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  });

  it('mostra nome, idade, selo, motivos e distância do candidato', async () => {
    await renderScreen();
    const card = await screen.findByTestId('candidate-card');
    expect(within(card).getByText('87%')).toBeTruthy();
    expect(within(card).getByText('Vocês dois curtem Japonesa e Nordestina')).toBeTruthy();
    expect(within(card).getByText('até 3 km')).toBeTruthy();
    expect(within(card).getByText(/Bia,/)).toBeTruthy();
    expect(within(card).getByText('29')).toBeTruthy();
    // a próxima pessoa aparece atrás, fora da árvore de acessibilidade
    expect(screen.queryByTestId('card-behind')).toBeNull();
    expect(screen.getByTestId('card-behind', { includeHiddenElements: true })).toBeTruthy();
  });

  it('o cartão é um único elemento acessível com resumo e ações', async () => {
    await renderScreen();
    const card = await screen.findByTestId('candidate-card');
    expect(card.props.accessibilityLabel).toMatch(
      /^Bia, 29 anos\. até 3 km\. compatibilidade 87 por cento\. foto 1 de 3\./,
    );
    const names = (card.props.accessibilityActions as { name: string }[]).map((a) => a.name);
    expect(names).toEqual(['activate', 'like', 'pass', 'nextPhoto', 'prevPhoto']);
  });

  it('curtida recíproca abre a tela do match', async () => {
    mocked.interact.mockResolvedValue('m1');
    await renderScreen();
    await screen.findByText('87%');
    await fireEvent.press(screen.getByRole('button', { name: 'Curtir' }));
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith({
        pathname: '/match/[id]',
        params: { id: 'm1', novo: '1' },
      }),
    );
    expect(mocked.interact).toHaveBeenCalledWith('b', 'like');
  });

  it('botão Passar chama a RPC, mostra a próxima pessoa e libera o desfazer', async () => {
    mocked.interact.mockResolvedValue(null);
    mocked.undo.mockResolvedValue('b');
    await renderScreen();
    await screen.findByText('87%');
    const undo = screen.getByRole('button', { name: 'Desfazer último passar' });
    expect(undo).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Passar' }));
    await waitFor(() => expect(mocked.interact).toHaveBeenCalledWith('b', 'pass'));
    expect(await screen.findByText(/Caio,/)).toBeTruthy();
    const undoNow = screen.getByRole('button', { name: 'Desfazer último passar' });
    expect(undoNow).toBeEnabled();
    await fireEvent.press(undoNow);
    await waitFor(() => expect(mocked.undo).toHaveBeenCalledTimes(1));
  });

  it('ações de acessibilidade do cartão curtem e passam', async () => {
    mocked.interact.mockResolvedValue(null);
    await renderScreen();
    const card = await screen.findByTestId('candidate-card');
    await fireEvent(card, 'accessibilityAction', { nativeEvent: { actionName: 'like' } });
    await waitFor(() => expect(mocked.interact).toHaveBeenCalledWith('b', 'like'));
    const next = await screen.findByTestId('candidate-card');
    await waitFor(() => expect(next.props.accessibilityLabel).toMatch(/^Caio/));
    await fireEvent(next, 'accessibilityAction', { nativeEvent: { actionName: 'pass' } });
    await waitFor(() => expect(mocked.interact).toHaveBeenCalledWith('c', 'pass'));
  });

  it('tocar na direita/esquerda da foto troca a foto, os indicadores e anuncia', async () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    await renderScreen();
    const card = await screen.findByTestId('candidate-card');
    expect(screen.getAllByTestId('photo-indicator')).toHaveLength(2);
    await fireEvent.press(screen.getByTestId('photo-next', H));
    expect(card.props.accessibilityLabel).toMatch(/foto 2 de 3/);
    expect(announce).toHaveBeenLastCalledWith('Foto 2 de 3');
    // zonas de toque ficam fora do TalkBack (a troca é pelas ações do cartão)
    expect(screen.queryByTestId('photo-next')).toBeNull();
    await fireEvent.press(screen.getByTestId('photo-next', H));
    await fireEvent.press(screen.getByTestId('photo-next', H));
    expect(screen.getByTestId('candidate-card').props.accessibilityLabel).toMatch(/foto 3 de 3/);
    await fireEvent.press(screen.getByTestId('photo-prev', H));
    expect(screen.getByTestId('candidate-card').props.accessibilityLabel).toMatch(/foto 2 de 3/);
    await fireEvent(screen.getByTestId('candidate-card'), 'accessibilityAction', {
      nativeEvent: { actionName: 'prevPhoto' },
    });
    expect(screen.getByTestId('candidate-card').props.accessibilityLabel).toMatch(/foto 1 de 3/);
  });

  it('tocar nas informações abre o perfil detalhado com os blocos', async () => {
    await renderScreen();
    await screen.findByText('87%');
    await fireEvent.press(screen.getByTestId('card-info'));
    expect(await screen.findByText('Por que combinam')).toBeTruthy();
    expect(screen.getByText('Cozinhas em comum')).toBeTruthy();
    expect(screen.getByLabelText('Japonesa')).toBeTruthy();
    expect(screen.getByText('Vocês dois estão livres sexta à noite.')).toBeTruthy();
    expect(screen.getByText('Caço tapioca boa em Olinda.')).toBeTruthy();
    // D-34: fotos no carrossel horizontal, "Foto N de T"
    expect(screen.getByLabelText(/^Foto 2 de \d$/)).toBeTruthy();
  });

  it('avisa sobre limite de ações', async () => {
    mocked.interact.mockRejectedValue({ code: '53400' });
    await renderScreen();
    await screen.findByText('87%');
    await fireEvent.press(screen.getByRole('button', { name: 'Passar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Muitas ações/);
  });

  it('pede localização quando negada', async () => {
    mocked.location.mockResolvedValue('negada');
    await renderScreen();
    expect(await screen.findByText('Precisamos da sua região')).toBeTruthy();
  });

  it('estado vazio oferece atualizar e ampliar raio', async () => {
    mocked.loadFeed.mockResolvedValue([]);
    await renderScreen();
    expect(await screen.findByText('Ninguém por perto agora')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Ampliar raio' }));
    expect(mockPush).toHaveBeenCalledWith('/edit/availability');
    await fireEvent.press(screen.getByRole('button', { name: 'Atualizar' }));
    await waitFor(() => expect(mocked.loadFeed).toHaveBeenCalledTimes(2));
  });

  it('com "reduzir movimento" a pilha continua funcional pelos botões', async () => {
    (AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(true);
    mocked.interact.mockResolvedValue(null);
    await renderScreen();
    await screen.findByText('87%');
    await fireEvent.press(screen.getByRole('button', { name: 'Curtir' }));
    await waitFor(() => expect(mocked.interact).toHaveBeenCalledWith('b', 'like'));
    expect(await screen.findByText(/Caio,/)).toBeTruthy();
  });
  it('toque duplo + ação de acessibilidade no mesmo tick registram UMA interação (QA P2-1)', async () => {
    let resolve: (v: string | null) => void = () => undefined;
    mocked.interact.mockImplementation(() => new Promise((r) => (resolve = r)));
    await renderScreen();
    const card = await screen.findByTestId('candidate-card');
    const like = screen.getByRole('button', { name: 'Curtir' });
    await act(async () => {
      fireEvent.press(like);
      fireEvent.press(like);
      fireEvent(card, 'accessibilityAction', { nativeEvent: { actionName: 'like' } });
      fireEvent(card, 'accessibilityAction', { nativeEvent: { actionName: 'pass' } });
    });
    expect(mocked.interact).toHaveBeenCalledTimes(1);
    await act(async () => resolve(null));
    expect(await screen.findByText(/Caio,/)).toBeTruthy();
    // handlers antigos do cartão da Bia não disparam de novo depois do sucesso
    expect(mocked.interact).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('arrastar para a direita além do limiar curte (gesto)', async () => {
    mocked.interact.mockResolvedValue(null);
    await renderScreen();
    await screen.findByText('87%');
    const pan = createGestureController('swipe-pan');
    await act(async () => {
      pan.begin();
      pan.activate({ translationX: 20, velocityX: 0 });
      pan.update({ translationX: 300, velocityX: 0 });
      pan.end({ translationX: 300, velocityX: 0 });
    });
    await waitFor(() => expect(mocked.interact).toHaveBeenCalledWith('b', 'like'));
    expect(mocked.interact).toHaveBeenCalledTimes(1);
  });

  it('arrastar curto para a esquerda não registra nada', async () => {
    await renderScreen();
    await screen.findByText('87%');
    const pan = createGestureController('swipe-pan');
    await act(async () => {
      pan.begin();
      pan.activate({ translationX: -20, velocityX: 0 });
      pan.end({ translationX: -40, velocityX: -100 });
    });
    expect(mocked.interact).not.toHaveBeenCalled();
  });

  it('se a RPC falha depois do gesto, o cartão volta e o erro aparece', async () => {
    mocked.interact.mockRejectedValue(new Error('rede'));
    await renderScreen();
    await screen.findByText('87%');
    const pan = createGestureController('swipe-pan');
    await act(async () => {
      pan.begin();
      pan.activate({ translationX: -20, velocityX: 0 });
      pan.end({ translationX: -320, velocityX: -1200 });
    });
    await waitFor(() => expect(mocked.interact).toHaveBeenCalledWith('b', 'pass'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Não foi possível registrar\./);
    expect(screen.getByTestId('candidate-card').props.accessibilityLabel).toMatch(/^Bia/);
  });

  it('erro genérico ao curtir mantém a pessoa e mostra a mensagem', async () => {
    mocked.interact.mockRejectedValue(new Error('500'));
    await renderScreen();
    await screen.findByText('87%');
    await fireEvent.press(screen.getByRole('button', { name: 'Curtir' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Não foi possível registrar\./);
    expect(screen.getByTestId('candidate-card').props.accessibilityLabel).toMatch(/^Bia/);
    // e dá para tentar de novo
    mocked.interact.mockResolvedValue(null);
    await fireEvent.press(screen.getByRole('button', { name: 'Curtir' }));
    await waitFor(() => expect(mocked.interact).toHaveBeenCalledTimes(2));
  });
});
