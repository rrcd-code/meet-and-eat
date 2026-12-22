import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AccessibilityInfo } from 'react-native';
import MatchesScreen from '@/app/(tabs)/matches';
import { loadLastMessages } from '@/lib/chat';
import { loadMatches } from '@/lib/discovery';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: jest.fn(), navigate: jest.fn() },
    useFocusEffect: (cb: () => void) => useEffect(() => cb(), [cb]),
  };
});
jest.mock('@/lib/discovery', () => ({
  loadMatches: jest.fn(),
  photoUrl: jest.fn().mockResolvedValue(null),
}));
jest.mock('@/lib/chat', () => ({ loadLastMessages: jest.fn() }));
jest.mock('@/providers/session', () => ({
  useSession: () => ({ session: { user: { id: 'eu-sintetico' } } }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const matches = loadMatches as jest.Mock;
const last = loadLastMessages as jest.Mock;
const push = router.push as jest.Mock;

const m = (id: string, name: string) => ({
  match_id: id,
  other_id: `o-${id}`,
  display_name: name,
  photo_path: null,
  created_at: '2026-12-20T12:00:00Z',
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
});

describe('Matches (UX-4)', () => {
  it('novos matches no carrossel e conversas com prévia; tocar abre o destino certo', async () => {
    matches.mockResolvedValue([m('m1', 'Ana Teste'), m('m2', 'Bia Teste')]);
    last.mockResolvedValue(
      new Map([
        ['m1', null],
        [
          'm2',
          {
            id: 7,
            match_id: 'm2',
            sender_id: 'eu-sintetico',
            body: 'Bora no sábado?',
            created_at: new Date().toISOString(),
          },
        ],
      ]),
    );
    await render(<MatchesScreen />);
    expect(await screen.findByRole('header', { name: 'Novos matches' })).toBeTruthy();
    expect(screen.getByText('Ana')).toBeTruthy();
    const convo = screen.getByRole('button', {
      name: /^Conversa com Bia Teste\. Você: Bora no sábado\?/,
    });
    // sem dado de leitura no banco, não há indicador de não lida (UX4-OQ-01)
    expect(screen.queryByLabelText(/não lida/)).toBeNull();

    await fireEvent.press(convo);
    expect(push).toHaveBeenCalledWith({
      pathname: '/chat/[id]',
      params: { id: 'm2', name: 'Bia Teste', other: 'o-m2' },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Ana Teste, match novo. Ver match' }));
    expect(push).toHaveBeenLastCalledWith({ pathname: '/match/[id]', params: { id: 'm1' } });
  });

  it('só matches novos: convida a mandar a primeira mensagem', async () => {
    matches.mockResolvedValue([m('m1', 'Ana Teste')]);
    last.mockResolvedValue(new Map([['m1', null]]));
    await render(<MatchesScreen />);
    expect(await screen.findByText(/mandar a primeira mensagem/)).toBeTruthy();
    expect(screen.queryByRole('header', { name: 'Conversas' })).toBeNull();
  });

  it('vazio: estado com CTA para Descobrir', async () => {
    matches.mockResolvedValue([]);
    last.mockResolvedValue(new Map());
    await render(<MatchesScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Ir para Descobrir' }));
    expect(router.navigate).toHaveBeenCalledWith('/');
  });

  it('falha nas últimas mensagens: lista simples continua abrindo o chat', async () => {
    matches.mockResolvedValue([m('m1', 'Ana Teste')]);
    last.mockRejectedValue(new Error('rede'));
    await render(<MatchesScreen />);
    expect(await screen.findByText('Não foi possível carregar as últimas mensagens.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Ana Teste. Abrir conversa' }));
    expect(push).toHaveBeenCalledWith(expect.objectContaining({ pathname: '/chat/[id]' }));
  });

  it('falha ao carregar matches: erro e "Tentar novamente"', async () => {
    matches.mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce([]);
    last.mockResolvedValue(new Map());
    await render(<MatchesScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Tentar novamente' }));
    expect(await screen.findByText('Nenhum match ainda')).toBeTruthy();
  });
});
