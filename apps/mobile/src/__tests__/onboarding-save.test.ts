import { saveDietary, saveFood } from '@/lib/onboarding';

// Regressão: o upsert do PostgREST também atualiza `profile_id`, coluna sem
// grant de UPDATE no banco (42501). A gravação deve atualizar e, se não houver
// linha, inserir — nunca usar upsert.
const mockCalls: { table: string; op: string; payload?: unknown }[] = [];
let mockUpdateRows: unknown[] = [];

jest.mock('@/lib/supabase', () => {
  const builder = (table: string) => ({
    update: (payload: unknown) => {
      mockCalls.push({ table, op: 'update', payload });
      return {
        eq: () => ({ select: async () => ({ data: mockUpdateRows, error: null }) }),
      };
    },
    insert: async (payload: unknown) => {
      mockCalls.push({ table, op: 'insert', payload });
      return { data: null, error: null };
    },
    select: () => ({ is: async () => ({ data: [], error: null }) }),
    upsert: async () => {
      mockCalls.push({ table, op: 'upsert' });
      return { data: null, error: null };
    },
  });
  return {
    supabase: {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) },
      from: (table: string) => builder(table),
      rpc: async () => ({ data: null, error: null }),
    },
  };
});

const food = {
  cuisines: ['japonesa', 'nordestina', 'italiana'],
  outingStyles: ['boteco'],
  priceRanges: [2 as const],
  intent: 'casual' as const,
};

describe('gravação do onboarding sem upsert', () => {
  beforeEach(() => {
    mockCalls.length = 0;
  });

  it('insere o perfil gastronômico quando ainda não existe', async () => {
    mockUpdateRows = [];
    await saveFood(food);
    expect(mockCalls.map((c) => c.op)).toEqual(['update', 'insert']);
    expect(mockCalls[0]?.payload).not.toHaveProperty('profile_id');
    expect(mockCalls[1]?.payload).toMatchObject({ profile_id: 'u1', price_ranges: [2] });
  });

  it('só atualiza quando o perfil gastronômico já existe', async () => {
    mockUpdateRows = [{ profile_id: 'u1' }];
    await saveFood(food);
    expect(mockCalls.map((c) => c.op)).toEqual(['update']);
  });

  it('restrições alimentares também não usam upsert', async () => {
    mockUpdateRows = [];
    await saveDietary(['vegetariano']);
    const ops = mockCalls.filter((c) => c.table === 'dietary_private').map((c) => c.op);
    expect(ops).toEqual(['update', 'insert']);
  });
});
