/**
 * M13 — perfil próprio (§3.7.1, M13-14/M13-19), aviso do cadastro e "Mostrar no perfil" (§5.1, M13-20).
 * Fixtures sintéticas (regra 9).
 */
import type { FoodCatalogItem, ProfileFood } from '@meet-and-eat/shared';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import ProfileScreen from '@/app/(tabs)/profile';
import EditFoodVisibilityScreen from '@/app/edit/food-visibility';
import { OWN_IDENTITY_TEXT, RETRY_LABEL, WHY_BUTTON_LABEL } from '@/lib/food-identity-text';
import * as profile from '@/lib/profile';
import { loadMyExtras, loadProfileCard, type PublicCard } from '@/lib/profile-extras';
import { loadFoodVisibility } from '@/lib/profile-food';
import {
  FOOD_FIELD_INFO,
  FOOD_IDENTITY_VISIBILITY_NOTE,
  SIGNUP_VISIBILITY_NOTICE,
} from '@/lib/profile-food-rules';

const mockFocus: { cb?: () => void } = {};
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: { push: jest.fn(), back: jest.fn() },
    useFocusEffect: (cb: () => void) => {
      mockFocus.cb = cb;
      useEffect(cb, [cb]);
    },
    usePreventRemove: () => jest.fn(),
  };
});
jest.mock('@/lib/profile', () => ({
  ...jest.requireActual('@/lib/profile'),
  loadOwnSummary: jest.fn(),
}));
jest.mock('@/lib/profile-extras', () => ({
  loadMyExtras: jest.fn(),
  loadProfileCard: jest.fn(),
}));
jest.mock('@/lib/profile-food', () => ({
  loadFoodVisibility: jest.fn(),
  saveFoodVisibility: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/auth', () => ({ signOut: jest.fn() }));
jest.mock('@/lib/discovery', () => ({ photoUrl: jest.fn().mockResolvedValue(null) }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const card = jest.mocked(loadProfileCard);
const items = (keys: string[]): FoodCatalogItem[] =>
  keys.map((key) => ({ key, label: `Item ${key}`, common: false }));
const cardWith = (food: ProfileFood | undefined): PublicCard => ({
  profile_id: 'u-sintetico',
  display_name: 'Pessoa Teste',
  intent: null,
  details: {},
  prompts: [],
  photos: [],
  ...(food ? { food } : {}),
});

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function refocus() {
  await act(async () => {
    mockFocus.cb?.();
  });
}

const T = OWN_IDENTITY_TEXT;
const ALL_NOTICE = Object.values(T);

beforeEach(() => {
  jest.clearAllMocks();
  card.mockReset();
  jest.mocked(loadMyExtras).mockRejectedValue(new Error('sem rede'));
  jest.mocked(profile.loadOwnSummary).mockResolvedValue({
    profileId: 'u-sintetico',
    displayName: 'Pessoa Teste',
    bio: null,
    age: 29,
    photoPaths: [],
    radiusKm: 10,
  });
});

// cozinhas: ok (japonesa, italiana, pizza → A6, tendência mediterrânea) / oculto / vazio
const C = {
  ok: { cuisines: items(['japonesa', 'italiana', 'pizza']) },
  oculto: {},
  vazio: { cuisines: [] },
} satisfies Record<string, ProfileFood>;
// estilos: ok (boteco → A2) / oculto / vazio (null) / não mapeado
const S = {
  ok: { outing_styles: items(['boteco']) },
  oculto: {},
  vazio: { outing_styles: null },
  'não mapeado': { outing_styles: items(['estilo_novo']) },
} satisfies Record<string, ProfileFood>;

// §3.7.1 — tabela de estados (12 células)
const CELLS: [keyof typeof C, keyof typeof S, string | null, string[]][] = [
  ['ok', 'ok', 'Paladar boêmio · tendência mediterrânea', []],
  ['ok', 'oculto', 'Paladar certeiro · tendência mediterrânea', [T['H-parcial'], T['F-s-oculto']]],
  ['ok', 'vazio', 'Paladar certeiro · tendência mediterrânea', [T['H-parcial'], T['F-s-vazio']]],
  [
    'ok',
    'não mapeado',
    'Paladar certeiro · tendência mediterrânea',
    [T['H-parcial'], T['F-s-nao-mapeado']],
  ],
  ['oculto', 'ok', 'Paladar boêmio', [T['H-parcial'], T['F-c-oculto']]],
  ['vazio', 'ok', 'Paladar boêmio', [T['H-parcial'], T['F-c-vazio']]],
  ['oculto', 'oculto', null, [T['H-nulo'], T['F-c-oculto'], T['F-s-oculto']]],
  ['oculto', 'vazio', null, [T['H-nulo'], T['F-c-oculto'], T['F-s-vazio']]],
  ['oculto', 'não mapeado', null, [T['H-nulo'], T['F-c-oculto'], T['F-s-nao-mapeado']]],
  ['vazio', 'oculto', null, [T['H-nulo'], T['F-c-vazio'], T['F-s-oculto']]],
  ['vazio', 'vazio', null, [T['H-nulo'], T['F-c-vazio'], T['F-s-vazio']]],
  ['vazio', 'não mapeado', null, [T['H-nulo'], T['F-c-vazio'], T['F-s-nao-mapeado']]],
];

function noticeTexts(): string[] {
  const n = screen.queryByTestId('own-identity-notice');
  if (!n) return [];
  return within(n)
    .queryAllByText(/./)
    .map((t) => String(t.props.children));
}

describe('Perfil próprio — tabela de 12 estados (§3.7.1, M13-14, M13-19)', () => {
  it.each(CELLS)('cozinhas %s × estilos %s', async (c, s, label, notice) => {
    card.mockResolvedValue(cardWith({ ...C[c], ...S[s] }));
    await render(<ProfileScreen />);
    await screen.findByText('Pessoa Teste, 29');
    await waitFor(() => expect(card).toHaveBeenCalledWith('u-sintetico'));
    if (label) {
      expect(await screen.findByText(label)).toBeTruthy();
      // "Por que este rótulo?" em toda célula com rótulo, inclusive as parciais
      const btn = screen.getByRole('button', { name: WHY_BUTTON_LABEL });
      await fireEvent.press(btn);
      expect(screen.getByTestId('food-identity-explanation')).toBeTruthy();
      expect(
        within(screen.getByTestId('food-identity-explanation')).getAllByText(/você mostra/).length,
      ).toBeGreaterThan(0);
    } else {
      await screen.findByText(notice[0] as string);
      expect(screen.queryByText(/^Paladar/)).toBeNull();
      expect(screen.queryByRole('button', { name: WHY_BUTTON_LABEL })).toBeNull();
    }
    expect(noticeTexts()).toEqual(notice);
    expect(screen.queryByText(T['E-falha'])).toBeNull();
  });

  it('servidor sem bloco food no card: trata como tudo oculto', async () => {
    card.mockResolvedValue(cardWith(undefined));
    await render(<ProfileScreen />);
    await screen.findByText(T['H-nulo']);
    expect(noticeTexts()).toEqual([T['H-nulo'], T['F-c-oculto'], T['F-s-oculto']]);
  });
});

describe('Perfil próprio — carregando, recarga e falha (§3.7.1, QA62-3, QA62-9)', () => {
  it('carregando: área vazia, sem aviso de rótulo nulo antes da resposta', async () => {
    const d = deferred<PublicCard>();
    card.mockReturnValue(d.promise);
    await render(<ProfileScreen />);
    await screen.findByText('Pessoa Teste, 29');
    await waitFor(() => expect(card).toHaveBeenCalled());
    for (const t of ALL_NOTICE) expect(screen.queryByText(t)).toBeNull();
    expect(screen.queryByTestId('food-identity')).toBeNull();
    expect(screen.queryByText(/^Paladar/)).toBeNull();
    await act(async () => d.resolve(cardWith({ ...C.oculto, ...S.oculto })));
    expect(await screen.findByText(T['H-nulo'])).toBeTruthy();
  });

  it('falha na primeira carga: só E-falha com "Tentar de novo"; tentar de novo carrega', async () => {
    card.mockRejectedValueOnce(new Error('rede'));
    await render(<ProfileScreen />);
    expect(await screen.findByText(T['E-falha'])).toBeTruthy();
    expect(screen.queryByText(/^Paladar/)).toBeNull();
    expect(screen.queryByTestId('own-identity-notice')).toBeNull();
    card.mockResolvedValueOnce(cardWith({ ...C.ok, ...S.ok }));
    await fireEvent.press(screen.getByRole('button', { name: RETRY_LABEL }));
    expect(await screen.findByText('Paladar boêmio · tendência mediterrânea')).toBeTruthy();
    expect(screen.queryByText(T['E-falha'])).toBeNull();
  });

  it('recarga em andamento mantém rótulo, botão e aviso anteriores; a resposta os substitui', async () => {
    card.mockResolvedValueOnce(cardWith({ ...C.ok, ...S.oculto }));
    await render(<ProfileScreen />);
    expect(await screen.findByText('Paladar certeiro · tendência mediterrânea')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: WHY_BUTTON_LABEL }));
    expect(screen.getByTestId('food-identity-explanation')).toBeTruthy();

    const d = deferred<PublicCard>();
    card.mockReturnValueOnce(d.promise);
    await refocus();
    await waitFor(() => expect(card).toHaveBeenCalledTimes(2));
    // durante a chamada: tudo igual (sem piscar, sem texto novo de carregamento)
    expect(screen.getByText('Paladar certeiro · tendência mediterrânea')).toBeTruthy();
    expect(screen.getByRole('button', { name: WHY_BUTTON_LABEL })).toBeTruthy();
    expect(screen.getByTestId('food-identity-explanation')).toBeTruthy();
    expect(noticeTexts()).toEqual([T['H-parcial'], T['F-s-oculto']]);

    await act(async () => d.resolve(cardWith({ ...C.oculto, ...S.oculto })));
    expect(await screen.findByText(T['H-nulo'])).toBeTruthy();
    expect(screen.queryByText(/^Paladar/)).toBeNull();
    expect(screen.queryByRole('button', { name: WHY_BUTTON_LABEL })).toBeNull();
  });

  it('falha numa recarga depois de sucesso: troca pelo E-falha (o rótulo antigo sai)', async () => {
    card.mockResolvedValueOnce(cardWith({ ...C.ok, ...S.ok }));
    await render(<ProfileScreen />);
    expect(await screen.findByText('Paladar boêmio · tendência mediterrânea')).toBeTruthy();
    const d = deferred<PublicCard>();
    card.mockReturnValueOnce(d.promise);
    await refocus();
    expect(screen.getByText('Paladar boêmio · tendência mediterrânea')).toBeTruthy();
    await act(async () => d.reject(new Error('rede')));
    expect(await screen.findByText(T['E-falha'])).toBeTruthy();
    expect(screen.queryByText(/^Paladar/)).toBeNull();
    expect(screen.queryByRole('button', { name: WHY_BUTTON_LABEL })).toBeNull();
    expect(screen.queryByTestId('own-identity-notice')).toBeNull();
  });

  it('QA63-1: resumo falha numa recarga depois de sucesso → só E-falha (o rótulo antigo sai)', async () => {
    card.mockResolvedValueOnce(cardWith({ ...C.ok, ...S.oculto }));
    await render(<ProfileScreen />);
    expect(await screen.findByText('Paladar certeiro · tendência mediterrânea')).toBeTruthy();
    jest.mocked(profile.loadOwnSummary).mockRejectedValueOnce(new Error('sem rede'));
    await refocus();
    expect(await screen.findByText(T['E-falha'])).toBeTruthy();
    expect(screen.queryByText(/^Paladar/)).toBeNull();
    expect(screen.queryByText(T['H-parcial'])).toBeNull();
    expect(screen.queryByRole('button', { name: WHY_BUTTON_LABEL })).toBeNull();
    expect(card).toHaveBeenCalledTimes(1);
    // tentar de novo pede o card com o id já conhecido
    card.mockResolvedValueOnce(cardWith({ ...C.ok, ...S.ok }));
    await fireEvent.press(screen.getByRole('button', { name: RETRY_LABEL }));
    expect(await screen.findByText('Paladar boêmio · tendência mediterrânea')).toBeTruthy();
    expect(card).toHaveBeenLastCalledWith('u-sintetico');
  });

  it('QA63-1: resposta de card em voo quando o resumo falha é descartada', async () => {
    card.mockResolvedValueOnce(cardWith({ ...C.ok, ...S.ok }));
    await render(<ProfileScreen />);
    await screen.findByText('Paladar boêmio · tendência mediterrânea');
    jest.mocked(profile.loadOwnSummary).mockRejectedValueOnce(new Error('sem rede'));
    await refocus();
    expect(await screen.findByText(T['E-falha'])).toBeTruthy();
    const late = deferred<PublicCard>();
    card.mockReturnValueOnce(late.promise);
    // nova tentativa em voo; o foco volta e o resumo falha de novo antes da resposta
    await fireEvent.press(screen.getByRole('button', { name: RETRY_LABEL }));
    expect(card).toHaveBeenCalledTimes(2);
    jest.mocked(profile.loadOwnSummary).mockRejectedValueOnce(new Error('sem rede'));
    await refocus();
    await act(async () => late.resolve(cardWith({ ...C.ok, ...S.ok })));
    expect(screen.getByText(T['E-falha'])).toBeTruthy();
    expect(screen.queryByText(/^Paladar/)).toBeNull();
  });

  it('QA63-2: "Tentar de novo" fica ocupado e desativado durante a chamada, sem repetir', async () => {
    card.mockRejectedValueOnce(new Error('rede'));
    await render(<ProfileScreen />);
    await screen.findByText(T['E-falha']);
    const d = deferred<PublicCard>();
    card.mockReturnValueOnce(d.promise);
    await fireEvent.press(screen.getByRole('button', { name: RETRY_LABEL }));
    const btn = screen.getByRole('button', { name: RETRY_LABEL });
    expect(btn.props.accessibilityState).toEqual(
      expect.objectContaining({ busy: true, disabled: true }),
    );
    await fireEvent.press(btn);
    await fireEvent.press(btn);
    expect(card).toHaveBeenCalledTimes(2); // a primeira carga + uma nova tentativa
    await act(async () => d.resolve(cardWith({ ...C.ok, ...S.ok })));
    expect(await screen.findByText('Paladar boêmio · tendência mediterrânea')).toBeTruthy();
  });

  it('QA63-2: nova tentativa que falha volta ao E-falha com o botão livre', async () => {
    card.mockRejectedValueOnce(new Error('rede'));
    await render(<ProfileScreen />);
    await screen.findByText(T['E-falha']);
    card.mockRejectedValueOnce(new Error('rede'));
    await fireEvent.press(screen.getByRole('button', { name: RETRY_LABEL }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: RETRY_LABEL }).props.accessibilityState).toEqual(
        expect.objectContaining({ busy: false, disabled: false }),
      ),
    );
    expect(screen.getByText(T['E-falha'])).toBeTruthy();
  });

  it('só a resposta mais recente vale', async () => {
    const first = deferred<PublicCard>();
    card.mockReturnValueOnce(first.promise);
    await render(<ProfileScreen />);
    await waitFor(() => expect(card).toHaveBeenCalledTimes(1));
    card.mockResolvedValueOnce(cardWith({ ...C.ok, ...S.ok }));
    await refocus();
    expect(await screen.findByText('Paladar boêmio · tendência mediterrânea')).toBeTruthy();
    await act(async () => first.resolve(cardWith({ ...C.oculto, ...S.oculto })));
    expect(screen.getByText('Paladar boêmio · tendência mediterrânea')).toBeTruthy();
    expect(screen.queryByText(T['H-nulo'])).toBeNull();
  });

  it('o rótulo vem do card público do próprio dono (get_profile_card(self))', async () => {
    card.mockResolvedValue(cardWith({ ...C.ok, ...S.ok }));
    await render(<ProfileScreen />);
    await screen.findByText('Paladar boêmio · tendência mediterrânea');
    expect(card).toHaveBeenCalledWith('u-sintetico');
  });
});

describe('Aviso do cadastro e "Mostrar no perfil" (§5.1, M13-20)', () => {
  it('SIGNUP_VISIBILITY_NOTICE é o texto aprovado na D38-02, caractere por caractere', () => {
    expect(SIGNUP_VISIBILITY_NOTICE).toBe(
      'Suas cozinhas e seu estilo de saída aparecem no seu perfil e formam sua identidade gastronômica, um rótulo como "Paladar boêmio" que aparece no seu perfil e no Descobrir. Para quem vê, também aparecem os horários que vocês dois têm livres e, só depois do match, os restaurantes favoritos em comum. A faixa de preço fica oculta. Você pode ocultar cada item quando quiser em Perfil > O que aparece no perfil.',
    );
  });

  it('dicas de cozinhas e estilo e a nota da tela (PROPOSTA)', () => {
    expect(FOOD_FIELD_INFO.cuisines.hint).toBe(
      'A lista que você escolheu. As que vocês têm em comum aparecem destacadas. Também forma sua identidade gastronômica.',
    );
    expect(FOOD_FIELD_INFO.outing_styles.hint).toBe(
      'Como você gosta de sair, com os estilos em comum destacados. Também forma sua identidade gastronômica.',
    );
    expect(FOOD_IDENTITY_VISIBILITY_NOTE).toBe(
      'Sua identidade gastronômica (por exemplo, "Paladar boêmio") é calculada só com as cozinhas e o estilo de saída que estiverem visíveis aqui. Com os dois ocultos, ela não aparece.',
    );
  });

  it('a tela "O que aparece no perfil" mostra a nota e as dicas novas', async () => {
    jest.mocked(loadFoodVisibility).mockResolvedValue({
      fields: ['cuisines', 'outing_styles'],
      configured: true,
    });
    await render(<EditFoodVisibilityScreen />);
    expect(await screen.findByText(FOOD_IDENTITY_VISIBILITY_NOTE)).toBeTruthy();
    // o texto visual fica fora da árvore de acessibilidade; o TalkBack lê a dica no switch
    for (const f of ['cuisines', 'outing_styles'] as const) {
      expect(
        screen.getByText(FOOD_FIELD_INFO[f].hint, { includeHiddenElements: true }),
      ).toBeTruthy();
      expect(screen.getByTestId(`food-visible-${f}`).props.accessibilityHint).toBe(
        FOOD_FIELD_INFO[f].hint,
      );
    }
  });
});
