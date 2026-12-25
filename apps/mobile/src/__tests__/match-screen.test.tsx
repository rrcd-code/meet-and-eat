import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { AccessibilityInfo, Alert } from 'react-native';
import MatchScreen from '@/app/match/[id]';
import { blockUser, loadMatches, loadMatchRestaurants, unmatch } from '@/lib/discovery';
import { loadMatchPlans } from '@/lib/plans';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: jest.fn(), back: jest.fn() },
    useLocalSearchParams: jest.fn(() => ({ id: 'm1' })),
    useFocusEffect: (cb: () => void) => useEffect(() => cb(), [cb]),
  };
});
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn().mockResolvedValue(undefined),
  selectionAsync: jest.fn().mockResolvedValue(undefined),
  notificationAsync: jest.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' },
  NotificationFeedbackType: { Success: 'success', Error: 'error' },
}));
jest.mock('@/lib/discovery', () => ({
  loadMatches: jest.fn(),
  loadMatchRestaurants: jest.fn(),
  unmatch: jest.fn(),
  blockUser: jest.fn(),
  photoUrl: jest.fn().mockResolvedValue(null),
}));
// Storage falso (M10-B): só o link assinado da capa; nenhuma foto real (regra 9)
const mockSign = jest.fn();
jest.mock('@/lib/supabase', () => ({
  supabase: { storage: { from: () => ({ createSignedUrl: (...a: unknown[]) => mockSign(...a) }) } },
}));
jest.mock('@/lib/onboarding', () => ({ listPhotos: jest.fn().mockResolvedValue([]) }));
jest.mock('@/lib/plans', () => ({ loadMatchPlans: jest.fn() }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const plans = loadMatchPlans as jest.Mock;
const push = router.push as jest.Mock;
const params = useLocalSearchParams as jest.Mock;

const restaurant = {
  restaurant_id: 'r1',
  name: 'Cozinha Teste',
  neighborhood: 'Boa Viagem',
  address: 'Rua Fictícia, 1',
  reason: 'Japonesa, que vocês dois curtem',
};

describe('Tela do match', () => {
  beforeEach(() => {
    plans.mockReset();
    plans.mockResolvedValue([]);
    push.mockReset();
    params.mockReturnValue({ id: 'm1' });
    (loadMatches as jest.Mock).mockResolvedValue([
      { match_id: 'm1', other_id: 'u2', display_name: 'Bia', photo_path: null, created_at: '' },
    ]);
    (loadMatchRestaurants as jest.Mock).mockResolvedValue([]);
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  });

  it('mostra erro e permite tentar de novo quando a situação do encontro falha (QA P3)', async () => {
    plans.mockReset();
    plans.mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce([]);
    await render(<MatchScreen />);
    expect(await screen.findByText(/situação do encontro/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Nenhum encontro planejado ainda.')).toBeTruthy();
    await waitFor(() => expect(plans).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(/situação do encontro/)).toBeNull();
  });

  it('match novo: comemora, mostra as duas fotos, o restaurante sugerido e os CTAs', async () => {
    params.mockReturnValue({ id: 'm1', novo: '1' });
    (loadMatchRestaurants as jest.Mock).mockResolvedValue([restaurant]);
    await render(<MatchScreen />);
    expect(await screen.findByText('Deu match com Bia!')).toBeTruthy();
    expect(screen.getByLabelText('Foto de Você')).toBeTruthy();
    expect(screen.getByLabelText('Foto de Bia')).toBeTruthy();
    expect(await screen.findByLabelText(/^Sugestão principal: Cozinha Teste/)).toBeTruthy();
    expect(screen.getAllByTestId('confetti', { includeHiddenElements: true }).length).toBe(12);
    expect(Haptics.notificationAsync).toHaveBeenCalledWith('success');

    await fireEvent.press(screen.getByRole('button', { name: 'Mandar mensagem' }));
    expect(push).toHaveBeenCalledWith({
      pathname: '/chat/[id]',
      params: { id: 'm1', name: 'Bia', other: 'u2' },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Planejar encontro' }));
    expect(push).toHaveBeenCalledWith({
      pathname: '/plan/[matchId]',
      params: { matchId: 'm1', name: 'Bia', other: 'u2' },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar descobrindo' }));
    expect(router.back).toHaveBeenCalled();
  });

  it('com "reduzir movimento" não há confete', async () => {
    (AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(true);
    params.mockReturnValue({ id: 'm1', novo: '1' });
    await render(<MatchScreen />);
    expect(await screen.findByText('Deu match com Bia!')).toBeTruthy();
    await waitFor(() =>
      expect(screen.queryAllByTestId('confetti', { includeHiddenElements: true })).toHaveLength(0),
    );
  });

  it('ações de segurança ficam no menu "Mais opções" e continuam funcionando', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    (unmatch as jest.Mock).mockResolvedValue(undefined);
    (blockUser as jest.Mock).mockResolvedValue(undefined);
    await render(<MatchScreen />);
    await screen.findByText('Bia');
    expect(screen.queryByRole('button', { name: 'Bloquear' })).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Mais opções' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Denunciar' }));
    expect(push).toHaveBeenCalledWith({
      pathname: '/report',
      params: { target: 'u2', context: 'card' },
    });

    await fireEvent.press(screen.getByRole('button', { name: 'Mais opções' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Desfazer match' }));
    const unmatchCall = alert.mock.calls.at(-1)!;
    expect(unmatchCall[0]).toBe('Desfazer match?');
    unmatchCall[2]![1]!.onPress!();
    await waitFor(() => expect(unmatch).toHaveBeenCalledWith('m1'));

    await fireEvent.press(screen.getByRole('button', { name: 'Mais opções' }));
    await fireEvent.press(await screen.findByRole('button', { name: 'Bloquear' }));
    const blockCall = alert.mock.calls.at(-1)!;
    expect(blockCall[0]).toBe('Bloquear?');
    blockCall[2]![1]!.onPress!();
    await waitFor(() => expect(blockUser).toHaveBeenCalledWith('u2'));
    alert.mockRestore();
  });

  describe('M10-B: capa do restaurante (bucket privado, link curto)', () => {
    const H = { includeHiddenElements: true };
    beforeEach(() => mockSign.mockReset());

    it('com capa atual: assina com TTL curto (60 s) e mostra a foto por cima da ilustrada', async () => {
      mockSign.mockResolvedValue({
        data: { signedUrl: 'https://signed.invalid/capa' },
        error: null,
      });
      (loadMatchRestaurants as jest.Mock).mockResolvedValue([
        { ...restaurant, cover_path: 'r1/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.jpg' },
      ]);
      await render(<MatchScreen />);
      expect(await screen.findByTestId('cover-r1-photo', H)).toBeTruthy();
      expect(mockSign).toHaveBeenCalledWith('r1/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.jpg', 60);
      // cacheKey pelo caminho: renovar o link a cada ~55 s não baixa a imagem de novo
      expect(screen.getByTestId('cover-r1-photo', H).props.source).toEqual([
        {
          uri: 'https://signed.invalid/capa',
          cacheKey: 'restaurant-cover:r1/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.jpg',
        },
      ]);
    });

    it('sem capa (ou oculta: o servidor não devolve caminho): só a ilustrada, sem assinar', async () => {
      (loadMatchRestaurants as jest.Mock).mockResolvedValue([{ ...restaurant, cover_path: null }]);
      await render(<MatchScreen />);
      expect(await screen.findByTestId('cover-r1', H)).toBeTruthy();
      expect(screen.queryByTestId('cover-r1-photo', H)).toBeNull();
      expect(mockSign).not.toHaveBeenCalled();
    });

    it('assinatura recusada (capa trocada/oculta na hora): cai na ilustrada', async () => {
      mockSign.mockResolvedValue({ data: null, error: new Error('Object not found') });
      (loadMatchRestaurants as jest.Mock).mockResolvedValue([
        { ...restaurant, cover_path: 'r1/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.jpg' },
      ]);
      await render(<MatchScreen />);
      await waitFor(() => expect(mockSign).toHaveBeenCalled());
      expect(await screen.findByTestId('cover-r1', H)).toBeTruthy();
      expect(screen.queryByTestId('cover-r1-photo', H)).toBeNull();
    });
  });
});

describe('M14-15a / M14-17 — linha fixa e vazio dos restaurantes (D47-01, D48-01)', () => {
  const LINE =
    'Sugestões pelo seu perfil. Confirme com a outra pessoa se o lugar serve para os dois.';
  beforeEach(() => {
    plans.mockReset();
    plans.mockResolvedValue([]);
    params.mockReturnValue({ id: 'm1' });
    (loadMatches as jest.Mock).mockResolvedValue([
      { match_id: 'm1', other_id: 'u2', display_name: 'Bia', photo_path: null, created_at: '' },
    ]);
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  });

  it.each([
    ['com restaurantes', [restaurant]],
    ['sem restaurantes', []],
  ])(
    'a linha é sempre a mesma (%s) e não fala mais em "vocês dois" pelo bolso',
    async (_n, list) => {
      (loadMatchRestaurants as jest.Mock).mockResolvedValue(list);
      await render(<MatchScreen />);
      expect(await screen.findByTestId('match-own-profile-line')).toHaveTextContent(LINE);
      expect(screen.queryByText(/bolso/)).toBeNull();
    },
  );

  it('sem restaurante que atenda: vazio com texto, não erro', async () => {
    (loadMatchRestaurants as jest.Mock).mockResolvedValue([]);
    await render(<MatchScreen />);
    expect(
      await screen.findByText(
        'Nenhum restaurante combina com as suas escolhas por enquanto. Vocês podem combinar o lugar pela conversa.',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
