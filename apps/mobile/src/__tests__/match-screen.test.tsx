import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import MatchScreen from '@/app/match/[id]';
import { loadMatches, loadMatchRestaurants } from '@/lib/discovery';
import { loadMatchPlans } from '@/lib/plans';

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: jest.fn(), back: jest.fn() },
    useLocalSearchParams: () => ({ id: 'm1' }),
    useFocusEffect: (cb: () => void) => useEffect(() => cb(), [cb]),
  };
});
jest.mock('@/lib/discovery', () => ({
  loadMatches: jest.fn(),
  loadMatchRestaurants: jest.fn(),
  unmatch: jest.fn(),
  blockUser: jest.fn(),
}));
jest.mock('@/lib/plans', () => ({ loadMatchPlans: jest.fn() }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const plans = loadMatchPlans as jest.Mock;

describe('Tela do match — seção Planejar encontro', () => {
  beforeEach(() => {
    plans.mockReset();
    (loadMatches as jest.Mock).mockResolvedValue([
      { match_id: 'm1', other_id: 'u2', display_name: 'Bia', photo_path: null, created_at: '' },
    ]);
    (loadMatchRestaurants as jest.Mock).mockResolvedValue([]);
  });

  it('mostra erro e permite tentar de novo quando a situação do encontro falha (QA P3)', async () => {
    plans.mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce([]);
    await render(<MatchScreen />);
    expect(await screen.findByText(/situação do encontro/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Nenhum encontro planejado ainda.')).toBeTruthy();
    await waitFor(() => expect(plans).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(/situação do encontro/)).toBeNull();
  });
});
