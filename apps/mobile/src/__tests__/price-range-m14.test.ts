/**
 * M14-A1 — regras puras da faixa múltipla e da troca rápida (M14-01, M14-02, M14-02a, M14-03, §10, §13) e a
 * lib que grava pela RPC `set_my_price_ranges` (M14-B). Fixtures sintéticas.
 */
import {
  normalizeRanges,
  PRICE_EDIT_TEXT,
  PRICE_SHEET_TEXT,
  priceButtonA11y,
  priceButtonText,
  priceChipA11y,
  priceRangesValid,
  sameRanges,
  togglePriceRange,
} from '@/lib/price-range-rules';
import { loadMyPriceRanges, loadMyPriceState, setMyPriceRanges } from '@/lib/price-ranges';
import { loadSavedFood, saveFood } from '@/lib/onboarding';
import { priceListText } from '@/lib/profile-food-rules';

const mockRpc = jest.fn();
const mockFrom = jest.fn();
jest.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...a: unknown[]) => mockRpc(...a),
    from: (...a: unknown[]) => mockFrom(...a),
    auth: {
      getSession: jest.fn().mockResolvedValue({ data: { session: { user: { id: 'u1' } } } }),
    },
  },
}));

/** Tabela falsa com a coluna `price_ranges` (a mesma lida e escrita pelo Perfil e pelo Descobrir). */
const db: { food_profiles: { price_ranges: number[] | null }; visible: string[] | null } = {
  food_profiles: { price_ranges: [2] },
  visible: null,
};
const writes: { table: string; payload: Record<string, unknown> }[] = [];
const selects: { table: string; cols: string }[] = [];

function builder(table: string) {
  const b = {
    select(cols: string) {
      selects.push({ table, cols });
      return b;
    },
    eq: () => b,
    maybeSingle: async () => {
      if (table === 'food_profiles') return { data: { ...db.food_profiles }, error: null };
      if (table === 'profile_food_visibility')
        return { data: db.visible === null ? null : { visible_fields: db.visible }, error: null };
      return { data: null, error: null };
    },
    update: (payload: Record<string, unknown>) => {
      writes.push({ table, payload });
      if (table === 'food_profiles' && Array.isArray(payload.price_ranges)) {
        db.food_profiles.price_ranges = payload.price_ranges as number[];
      }
      return {
        eq: () => ({ select: async () => ({ data: [{ profile_id: 'u1' }], error: null }) }),
      };
    },
  };
  return b;
}

beforeEach(() => {
  mockRpc.mockReset();
  mockFrom.mockReset().mockImplementation(builder);
  writes.length = 0;
  selects.length = 0;
  db.food_profiles.price_ranges = [2];
  db.visible = null;
});

describe('M14-01 — regras da multiseleção', () => {
  it('liga e desliga, sempre ordenado e sem repetição; 0 é inválido, 1 a 4 válidos', () => {
    expect(togglePriceRange([], 2)).toEqual([2]);
    expect(togglePriceRange([2], 1)).toEqual([1, 2]);
    expect(togglePriceRange([1, 2], 2)).toEqual([1]);
    expect(togglePriceRange([1], 1)).toEqual([]);
    expect(normalizeRanges([4, 2, 2, 9, 0, null, '3'])).toEqual([2, 3, 4]);
    expect(normalizeRanges(null)).toEqual([]);
    expect(priceRangesValid([])).toBe(false);
    expect(priceRangesValid([1])).toBe(true);
    expect(priceRangesValid([1, 2, 3, 4])).toBe(true);
    expect(sameRanges([2, 1], [1, 2])).toBe(true);
    expect(sameRanges([1], [1, 2])).toBe(false);
  });

  it('textos da edição (§13)', () => {
    expect(PRICE_EDIT_TEXT).toEqual({
      label: 'Faixas de preço',
      hint: 'Escolha uma ou mais.',
      minError: 'Escolha pelo menos uma faixa.',
    });
  });
});

describe('M14-02 / §10 — botão "Minha faixa"', () => {
  it('mostra os cifrões na tela e os nomes por extenso no leitor de tela', () => {
    expect(priceButtonText([1, 2])).toBe('Minha faixa: $ $$');
    expect(priceButtonText([4, 2])).toBe('Minha faixa: $$ $$$$');
    expect(priceButtonA11y([1, 2])).toBe(
      'Sua faixa de preço: econômico e moderado. Toque para trocar',
    );
    expect(priceButtonA11y([1, 2, 3])).toBe(
      'Sua faixa de preço: econômico, moderado e caprichado. Toque para trocar',
    );
    expect(priceButtonA11y([3])).toBe('Sua faixa de preço: caprichado. Toque para trocar');
  });

  it('nenhum nome acessível usa cifrão (não é lido como "dólar")', () => {
    for (const p of [1, 2, 3, 4] as const) expect(priceChipA11y(p)).not.toMatch(/\$/);
    expect(priceChipA11y(2)).toBe('Moderado, faixa 2 de 4');
    expect(priceButtonA11y([1, 2, 3, 4])).not.toMatch(/\$/);
    expect(priceListText([1, 2])).toEqual({
      text: '$ · econômico, $$ · moderado',
      a11y: 'Faixas de preço: econômico e moderado',
    });
  });
});

describe('M14-02a — textos da folha (§13, QA68-S1)', () => {
  it('textos exatos', () => {
    expect(PRICE_SHEET_TEXT.title).toBe('Sua faixa de preço');
    expect(PRICE_SHEET_TEXT.hint).toBe(
      'Escolha uma ou mais faixas. Ela muda os restaurantes sugeridos para você e conta na compatibilidade só com quem também mostra a faixa.',
    );
    expect(PRICE_SHEET_TEXT.persistence).toBe(
      'A troca altera a faixa salva no seu perfil e vale até você mudar de novo.',
    );
    expect(PRICE_SHEET_TEXT.visible).toBe(
      'Sua faixa aparece no seu perfil. Quem vê seu perfil verá a faixa nova.',
    );
    expect(PRICE_SHEET_TEXT.hidden).toBe('Sua faixa não aparece no seu perfil.');
    expect(PRICE_SHEET_TEXT.hiddenScore).toBe(
      'Como sua faixa não aparece no perfil, ela não conta na compatibilidade.',
    );
    expect(PRICE_SHEET_TEXT.shortcut).toBe('Mudar o que aparece no perfil');
    expect(PRICE_SHEET_TEXT.saved).toBe('Faixa de preço atualizada no seu perfil');
  });

  it('nenhum texto da folha, do botão ou da edição fala em "hoje", renda ou salário', () => {
    const all = [
      ...Object.values(PRICE_SHEET_TEXT),
      ...Object.values(PRICE_EDIT_TEXT),
      priceButtonText([1, 2, 3, 4]),
      priceButtonA11y([1, 2, 3, 4]),
    ];
    for (const t of all) expect(t).not.toMatch(/\bhoje\b|renda|sal[áa]rio/i);
  });
});

describe('Lib — troca rápida e mesmo dado do Perfil (M14-02, M14-03, R-P7)', () => {
  it('a troca rápida faz uma chamada a set_my_price_ranges e devolve a lista do servidor', async () => {
    mockRpc.mockResolvedValue({ data: [1, 2], error: null });
    await expect(setMyPriceRanges([2, 1])).resolves.toEqual([1, 2]);
    expect(mockRpc).toHaveBeenCalledTimes(1);
    expect(mockRpc).toHaveBeenCalledWith('set_my_price_ranges', { p_ranges: [2, 1] });
  });

  it('erro do servidor (ex.: conta suspensa, M14-10) sobe para a tela', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'x' } });
    await expect(setMyPriceRanges([1])).rejects.toMatchObject({ code: 'P0001' });
  });

  it('lê a faixa de food_profiles.price_ranges e a visibilidade (sem linha = oculta, D-26)', async () => {
    db.food_profiles.price_ranges = [3, 1];
    expect(await loadMyPriceRanges()).toEqual([1, 3]);
    expect(selects).toContainEqual({ table: 'food_profiles', cols: 'price_ranges' });
    expect(await loadMyPriceState()).toEqual({ ranges: [1, 3], visible: false });
    db.visible = ['cuisines', 'price_range'];
    expect(await loadMyPriceState()).toEqual({ ranges: [1, 3], visible: true });
  });

  it('M14-03: o cadastro/Perfil grava a mesma coluna que o Descobrir lê, sem `price_range`', async () => {
    await saveFood({
      cuisines: ['japonesa', 'nordestina', 'italiana'],
      outingStyles: ['boteco'],
      priceRanges: [3, 1],
      intent: 'casual',
    });
    const w = writes.find((x) => x.table === 'food_profiles')!;
    expect(w.payload).toMatchObject({ price_ranges: [1, 3] });
    expect(w.payload).not.toHaveProperty('price_range');
    expect(await loadMyPriceRanges()).toEqual([1, 3]);
    expect((await loadSavedFood()).priceRanges).toEqual([1, 3]);
    expect(
      selects.find((s) => s.table === 'food_profiles' && s.cols.includes('cuisines'))?.cols,
    ).toBe('cuisines, outing_styles, price_ranges, relationship_intent');
  });
});
