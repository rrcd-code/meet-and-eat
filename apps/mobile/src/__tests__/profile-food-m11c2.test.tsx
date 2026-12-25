import type { ProfileFood } from '@meet-and-eat/shared';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import AvailabilityScreen from '@/app/(onboarding)/availability';
import FavoritesScreen from '@/app/(onboarding)/favorites';
import FoodScreen from '@/app/(onboarding)/food';
import EditFoodVisibilityScreen from '@/app/edit/food-visibility';
import type { Candidate } from '@/lib/discovery';
import * as onboarding from '@/lib/onboarding';
import { loadProfileCard } from '@/lib/profile-extras';
import { loadFoodVisibility, saveFoodVisibility } from '@/lib/profile-food';
import {
  cardCuisineLine,
  commonFirst,
  hasFoodContent,
  itemA11yLabel,
  normalizeFields,
  priceText,
  SIGNUP_HIDDEN_NOTICE,
  SIGNUP_VISIBILITY_NOTICE,
  slotText,
  toggleField,
} from '@/lib/profile-food-rules';
import { supabase } from '@/lib/supabase';
import { CandidateCard } from '@/ui/CandidateCard';
import { ProfileDetail } from '@/ui/ProfileDetail';

// M11-C2 — perfil completo do candidato (app). Fixtures sintéticas: nomes, bairros e restaurantes fictícios.
const mockBack = jest.fn();
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: {
    back: (...a: unknown[]) => mockBack(...a),
    push: (...a: unknown[]) => mockPush(...a),
  },
  usePreventRemove: () => jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn(), from: jest.fn() } }));
jest.mock('@/lib/discovery', () => ({ photoUrl: jest.fn().mockResolvedValue(null) }));
jest.mock('@/lib/onboarding', () => ({
  loadCatalog: jest.fn(),
  saveFood: jest.fn(),
  loadSavedFood: jest.fn(),
  loadRestaurants: jest.fn(),
  saveFavorites: jest.fn(),
  loadSavedFavorites: jest.fn(),
  saveAvailability: jest.fn(),
  loadSavedAvailability: jest.fn(),
  completeOnboarding: jest.fn(),
}));
jest.mock('@/providers/session', () => ({
  useSession: () => ({ refreshAccount: jest.fn() }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const rpc = supabase.rpc as unknown as jest.Mock;
const from = supabase.from as unknown as jest.Mock;
const ob = onboarding as jest.Mocked<typeof onboarding>;

const FULL: ProfileFood = {
  cuisines: [
    { key: 'italiana', label: 'Italiana', common: false },
    { key: 'japonesa', label: 'Japonesa', common: true },
    { key: 'nordestina', label: 'Nordestina', common: true },
    { key: 'peruana', label: 'Peruana', common: false },
  ],
  outing_styles: [
    { key: 'boteco', label: 'Boteco descontraído', common: true },
    { key: 'jantar', label: 'Jantar tranquilo', common: false },
  ],
  price_ranges: [2],
  common_slots: [
    { weekday: 5, period: 'noite' },
    { weekday: 6, period: 'tarde' },
  ],
  common_favorites: [
    { restaurant_id: 'r-1', name: 'Cozinha Fictícia', neighborhood: 'Bairro Teste' },
  ],
};

const base: Candidate = {
  profile_id: 'p-sintetico',
  display_name: 'Pessoa Teste',
  age: 29,
  bio: null,
  distance_km: 4,
  score: 70,
  reasons: ['Vocês dois curtem Japonesa e Nordestina', 'Ambos livres sexta à noite'],
  has_common_slot: true,
  photo_paths: [],
};

const withFood = (food: ProfileFood | null | undefined): Candidate => ({ ...base, food });

beforeEach(() => {
  jest.clearAllMocks();
});

describe('Regras do bloco food (M11-C2)', () => {
  it('leitor de tela: ", em comum" só nos itens em comum (US-83)', () => {
    expect(itemA11yLabel({ key: 'j', label: 'Japonesa', common: true })).toBe('Japonesa, em comum');
    expect(itemA11yLabel({ key: 'i', label: 'Italiana', common: false })).toBe('Italiana');
  });

  it('em comum primeiro, mantendo a ordem do catálogo', () => {
    expect(commonFirst(FULL.cuisines!).map((c) => c.key)).toEqual([
      'japonesa',
      'nordestina',
      'italiana',
      'peruana',
    ]);
  });

  it('horário só por período (sem hora) e preço sem cifrão para o leitor de tela', () => {
    expect(slotText({ weekday: 6, period: 'noite' })).toEqual({
      text: 'sáb. à noite',
      a11y: 'sábado à noite',
    });
    expect(priceText(3)).toEqual({
      text: '$$$ · caprichado',
      a11y: 'Faixa de preço: caprichado, 3 de 4',
    });
  });

  it('linha do cartão: até 3 cozinhas, em comum primeiro, e "+N"', () => {
    expect(cardCuisineLine(FULL)?.text).toBe('Japonesa · Nordestina · Italiana +1');
    expect(cardCuisineLine(FULL)?.a11y).toBe(
      'Cozinhas favoritas: Japonesa, em comum; Nordestina, em comum; Italiana; Peruana',
    );
    expect(cardCuisineLine({})).toBeNull();
    expect(cardCuisineLine(undefined)).toBeNull();
  });

  it('toggleField mantém a ordem fixa e normalizeFields descarta chaves desconhecidas', () => {
    expect(toggleField(['common_slots'], 'cuisines', true)).toEqual(['cuisines', 'common_slots']);
    expect(toggleField(['cuisines', 'price_range'], 'price_range', false)).toEqual(['cuisines']);
    expect(normalizeFields(['price_range', 'genero', 'cuisines'])).toEqual([
      'cuisines',
      'price_range',
    ]);
    expect(normalizeFields(null)).toEqual([]);
  });

  it('hasFoodContent: bloco vazio = nada; na pré-visualização horários não contam', () => {
    expect(hasFoodContent({})).toBe(false);
    expect(hasFoodContent({ common_slots: [] })).toBe(true);
    expect(hasFoodContent({ common_slots: [] }, true)).toBe(false);
  });
});

describe('Perfil detalhado — combinações de visibilidade (US-83..US-86)', () => {
  it('tudo visível com match: cozinhas, estilo, preço, horários e favoritos em comum', async () => {
    await render(<ProfileDetail candidate={withFood(FULL)} onClose={jest.fn()} />);
    const cuisines = screen.getByTestId('food-cuisines');
    expect(within(cuisines).getByText('Cozinhas favoritas')).toBeTruthy();
    expect(within(cuisines).getByLabelText('Japonesa, em comum')).toBeTruthy();
    expect(within(cuisines).getByLabelText('Nordestina, em comum')).toBeTruthy();
    expect(within(cuisines).getByLabelText('Italiana')).toBeTruthy();
    expect(within(cuisines).queryByLabelText('Italiana, em comum')).toBeNull();
    expect(within(cuisines).getAllByTestId('food-item-common')).toHaveLength(2);
    expect(within(cuisines).getAllByTestId('food-item')).toHaveLength(2);
    expect(screen.getByLabelText('Boteco descontraído, em comum')).toBeTruthy();
    expect(screen.getByLabelText('Jantar tranquilo')).toBeTruthy();
    expect(screen.getByLabelText('Faixa de preço: moderado, 2 de 4')).toBeTruthy();
    expect(
      screen.getByLabelText('Vocês dois costumam ter livre: sexta à noite, sábado à tarde'),
    ).toBeTruthy();
    expect(
      screen.getByText('Vocês dois costumam ter livre: sex. à noite, sáb. à tarde'),
    ).toBeTruthy();
    expect(screen.getByLabelText('Cozinha Fictícia, Bairro Teste, em comum')).toBeTruthy();
    // títulos dos blocos são cabeçalhos para o TalkBack
    expect(screen.getByRole('header', { name: 'Restaurantes favoritos em comum' })).toBeTruthy();
    // o bloco food substitui os blocos deduzidos dos motivos
    expect(screen.queryByText('Cozinhas em comum')).toBeNull();
    expect(screen.queryByText('Disponibilidade em comum')).toBeNull();
  });

  it('Descobrir (sem match): favoritos em comum não aparecem', async () => {
    const { common_favorites: _omit, ...preMatch } = FULL;
    await render(<ProfileDetail candidate={withFood(preMatch)} onClose={jest.fn()} />);
    expect(screen.getByTestId('food-cuisines')).toBeTruthy();
    expect(screen.queryByTestId('food-favorites')).toBeNull();
    expect(screen.queryByText('Restaurantes favoritos em comum')).toBeNull();
    expect(screen.queryByText(/Cozinha Fictícia/)).toBeNull();
  });

  it('só cozinhas visíveis: estilo, preço, horários e favoritos somem', async () => {
    await render(
      <ProfileDetail candidate={withFood({ cuisines: FULL.cuisines })} onClose={jest.fn()} />,
    );
    expect(screen.getByTestId('food-cuisines')).toBeTruthy();
    expect(screen.queryByTestId('food-style')).toBeNull();
    expect(screen.queryByTestId('food-price')).toBeNull();
    expect(screen.queryByTestId('food-slots')).toBeNull();
    expect(screen.queryByTestId('food-favorites')).toBeNull();
  });

  it('preço desligado (padrão): estilo sem a faixa de preço', async () => {
    await render(
      <ProfileDetail
        candidate={withFood({ outing_styles: FULL.outing_styles })}
        onClose={jest.fn()}
      />,
    );
    expect(screen.getByTestId('food-style')).toBeTruthy();
    expect(screen.queryByTestId('food-price')).toBeNull();
    expect(screen.queryByText(/\$\$/)).toBeNull();
  });

  it('só preço ligado: bloco "Jeito de sair" só com a faixa', async () => {
    await render(<ProfileDetail candidate={withFood({ price_ranges: [4] })} onClose={jest.fn()} />);
    expect(screen.getByTestId('food-price')).toBeTruthy();
    expect(screen.getByText('$$$$ · especial')).toBeTruthy();
  });

  it('horários visíveis sem interseção: "Sem horário em comum ainda" (US-84)', async () => {
    await render(<ProfileDetail candidate={withFood({ common_slots: [] })} onClose={jest.fn()} />);
    expect(screen.getByText('Sem horário em comum ainda')).toBeTruthy();
  });

  it('conta antiga (tudo oculto, bloco {}): nada do bloco e nenhum bloco deduzido dos motivos', async () => {
    await render(<ProfileDetail candidate={withFood({})} onClose={jest.fn()} />);
    expect(screen.queryByTestId('food-cuisines')).toBeNull();
    expect(screen.queryByTestId('food-slots')).toBeNull();
    expect(screen.queryByText('Cozinhas em comum')).toBeNull();
    expect(screen.queryByText('Disponibilidade em comum')).toBeNull();
    // os motivos da compatibilidade (M3) continuam
    expect(screen.getByText('Por que combinam')).toBeTruthy();
  });

  it('servidor anterior ao M11-C1 (sem chave food): mantém os blocos deduzidos dos motivos', async () => {
    await render(<ProfileDetail candidate={withFood(undefined)} onClose={jest.fn()} />);
    expect(screen.getByText('Cozinhas em comum')).toBeTruthy();
    expect(screen.getByText('Disponibilidade em comum')).toBeTruthy();
  });

  it('revogação vale na próxima leitura: o campo some ao recarregar o card', async () => {
    const r = await render(<ProfileDetail candidate={withFood(FULL)} onClose={jest.fn()} />);
    expect(screen.getByTestId('food-cuisines')).toBeTruthy();
    const { cuisines: _hidden, ...revoked } = FULL;
    await r.rerender(<ProfileDetail candidate={withFood(revoked)} onClose={jest.fn()} />);
    expect(screen.queryByTestId('food-cuisines')).toBeNull();
    expect(screen.queryByLabelText('Japonesa, em comum')).toBeNull();
    expect(screen.getByTestId('food-style')).toBeTruthy();
  });

  it('pré-visualização: sem "em comum", sem horários, e aviso explica o "Mostrar no perfil"', async () => {
    const self: ProfileFood = {
      cuisines: FULL.cuisines!.map((c) => ({ ...c, common: false })),
      // mesmo que chegasse, horário em comum não faz sentido no próprio perfil
      common_slots: [{ weekday: 1, period: 'manha' }],
    };
    await render(<ProfileDetail candidate={withFood(self)} preview onClose={jest.fn()} />);
    expect(screen.getByText(/O que aparece no perfil/)).toBeTruthy();
    expect(screen.queryAllByTestId('food-item-common')).toHaveLength(0);
    expect(screen.queryByText('Em comum com você')).toBeNull();
    expect(screen.queryByTestId('food-slots')).toBeNull();
  });
});

describe('Cartão do Descobrir', () => {
  it('mostra até 3 cozinhas e as anuncia ao leitor de tela com ", em comum"', async () => {
    await render(<CandidateCard candidate={withFood(FULL)} />);
    expect(screen.getByText('Japonesa · Nordestina · Italiana +1')).toBeTruthy();
    expect(
      screen.getByLabelText(
        /Cozinhas favoritas: Japonesa, em comum; Nordestina, em comum; Italiana; Peruana/,
      ),
    ).toBeTruthy();
  });

  it('cozinhas ocultas: sem linha de cozinhas', async () => {
    await render(<CandidateCard candidate={withFood({ outing_styles: FULL.outing_styles })} />);
    expect(screen.queryByTestId('card-cuisines')).toBeNull();
  });
});

describe('Dados: RPC e leitura da visibilidade', () => {
  function mockRow(row: { visible_fields: string[] } | null, error: unknown = null) {
    const maybeSingle = jest.fn().mockResolvedValue({ data: row, error });
    const select = jest.fn(() => ({ maybeSingle }));
    from.mockReturnValue({ select });
    return { select, maybeSingle };
  }

  it('lê a própria linha de profile_food_visibility; sem linha = não configurado', async () => {
    const q = mockRow(null);
    await expect(loadFoodVisibility()).resolves.toEqual({ fields: [], configured: false });
    expect(from).toHaveBeenCalledWith('profile_food_visibility');
    expect(q.select).toHaveBeenCalledWith('visible_fields');
    mockRow({ visible_fields: ['outing_styles', 'cuisines'] });
    await expect(loadFoodVisibility()).resolves.toEqual({
      fields: ['cuisines', 'outing_styles'],
      configured: true,
    });
  });

  it('salva pela RPC set_food_visibility com p_visible', async () => {
    rpc.mockResolvedValue({ data: ['cuisines'], error: null });
    await expect(saveFoodVisibility(['cuisines'])).resolves.toEqual(['cuisines']);
    expect(rpc).toHaveBeenCalledWith('set_food_visibility', { p_visible: ['cuisines'] });
  });

  it('erro da RPC é propagado', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'invalid_option' } });
    await expect(saveFoodVisibility([])).rejects.toEqual({ message: 'invalid_option' });
  });

  it('loadProfileCard repassa o bloco food (e não inventa quando o servidor é antigo)', async () => {
    rpc.mockResolvedValueOnce({
      data: { profile_id: 'p', food: { price_ranges: [1] } },
      error: null,
    });
    expect((await loadProfileCard('p')).food).toEqual({ price_ranges: [1] });
    rpc.mockResolvedValueOnce({ data: { profile_id: 'p' }, error: null });
    expect('food' in (await loadProfileCard('p'))).toBe(false);
  });
});

describe('Tela "O que aparece no perfil" (US-86)', () => {
  function mockVisibility(row: { visible_fields: string[] } | null) {
    from.mockReturnValue({
      select: () => ({ maybeSingle: jest.fn().mockResolvedValue({ data: row, error: null }) }),
    });
  }

  it('conta nova: tudo ligado menos o preço; desligar cozinhas e ligar preço salva a lista certa', async () => {
    mockVisibility({
      visible_fields: ['common_favorites', 'common_slots', 'cuisines', 'outing_styles'],
    });
    rpc.mockResolvedValue({ data: ['outing_styles', 'price_range'], error: null });
    await render(<EditFoodVisibilityScreen />);
    const cuisines = await screen.findByLabelText('Mostrar no perfil: cozinhas favoritas');
    expect(cuisines.props.value).toBe(true);
    expect(screen.getByLabelText('Mostrar no perfil: faixa de preço').props.value).toBe(false);
    expect(screen.getByLabelText('Mostrar no perfil: horários em comum').props.value).toBe(true);
    expect(
      screen.getByLabelText('Mostrar no perfil: restaurantes favoritos em comum').props.value,
    ).toBe(true);
    expect(screen.queryByText(/Por enquanto nada disso aparece/)).toBeNull();

    await fireEvent(cuisines, 'valueChange', false);
    await fireEvent(
      screen.getByLabelText('Mostrar no perfil: faixa de preço'),
      'valueChange',
      true,
    );
    await fireEvent(
      screen.getByLabelText('Mostrar no perfil: restaurantes favoritos em comum'),
      'valueChange',
      false,
    );
    await fireEvent(
      screen.getByLabelText('Mostrar no perfil: horários em comum'),
      'valueChange',
      false,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_food_visibility', {
        p_visible: ['outing_styles', 'price_range'],
      }),
    );
    expect(rpc).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it('conta antiga (sem linha): tudo desligado, com aviso; ocultar tudo grava []', async () => {
    mockVisibility(null);
    rpc.mockResolvedValue({ data: [], error: null });
    await render(<EditFoodVisibilityScreen />);
    expect(await screen.findByText(/Por enquanto nada disso aparece/)).toBeTruthy();
    for (const label of [
      'cozinhas favoritas',
      'estilo de saída',
      'faixa de preço',
      'horários em comum',
      'restaurantes favoritos em comum',
    ]) {
      const sw = screen.getByLabelText(`Mostrar no perfil: ${label}`);
      expect(sw.props.value).toBe(false);
      expect(sw.props.accessibilityRole).toBe('switch');
    }
    await fireEvent(
      screen.getByLabelText('Mostrar no perfil: estilo de saída'),
      'valueChange',
      true,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_food_visibility', { p_visible: ['outing_styles'] }),
    );
  });

  it('falha ao salvar: mostra erro e não sai da tela', async () => {
    mockVisibility({ visible_fields: ['cuisines'] });
    rpc.mockResolvedValue({ data: null, error: { message: 'rede' } });
    await render(<EditFoodVisibilityScreen />);
    await fireEvent(
      await screen.findByLabelText('Mostrar no perfil: cozinhas favoritas'),
      'valueChange',
      false,
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Não foi possível salvar. Tente novamente.')).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
  });

  it('falha ao carregar: erro com "Tentar novamente" e sem salvar', async () => {
    from.mockReturnValue({
      select: () => ({
        maybeSingle: jest.fn().mockResolvedValue({ data: null, error: { message: 'rede' } }),
      }),
    });
    await render(<EditFoodVisibilityScreen />);
    expect(await screen.findByText('Não foi possível carregar suas escolhas.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
  });
});

describe('Aviso no cadastro (D-28, D-29 — trava de implantação do M11-C1)', () => {
  beforeEach(() => {
    ob.loadCatalog.mockResolvedValue([]);
    ob.loadSavedFood.mockResolvedValue({
      cuisines: [],
      outingStyles: [],
      priceRange: null,
      intent: null,
    });
    ob.loadRestaurants.mockResolvedValue([]);
    ob.loadSavedFavorites.mockResolvedValue([]);
    ob.loadSavedAvailability.mockResolvedValue({ slots: [], radiusKm: 10 });
    // conta nova (criada depois do M11-C1): a linha de visibilidade existe
    from.mockReturnValue({
      select: () => ({
        maybeSingle: jest.fn().mockResolvedValue({
          data: {
            visible_fields: ['common_favorites', 'common_slots', 'cuisines', 'outing_styles'],
          },
          error: null,
        }),
      }),
    });
  });

  it('QA #55: cadastro retomado de antes do M11-C1 (sem linha) não diz que algo aparece', async () => {
    from.mockReturnValue({
      select: () => ({ maybeSingle: jest.fn().mockResolvedValue({ data: null, error: null }) }),
    });
    await render(<FoodScreen />);
    const notice = await screen.findByTestId('visibility-notice');
    expect(notice.props.accessibilityLabel).toBe(`Aviso: ${SIGNUP_HIDDEN_NOTICE}`);
    expect(screen.queryByText(SIGNUP_VISIBILITY_NOTICE)).toBeNull();
    expect(SIGNUP_HIDDEN_NOTICE).toMatch(/não aparecem/);
  });

  it('falha ao ler a visibilidade: texto neutro, nunca "aparece"', async () => {
    from.mockReturnValue({
      select: () => ({
        maybeSingle: jest.fn().mockResolvedValue({ data: null, error: { message: 'rede' } }),
      }),
    });
    await render(<AvailabilityScreen />);
    expect((await screen.findByTestId('visibility-notice')).props.accessibilityLabel).toBe(
      `Aviso: ${SIGNUP_HIDDEN_NOTICE}`,
    );
  });

  it('etapa dos gostos: diz o que aparece, que o preço fica oculto e onde ocultar', async () => {
    await render(<FoodScreen />);
    const notice = await screen.findByTestId('visibility-notice');
    expect(notice.props.accessibilityLabel).toBe(`Aviso: ${SIGNUP_VISIBILITY_NOTICE}`);
    expect(SIGNUP_VISIBILITY_NOTICE).toMatch(/cozinhas/);
    expect(SIGNUP_VISIBILITY_NOTICE).toMatch(/estilo de saída/);
    expect(SIGNUP_VISIBILITY_NOTICE).toMatch(/horários/);
    expect(SIGNUP_VISIBILITY_NOTICE).toMatch(/só depois do match, os restaurantes favoritos/);
    expect(SIGNUP_VISIBILITY_NOTICE).toMatch(/faixa de preço fica oculta/);
    expect(SIGNUP_VISIBILITY_NOTICE).toMatch(/O que aparece no perfil/);
  });

  it('etapa de disponibilidade também avisa (só a interseção)', async () => {
    await render(<AvailabilityScreen />);
    expect((await screen.findByTestId('visibility-notice')).props.accessibilityLabel).toMatch(
      /nunca sua agenda inteira/,
    );
  });

  it('etapa de favoritos também avisa (só depois do match)', async () => {
    await render(<FavoritesScreen />);
    expect((await screen.findByTestId('visibility-notice')).props.accessibilityLabel).toMatch(
      /Depois de um match/,
    );
    await waitFor(() => expect(ob.loadRestaurants).toHaveBeenCalled());
  });
});
