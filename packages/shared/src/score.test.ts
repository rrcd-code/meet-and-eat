import { describe, expect, it } from 'vitest';
import {
  computeScore,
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
  priceRange: 2,
  radiusKm: 10,
};

describe('computeScore', () => {
  it('dá 100 para perfis idênticos a distância zero', () => {
    expect(computeScore(base, base, 0).score).toBe(100);
  });

  it('dá 0 para perfis sem nada em comum e fora do raio', () => {
    const a: MatchProfile = { ...base, priceRange: 1 };
    const b: MatchProfile = {
      cuisines: ['italiana'],
      outingStyles: ['boteco'],
      favoriteRestaurantIds: [],
      intent: 'casual',
      availability: [{ weekday: 1, period: 'manha' }],
      priceRange: 4,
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
      priceRange: 3,
      intent: 'ainda_descobrindo',
    };
    expect(computeScore(base, other, 3).score).toBe(computeScore(other, base, 3).score);
  });

  it('fica entre 0 e 100 e é inteiro', () => {
    const other: MatchProfile = {
      ...base,
      cuisines: ['japonesa'],
      availability: [],
      priceRange: 1,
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

describe('helpers', () => {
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
      priceRange: 2,
      radiusKm: 10,
    };
    const f: MatchProfile = {
      cuisines: ['italiana', 'japonesa'],
      outingStyles: ['boteco', 'jantar_romantico'],
      favoriteRestaurantIds: [],
      intent: 'ainda_descobrindo',
      availability: [
        { weekday: 5, period: 'noite' },
        { weekday: 6, period: 'tarde' },
      ],
      priceRange: 3,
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
      priceRange: 2,
      radiusKm: 10,
    };
    expect(computeScore(a, { ...a, intent: 'ainda_descobrindo' }, 0).score).toBe(93);
  });
});
