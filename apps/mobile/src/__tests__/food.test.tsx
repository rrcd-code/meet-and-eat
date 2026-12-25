import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import FoodScreen from '@/app/(onboarding)/food';
import { loadCatalog, loadSavedFood, saveFood } from '@/lib/onboarding';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) } }));
jest.mock('@/lib/onboarding', () => ({
  loadCatalog: jest.fn(),
  saveFood: jest.fn(),
  loadSavedFood: jest.fn(),
}));
jest.mock('@/lib/profile-food', () => ({
  loadFoodVisibility: jest.fn().mockResolvedValue({ fields: [], configured: true }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const mockedLoad = loadCatalog as jest.MockedFunction<typeof loadCatalog>;
const mockedSave = saveFood as jest.MockedFunction<typeof saveFood>;
const mockedSaved = loadSavedFood as jest.MockedFunction<typeof loadSavedFood>;

describe('Onboarding — passo 2 (US-06)', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockedSave.mockReset().mockResolvedValue();
    mockedSaved.mockReset().mockResolvedValue({
      cuisines: [],
      outingStyles: [],
      priceRanges: [],
      intent: null,
    });
    mockedLoad.mockImplementation(async (table) =>
      table === 'catalog_cuisines'
        ? [
            { key: 'japonesa', label: 'Japonesa' },
            { key: 'nordestina', label: 'Nordestina' },
            { key: 'italiana', label: 'Italiana' },
          ]
        : [{ key: 'boteco', label: 'Boteco descontraído' }],
    );
  });

  it('só libera com 3 culinárias, estilo, preço e intenção, e salva', async () => {
    await render(<FoodScreen />);
    const next = screen.getByRole('button', { name: 'Continuar' });
    await screen.findByLabelText('Japonesa');
    await fireEvent.press(screen.getByLabelText('Japonesa'));
    await fireEvent.press(screen.getByLabelText('Nordestina'));
    await fireEvent.press(screen.getByLabelText('Boteco descontraído'));
    await fireEvent.press(screen.getByLabelText('Moderado, faixa 2 de 4'));
    await fireEvent.press(screen.getByLabelText('Namoro sério'));
    expect(next).toBeDisabled();
    await fireEvent.press(screen.getByLabelText('Italiana'));
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(() =>
      expect(mockedSave).toHaveBeenCalledWith({
        cuisines: ['japonesa', 'nordestina', 'italiana'],
        outingStyles: ['boteco'],
        priceRanges: [2],
        intent: 'namoro_serio',
      }),
    );
    expect(mockPush).toHaveBeenCalledWith('/dietary');
  });

  it('retomada: preenche o que já está salvo e salva sem mudanças (US-10)', async () => {
    let resolve!: (v: Awaited<ReturnType<typeof loadSavedFood>>) => void;
    mockedSaved.mockReturnValue(new Promise((r) => (resolve = r)));
    await render(<FoodScreen />);
    expect(screen.getByText('Carregando o que você já salvou…')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
    await act(async () =>
      resolve({
        cuisines: ['japonesa', 'nordestina', 'italiana'],
        outingStyles: ['boteco'],
        priceRanges: [3],
        intent: 'casual',
      }),
    );
    expect(await screen.findByLabelText('Japonesa')).toBeChecked();
    expect(screen.queryByText('Carregando o que você já salvou…')).toBeNull();
    expect(screen.getByLabelText('Boteco descontraído')).toBeChecked();
    expect(screen.getByLabelText('Casual')).toBeSelected();
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(() =>
      expect(mockedSave).toHaveBeenCalledWith({
        cuisines: ['japonesa', 'nordestina', 'italiana'],
        outingStyles: ['boteco'],
        priceRanges: [3],
        intent: 'casual',
      }),
    );
  });

  it('retomada: falha ao carregar não bloqueia — formulário vazio e aviso (US-10)', async () => {
    mockedSaved.mockRejectedValue(new Error('rede'));
    await render(<FoodScreen />);
    expect(await screen.findByText(/Não foi possível carregar o que você já salvou/)).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(await screen.findByLabelText('Japonesa')).not.toBeChecked();
    await fireEvent.press(screen.getByLabelText('Japonesa'));
    expect(screen.getByLabelText('Japonesa')).toBeChecked();
  });
});
