import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import LoginScreen from '@/app/(auth)/login';
import { sendLoginCode } from '@/lib/auth';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));
jest.mock('@/lib/auth', () => ({ sendLoginCode: jest.fn() }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const mockedSend = sendLoginCode as jest.MockedFunction<typeof sendLoginCode>;

describe('LoginScreen', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockedSend.mockReset();
  });

  it('QA60-3: marca como cabeçalho único e slogan lido pelo leitor de tela', async () => {
    await render(<LoginScreen />);
    expect(screen.getByRole('header', { name: 'Meet & Eat' })).toBeTruthy();
    // um foco só para a marca (sem Logo acessível aninhado num grupo acessível)
    expect(screen.getAllByLabelText('Meet & Eat')).toHaveLength(1);
    // o slogan não fica escondido nem engolido pelo rótulo de um grupo
    const tagline = screen.getByText('Conectando pessoas pelo que elas amam comer.');
    let node = tagline.parent;
    while (node) {
      expect(node.props.accessible).not.toBe(true);
      node = node.parent;
    }
  });

  it('mantém o botão desabilitado com e-mail inválido', async () => {
    await render(<LoginScreen />);
    await fireEvent.changeText(screen.getByLabelText('E-mail'), 'ana@');
    expect(screen.getByRole('button', { name: 'Enviar código' })).toBeDisabled();
  });

  it('envia o código e vai para a verificação com o e-mail normalizado', async () => {
    mockedSend.mockResolvedValue();
    await render(<LoginScreen />);
    await fireEvent.changeText(screen.getByLabelText('E-mail'), ' Ana@Exemplo.com ');
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar código' }));
    await waitFor(() =>
      expect(mockPush).toHaveBeenCalledWith({
        pathname: '/verify',
        params: { email: 'ana@exemplo.com' },
      }),
    );
  });

  it('mostra erro quando o envio falha', async () => {
    mockedSend.mockRejectedValue(new Error('rede'));
    await render(<LoginScreen />);
    await fireEvent.changeText(screen.getByLabelText('E-mail'), 'ana@exemplo.com');
    await fireEvent.press(screen.getByRole('button', { name: 'Enviar código' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Não conseguimos enviar/);
    expect(mockPush).not.toHaveBeenCalled();
  });
});
