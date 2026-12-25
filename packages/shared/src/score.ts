import type {
  MatchProfile,
  PriceRange,
  RelationshipIntent,
  ScoreComponent,
  ScoreReason,
  ScoreResult,
  ScoreWeights,
  Slot,
} from './types';

export const DEFAULT_WEIGHTS: ScoreWeights = {
  gastronomia: 35,
  estilo_saida: 20,
  intencao: 15,
  disponibilidade: 15,
  preco: 10,
  distancia: 5,
};

const PERIOD_LABEL = { manha: 'de manhã', tarde: 'à tarde', noite: 'à noite' } as const;
const WEEKDAY_LABEL = [
  'domingo',
  'segunda',
  'terça',
  'quarta',
  'quinta',
  'sexta',
  'sábado',
] as const;

/** Sobreposição relativa ao menor conjunto: 1 quando o menor está contido no maior. */
export function overlapRatio(a: readonly string[], b: readonly string[]): number {
  const setA = new Set(a);
  const setB = new Set(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let common = 0;
  for (const item of setA) if (setB.has(item)) common += 1;
  return common / Math.min(setA.size, setB.size);
}

export function commonItems(a: readonly string[], b: readonly string[]): string[] {
  const setB = new Set(b);
  return [...new Set(a)].filter((item) => setB.has(item));
}

const slotKey = (s: Slot) => `${s.weekday}-${s.period}`;

export function commonSlots(a: readonly Slot[], b: readonly Slot[]): Slot[] {
  const keysB = new Set(b.map(slotKey));
  const seen = new Set<string>();
  return a.filter((s) => {
    const k = slotKey(s);
    if (!keysB.has(k) || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export function intentCompatibility(a: RelationshipIntent, b: RelationshipIntent): number {
  if (a === b) return 1;
  // pares com amizade só existem entre amizade (C-7); ainda_descobrindo × namoro_serio/casual = 0,5 (D21-03)
  if (a === 'amizade' || b === 'amizade') return 0;
  if (a === 'ainda_descobrindo' || b === 'ainda_descobrindo') return 0.5;
  return 0;
}

/** Faixas de distância (km) — iguais às do servidor e às opções de raio do app (ADR-007). */
export const DISTANCE_BUCKETS = [3, 5, 10, 20, 30] as const;

export function distanceBucket(distanceKm: number): number | null {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) return null;
  return DISTANCE_BUCKETS.find((b) => b >= distanceKm) ?? 9999;
}

/** Usa só a faixa da distância (nunca o valor exato), como o servidor. */
export function distanceFactor(distanceKm: number, radiusA: number, radiusB: number): number {
  const limit = Math.min(radiusA, radiusB);
  const bucket = distanceBucket(distanceKm);
  if (bucket === null || limit <= 0 || bucket > limit) return 0;
  return 1 - (bucket - 3) / Math.max(limit, 3);
}

/**
 * Componente de preço (M14-B): 1 com faixa em comum; sem faixa em comum, 1 − (menor distância entre as faixas) / 3.
 * Lista vazia de qualquer lado = 0, como o servidor com faixa nula.
 */
export function priceFactor(a: readonly PriceRange[], b: readonly PriceRange[]): number {
  if (a.length === 0 || b.length === 0) return 0;
  let best = 3;
  for (const x of a) for (const y of b) best = Math.min(best, Math.abs(x - y));
  return 1 - best / 3;
}

function validateWeights(weights: ScoreWeights): void {
  const values = Object.values(weights);
  if (values.some((w) => !Number.isFinite(w) || w < 0)) {
    throw new Error('Pesos do score devem ser números não negativos');
  }
  if (values.reduce((sum, w) => sum + w, 0) <= 0) {
    throw new Error('A soma dos pesos do score deve ser maior que zero');
  }
}

/**
 * Score de compatibilidade explicável (0–100). Função pura: o servidor é a fonte da verdade;
 * este código é compartilhado para que app e servidor mostrem os mesmos motivos.
 */
export function computeScore(
  a: MatchProfile,
  b: MatchProfile,
  distanceKm: number,
  weights: ScoreWeights = DEFAULT_WEIGHTS,
): ScoreResult {
  validateWeights(weights);

  const cuisines = commonItems(a.cuisines, b.cuisines);
  const favorites = commonItems(a.favoriteRestaurantIds, b.favoriteRestaurantIds);
  const styles = commonItems(a.outingStyles, b.outingStyles);
  const slots = commonSlots(a.availability, b.availability);

  const components: Record<ScoreComponent, number> = {
    // Pitch v3: favoritos em comum dão bônus (+0,2) dentro do componente gastronômico, limitado a 1.
    gastronomia: Math.min(
      1,
      overlapRatio(a.cuisines, b.cuisines) + (favorites.length > 0 ? 0.2 : 0),
    ),
    estilo_saida: overlapRatio(a.outingStyles, b.outingStyles),
    intencao: intentCompatibility(a.intent, b.intent),
    disponibilidade:
      slots.length === 0
        ? 0
        : slots.length /
          Math.min(
            new Set(a.availability.map(slotKey)).size,
            new Set(b.availability.map(slotKey)).size,
          ),
    preco: priceFactor(a.priceRanges, b.priceRanges),
    distancia: distanceFactor(distanceKm, a.radiusKm, b.radiusKm),
  };

  // R-P5 (D-49): a faixa só conta quando as duas pessoas a mostram; senão `preco` sai do numerador e do denominador
  const pricePair = a.priceVisible && b.priceVisible;
  const keys = (Object.keys(components) as ScoreComponent[]).filter(
    (k) => k !== 'preco' || pricePair,
  );
  // pesos só de preço com a faixa fora do par: score 0, sem divisão por zero (igual ao servidor)
  const totalWeight = keys.reduce((sum, k) => sum + weights[k], 0) || 1;
  const weighted = keys.map((key) => ({
    key,
    points: (components[key] * weights[key] * 100) / totalWeight,
  }));
  const score = Math.round(weighted.reduce((sum, c) => sum + c.points, 0));

  const texts: Record<ScoreComponent, string | null> = {
    gastronomia:
      favorites.length > 0
        ? 'Vocês têm restaurante favorito em comum'
        : cuisines.length > 0
          ? `Vocês dois curtem ${cuisines.slice(0, 2).join(' e ')}`
          : null,
    estilo_saida: styles.length > 0 ? `Mesmo estilo de saída: ${styles[0]}` : null,
    intencao: a.intent === b.intent ? 'Buscam o mesmo tipo de relação' : null,
    disponibilidade:
      slots[0] !== undefined
        ? `Ambos livres ${WEEKDAY_LABEL[slots[0].weekday]} ${PERIOD_LABEL[slots[0].period]}`
        : null,
    preco:
      commonItems(a.priceRanges.map(String), b.priceRanges.map(String)).length > 0
        ? 'Faixa de preço em comum'
        : null,
    distancia: components.distancia >= 0.5 ? 'Vocês estão perto' : null,
  };

  const reasons: ScoreReason[] = weighted
    .filter((c) => c.points > 0 && texts[c.key] !== null)
    // desempate pelo nome do componente, igual ao servidor (GK-2)
    .sort((x, y) => y.points - x.points || x.key.localeCompare(y.key))
    .slice(0, 3)
    .map((c) => ({ component: c.key, text: texts[c.key] as string }));

  return {
    score: Math.max(0, Math.min(100, score)),
    components,
    reasons,
    hasCommonSlot: slots.length > 0,
  };
}
