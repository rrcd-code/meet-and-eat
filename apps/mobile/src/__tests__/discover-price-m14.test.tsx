/**
 * M14-02 / M14-02a / M14-03 — botão "Minha faixa" no topo do Descobrir (D-42, D49-02) e a folha da troca
 * rápida (R-P2a, §13, QA68-S1). Fixtures sintéticas.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AccessibilityInfo } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import DiscoverScreen from '@/app/(tabs)/index';
import { loadFeed, updateApproxLocation, type Candidate } from '@/lib/discovery';
import { loadMyPriceState, setMyPriceRanges } from '@/lib/price-ranges';

const mockPush = jest.fn();
const mockFocus: { cb?: () => void } = {};
jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a) },
  useFocusEffect: (cb: () => void) => {
    mockFocus.cb = cb;
  },
}));
jest.mock('@/lib/discovery', () => ({
  interact: jest.fn(),
  isRateLimited: () => false,
  loadFeed: jest.fn(),
  undoLastPass: jest.fn(),
  updateApproxLocation: jest.fn(),
  photoUrl: jest.fn().mockResolvedValue(null),
}));
jest.mock('@/lib/profile-extras', () => ({
  loadMyExtras: jest.fn().mockRejectedValue(new Error('sem rede')),
  loadLikeQuota: jest.fn().mockRejectedValue(new Error('sem rede')),
}));
jest.mock('@/lib/price-ranges', () => ({
  loadMyPriceState: jest.fn(),
  setMyPriceRanges: jest.fn(),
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
  score: 80,
  reasons: [],
  has_common_slot: false,
  photo_paths: [],
};

const m = {
  feed: jest.mocked(loadFeed),
  loc: jest.mocked(updateApproxLocation),
  state: jest.mocked(loadMyPriceState),
  set: jest.mocked(setMyPriceRanges),
};
const wrapper = ({ children }: { children: ReactNode }) => (
  <GestureHandlerRootView>{children}</GestureHandlerRootView>
);
const BUTTON = 'Sua faixa de preço: econômico e moderado. Toque para trocar';

async function openSheet() {
  await render(<DiscoverScreen />, { wrapper });
  await fireEvent.press(await screen.findByRole('button', { name: BUTTON }));
  return screen.getByText('Sua faixa de preço');
}

beforeEach(() => {
  mockPush.mockReset();
  m.loc.mockResolvedValue('ok');
  m.feed.mockReset().mockResolvedValue([bia]);
  m.state.mockReset().mockResolvedValue({ ranges: [1, 2], visible: true });
  m.set.mockReset();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});

describe('M14-02 — botão "Minha faixa" no topo do Descobrir', () => {
  it('mostra "Minha faixa: $ $$" com papel de botão e nome por extenso', async () => {
    await render(<DiscoverScreen />, { wrapper });
    const btn = await screen.findByRole('button', { name: BUTTON });
    expect(within(btn).getByText('Minha faixa: $ $$')).toBeTruthy();
    expect(screen.getByTestId('price-quick-switch')).toBeTruthy();
  });

  it('também aparece com o Descobrir vazio', async () => {
    m.feed.mockResolvedValue([]);
    await render(<DiscoverScreen />, { wrapper });
    expect(await screen.findByText('Ninguém por perto agora')).toBeTruthy();
    expect(screen.getByRole('button', { name: BUTTON })).toBeTruthy();
  });

  it('sem a faixa carregada (falha), o botão não aparece e o Descobrir segue', async () => {
    m.state.mockRejectedValue(new Error('rede'));
    await render(<DiscoverScreen />, { wrapper });
    expect(await screen.findByTestId('candidate-card')).toBeTruthy();
    expect(screen.queryByTestId('price-quick-switch')).toBeNull();
  });

  it('salvar grava com UMA chamada, anuncia, recarrega o feed sem sair da tela e atualiza o botão', async () => {
    m.set.mockResolvedValue([1, 2, 3]);
    await openSheet();
    await waitFor(() => expect(m.feed).toHaveBeenCalledTimes(1));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Caprichado, faixa 3 de 4' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(m.set).toHaveBeenCalledTimes(1));
    expect(m.set).toHaveBeenCalledWith([1, 2, 3]);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(
      'Faixa de preço atualizada no seu perfil',
    );
    await waitFor(() => expect(m.feed).toHaveBeenCalledTimes(2));
    expect(mockPush).not.toHaveBeenCalled();
    expect(
      await screen.findByRole('button', {
        name: 'Sua faixa de preço: econômico, moderado e caprichado. Toque para trocar',
      }),
    ).toBeTruthy();
    expect(screen.getByText('Minha faixa: $ $$ $$$')).toBeTruthy();
    expect(screen.queryByText('Sua faixa de preço')).toBeNull();
  });

  it('M14-01 na folha: com 0 faixas o Salvar fica desativado e aparece o aviso', async () => {
    await openSheet();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Econômico, faixa 1 de 4' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Moderado, faixa 2 de 4' }));
    expect(screen.getByText('Escolha pelo menos uma faixa.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(m.set).not.toHaveBeenCalled();
  });

  it('erro do servidor fica na folha e não muda o botão', async () => {
    m.set.mockRejectedValue(new Error('rede'));
    await openSheet();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Especial, faixa 4 de 4' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(
      await screen.findByText('Não foi possível salvar a faixa. Tente novamente.'),
    ).toBeTruthy();
    expect(screen.getByText('Minha faixa: $ $$')).toBeTruthy();
  });

  it('M14-03: ao voltar para o Descobrir, relê a faixa (a mesma de Perfil → gostos)', async () => {
    await render(<DiscoverScreen />, { wrapper });
    await screen.findByRole('button', { name: BUTTON });
    m.state.mockResolvedValue({ ranges: [4], visible: false });
    // 1º foco é ignorado (carga inicial); o 2º é a volta de Perfil → gostos
    await act(async () => mockFocus.cb?.());
    await act(async () => mockFocus.cb?.());
    expect(
      await screen.findByRole('button', {
        name: 'Sua faixa de preço: especial. Toque para trocar',
      }),
    ).toBeTruthy();
  });
});

describe('M14-02a — folha da troca rápida', () => {
  it('faixa VISÍVEL: o que muda, que fica salva no perfil e o estado "aparece"', async () => {
    await openSheet();
    expect(
      screen.getByText(
        'Escolha uma ou mais faixas. Ela muda os restaurantes sugeridos para você e conta na compatibilidade só com quem também mostra a faixa.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText('A troca altera a faixa salva no seu perfil e vale até você mudar de novo.'),
    ).toBeTruthy();
    expect(screen.getByTestId('price-visibility-state')).toHaveTextContent(
      'Sua faixa aparece no seu perfil. Quem vê seu perfil verá a faixa nova.',
    );
    expect(screen.queryByText(/não aparece no seu perfil/)).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Econômico, faixa 1 de 4' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Moderado, faixa 2 de 4' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Caprichado, faixa 3 de 4' })).not.toBeChecked();
  });

  it('faixa OCULTA: estado "não aparece" e a frase própria de que não conta na compatibilidade (QA68-S1)', async () => {
    m.state.mockResolvedValue({ ranges: [1, 2], visible: false });
    await openSheet();
    expect(screen.getByTestId('price-visibility-state')).toHaveTextContent(
      'Sua faixa não aparece no seu perfil. Como sua faixa não aparece no perfil, ela não conta na compatibilidade.',
    );
    expect(screen.queryByText(/Sua faixa aparece no seu perfil/)).toBeNull();
  });

  it('atalho "Mudar o que aparece no perfil" é um link e abre /edit/food-visibility', async () => {
    await openSheet();
    const link = screen.getByRole('link', { name: 'Mudar o que aparece no perfil' });
    await fireEvent.press(link);
    expect(mockPush).toHaveBeenCalledWith('/edit/food-visibility');
    expect(screen.queryByText('Sua faixa de preço')).toBeNull();
  });

  it.each([true, false, null])(
    'nenhum texto da folha nem do botão contém "hoje", "renda" ou "salário" (visível = %s)',
    async (visible) => {
      m.state.mockResolvedValue({ ranges: [1, 2], visible });
      await openSheet();
      const flat = (c: unknown): string[] =>
        Array.isArray(c) ? c.flatMap(flat) : typeof c === 'string' ? [c] : [];
      const found: string[] = [
        ...screen
          .getAllByText(/.+/, { includeHiddenElements: true })
          .flatMap((n) => flat(n.props.children)),
        ...screen
          .getAllByLabelText(/.+/, { includeHiddenElements: true })
          .map((n) => String(n.props.accessibilityLabel)),
      ];
      expect(found).toContain('Sua faixa de preço');
      expect(found).toContain(BUTTON);
      for (const t of found) expect(t).not.toMatch(/\bhoje\b|renda|sal[áa]rio/i);
    },
  );
});
