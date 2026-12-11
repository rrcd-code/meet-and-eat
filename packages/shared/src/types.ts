/** Valores PROPOSTOS no M2; revisar com o PO antes do M3. */
export type RelationshipIntent = 'relacionamento_serio' | 'conhecer_pessoas' | 'ainda_decidindo';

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
  /** Faixa de preço de 1 (econômico) a 4 (alto). */
  priceRange: 1 | 2 | 3 | 4;
  radiusKm: number;
}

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
