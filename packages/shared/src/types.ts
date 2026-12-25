/** Intenção com 4 valores (D-21 US-55; migração do M9-A1). */
export type RelationshipIntent = 'namoro_serio' | 'casual' | 'amizade' | 'ainda_descobrindo';

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type Period = 'manha' | 'tarde' | 'noite';
export interface Slot {
  weekday: Weekday;
  period: Period;
}

/** Dados de um perfil que entram no score. Nunca inclui gênero, idade, restrições ou coordenadas. */
export interface MatchProfile {
  cuisines: string[];
  outingStyles: string[];
  favoriteRestaurantIds: string[];
  intent: RelationshipIntent;
  availability: Slot[];
  /** Faixas de preço escolhidas (1 a 4 valores distintos de 1 = econômico a 4 = especial; M14-B, R-P1). */
  priceRanges: readonly PriceRange[];
  /**
   * A pessoa deixou a faixa visível no perfil (`price_range` em visible_fields). A faixa só entra no score quando
   * as DUAS pessoas mostram (R-P5, D-49); senão o componente `preco` sai do cálculo (renormalização).
   */
  priceVisible: boolean;
  radiusKm: number;
}

/** Faixa de preço: 1 ("$") a 4 ("$$$$"). */
export type PriceRange = 1 | 2 | 3 | 4;

export type ScoreComponent =
  'gastronomia' | 'estilo_saida' | 'intencao' | 'disponibilidade' | 'preco' | 'distancia';

/** Pesos em pontos (soma 100). Vêm de app_config no servidor; estes são os iniciais (DECISIONS-M0, OQ-03). */
export type ScoreWeights = Record<ScoreComponent, number>;

export interface ScoreReason {
  component: ScoreComponent;
  text: string;
}

export interface ScoreResult {
  /** 0 a 100, inteiro. */
  score: number;
  /** Cada componente de 0 a 1, antes do peso. */
  components: Record<ScoreComponent, number>;
  /** Até 3 motivos, do maior para o menor peso efetivo. */
  reasons: ScoreReason[];
  hasCommonSlot: boolean;
}

/**
 * M11-C1 — campos do bloco `food` com "Mostrar no perfil" (tabela profile_food_visibility, lida só pelo dono).
 * Contas anteriores ao M11 começam sem nenhum (D-26); contas novas com todos menos `price_range` (D-28, D-29).
 */
export type FoodVisibilityField =
  'cuisines' | 'outing_styles' | 'price_range' | 'common_slots' | 'common_favorites';

export const FOOD_VISIBILITY_FIELDS: readonly FoodVisibilityField[] = [
  'cuisines',
  'outing_styles',
  'price_range',
  'common_slots',
  'common_favorites',
];

/** Item de catálogo do dono; `common` é calculado no servidor (sempre false na pré-visualização do próprio perfil). */
export interface FoodCatalogItem {
  key: string;
  label: string;
  common: boolean;
}

export interface CommonFavorite {
  restaurant_id: string;
  name: string;
  neighborhood: string;
}

/**
 * Bloco `food` de get_profile_card e get_discovery_feed (M11-C1). Campo oculto = chave ausente.
 * Nunca traz a agenda inteira nem os favoritos do outro: só interseções (no máximo 3), e favoritos só com match ativo.
 */
export interface ProfileFood {
  /**
   * Ausente = oculto pelo dono. `null` ou `[]` = visível, mas sem item ativo no catálogo
   * (M11C3-01; o M13 trata ausente, `null` e `[]` igual no rótulo, §3.2).
   */
  cuisines?: FoodCatalogItem[] | null;
  outing_styles?: FoodCatalogItem[] | null;
  /**
   * Faixas de preço da pessoa, ordenadas (1 a 4 valores de "$" a "$$$$"; M14-B). Desligado por padrão (D-26): a
   * chave de visibilidade continua `price_range`, mas o bloco traz a lista `price_ranges`.
   */
  price_ranges?: PriceRange[];
  /** Lista vazia = "Sem horário em comum ainda" (US-84). */
  common_slots?: Slot[];
  common_favorites?: CommonFavorite[];
}

/**
 * "Sobre mim" no card do perfil (get_profile_card, D34-06/M11-B). `null` quando não há descrição **ou** quando ela
 * está em análise/oculta pela moderação: o servidor não distingue os casos para quem vê. Ausente = servidor antigo.
 */
export interface ProfileCardBio {
  bio?: string | null;
}
