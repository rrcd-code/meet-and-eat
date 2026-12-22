import { loadMenuTags, loadMyDietaryFilter, loadRestaurantMenu, menuPhotoUrl } from '@/lib/menu';

// Registra cada chamada ao Supabase para provar o que o app pede (e o que NÃO pede).
const mockCalls: { kind: string; name: string; args?: unknown }[] = [];
let mockConsents: { type: string }[] = [];
let mockDietary: { restrictions: string[] } | null = null;
let mockRpc: { data: unknown; error: unknown } = { data: [], error: null };

jest.mock('@/lib/supabase', () => {
  const chain = (table: string) => {
    const q: Record<string, unknown> = {};
    const result = () => {
      if (table === 'consents') return { data: mockConsents, error: null };
      if (table === 'dietary_private') return { data: mockDietary, error: null };
      return {
        data: [{ key: 'vegano', label: 'Vegano', dietary_restriction_key: 'vegano' }],
        error: null,
      };
    };
    for (const m of ['select', 'eq', 'is', 'order']) {
      q[m] = (...args: unknown[]) => {
        mockCalls.push({ kind: `${table}.${m}`, name: table, args });
        return m === 'is' || m === 'order' ? Promise.resolve(result()) : q;
      };
    }
    q.maybeSingle = async () => result();
    return q;
  };
  return {
    supabase: {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'me' } } } }) },
      from: (t: string) => {
        mockCalls.push({ kind: 'from', name: t });
        return chain(t);
      },
      rpc: async (name: string, args: unknown) => {
        mockCalls.push({ kind: 'rpc', name, args });
        return mockRpc;
      },
      storage: {
        from: (bucket: string) => ({
          getPublicUrl: (path: string) => ({
            data: {
              publicUrl: `https://example.invalid/storage/v1/object/public/${bucket}/${path}`,
            },
          }),
        }),
      },
    },
  };
});

beforeEach(() => {
  mockCalls.length = 0;
  mockConsents = [];
  mockDietary = null;
  mockRpc = { data: [], error: null };
});

describe('loadRestaurantMenu', () => {
  it('chama get_restaurant_menu só com o restaurante', async () => {
    mockRpc = { data: [{ item_id: 'i1' }], error: null };
    await expect(loadRestaurantMenu('r1')).resolves.toEqual([{ item_id: 'i1' }]);
    expect(mockCalls).toEqual([
      { kind: 'rpc', name: 'get_restaurant_menu', args: { p_restaurant_id: 'r1' } },
    ]);
  });

  it('null vira lista vazia; erro é propagado', async () => {
    mockRpc = { data: null, error: null };
    await expect(loadRestaurantMenu('r1')).resolves.toEqual([]);
    mockRpc = { data: null, error: { message: 'boom' } };
    await expect(loadRestaurantMenu('r1')).rejects.toEqual({ message: 'boom' });
  });
});

describe('loadMenuTags', () => {
  it('lê o catálogo ativo de tags', async () => {
    await expect(loadMenuTags()).resolves.toHaveLength(1);
    expect(mockCalls.some((c) => c.kind === 'from' && c.name === 'catalog_menu_tags')).toBe(true);
  });
});

describe('loadMyDietaryFilter (US-36: só as minhas, só com consentimento)', () => {
  it('sem consentimento ativo → nenhuma restrição (filtro não aparece)', async () => {
    mockDietary = { restrictions: ['vegano'] };
    mockConsents = [{ type: 'termos' }];
    await expect(loadMyDietaryFilter()).resolves.toEqual([]);
  });

  it('com consentimento → as minhas restrições', async () => {
    mockDietary = { restrictions: ['vegano', 'sem_gluten'] };
    mockConsents = [{ type: 'restricoes_alimentares' }];
    await expect(loadMyDietaryFilter()).resolves.toEqual(['vegano', 'sem_gluten']);
  });

  it('lê só a linha do próprio usuário e nunca chama RPC de match/outra pessoa', async () => {
    mockDietary = { restrictions: ['vegano'] };
    mockConsents = [{ type: 'restricoes_alimentares' }];
    await loadMyDietaryFilter();
    const dietaryEq = mockCalls.filter((c) => c.kind === 'dietary_private.eq');
    expect(dietaryEq).toEqual([
      { kind: 'dietary_private.eq', name: 'dietary_private', args: ['profile_id', 'me'] },
    ]);
    expect(mockCalls.filter((c) => c.kind === 'rpc')).toEqual([]);
  });
});

describe('menuPhotoUrl', () => {
  it('URL pública do bucket menu-photos; sem caminho → null', () => {
    expect(menuPhotoUrl('r1/i1/abc.jpg')).toBe(
      'https://example.invalid/storage/v1/object/public/menu-photos/r1/i1/abc.jpg',
    );
    expect(menuPhotoUrl(null)).toBeNull();
  });
});
