import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AccessibilityInfo, Alert, type AlertButton } from 'react-native';
import ChatScreen from '@/app/chat/[id]';
import { loadIcebreakers, loadMessages, sendMessage } from '@/lib/chat';
import { blockUser, unmatch } from '@/lib/discovery';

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
jest.mock('@/lib/discovery', () => ({
  unmatch: jest.fn().mockResolvedValue(undefined),
  blockUser: jest.fn().mockResolvedValue(undefined),
  isRateLimited: (e: { code?: string }) => e?.code === '53400',
}));
jest.mock('@/providers/session', () => ({
  useSession: () => ({ session: { user: { id: 'eu-sintetico' } } }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const load = loadMessages as jest.Mock;
const ice = loadIcebreakers as jest.Mock;
const send = sendMessage as jest.Mock;

function confirmNextAlert(label: string) {
  jest.spyOn(Alert, 'alert').mockImplementationOnce((_t, _m, buttons?: AlertButton[]) => {
    buttons?.find((b) => b.text === label)?.onPress?.();
  });
}

// meio-dia do dia corrente em Recife (UTC-3): estável em qualquer fuso e horário do CI (o separador usa o dia de Recife)
const recifeDay = new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 10);
const today = new Date(`${recifeDay}T12:00:00-03:00`);
const yesterday = new Date(today.getTime() - 24 * 3600_000);

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  ice.mockResolvedValue([]);
});

describe('Chat (UX-4)', () => {
  it('bolhas minhas × da outra pessoa, separadas por dia, com hora no nome acessível', async () => {
    load.mockResolvedValue([
      { id: 1, match_id: 'm1', sender_id: 'u2', body: 'Oi!', created_at: yesterday.toISOString() },
      {
        id: 2,
        match_id: 'm1',
        sender_id: 'eu-sintetico',
        body: 'Olá',
        created_at: today.toISOString(),
      },
    ]);
    await render(<ChatScreen />);
    expect(await screen.findByLabelText(/^Bia Teste, \d\d:\d\d: Oi!$/)).toBeTruthy();
    expect(screen.getByLabelText(/^Você, \d\d:\d\d: Olá$/)).toBeTruthy();
    expect(screen.getByText('Hoje')).toBeTruthy();
    // sem mensagens não há quebra-gelo; com conversa ele some
    expect(screen.queryByLabelText('Sugestões para puxar assunto')).toBeNull();
  });

  it('conversa vazia: quebra-gelos do servidor viram chips que preenchem o campo', async () => {
    load.mockResolvedValue([]);
    ice.mockResolvedValue(['Vocês dois curtem Nordestina: qual o melhor baião de dois?']);
    await render(<ChatScreen />);
    await fireEvent.press(await screen.findByRole('radio', { name: /melhor baião de dois/ }));
    expect(screen.getByLabelText('Mensagem').props.value).toMatch(/baião de dois/);
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeEnabled();
  });

  it('M12-A: conversa vazia mostra a cena de pratos da marca e o convite', async () => {
    load.mockResolvedValue([]);
    await render(<ChatScreen />);
    expect(await screen.findByText('Vocês deram match!')).toBeTruthy();
    expect(
      screen.getByTestId('plate-scene-conversa', { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  it('envio com limite de taxa mostra a mensagem específica e mantém o texto', async () => {
    load.mockResolvedValue([]);
    send.mockRejectedValue({ code: '53400' });
    await render(<ChatScreen />);
    const input = await screen.findByLabelText('Mensagem');
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
    await fireEvent.changeText(input, 'Oi, tudo bem?');
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar' }));
    expect(await screen.findByText(/Muitas mensagens em pouco tempo/)).toBeTruthy();
    expect(send).toHaveBeenCalledWith('m1', 'Oi, tudo bem?');
    expect(screen.getByLabelText('Mensagem').props.value).toBe('Oi, tudo bem?');
  });

  it('segurança: denunciar, desfazer match e bloquear continuam a um toque do cabeçalho', async () => {
    load.mockResolvedValue([]);
    await render(<ChatScreen />);
    const shield = await screen.findByRole('button', {
      name: 'Segurança: denunciar, desfazer match ou bloquear',
    });

    await fireEvent.press(shield);
    await fireEvent.press(screen.getByRole('button', { name: 'Denunciar' }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/report',
      params: { target: 'u2', context: 'chat' },
    });

    await fireEvent.press(shield);
    confirmNextAlert('Confirmar');
    await fireEvent.press(screen.getByRole('button', { name: 'Desfazer match' }));
    await waitFor(() => expect(unmatch).toHaveBeenCalledWith('m1'));

    await fireEvent.press(shield);
    confirmNextAlert('Confirmar');
    await fireEvent.press(screen.getByRole('button', { name: 'Bloquear' }));
    await waitFor(() => expect(blockUser).toHaveBeenCalledWith('u2'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
  });

  it('atalho "Planejar encontro" no cabeçalho', async () => {
    load.mockResolvedValue([]);
    await render(<ChatScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Planejar encontro' }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/plan/[matchId]',
      params: { matchId: 'm1', name: 'Bia Teste', other: 'u2' },
    });
  });
});
