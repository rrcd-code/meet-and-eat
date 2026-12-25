import { describe, expect, it } from 'vitest';
import {
  computeScore,
  priceFactor,
  DEFAULT_WEIGHTS,
  distanceFactor,
  intentCompatibility,
  overlapRatio,
} from './score';
import type { MatchProfile } from './types';

const base: MatchProfile = {
  cuisines: ['nordestina', 'japonesa', 'frutos_do_mar'],
  outingStyles: ['jantar_romantico'],
  favoriteRestaurantIds: ['r1'],
  intent: 'namoro_serio',
  availability: [{ weekday: 5, period: 'noite' }],
  priceRanges: [2],
  priceVisible: true,
  radiusKm: 10,
};

describe('computeScore', () => {
  it('dá 100 para perfis idênticos a distância zero', () => {
    expect(computeScore(base, base, 0).score).toBe(100);
  });

  it('dá 0 para perfis sem nada em comum e fora do raio', () => {
    const a: MatchProfile = { ...base, priceRanges: [1] };
    const b: MatchProfile = {
      cuisines: ['italiana'],
      outingStyles: ['boteco'],
      favoriteRestaurantIds: [],
      intent: 'casual',
      availability: [{ weekday: 1, period: 'manha' }],
      priceRanges: [4],
      priceVisible: true,
      radiusKm: 5,
    };
    const result = computeScore(a, b, 50);
    expect(result.score).toBe(0);
    expect(result.reasons).toHaveLength(0);
    expect(result.hasCommonSlot).toBe(false);
  });

  it('favorito em comum compensa culinárias parcialmente diferentes', () => {
    const other: MatchProfile = { ...base, cuisines: ['japonesa', 'italiana', 'arabe'] };
    const withFav = computeScore(base, other, 0).components.gastronomia;
    const withoutFav = computeScore(base, { ...other, favoriteRestaurantIds: [] }, 0).components
      .gastronomia;
    expect(withFav).toBeCloseTo(withoutFav + 0.2);
  });

  it('é simétrico', () => {
    const other: MatchProfile = {
      ...base,
      cuisines: ['japonesa', 'italiana'],
      priceRanges: [3],
      intent: 'ainda_descobrindo',
    };
    expect(computeScore(base, other, 3).score).toBe(computeScore(other, base, 3).score);
  });

  it('fica entre 0 e 100 e é inteiro', () => {
    const other: MatchProfile = {
      ...base,
      cuisines: ['japonesa'],
      availability: [],
      priceRanges: [1],
    };
    const { score } = computeScore(base, other, 4);
    expect(Number.isInteger(score)).toBe(true);
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  it('retorna no máximo 3 motivos, ordenados pelo peso', () => {
    const { reasons } = computeScore(base, base, 0);
    expect(reasons).toHaveLength(3);
    expect(reasons[0]?.component).toBe('gastronomia');
    expect(reasons[0]?.text).toBe('Vocês têm restaurante favorito em comum');
    // empate entre intenção e disponibilidade (15 x 15): desempate alfabético, igual ao servidor
    expect(reasons.map((r) => r.component)).toEqual([
      'gastronomia',
      'estilo_saida',
      'disponibilidade',
    ]);
  });

  it('marca ausência de horário em comum sem zerar o score (OQ-04)', () => {
    const other: MatchProfile = { ...base, availability: [{ weekday: 0, period: 'manha' }] };
    const result = computeScore(base, other, 1);
    expect(result.hasCommonSlot).toBe(false);
    expect(result.score).toBeGreaterThan(70);
  });

  it('respeita pesos configurados', () => {
    const onlyPrice = {
      ...DEFAULT_WEIGHTS,
      gastronomia: 0,
      estilo_saida: 0,
      intencao: 0,
      disponibilidade: 0,
      distancia: 0,
      preco: 10,
    };
    expect(computeScore(base, { ...base, cuisines: ['x'] }, 99, onlyPrice).score).toBe(100);
  });

  it('rejeita pesos inválidos', () => {
    expect(() => computeScore(base, base, 0, { ...DEFAULT_WEIGHTS, preco: -1 })).toThrow();
    const zero = {
      gastronomia: 0,
      estilo_saida: 0,
      intencao: 0,
      disponibilidade: 0,
      preco: 0,
      distancia: 0,
    };
    expect(() => computeScore(base, base, 0, zero)).toThrow();
  });
});

// M14-B: mesmos vetores do pgTAP (24_m14b_price_children_dietary.test.sql), paridade com o servidor
describe('computeScore — faixas de preço (M14-B, R-P5)', () => {
  // nada em comum além da distância (0 km, raio 10 → componente 1)
  const a: MatchProfile = {
    cuisines: ['japonesa'],
    outingStyles: ['boteco'],
    favoriteRestaurantIds: [],
    intent: 'casual',
    availability: [{ weekday: 5, period: 'noite' }],
    priceRanges: [2],
    priceVisible: true,
    radiusKm: 10,
  };
  const b: MatchProfile = {
    ...a,
    cuisines: ['pizza'],
    outingStyles: ['brunch'],
    intent: 'namoro_serio',
    availability: [{ weekday: 1, period: 'manha' }],
  };

  it('as duas visíveis e mesma faixa: preço cheio e motivo', () => {
    const r = computeScore(a, b, 0);
    expect(r.score).toBe(15);
    expect(r.reasons.map((x) => x.text)).toEqual(['Faixa de preço em comum', 'Vocês estão perto']);
  });

  it('uma faixa em comum entre várias conta como em comum', () => {
    expect(
      computeScore({ ...a, priceRanges: [1, 2] }, { ...b, priceRanges: [2, 3] }, 0).score,
    ).toBe(15);
  });

  it('sem faixa em comum: cai com a menor distância e não dá motivo', () => {
    const r = computeScore({ ...a, priceRanges: [1] }, { ...b, priceRanges: [3, 4] }, 0);
    expect(r.score).toBe(8);
    expect(r.reasons.map((x) => x.component)).toEqual(['distancia']);
    expect(computeScore({ ...a, priceRanges: [1] }, { ...b, priceRanges: [4] }, 0).score).toBe(5);
  });

  it('faixa oculta por qualquer lado: preço sai e o resto é renormalizado (5 de 90 = 6)', () => {
    expect(computeScore(a, { ...b, priceVisible: false }, 0).score).toBe(6);
    expect(computeScore({ ...a, priceVisible: false }, b, 0).score).toBe(6);
  });

  it('faixa oculta: trocar a própria faixa não muda o score (M14-05)', () => {
    const hidden = { ...b, priceVisible: false };
    const scores = ([[1], [2], [3, 4], [4]] as const).map(
      (p) => computeScore({ ...a, priceRanges: p }, hidden, 0).score,
    );
    expect(new Set(scores).size).toBe(1);
  });

  it('pesos só de preço com a faixa fora do par: 0, sem divisão por zero', () => {
    const onlyPrice = {
      gastronomia: 0,
      estilo_saida: 0,
      intencao: 0,
      disponibilidade: 0,
      preco: 10,
      distancia: 0,
    };
    expect(computeScore(a, b, 0, onlyPrice).score).toBe(100);
    expect(computeScore(a, { ...b, priceVisible: false }, 0, onlyPrice).score).toBe(0);
  });
});

describe('helpers', () => {
  it('priceFactor usa a menor distância entre as faixas', () => {
    expect(priceFactor([2], [2])).toBe(1);
    expect(priceFactor([1, 4], [3])).toBeCloseTo(2 / 3);
    expect(priceFactor([1], [4])).toBe(0);
    expect(priceFactor([], [1])).toBe(0);
  });
  it('overlapRatio usa o menor conjunto e ignora duplicados', () => {
    expect(overlapRatio(['a', 'a', 'b'], ['a'])).toBe(1);
    expect(overlapRatio([], ['a'])).toBe(0);
  });
  it('intentCompatibility', () => {
    expect(intentCompatibility('ainda_descobrindo', 'namoro_serio')).toBe(0.5);
    expect(intentCompatibility('ainda_descobrindo', 'casual')).toBe(0.5);
    expect(intentCompatibility('casual', 'namoro_serio')).toBe(0);
    expect(intentCompatibility('amizade', 'ainda_descobrindo')).toBe(0);
    expect(intentCompatibility('amizade', 'amizade')).toBe(1);
  });
  it('distanceFactor usa a faixa, o menor raio e trata entradas inválidas', () => {
    expect(distanceFactor(4.2, 10, 20)).toBeCloseTo(0.8);
    expect(distanceFactor(1, 10, 20)).toBe(1);
    expect(distanceFactor(11, 10, 20)).toBe(0);
    expect(distanceFactor(-1, 10, 10)).toBe(0);
    expect(distanceFactor(Number.NaN, 10, 10)).toBe(0);
  });
});

describe('paridade com o servidor (G-06)', () => {
  it('vetor de referência dá 72 — o mesmo valor esperado em supabase/tests/database/03', () => {
    const a: MatchProfile = {
      cuisines: ['frutos_do_mar', 'japonesa', 'nordestina'],
      outingStyles: ['jantar_romantico'],
      favoriteRestaurantIds: [],
      intent: 'namoro_serio',
      availability: [{ weekday: 5, period: 'noite' }],
      priceRanges: [2],
      priceVisible: true,
      radiusKm: 10,
    };
    // no pgTAP o perfil f não mostra a faixa: o preço sai (R-P5) e 65/90 continua dando 72
    const f: MatchProfile = {
      cuisines: ['italiana', 'japonesa'],
      outingStyles: ['boteco', 'jantar_romantico'],
      favoriteRestaurantIds: [],
      intent: 'ainda_descobrindo',
      availability: [
        { weekday: 5, period: 'noite' },
        { weekday: 6, period: 'tarde' },
      ],
      priceRanges: [3],
      priceVisible: false,
      radiusKm: 20,
    };
    expect(computeScore(a, f, 0).score).toBe(72);
  });

  it('meio ponto arredonda para cima nos dois lados: 92,5 → 93 (GK-1)', () => {
    const a: MatchProfile = {
      cuisines: ['frutos_do_mar', 'japonesa', 'nordestina'],
      outingStyles: ['jantar_romantico'],
      favoriteRestaurantIds: [],
      intent: 'namoro_serio',
      availability: [{ weekday: 5, period: 'noite' }],
      priceRanges: [2],
      priceVisible: true, // no pgTAP A e o perfil 7 mostram a faixa (R-P5)
      radiusKm: 10,
    };
    expect(computeScore(a, { ...a, intent: 'ainda_descobrindo' }, 0).score).toBe(93);
  });
});
