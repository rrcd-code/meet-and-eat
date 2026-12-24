import { render, screen, waitFor } from '@testing-library/react-native';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import RootLayout from '@/app/_layout';

jest.mock('expo-font', () => ({ useFonts: jest.fn() }));
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn().mockResolvedValue(undefined),
  hideAsync: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@expo-google-fonts/bricolage-grotesque/700Bold', () => ({
  BricolageGrotesque_700Bold: 1,
}));
jest.mock('@expo-google-fonts/bricolage-grotesque/800ExtraBold', () => ({
  BricolageGrotesque_800ExtraBold: 2,
}));
jest.mock('@expo-google-fonts/plus-jakarta-sans/400Regular', () => ({
  PlusJakartaSans_400Regular: 3,
}));
jest.mock('@expo-google-fonts/plus-jakarta-sans/500Medium', () => ({
  PlusJakartaSans_500Medium: 4,
}));
jest.mock('@expo-google-fonts/plus-jakarta-sans/600SemiBold', () => ({
  PlusJakartaSans_600SemiBold: 5,
}));
jest.mock('@expo-google-fonts/plus-jakarta-sans/700Bold', () => ({
  PlusJakartaSans_700Bold: 6,
}));
// sessão ainda carregando: o layout mostra a tela de espera (marca + "Carregando")
jest.mock('@/providers/session', () => ({
  SessionProvider: ({ children }: { children: unknown }) => children,
  useSession: () => ({ session: null, account: null, loading: true }),
}));
jest.mock('expo-router', () => ({ Stack: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children: unknown }) => children,
}));

const fonts = useFonts as jest.Mock;
const hide = SplashScreen.hideAsync as jest.Mock;

describe('Layout raiz — carregamento das fontes', () => {
  beforeEach(() => hide.mockClear());

  it('enquanto as fontes carregam, segura a splash e não renderiza o app', async () => {
    fonts.mockReturnValue([false, null]);
    await render(<RootLayout />);
    expect(screen.queryByLabelText('Carregando')).toBeNull();
    expect(hide).not.toHaveBeenCalled();
  });

  it('se a fonte falhar, esconde a splash e segue com a fonte do sistema', async () => {
    fonts.mockReturnValue([false, new Error('rede indisponível')]);
    await render(<RootLayout />);
    expect(screen.getByLabelText('Carregando')).toBeTruthy();
    await waitFor(() => expect(hide).toHaveBeenCalledTimes(1));
  });

  it('com as fontes carregadas, esconde a splash e renderiza o app', async () => {
    fonts.mockReturnValue([true, null]);
    await render(<RootLayout />);
    expect(screen.getByLabelText('Carregando')).toBeTruthy();
    await waitFor(() => expect(hide).toHaveBeenCalledTimes(1));
  });
});
