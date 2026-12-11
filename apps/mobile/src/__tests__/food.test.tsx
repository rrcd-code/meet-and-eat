import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import FoodScreen from '@/app/(onboarding)/food';
import { loadCatalog, saveFood } from '@/lib/onboarding';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ router: { push: (...a: unknown[]) => mockPush(...a) } }));
jest.mock('@/lib/onboarding', () => ({ loadCatalog: jest.fn(), saveFood: jest.fn() }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const mockedLoad = loadCatalog as jest.MockedFunction<typeof loadCatalog>;
const mockedSave = saveFood as jest.MockedFunction<typeof saveFood>;

describe('Onboarding — passo 2 (US-06)', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mockedSave.mockReset().mockResolvedValue();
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
    await fireEvent.press(screen.getByLabelText('$$ Moderado'));
    await fireEvent.press(screen.getByLabelText('Relacionamento sério'));
    expect(next).toBeDisabled();
    await fireEvent.press(screen.getByLabelText('Italiana'));
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(() =>
      expect(mockedSave).toHaveBeenCalledWith({
        cuisines: ['japonesa', 'nordestina', 'italiana'],
        outingStyles: ['boteco'],
        priceRange: 2,
        intent: 'relacionamento_serio',
      }),
    );
    expect(mockPush).toHaveBeenCalledWith('/dietary');
  });
});
