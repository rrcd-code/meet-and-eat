import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AvailabilityScreen from '@/app/(onboarding)/availability';
import BasicsScreen from '@/app/(onboarding)/basics';
import DietaryScreen from '@/app/(onboarding)/dietary';
import FavoritesScreen from '@/app/(onboarding)/favorites';
import * as onboarding from '@/lib/onboarding';

// Retomada do onboarding (PR #3 P3 / US-10): cada passo vem preenchido com o
// que já está salvo; falha ao carregar não bloqueia.
const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) } }));
jest.mock('@/lib/onboarding', () => ({
  listPhotos: jest.fn(),
  signedPhotoUrl: jest.fn(),
  uploadPhoto: jest.fn(),
  removePhoto: jest.fn(),
  saveBasics: jest.fn(),
  loadSavedBasics: jest.fn(),
  loadCatalog: jest.fn(),
  saveDietary: jest.fn(),
  loadSavedDietary: jest.fn(),
  loadRestaurants: jest.fn(),
  saveFavorites: jest.fn(),
  loadSavedFavorites: jest.fn(),
  saveAvailability: jest.fn(),
  completeOnboarding: jest.fn(),
  loadSavedAvailability: jest.fn(),
}));
jest.mock('@/lib/photos', () => ({
  PhotoTooLargeError: class extends Error {},
  pickProfilePhoto: jest.fn(),
}));
jest.mock('@/providers/session', () => ({
  useSession: () => ({ refreshAccount: jest.fn() }),
}));
jest.mock('@/lib/profile-food', () => ({
  loadFoodVisibility: jest.fn().mockResolvedValue({ fields: [], configured: true }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const m = onboarding as jest.Mocked<typeof onboarding>;
const LOADING = 'Carregando o que você já salvou…';
const LOAD_ERROR = /Não foi possível carregar o que você já salvou/;

beforeEach(() => {
  jest.clearAllMocks();
  m.listPhotos.mockResolvedValue([{ id: 'f1', path: 'u1/a.jpg', position: 0 }]);
  m.signedPhotoUrl.mockResolvedValue(null);
  m.saveBasics.mockResolvedValue();
  m.loadCatalog.mockResolvedValue([
    { key: 'vegetariano', label: 'Vegetariano' },
    { key: 'sem_lactose', label: 'Sem lactose' },
  ]);
  m.saveDietary.mockResolvedValue();
  m.loadRestaurants.mockResolvedValue([
    { id: 'r1', name: 'Cozinha Teste', neighborhood: 'Boa Viagem' },
    { id: 'r2', name: 'Bar Fictício', neighborhood: 'Casa Forte' },
  ]);
  m.saveFavorites.mockResolvedValue();
  m.saveAvailability.mockResolvedValue();
  m.completeOnboarding.mockResolvedValue();
});

describe('Retomada — passo 1, sobre você', () => {
  it('preenche nome, gênero, quem quer conhecer e bairro', async () => {
    let resolve!: (v: onboarding.SavedBasics) => void;
    m.loadSavedBasics.mockReturnValue(new Promise((r) => (resolve = r)));
    await render(<BasicsScreen />);
    expect(screen.getByText(LOADING)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
    await act(async () =>
      resolve({
        displayName: 'Pessoa Teste',
        gender: 'mulher',
        seeking: ['homem', 'nao_binario'],
        neighborhood: 'Graças',
      }),
    );
    expect(await screen.findByDisplayValue('Pessoa Teste')).toBeTruthy();
    expect(screen.getByDisplayValue('Graças')).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Mulher' })).toBeSelected();
    const seeking = screen.getAllByRole('checkbox');
    expect(seeking.filter((c) => c.props.accessibilityState?.checked)).toHaveLength(2);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled());
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(() =>
      expect(m.saveBasics).toHaveBeenCalledWith({
        displayName: 'Pessoa Teste',
        gender: 'mulher',
        seeking: ['homem', 'nao_binario'],
        neighborhood: 'Graças',
      }),
    );
  });

  it('falha ao carregar: formulário vazio, aviso não bloqueante', async () => {
    m.loadSavedBasics.mockRejectedValue(new Error('rede'));
    await render(<BasicsScreen />);
    expect(await screen.findByText(LOAD_ERROR)).toBeTruthy();
    expect(screen.queryByText(LOADING)).toBeNull();
    expect(screen.getByLabelText('Como quer ser chamado(a)')).toHaveDisplayValue('');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('Retomada — passo 3, restrições', () => {
  it('preenche restrições já autorizadas e mantém a autorização', async () => {
    m.loadSavedDietary.mockResolvedValue({ restrictions: ['vegetariano'], authorized: true });
    await render(<DietaryScreen />);
    expect(await screen.findByRole('checkbox', { name: 'Vegetariano' })).toBeChecked();
    expect(
      screen.getByRole('checkbox', {
        name: 'Autorizo o uso das minhas restrições só para filtrar restaurantes',
      }),
    ).toBeChecked();
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(() => expect(m.saveDietary).toHaveBeenCalledWith(['vegetariano']));
  });

  it('falha ao carregar não bloqueia', async () => {
    m.loadSavedDietary.mockRejectedValue(new Error('rede'));
    await render(<DietaryScreen />);
    expect(await screen.findByText(LOAD_ERROR)).toBeTruthy();
    expect(await screen.findByRole('checkbox', { name: 'Vegetariano' })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled();
  });
});

describe('Retomada — passo 4, favoritos', () => {
  it('preenche favoritos e não reenvia restaurante que saiu da lista', async () => {
    m.loadSavedFavorites.mockResolvedValue(['r2', 'r-inativo']);
    await render(<FavoritesScreen />);
    expect(
      await screen.findByRole('checkbox', { name: 'Bar Fictício · Casa Forte' }),
    ).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Cozinha Teste · Boa Viagem' })).not.toBeChecked();
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(() => expect(m.saveFavorites).toHaveBeenCalledWith(['r2']));
  });

  it('falha ao carregar não bloqueia', async () => {
    m.loadSavedFavorites.mockRejectedValue(new Error('rede'));
    await render(<FavoritesScreen />);
    expect(await screen.findByText(LOAD_ERROR)).toBeTruthy();
    expect(
      await screen.findByRole('checkbox', { name: 'Cozinha Teste · Boa Viagem' }),
    ).not.toBeChecked();
  });
});

describe('Retomada — passo 5, disponibilidade', () => {
  it('preenche períodos e raio salvos', async () => {
    m.loadSavedAvailability.mockResolvedValue({
      slots: [{ weekday: 1, period: 'noite' }],
      radiusKm: 20,
    });
    await render(<AvailabilityScreen />);
    expect(await screen.findByRole('radio', { name: '20 km' })).toBeSelected();
    // M14-A2 (M14-26): a célula da grade tem nome "<dia>, <período>" em vez de só "Noite"
    expect(screen.getByRole('checkbox', { name: 'Segunda, noite' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Domingo, noite' })).not.toBeChecked();
    await fireEvent.press(screen.getByRole('button', { name: 'Concluir' }));
    await waitFor(() =>
      expect(m.saveAvailability).toHaveBeenCalledWith([{ weekday: 1, period: 'noite' }], 20),
    );
  });

  it('falha ao carregar: padrão de 10 km, nenhum período, aviso', async () => {
    m.loadSavedAvailability.mockRejectedValue(new Error('rede'));
    await render(<AvailabilityScreen />);
    expect(await screen.findByText(LOAD_ERROR)).toBeTruthy();
    expect(screen.getByRole('radio', { name: '10 km' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'Concluir' })).toBeDisabled();
  });
});
