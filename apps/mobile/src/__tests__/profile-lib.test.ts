import {
  ageFromBirthDate,
  firstFreePosition,
  formatDate,
  loadActiveConsentRecords,
  previewCandidate,
  saveAbout,
} from '@/lib/profile';
import { saveDietary } from '@/lib/onboarding';

// Fixtures sintéticas: nenhum dado real.
const mockCalls: { table: string; op: string; payload?: unknown; filters: unknown[] }[] = [];
let mockConsentRows: unknown[] = [];

jest.mock('@/lib/supabase', () => {
  const chain = (entry: { filters: unknown[] }, result: unknown) => {
    const c: Record<string, unknown> = {};
    for (const m of ['eq', 'is', 'order', 'select']) {
      c[m] = (...args: unknown[]) => {
        entry.filters.push([m, ...args]);
        return c;
      };
    }
    c.then = (resolve: (v: unknown) => void) => resolve(result);
    return c;
  };
  const builder = (table: string) => ({
    update: (payload: unknown) => {
      const e = { table, op: 'update', payload, filters: [] as unknown[] };
      mockCalls.push(e);
      return chain(e, { data: [{ profile_id: 'u-sintetico' }], error: null });
    },
    insert: async (payload: unknown) => {
      mockCalls.push({ table, op: 'insert', payload, filters: [] });
      return { data: null, error: null };
    },
    delete: () => {
      const e = { table, op: 'delete', filters: [] as unknown[] };
      mockCalls.push(e);
      return chain(e, { data: null, error: null });
    },
    select: () => {
      const e = { table, op: 'select', filters: [] as unknown[] };
      mockCalls.push(e);
      return chain(e, { data: table === 'consents' ? mockConsentRows : [], error: null });
    },
  });
  return {
    supabase: {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u-sintetico' } } } }) },
      from: (table: string) => builder(table),
    },
  };
});

beforeEach(() => {
  mockCalls.length = 0;
});

const base = () => ({
  profileId: 'u-sintetico',
  displayName: 'Pessoa Teste',
  bio: null,
  age: 29,
  photoPaths: [],
  radiusKm: 10,
});

describe('regras puras do perfil próprio', () => {
  it('calcula a idade completa considerando o aniversário', () => {
    const today = new Date(2026, 11, 22); // 22/12/2026
    expect(ageFromBirthDate('1996-12-22', today)).toBe(30);
    expect(ageFromBirthDate('1996-12-23', today)).toBe(29);
    expect(ageFromBirthDate('2000-01-01', today)).toBe(26);
  });

  it('foto nova ocupa a primeira posição livre', () => {
    expect(firstFreePosition([])).toBe(0);
    expect(firstFreePosition([{ position: 1 }, { position: 2 }])).toBe(0);
    expect(firstFreePosition([{ position: 0 }, { position: 2 }])).toBe(1);
  });

  it('pré-visualização não inventa motivos, distância nem compatibilidade', () => {
    const c = previewCandidate({
      profileId: 'u-sintetico',
      displayName: 'Pessoa Teste',
      bio: null,
      age: 29,
      photoPaths: ['u-sintetico/a.jpg'],
      radiusKm: 10,
    });
    expect(c.reasons).toEqual([]);
    expect(c.distance_km).toBeNull();
    expect(c.bio).toBeNull();
    expect(previewCandidate({ ...base(), bio: 'Bio sintética' }).bio).toBe('Bio sintética');
    expect(c.photo_paths).toEqual(['u-sintetico/a.jpg']);
  });

  it('formata data em pt-BR', () => {
    expect(formatDate(new Date(2026, 0, 5, 12).toISOString())).toBe('05/01/2026');
  });
});

describe('gravação do perfil próprio', () => {
  it('sem consentimento de gênero, não envia gênero nem "quero conhecer"', async () => {
    await saveAbout({ displayName: '  Pessoa  ', neighborhood: '', gender: null });
    const priv = mockCalls.find((c) => c.table === 'profile_private');
    expect(priv?.payload).toEqual({ neighborhood: null });
    expect(mockCalls.find((c) => c.table === 'profiles')?.payload).toEqual({
      display_name: 'Pessoa',
    });
  });

  it('com consentimento, envia gênero e "quero conhecer"', async () => {
    await saveAbout({
      displayName: 'Pessoa',
      neighborhood: 'Bairro Fictício',
      gender: { gender: 'mulher', seeking: ['homem'] },
    });
    expect(mockCalls.find((c) => c.table === 'profile_private')?.payload).toEqual({
      neighborhood: 'Bairro Fictício',
      gender: 'mulher',
      seeking: ['homem'],
    });
  });

  it('I-06: desmarcar todas as restrições apaga e revoga o consentimento', async () => {
    await saveDietary([]);
    const ops = mockCalls.map((c) => `${c.table}:${c.op}`);
    expect(ops).toEqual(['dietary_private:delete', 'consents:update']);
    const revoke = mockCalls[1];
    expect(revoke?.payload).toHaveProperty('revoked_at');
    expect(revoke?.filters).toEqual(
      expect.arrayContaining([
        ['eq', 'type', 'restricoes_alimentares'],
        ['is', 'revoked_at', null],
      ]),
    );
  });

  it('consentimentos ativos: fica o mais recente de cada tipo', async () => {
    mockConsentRows = [
      { type: 'termos', version: 'v0-rascunho', granted_at: '2026-12-02T10:00:00Z' },
      { type: 'termos', version: 'v0-rascunho', granted_at: '2026-12-01T10:00:00Z' },
      { type: 'genero_preferencia', version: 'v0-rascunho', granted_at: '2026-12-01T10:00:00Z' },
    ];
    const r = await loadActiveConsentRecords();
    expect(r.map((x) => x.type)).toEqual(['termos', 'genero_preferencia']);
    expect(r[0]?.grantedAt).toBe('2026-12-02T10:00:00Z');
  });
});
