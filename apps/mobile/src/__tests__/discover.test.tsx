import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import DiscoverScreen from '@/app/(tabs)/index';
import { interact, loadFeed, updateApproxLocation, type Candidate } from '@/lib/discovery';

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
  photoUrl: jest.fn().mockResolvedValue(null),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const bia: Candidate = {
  profile_id: 'b',
  display_name: 'Bia',
  age: 29,
  bio: null,
  distance_km: 3,
  score: 87,
  reasons: ['Vocês dois curtem Japonesa e Nordestina', 'Ambos livres sexta à noite'],
  has_common_slot: true,
  photo_paths: [],
};

const mocked = {
  interact: interact as jest.MockedFunction<typeof interact>,
  loadFeed: loadFeed as jest.MockedFunction<typeof loadFeed>,
  location: updateApproxLocation as jest.MockedFunction<typeof updateApproxLocation>,
};

describe('Descoberta (US-11, US-12, US-14)', () => {
  beforeEach(() => {
    mockPush.mockReset();
    mocked.interact.mockReset();
    mocked.location.mockResolvedValue('ok');
    mocked.loadFeed.mockResolvedValue([bia]);
  });

  it('mostra score, motivos e distância do candidato', async () => {
    await render(<DiscoverScreen />);
    expect(await screen.findByText('87%')).toBeTruthy();
    expect(screen.getByText('• Vocês dois curtem Japonesa e Nordestina')).toBeTruthy();
    expect(screen.getByText('até 3 km')).toBeTruthy();
  });

  it('curtida recíproca abre a tela do match', async () => {
    mocked.interact.mockResolvedValue('m1');
    await render(<DiscoverScreen />);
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

  it('avisa sobre limite de ações', async () => {
    mocked.interact.mockRejectedValue({ code: '53400' });
    await render(<DiscoverScreen />);
    await screen.findByText('87%');
    await fireEvent.press(screen.getByRole('button', { name: 'Passar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/Muitas ações/);
  });

  it('pede localização quando negada', async () => {
    mocked.location.mockResolvedValue('negada');
    await render(<DiscoverScreen />);
    expect(await screen.findByText('Precisamos da sua região')).toBeTruthy();
  });
});
