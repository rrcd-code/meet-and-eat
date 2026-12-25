import {
  loadSavedAvailability,
  loadSavedBasics,
  loadSavedDietary,
  loadSavedFavorites,
  loadSavedFood,
} from '@/lib/onboarding';

// Leitura do que já está salvo (US-10): sempre filtrada pelo próprio id e só
// em tabelas com política "select own".
const mockQueries: { table: string; cols: string; filters: [string, unknown][] }[] = [];
let mockRows: Record<string, { data: unknown; error: unknown }> = {};

jest.mock('@/lib/supabase', () => {
  const chain = (table: string, cols: string) => {
    const q = { table, cols, filters: [] as [string, unknown][] };
    mockQueries.push(q);
    const result = () => mockRows[table] ?? { data: null, error: null };
    const c: Record<string, unknown> = {
      eq: (col: string, v: unknown) => (q.filters.push([col, v]), c),
      is: (col: string, v: unknown) => (q.filters.push([col, v]), c),
      order: () => c,
      maybeSingle: async () => result(),
      then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) =>
        Promise.resolve(result()).then(ok, ko),
    };
    return c;
  };
  return {
    supabase: {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) },
      from: (table: string) => ({ select: (cols: string) => chain(table, cols) }),
    },
  };
});

beforeEach(() => {
  mockQueries.length = 0;
  mockRows = {};
});

describe('carregamento do onboarding salvo (US-10)', () => {
  it('basics: junta profiles e profile_private do próprio usuário', async () => {
    mockRows = {
      profiles: { data: { display_name: 'Pessoa Teste' }, error: null },
      profile_private: {
        data: { gender: 'homem', seeking: ['mulher'], neighborhood: null },
        error: null,
      },
    };
    expect(await loadSavedBasics()).toEqual({
      displayName: 'Pessoa Teste',
      gender: 'homem',
      seeking: ['mulher'],
      neighborhood: '',
    });
    expect(mockQueries.find((q) => q.table === 'profiles')?.filters).toEqual([['id', 'u1']]);
    const priv = mockQueries.find((q) => q.table === 'profile_private')!;
    expect(priv.filters).toEqual([['profile_id', 'u1']]);
    expect(priv.cols).not.toMatch(/birth_date/);
  });

  it('food: sem linha devolve formulário vazio', async () => {
    expect(await loadSavedFood()).toEqual({
      cuisines: [],
      outingStyles: [],
      priceRanges: [],
      intent: null,
    });
  });

  it('food: mapeia as colunas salvas', async () => {
    mockRows.food_profiles = {
      data: {
        cuisines: ['japonesa'],
        outing_styles: ['boteco'],
        price_ranges: [3, 1],
        relationship_intent: 'ainda_descobrindo',
      },
      error: null,
    };
    expect(await loadSavedFood()).toMatchObject({
      priceRanges: [1, 3],
      intent: 'ainda_descobrindo',
    });
  });

  it('dietary: só devolve restrições com consentimento ativo', async () => {
    mockRows.dietary_private = { data: { restrictions: ['vegetariano'] }, error: null };
    mockRows.consents = { data: [{ type: 'restricoes_alimentares' }], error: null };
    expect(await loadSavedDietary()).toEqual({ restrictions: ['vegetariano'], authorized: true });
    mockRows.consents = { data: [{ type: 'termos' }], error: null };
    expect(await loadSavedDietary()).toEqual({ restrictions: [], authorized: false });
  });

  it('dietary (GK33-2): consentimento primeiro; sem ele, dietary_private nem é lida', async () => {
    mockRows.dietary_private = { data: { restrictions: ['vegetariano'] }, error: null };
    mockRows.consents = { data: [{ type: 'termos' }], error: null };
    await loadSavedDietary();
    expect(mockQueries.map((q) => q.table)).toEqual(['consents']);
    mockQueries.length = 0;
    mockRows.consents = { data: [{ type: 'restricoes_alimentares' }], error: null };
    await loadSavedDietary();
    // em sequência: a leitura da restrição só começa depois da checagem
    expect(mockQueries.map((q) => q.table)).toEqual(['consents', 'dietary_private']);
  });

  it('favoritos e disponibilidade', async () => {
    mockRows.favorite_restaurants = { data: [{ restaurant_id: 'r1' }], error: null };
    mockRows.availability = { data: [{ weekday: 2, period: 'tarde' }], error: null };
    mockRows.profile_private = { data: { radius_km: 5 }, error: null };
    expect(await loadSavedFavorites()).toEqual(['r1']);
    expect(await loadSavedAvailability()).toEqual({
      slots: [{ weekday: 2, period: 'tarde' }],
      radiusKm: 5,
    });
  });

  it('propaga erro do banco para a tela tratar sem bloquear', async () => {
    mockRows.food_profiles = { data: null, error: { code: '42501' } };
    await expect(loadSavedFood()).rejects.toEqual({ code: '42501' });
  });
});
