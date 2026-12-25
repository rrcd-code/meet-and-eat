/**
 * M14-A1 — telas do app: faixa múltipla no cadastro e em Perfil → gostos (M14-01), restrições novas
 * (M14-12), 6 opções de filhos sem "Tem filhos" (M14-19, M14-22), aviso de revisão no Perfil e fluxo
 * "Revisar" (M14-24a, D49-05, D-50) e confirmação pelo Detalhes comum (QA68-S3, QA70-3).
 * Fixtures sintéticas: nomes e ids fictícios.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import FoodScreen from '@/app/(onboarding)/food';
import DietaryStep from '@/app/(onboarding)/dietary';
import ProfileScreen from '@/app/(tabs)/profile';
import EditAboutScreen from '@/app/edit/about';
import ReviewChildrenScreen from '@/app/edit/children';
import EditDietaryScreen from '@/app/edit/dietary';
import EditFoodScreen from '@/app/edit/food';
import * as onboarding from '@/lib/onboarding';
import * as profile from '@/lib/profile';
import * as extras from '@/lib/profile-extras';
import type { MyProfileExtras } from '@/lib/profile-extras';
import {
  CHILDREN_PLANS,
  CHILDREN_PLANS_CHIP,
  CHILDREN_PLANS_LABEL,
  detailChips,
  DETAIL_FIELDS,
  FIELD_LABEL,
  type ChildrenReview,
} from '@/lib/profile-extras-rules';

const mockPush = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    router: {
      push: (...a: unknown[]) => mockPush(...a),
      back: (...a: unknown[]) => mockBack(...a),
    },
    useFocusEffect: (cb: () => void) => useEffect(cb, [cb]),
    usePreventRemove: () => jest.fn(),
  };
});
jest.mock('@/lib/onboarding', () => ({
  activeConsents: jest.fn(),
  grantConsents: jest.fn(),
  loadSavedBasics: jest.fn(),
  loadCatalog: jest.fn(),
  loadSavedFood: jest.fn(),
  saveFood: jest.fn(),
  loadSavedDietary: jest.fn(),
  saveDietary: jest.fn(),
  signedPhotoUrl: jest.fn().mockResolvedValue(null),
}));
jest.mock('@/lib/profile', () => ({
  ...jest.requireActual('@/lib/profile'),
  loadOwnSummary: jest.fn(),
  saveAbout: jest.fn(),
  loadMyBio: jest.fn(),
  saveBio: jest.fn(),
}));
jest.mock('@/lib/profile-extras', () => ({
  loadMyExtras: jest.fn(),
  loadProfileCard: jest.fn(),
  saveDetails: jest.fn(),
  confirmChildrenPlans: jest.fn(),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('@/lib/auth', () => ({ signOut: jest.fn() }));
jest.mock('@/lib/discovery', () => ({ photoUrl: jest.fn().mockResolvedValue(null) }));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});

const ob = jest.mocked(onboarding);
const pr = jest.mocked(profile);
const ex = jest.mocked(extras);

const myExtras = (over: Partial<MyProfileExtras> = {}): MyProfileExtras => ({
  intent: 'casual',
  intent_confirm_needed: false,
  details: {},
  children_review: null,
  hidden_fields: [],
  profession_hidden_by_moderation: false,
  bio_hidden_by_moderation: false,
  prompts: [],
  intent_filter: [],
  like_quota: { limit: 25, used: 0, remaining: 25, resets_at: '' },
  ...over,
});

const CUISINES = [
  { key: 'japonesa', label: 'Japonesa' },
  { key: 'nordestina', label: 'Nordestina' },
  { key: 'italiana', label: 'Italiana' },
];
/** Catálogo de restrições do M14-B (8 + 5), como o banco devolve (sem lista fixa no app). */
const DIETARY = [
  ['vegetariano', 'Vegetariano'],
  ['vegano', 'Vegano'],
  ['sem_gluten', 'Sem glúten'],
  ['sem_lactose', 'Sem lactose'],
  ['halal', 'Halal'],
  ['kosher', 'Kosher'],
  ['pescetariano', 'Pescetariano'],
  ['sem_acucar', 'Sem açúcar'],
  ['alergia_frutos_do_mar', 'Alergia a frutos do mar'],
  ['alergia_amendoim', 'Alergia a amendoim'],
  ['alergia_peixe', 'Alergia a peixe'],
  ['alergia_soja', 'Alergia a soja'],
  ['alergia_castanhas', 'Alergia a castanhas e nozes'],
].map(([key, label]) => ({ key: key!, label: label! }));

beforeEach(() => {
  jest.clearAllMocks();
  ob.loadCatalog.mockImplementation(async (table) =>
    table === 'catalog_cuisines'
      ? CUISINES
      : table === 'catalog_dietary_restrictions'
        ? DIETARY
        : [{ key: 'boteco', label: 'Boteco descontraído' }],
  );
  ob.saveFood.mockResolvedValue();
  ob.saveDietary.mockResolvedValue();
  ob.grantConsents.mockResolvedValue();
  pr.loadMyBio.mockResolvedValue('');
  pr.saveAbout.mockResolvedValue();
  ex.saveDetails.mockResolvedValue();
  ex.confirmChildrenPlans.mockResolvedValue();
  ex.loadProfileCard.mockImplementation(async (id: string) => ({
    profile_id: id,
    display_name: 'Pessoa Teste',
    intent: null,
    details: {},
    prompts: [],
    photos: [],
  }));
});

// ---------------------------------------------------------------------------
describe('M14-01 — faixa de preço com multiseleção', () => {
  async function pickBasics() {
    for (const c of CUISINES) await fireEvent.press(await screen.findByLabelText(c.label));
    await fireEvent.press(screen.getByLabelText('Boteco descontraído'));
    await fireEvent.press(screen.getByLabelText('Casual'));
  }

  it('cadastro: rótulo e dica da §13, aceita várias faixas e grava a lista', async () => {
    ob.loadSavedFood.mockResolvedValue({
      cuisines: [],
      outingStyles: [],
      priceRanges: [],
      intent: null,
    });
    await render(<FoodScreen />);
    await pickBasics();
    expect(screen.getByText('Faixas de preço')).toBeTruthy();
    expect(screen.getByText('Escolha uma ou mais.')).toBeTruthy();
    // sem faixa: Continuar desativado (o aviso só aparece depois de desmarcar)
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Moderado, faixa 2 de 4' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Econômico, faixa 1 de 4' }));
    expect(screen.getByRole('checkbox', { name: 'Econômico, faixa 1 de 4' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Moderado, faixa 2 de 4' })).toBeChecked();
    await fireEvent.press(screen.getByRole('button', { name: 'Continuar' }));
    await waitFor(() =>
      expect(ob.saveFood).toHaveBeenCalledWith({
        cuisines: ['japonesa', 'nordestina', 'italiana'],
        outingStyles: ['boteco'],
        priceRanges: [1, 2],
        intent: 'casual',
      }),
    );
    expect(mockPush).toHaveBeenCalledWith('/dietary');
  });

  it('cadastro: aceita as 4 faixas; desmarcar todas desativa Continuar e mostra o aviso', async () => {
    ob.loadSavedFood.mockResolvedValue({
      cuisines: [],
      outingStyles: [],
      priceRanges: [],
      intent: null,
    });
    await render(<FoodScreen />);
    await pickBasics();
    for (const n of [
      'Econômico, faixa 1 de 4',
      'Moderado, faixa 2 de 4',
      'Caprichado, faixa 3 de 4',
      'Especial, faixa 4 de 4',
    ])
      await fireEvent.press(screen.getByRole('checkbox', { name: n }));
    expect(screen.getAllByRole('checkbox', { checked: true, name: /faixa \d de 4/ })).toHaveLength(
      4,
    );
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeEnabled();
    for (const n of [
      'Econômico, faixa 1 de 4',
      'Moderado, faixa 2 de 4',
      'Caprichado, faixa 3 de 4',
      'Especial, faixa 4 de 4',
    ])
      await fireEvent.press(screen.getByRole('checkbox', { name: n }));
    expect(screen.getByText('Escolha pelo menos uma faixa.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
  });

  it('Perfil → gostos: carrega as faixas salvas, troca e grava; com 0, Salvar desativado e aviso', async () => {
    ob.loadSavedFood.mockResolvedValue({
      cuisines: ['japonesa', 'nordestina', 'italiana'],
      outingStyles: ['boteco'],
      priceRanges: [2, 3],
      intent: 'casual',
    });
    await render(<EditFoodScreen />);
    const moderado = await screen.findByRole('checkbox', { name: 'Moderado, faixa 2 de 4' });
    expect(moderado).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Caprichado, faixa 3 de 4' })).toBeChecked();
    expect(screen.getByText('Faixas de preço')).toBeTruthy();
    await fireEvent.press(moderado);
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Caprichado, faixa 3 de 4' }));
    expect(screen.getByText('Escolha pelo menos uma faixa.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Salvar' })).toBeDisabled();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Especial, faixa 4 de 4' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Econômico, faixa 1 de 4' }));
    expect(screen.queryByText('Escolha pelo menos uma faixa.')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(ob.saveFood).toHaveBeenCalledWith({
        cuisines: ['japonesa', 'nordestina', 'italiana'],
        outingStyles: ['boteco'],
        priceRanges: [1, 4],
        intent: 'casual',
      }),
    );
    expect(mockBack).toHaveBeenCalled();
  });

  it('o nome acessível das faixas nunca usa cifrão (§10)', async () => {
    ob.loadSavedFood.mockResolvedValue({
      cuisines: [],
      outingStyles: [],
      priceRanges: [1],
      intent: null,
    });
    await render(<EditFoodScreen />);
    const chips = await screen.findAllByRole('checkbox', { name: /faixa \d de 4/ });
    expect(chips).toHaveLength(4);
    for (const c of chips) expect(c.props.accessibilityLabel).not.toMatch(/\$/);
    expect(screen.getByText('$ Econômico')).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
describe('M14-12 / M14-13 — restrições novas no cadastro e na edição', () => {
  const NEW = [
    'Pescetariano',
    'Sem açúcar',
    'Alergia a peixe',
    'Alergia a soja',
    'Alergia a castanhas e nozes',
  ];

  it('cadastro: mostra as 13 do catálogo, aceita mais de 8 e mantém o consentimento atual', async () => {
    ob.loadSavedDietary.mockResolvedValue({ restrictions: [], authorized: false });
    await render(<DietaryStep />);
    for (const l of NEW) expect(await screen.findByRole('checkbox', { name: l })).toBeTruthy();
    expect(screen.getAllByRole('checkbox', { name: /^(?!Autorizo)/ })).toHaveLength(13);
    for (const d of DIETARY.slice(0, 10))
      await fireEvent.press(screen.getByRole('checkbox', { name: d.label }));
    expect(screen.getAllByRole('checkbox', { checked: true })).toHaveLength(10);
    expect(
      screen.getByRole('checkbox', {
        name: 'Autorizo o uso das minhas restrições só para filtrar restaurantes',
      }),
    ).toBeTruthy();
  });

  it('edição: as novas aparecem, gravam e exigem a autorização (texto atual)', async () => {
    ob.loadSavedDietary.mockResolvedValue({ restrictions: ['vegano'], authorized: true });
    await render(<EditDietaryScreen />);
    expect(
      await screen.findByText(
        /Usamos só para filtrar restaurantes — nunca para escolher pessoas, e ninguém mais\s+vê/,
      ),
    ).toBeTruthy();
    for (const l of NEW) await fireEvent.press(screen.getByRole('checkbox', { name: l }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(ob.saveDietary).toHaveBeenCalledWith([
        'vegano',
        'pescetariano',
        'sem_acucar',
        'alergia_peixe',
        'alergia_soja',
        'alergia_castanhas',
      ]),
    );
  });
});

// ---------------------------------------------------------------------------
describe('M14-19 / M14-22 — planos de filhos em 6 opções, sem "Tem filhos"', () => {
  const SIX = [
    'Quero ter filhos',
    'Não quero ter filhos',
    'Tenho filhos e quero mais',
    'Tenho filhos e não quero mais',
    'Talvez no futuro',
    'Prefiro não dizer',
  ];

  async function renderAbout(over: Partial<MyProfileExtras> = {}) {
    ob.loadSavedBasics.mockResolvedValue({
      displayName: 'Pessoa Teste',
      gender: 'mulher',
      seeking: ['homem'],
      neighborhood: '',
    });
    ob.activeConsents.mockResolvedValue(['genero_preferencia']);
    ex.loadMyExtras.mockResolvedValue(myExtras(over));
    await render(<EditAboutScreen />);
    await screen.findByText('Planos de ter filhos');
  }

  it('a edição mostra as 6 opções na ordem, escolha única, e a opção de deixar em branco', async () => {
    await renderAbout();
    expect(screen.queryByText('Tem filhos')).toBeNull();
    expect(screen.queryByText(/Tem filhos\?/)).toBeNull();
    const all = screen.getAllByRole('radio');
    const start = all.findIndex((r) => r.props.accessibilityLabel === 'Quero ter filhos');
    const children = all.slice(start, start + 7);
    expect(children.map((r) => r.props.accessibilityLabel)).toEqual([...SIX, 'Deixar em branco']);
    // o campo "Prefiro não dizer" de filhos é o 6º do bloco (os outros campos usam o mesmo texto para vazio)
    const preferNot = children[5]!;
    expect(screen.getByRole('radio', { name: 'Deixar em branco' })).toBeSelected();
    await fireEvent.press(screen.getByRole('radio', { name: 'Tenho filhos e quero mais' }));
    expect(screen.getByRole('radio', { name: 'Tenho filhos e quero mais' })).toBeSelected();
    expect(screen.getByRole('radio', { name: 'Deixar em branco' })).not.toBeSelected();
    await fireEvent.press(preferNot);
    expect(screen.getByRole('radio', { name: 'Tenho filhos e quero mais' })).not.toBeSelected();
    // "Prefiro não dizer" é resposta (chave própria), não o campo vazio
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(ex.saveDetails).toHaveBeenCalled());
    const [details] = ex.saveDetails.mock.calls[0]!;
    expect(details).toMatchObject({ children_plans: 'prefiro_nao_dizer' });
    expect(details).not.toHaveProperty('has_children');
  });

  it('regras: listas, rótulos e chips sem `has_children` e sem variação de gênero', () => {
    expect(CHILDREN_PLANS.map((k) => CHILDREN_PLANS_LABEL[k])).toEqual(SIX);
    expect(DETAIL_FIELDS).not.toContain('has_children');
    expect(Object.keys(FIELD_LABEL)).not.toContain('has_children');
    const texts = [
      ...Object.values(CHILDREN_PLANS_LABEL),
      ...Object.values(CHILDREN_PLANS_CHIP).filter((t): t is string => t !== null),
      'Deixar em branco',
    ];
    for (const t of texts) expect(t).not.toMatch(/\((a|o|as|os)\)/);
    expect(CHILDREN_PLANS_CHIP).toEqual({
      quero: 'Quer ter filhos',
      nao_quero: 'Não quer ter filhos',
      tenho_quero_mais: 'Tem filhos e quer mais',
      tenho_nao_quero_mais: 'Tem filhos e não quer mais',
      talvez_futuro: 'Talvez filhos no futuro',
      prefiro_nao_dizer: null,
    });
    // "Prefiro não dizer" não gera chip
    expect(detailChips({ children_plans: 'prefiro_nao_dizer' })).toEqual([]);
    expect(detailChips({ children_plans: 'tenho_nao_quero_mais' })).toEqual([
      { key: 'children_plans', label: 'Tem filhos e não quer mais' },
    ]);
  });

  describe('QA68-S3 / QA70-3 / D49-05 — Detalhes comum com revisão pendente', () => {
    it('mudar o campo de filhos com revisão pendente chama confirm_children_plans com o valor salvo', async () => {
      await renderAbout({
        details: { children_plans: 'talvez_futuro' },
        children_review: 'tinha_sim',
      });
      await fireEvent.press(screen.getByRole('radio', { name: 'Tenho filhos e quero mais' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(ex.confirmChildrenPlans).toHaveBeenCalledTimes(1));
      expect(ex.confirmChildrenPlans).toHaveBeenCalledWith('tenho_quero_mais');
      expect(ex.saveDetails).toHaveBeenCalledTimes(1);
      // ordem: detalhes primeiro, depois a confirmação (que zera a revisão)
      expect(ex.saveDetails.mock.invocationCallOrder[0]).toBeLessThan(
        ex.confirmChildrenPlans.mock.invocationCallOrder[0]!,
      );
      expect(mockBack).toHaveBeenCalled();
    });

    it('deixar em branco com revisão pendente também confirma (valor nulo)', async () => {
      await renderAbout({
        details: { children_plans: 'quero' },
        children_review: 'sem_resposta_filhos',
      });
      await fireEvent.press(screen.getByRole('radio', { name: 'Deixar em branco' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(ex.confirmChildrenPlans).toHaveBeenCalledWith(null));
    });

    it('salvar OUTRO detalhe com revisão pendente não confirma o campo de filhos', async () => {
      await renderAbout({
        details: { children_plans: 'quero' },
        children_review: 'sem_resposta_filhos',
      });
      await fireEvent.press(screen.getAllByRole('radio', { name: 'Nunca' })[0]!);
      await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(ex.saveDetails).toHaveBeenCalledTimes(1));
      expect(ex.confirmChildrenPlans).not.toHaveBeenCalled();
    });

    it('sem revisão pendente, mudar o campo de filhos usa só set_profile_details', async () => {
      await renderAbout({ details: { children_plans: 'quero' } });
      await fireEvent.press(screen.getByRole('radio', { name: 'Não quero ter filhos' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
      await waitFor(() => expect(ex.saveDetails).toHaveBeenCalledTimes(1));
      expect(ex.confirmChildrenPlans).not.toHaveBeenCalled();
    });

    it.each(['tinha_sim', 'sem_resposta_filhos'] as const)(
      'com %s, o formulário avisa que o plano está oculto até confirmar (QA68-S4, D-50)',
      async (review) => {
        await renderAbout({ details: { children_plans: 'quero' }, children_review: review });
        expect(screen.getByTestId('children-hidden-until-confirm')).toHaveTextContent(
          'Até você confirmar, seus planos sobre filhos não aparecem para outras pessoas.',
        );
      },
    );

    it('com tinha_nao ou sem revisão, não há aviso de oculto', async () => {
      await renderAbout({ children_review: 'tinha_nao' });
      expect(screen.queryByTestId('children-hidden-until-confirm')).toBeNull();
    });
  });
});

// ---------------------------------------------------------------------------
describe('M14-24a — aviso de revisão de filhos no Perfil próprio', () => {
  beforeEach(() => {
    pr.loadOwnSummary.mockResolvedValue({
      profileId: 'u-sintetico',
      displayName: 'Pessoa Teste',
      bio: null,
      age: 29,
      photoPaths: [],
      radiusKm: 10,
    });
  });

  const TEXT: Record<ChildrenReview, string> = {
    tinha_sim:
      'Atualizamos as opções sobre filhos. Você tinha marcado que tem filhos: escolha a opção que combina com você.',
    tinha_nao:
      'Atualizamos as opções sobre filhos. Você tinha marcado que não tem filhos: escolha seus planos, se quiser.',
    sem_resposta_filhos:
      'Atualizamos as opções sobre filhos. Confira se a sua resposta continua certa.',
  };
  const HIDDEN = 'Até você confirmar, seus planos sobre filhos não aparecem para outras pessoas.';

  it('sem children_review, nenhum aviso', async () => {
    ex.loadMyExtras.mockResolvedValue(myExtras());
    await render(<ProfileScreen />);
    expect(await screen.findByText('Pessoa Teste, 29')).toBeTruthy();
    await waitFor(() => expect(ex.loadMyExtras).toHaveBeenCalled());
    expect(screen.queryByTestId('children-review')).toBeNull();
    expect(screen.queryByText(/Atualizamos as opções sobre filhos/)).toBeNull();
  });

  it.each(['tinha_sim', 'tinha_nao', 'sem_resposta_filhos'] as const)(
    'com %s mostra o texto do caso, sem papel de alerta, e os dois botões',
    async (review) => {
      ex.loadMyExtras.mockResolvedValue(myExtras({ children_review: review }));
      await render(<ProfileScreen />);
      const box = await screen.findByTestId('children-review');
      expect(within(box).getByText(TEXT[review])).toBeTruthy();
      expect(within(box).queryByRole('alert')).toBeNull();
      expect(within(box).getByRole('button', { name: 'Revisar' })).toBeTruthy();
      expect(within(box).getByRole('button', { name: 'Está certo' })).toBeTruthy();
      // QA68-S4 + D-50: oculto para os outros com tinha_sim e sem_resposta_filhos
      if (review === 'tinha_nao') expect(within(box).queryByText(HIDDEN)).toBeNull();
      else expect(within(box).getByText(HIDDEN)).toBeTruthy();
    },
  );

  it('"Está certo" confirma o valor atual por confirm_children_plans e o aviso some', async () => {
    ex.loadMyExtras.mockResolvedValue(
      myExtras({ children_review: 'sem_resposta_filhos', details: { children_plans: 'quero' } }),
    );
    await render(<ProfileScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Está certo' }));
    await waitFor(() => expect(ex.confirmChildrenPlans).toHaveBeenCalledWith('quero'));
    expect(ex.confirmChildrenPlans).toHaveBeenCalledTimes(1);
    expect(ex.saveDetails).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTestId('children-review')).toBeNull());
  });

  it('"Está certo" com plano em branco confirma nulo; falha mantém o aviso com erro', async () => {
    ex.loadMyExtras.mockResolvedValue(myExtras({ children_review: 'tinha_nao' }));
    ex.confirmChildrenPlans.mockRejectedValueOnce(new Error('rede'));
    await render(<ProfileScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Está certo' }));
    expect(await screen.findByText('Não foi possível confirmar. Tente novamente.')).toBeTruthy();
    expect(ex.confirmChildrenPlans).toHaveBeenCalledWith(null);
    expect(screen.getByTestId('children-review')).toBeTruthy();
  });

  it('"Revisar" abre o campo de filhos', async () => {
    ex.loadMyExtras.mockResolvedValue(myExtras({ children_review: 'tinha_sim' }));
    await render(<ProfileScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Revisar' }));
    expect(mockPush).toHaveBeenCalledWith('/edit/children');
  });
});

describe('M14-24a — fluxo "Revisar" (D49-05: única escrita é confirm_children_plans)', () => {
  it('mostra o texto do caso e as 6 opções; salvar grava só por confirm_children_plans', async () => {
    ex.loadMyExtras.mockResolvedValue(
      myExtras({ children_review: 'tinha_sim', details: { children_plans: 'talvez_futuro' } }),
    );
    await render(<ReviewChildrenScreen />);
    expect(
      await screen.findByText(
        'Atualizamos as opções sobre filhos. Você tinha marcado que tem filhos: escolha a opção que combina com você.',
      ),
    ).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'Talvez no futuro' })).toBeSelected();
    expect(screen.getAllByRole('radio')).toHaveLength(7);
    await fireEvent.press(screen.getByRole('radio', { name: 'Tenho filhos e não quero mais' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(ex.confirmChildrenPlans).toHaveBeenCalledWith('tenho_nao_quero_mais'),
    );
    expect(ex.confirmChildrenPlans).toHaveBeenCalledTimes(1);
    expect(ex.saveDetails).not.toHaveBeenCalled();
    expect(mockBack).toHaveBeenCalled();
  });

  it('salvar sem mudar também confirma (mantém o valor)', async () => {
    ex.loadMyExtras.mockResolvedValue(
      myExtras({
        children_review: 'sem_resposta_filhos',
        details: { children_plans: 'nao_quero' },
      }),
    );
    await render(<ReviewChildrenScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(ex.confirmChildrenPlans).toHaveBeenCalledWith('nao_quero'));
  });

  it('erro neutro do servidor (conta suspensa/banida) fica na tela', async () => {
    ex.loadMyExtras.mockResolvedValue(myExtras({ children_review: 'tinha_nao' }));
    ex.confirmChildrenPlans.mockRejectedValueOnce(new Error('rede'));
    await render(<ReviewChildrenScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Não foi possível salvar. Tente novamente.')).toBeTruthy();
    expect(mockBack).not.toHaveBeenCalled();
  });
});
