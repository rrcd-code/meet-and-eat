/**
 * M13 — testes da §4.1 (shared). Fixtures sintéticas (regra 9): só chaves de catálogo.
 */
import { describe, expect, it } from 'vitest';
import {
  FOOD_IDENTITY_ARCHETYPES,
  FOOD_IDENTITY_BASES,
  FOOD_IDENTITY_CUISINES,
  FOOD_IDENTITY_FAMILIES,
  FOOD_IDENTITY_RULES_VERSION,
  FOOD_IDENTITY_STYLES,
  foodIdentity,
  foodIdentityFieldStates,
  type FoodIdentity,
  type FoodIdentityInput,
} from './food-identity';
import type { FoodCatalogItem } from './types';

const items = (keys: readonly string[], common = false): FoodCatalogItem[] =>
  keys.map((key) => ({ key, label: key, common }));

/** `null` = campo oculto (chave ausente). */
function food(c: readonly string[] | null, s: readonly string[] | null): FoodIdentityInput {
  return {
    ...(c ? { cuisines: items(c) } : {}),
    ...(s ? { outing_styles: items(s) } : {}),
  };
}

type Expected = Omit<FoodIdentity, 'version'> | null;

function must<T>(v: T | null | undefined): T {
  if (v === null || v === undefined) throw new Error('valor ausente');
  return v;
}

// §3.6 — oráculo do M13-01a
const ROWS: [number, string[] | null, string[] | null, Expected][] = [
  [
    1,
    ['nordestina', 'frutos_do_mar', 'japonesa', 'cafe_doces'],
    ['boteco', 'brunch'],
    {
      archetype: 'A2',
      regional: true,
      tendency: { kind: 'cuisine', key: 'japonesa', tie: true },
      basis: 'both',
    },
  ],
  [
    2,
    ['frutos_do_mar', 'nordestina', 'italiana', 'petiscos'],
    ['jantar_romantico', 'boteco'],
    {
      archetype: 'A4',
      regional: true,
      tendency: { kind: 'cuisine', key: 'italiana', tie: true },
      basis: 'both',
    },
  ],
  [
    3,
    ['nordestina', 'japonesa', 'chinesa', 'italiana', 'pizza', 'petiscos', 'churrasco'],
    ['almoco'],
    {
      archetype: 'A1',
      regional: true,
      tendency: { kind: 'family', key: 'asiatica', tie: true },
      basis: 'both',
    },
  ],
  [
    4,
    ['cafe_doces', 'vegetariana', 'arabe', 'japonesa'],
    ['cafe', 'brunch'],
    {
      archetype: 'A5',
      regional: false,
      tendency: { kind: 'cuisine', key: 'japonesa', tie: true },
      basis: 'both',
    },
  ],
  [
    5,
    null,
    ['experiencia_gastronomica'],
    { archetype: 'A3', regional: false, tendency: null, basis: 'styles' },
  ],
  [
    6,
    ['italiana', 'pizza', 'mexicana'],
    null,
    {
      archetype: 'A6',
      regional: false,
      tendency: { kind: 'family', key: 'mediterranea', tie: false },
      basis: 'cuisines',
    },
  ],
  [7, null, null, null],
  [8, null, ['estilo_novo'], null],
  [
    9,
    null,
    ['brunch', 'estilo_novo'],
    { archetype: 'A5', regional: false, tendency: null, basis: 'styles' },
  ],
  [
    10,
    ['nordestina', 'cozinha_nova_1', 'cozinha_nova_2'],
    null,
    { archetype: 'A6', regional: true, tendency: null, basis: 'cuisines' },
  ],
  [
    11,
    ['cozinha_nova_1', 'cozinha_nova_2', 'japonesa'],
    ['estilo_novo'],
    {
      archetype: 'A6',
      regional: false,
      tendency: { kind: 'cuisine', key: 'japonesa', tie: false },
      basis: 'cuisines',
    },
  ],
];

const withVersion = (e: Expected) =>
  e === null ? null : { version: FOOD_IDENTITY_RULES_VERSION, ...e };

describe('foodIdentity — §3.6 (M13-01a)', () => {
  it.each(ROWS)('linha %i', (_n, c, s, expected) => {
    expect(foodIdentity(food(c, s))).toEqual(withVersion(expected));
  });

  it('versão 1 das regras (M13-18)', () => {
    expect(FOOD_IDENTITY_RULES_VERSION).toBe(1);
    expect(foodIdentity(food(['japonesa'], null))?.version).toBe(1);
  });

  it('devolve só chaves, nunca texto (M13-18)', () => {
    const r = must(foodIdentity(food(must(ROWS[0])[1], must(ROWS[0])[2])));
    expect(Object.keys(r).sort()).toEqual([
      'archetype',
      'basis',
      'regional',
      'tendency',
      'version',
    ]);
    expect(JSON.stringify(r)).not.toMatch(/Paladar|tendência|nordestino/);
  });
});

describe('foodIdentity — tabelas da versão 1 (§3.3, §3.5)', () => {
  it('7 arquétipos, 7 estilos, 7 famílias e 15 cozinhas com família', () => {
    expect(FOOD_IDENTITY_ARCHETYPES).toEqual(['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7']);
    expect(FOOD_IDENTITY_STYLES).toHaveLength(7);
    expect(FOOD_IDENTITY_FAMILIES.map((f) => f.key)).toEqual([
      'asiatica',
      'latina',
      'mediterranea',
      'mar',
      'verde',
      'brasa_petisco',
      'doce',
    ]);
    expect(FOOD_IDENTITY_CUISINES).toHaveLength(15);
    expect(new Set(FOOD_IDENTITY_CUISINES).size).toBe(15);
    expect(FOOD_IDENTITY_CUISINES).not.toContain('nordestina');
  });
});

/** Todos os subconjuntos de uma lista. */
function subsets<T>(list: readonly T[]): T[][] {
  const out: T[][] = [];
  for (let mask = 0; mask < 1 << list.length; mask++) {
    out.push(list.filter((_, i) => mask & (1 << i)));
  }
  return out;
}

const VALID_TENDENCY_KEYS = new Set<string>([
  ...FOOD_IDENTITY_FAMILIES.map((f) => `family:${f.key}`),
  ...FOOD_IDENTITY_CUISINES.map((c) => `cuisine:${c}`),
]);

function assertClosed(r: FoodIdentity | null) {
  if (r === null) return;
  expect(r.version).toBe(1);
  expect(FOOD_IDENTITY_ARCHETYPES).toContain(r.archetype);
  expect(typeof r.regional).toBe('boolean');
  expect(FOOD_IDENTITY_BASES).toContain(r.basis);
  if (r.tendency) {
    expect(VALID_TENDENCY_KEYS.has(`${r.tendency.kind}:${r.tendency.key}`)).toBe(true);
    expect(typeof r.tendency.tie).toBe('boolean');
  }
}

describe('foodIdentity — totalidade (M13-03, M13-21)', () => {
  const styleSets = subsets(FOOD_IDENTITY_STYLES).flatMap((s) => [s, [...s, 'estilo_novo']]);
  const cuisineSets: [string, string[]][] = [
    ['C vazio', []],
    ['C de 3', ['japonesa', 'italiana', 'vegana']],
    [
      'C de 7 com nordestina',
      ['nordestina', 'japonesa', 'chinesa', 'italiana', 'pizza', 'petiscos', 'churrasco'],
    ],
    ['C com 1 desconhecida', ['cozinha_nova_1']],
  ];

  it('256 entradas de S', () => {
    expect(styleSets).toHaveLength(256);
  });

  it.each(cuisineSets)(
    '%s × 256 estilos: resultado definido e dentro das listas fechadas',
    (_n, c) => {
      for (const s of styleSets) {
        const r = foodIdentity(food(c, s));
        assertClosed(r);
        const sk = s.filter((x) => x !== 'estilo_novo');
        if (c.length === 0 && sk.length === 0) expect(r).toBeNull();
        else expect(r).not.toBeNull();
        if (r && c.length === 0) {
          // sem cozinhas: arquétipo só de S_k (A2–A5), sem sufixo nem tendência (M13-05)
          expect(['A2', 'A3', 'A4', 'A5']).toContain(r.archetype);
          expect(r.regional).toBe(false);
          expect(r.tendency).toBeNull();
          expect(r.basis).toBe('styles');
        }
        // estilo_novo não muda nada
        expect(foodIdentity(food(c, [...s, 'estilo_novo']))).toEqual(foodIdentity(food(c, sk)));
      }
    },
  );

  it('com S_k não vazio, A2–A5 cobrem as 127 combinações (b < 7)', () => {
    for (const s of subsets(FOOD_IDENTITY_STYLES).filter((x) => x.length > 0)) {
      expect(['A2', 'A3', 'A4', 'A5']).toContain(must(foodIdentity(food(null, s))).archetype);
    }
  });

  it('entradas estranhas não quebram', () => {
    const odd = [
      {},
      { cuisines: null, outing_styles: null },
      { cuisines: [{ key: 1 }] as unknown as FoodCatalogItem[] },
      { cuisines: 'japonesa' as unknown as FoodCatalogItem[] },
      { cuisines: [null] as unknown as FoodCatalogItem[] },
    ];
    for (const f of odd) expect(() => assertClosed(foodIdentity(f))).not.toThrow();
  });
});

describe('foodIdentity — determinismo e normalização (M13-02, M13-17, M13-21)', () => {
  it('entrada embaralhada dá o mesmo resultado', () => {
    for (const [, c, s] of ROWS) {
      const base = foodIdentity(food(c, s));
      const rev = foodIdentity(food(c ? [...c].reverse() : null, s ? [...s].reverse() : null));
      const rot = foodIdentity(
        food(
          c ? [...c.slice(1), ...c.slice(0, 1)] : null,
          s ? [...s.slice(1), ...s.slice(0, 1)] : null,
        ),
      );
      expect(rev).toEqual(base);
      expect(rot).toEqual(base);
    }
  });

  it('duplicatas contam uma vez: [japonesa, japonesa, italiana] → b = 2', () => {
    const r = must(foodIdentity(food(['japonesa', 'japonesa', 'italiana'], null)));
    expect(r.archetype).toBe('A6');
    expect(r.tendency).toEqual({ kind: 'cuisine', key: 'japonesa', tie: true });
    // 6 distintas + 1 repetida não chegam a 7
    const six = ['japonesa', 'chinesa', 'italiana', 'pizza', 'vegana', 'churrasco'];
    expect(must(foodIdentity(food([...six, 'japonesa'], null))).archetype).toBe('A7');
  });

  it('inverter as flags common não muda nada (M13-09)', () => {
    for (const [, c, s] of ROWS) {
      const a: FoodIdentityInput = {
        ...(c ? { cuisines: items(c, false) } : {}),
        ...(s ? { outing_styles: items(s, true) } : {}),
      };
      const b: FoodIdentityInput = {
        ...(c ? { cuisines: items(c).map((x, i) => ({ ...x, common: i % 2 === 0 })) } : {}),
        ...(s ? { outing_styles: items(s, false) } : {}),
      };
      expect(foodIdentity(a)).toEqual(foodIdentity(b));
    }
  });

  it('ausente, null e [] são equivalentes; null/undefined → null', () => {
    expect(foodIdentity(null)).toBeNull();
    expect(foodIdentity(undefined)).toBeNull();
    const ref = foodIdentity(food(null, ['boteco']));
    expect(foodIdentity({ cuisines: null, outing_styles: items(['boteco']) })).toEqual(ref);
    expect(foodIdentity({ cuisines: [], outing_styles: items(['boteco']) })).toEqual(ref);
    const refC = foodIdentity(food(['japonesa'], null));
    expect(foodIdentity({ cuisines: items(['japonesa']), outing_styles: null })).toEqual(refC);
    expect(foodIdentity({ cuisines: items(['japonesa']), outing_styles: [] })).toEqual(refC);
    expect(foodIdentity({ cuisines: [], outing_styles: [] })).toBeNull();
    expect(foodIdentity({ cuisines: null, outing_styles: null })).toBeNull();
    expect(foodIdentity({})).toBeNull();
  });

  it('comparação exata: "Japonesa" e " japonesa" são desconhecidas', () => {
    for (const k of ['Japonesa', ' japonesa', 'japonesa ', 'NORDESTINA']) {
      const r = must(foodIdentity(food([k], null)));
      expect(r).toEqual({
        version: 1,
        archetype: 'A6',
        regional: false,
        tendency: null,
        basis: 'cuisines',
      });
    }
    expect(foodIdentity(food(null, ['Boteco']))).toBeNull();
  });
});

describe('foodIdentity — cozinhas desconhecidas (M13-12)', () => {
  it('desconhecida conta para b e fica sem tendência', () => {
    expect(foodIdentity(food(['cozinha_nova_1'], null))).toEqual({
      version: 1,
      archetype: 'A6',
      regional: false,
      tendency: null,
      basis: 'cuisines',
    });
  });

  it('5 desconhecidas + japonesa + nordestina → A1, tendência japonesa', () => {
    const c = ['n1', 'n2', 'n3', 'n4', 'n5', 'japonesa', 'nordestina'];
    expect(foodIdentity(food(c, ['boteco']))).toEqual({
      version: 1,
      archetype: 'A1',
      regional: true,
      tendency: { kind: 'cuisine', key: 'japonesa', tie: false },
      basis: 'both',
    });
  });
});

describe('foodIdentity — estilo desconhecido (M13-21, D38-03)', () => {
  it('C vazio com S = {estilo_novo} → null', () => {
    expect(foodIdentity(food(null, ['estilo_novo']))).toBeNull();
    expect(foodIdentity(food([], ['estilo_novo']))).toBeNull();
  });
  it('S = {brunch, estilo_novo} → A5', () => {
    expect(foodIdentity(food(null, ['brunch', 'estilo_novo']))?.archetype).toBe('A5');
  });
});

describe('foodIdentity — fronteiras de b (QA62-7)', () => {
  const pool = ['japonesa', 'chinesa', 'italiana', 'pizza', 'vegana', 'churrasco', 'mexicana'];
  it.each([
    [4, 'A6'],
    [5, 'A7'],
    [6, 'A7'],
    [7, 'A1'],
  ])('S_k vazio: b = %i → %s', (b, a) => {
    expect(foodIdentity(food(pool.slice(0, b), null))?.archetype).toBe(a);
    expect(foodIdentity(food(pool.slice(0, b), ['estilo_novo']))?.archetype).toBe(a);
  });
  it.each([
    [4, 'A2'],
    [5, 'A2'],
    [6, 'A2'],
    [7, 'A1'],
  ])('S_k = {boteco}: b = %i → %s', (b, a) => {
    expect(foodIdentity(food(pool.slice(0, b), ['boteco']))?.archetype).toBe(a);
  });
  it('b = 3 (mínimo do cadastro) → A6; b = 10 (máximo) → A1', () => {
    expect(foodIdentity(food(pool.slice(0, 3), null))?.archetype).toBe('A6');
    const ten = [...pool, 'peruana', 'portuguesa', 'arabe'];
    expect(foodIdentity(food(ten, ['jantar_romantico']))?.archetype).toBe('A1');
  });
});

describe('foodIdentity — arquétipos por estilo (§3.3)', () => {
  it.each([
    [['boteco'], 'A2'],
    [['happy_hour', 'brunch'], 'A2'],
    [['boteco', 'experiencia_gastronomica'], 'A3'],
    [['experiencia_gastronomica', 'jantar_romantico'], 'A3'],
    [['jantar_romantico', 'happy_hour'], 'A4'],
    [['jantar_romantico'], 'A4'],
    [['brunch', 'cafe', 'almoco'], 'A5'],
    [['almoco'], 'A5'],
  ])('%j → %s', (s, a) => {
    expect(foodIdentity(food(['japonesa'], s))?.archetype).toBe(a);
  });
});

describe('foodIdentity — empates da tendência (QA62-7, QA62-4)', () => {
  it('todas as famílias em 1 → cuisine:japonesa, tie', () => {
    const c = [
      'japonesa',
      'mexicana',
      'italiana',
      'frutos_do_mar',
      'vegana',
      'churrasco',
      'cafe_doces',
    ];
    expect(foodIdentity(food(c, null))?.tendency).toEqual({
      kind: 'cuisine',
      key: 'japonesa',
      tie: true,
    });
  });
  it('empate em 2 → family:asiatica, tie', () => {
    expect(
      foodIdentity(food(['japonesa', 'chinesa', 'italiana', 'pizza'], null))?.tendency,
    ).toEqual({ kind: 'family', key: 'asiatica', tie: true });
  });
  it('2 contra 1 de ordem menor → family:mediterranea, sem empate', () => {
    expect(foodIdentity(food(['mexicana', 'italiana', 'pizza'], null))?.tendency).toEqual({
      kind: 'family',
      key: 'mediterranea',
      tie: false,
    });
  });
  it('uma só conhecida → cuisine:japonesa, sem empate', () => {
    expect(foodIdentity(food(['japonesa', 'n1', 'n2'], null))?.tendency).toEqual({
      kind: 'cuisine',
      key: 'japonesa',
      tie: false,
    });
  });
  it('a chave dentro da família é a escolhida, não a primeira da família', () => {
    expect(foodIdentity(food(['chinesa'], null))?.tendency).toEqual({
      kind: 'cuisine',
      key: 'chinesa',
      tie: false,
    });
    expect(foodIdentity(food(['pizza', 'nordestina'], null))?.tendency).toEqual({
      kind: 'cuisine',
      key: 'pizza',
      tie: false,
    });
  });
  it('só nordestina → A6, regional, sem tendência', () => {
    expect(foodIdentity(food(['nordestina'], null))).toEqual({
      version: 1,
      archetype: 'A6',
      regional: true,
      tendency: null,
      basis: 'cuisines',
    });
  });
});

describe('foodIdentity — basis (M13-22)', () => {
  it('both, cuisines e styles', () => {
    expect(foodIdentity(food(['japonesa'], ['boteco']))?.basis).toBe('both');
    expect(foodIdentity(food(['japonesa'], null))?.basis).toBe('cuisines');
    expect(foodIdentity(food(['japonesa'], ['estilo_novo']))?.basis).toBe('cuisines');
    expect(foodIdentity(food(null, ['boteco']))?.basis).toBe('styles');
    expect(foodIdentity(food([], ['boteco']))?.basis).toBe('styles');
  });
});

describe('foodIdentity — entradas que não contam (M13-04, M13-08, M13-10)', () => {
  it('preço, horários e favoritos no objeto não mudam o rótulo', () => {
    const base = food(['japonesa', 'nordestina', 'italiana'], ['boteco']);
    const extra = {
      ...base,
      price_ranges: [4],
      common_slots: [{ weekday: 5, period: 'noite' }],
      common_favorites: [{ restaurant_id: 'r', name: 'R', neighborhood: 'B' }],
      gender: 'x',
      intent: 'namoro_serio',
    } as unknown as FoodIdentityInput;
    expect(foodIdentity(extra)).toEqual(foodIdentity(base));
  });
});

describe('foodIdentityFieldStates — 12 combinações (§3.7.1, M13-19)', () => {
  const C: [string, FoodIdentityInput['cuisines'] | 'absent', string][] = [
    ['ok', items(['japonesa']), 'ok'],
    ['oculto', 'absent', 'hidden'],
    ['vazio ([])', [], 'empty'],
    ['vazio (null)', null, 'empty'],
  ];
  const S: [string, FoodIdentityInput['outing_styles'] | 'absent', string][] = [
    ['ok', items(['boteco', 'estilo_novo']), 'ok'],
    ['oculto', 'absent', 'hidden'],
    ['vazio ([])', [], 'empty'],
    ['vazio (null)', null, 'empty'],
    ['não mapeado', items(['estilo_novo']), 'unmapped'],
  ];
  for (const [cn, cv, ce] of C) {
    for (const [sn, sv, se] of S) {
      it(`cozinhas ${cn} × estilos ${sn}`, () => {
        const f: FoodIdentityInput = {
          ...(cv === 'absent' ? {} : { cuisines: cv }),
          ...(sv === 'absent' ? {} : { outing_styles: sv }),
        };
        expect(foodIdentityFieldStates(f)).toEqual({ cuisines: ce, outing_styles: se });
        // rótulo existe só quando algum campo está ok
        expect(foodIdentity(f) !== null).toBe(ce === 'ok' || se === 'ok');
      });
    }
  }
  it('cozinhas só desconhecidas continuam ok (contam para b)', () => {
    expect(foodIdentityFieldStates({ cuisines: items(['n1']) }).cuisines).toBe('ok');
  });
  it('card sem bloco food: tudo oculto', () => {
    expect(foodIdentityFieldStates(null)).toEqual({ cuisines: 'hidden', outing_styles: 'hidden' });
    expect(foodIdentityFieldStates(undefined)).toEqual({
      cuisines: 'hidden',
      outing_styles: 'hidden',
    });
  });
});
