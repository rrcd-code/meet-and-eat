// Regras puras do onboarding (testáveis sem rede). O servidor revalida tudo.
export const MIN_CUISINES = 3;
export const MAX_CUISINES = 10;
export const MAX_FAVORITES = 5;
export const MAX_PHOTOS = 6;
export const RADIUS_OPTIONS = [3, 5, 10, 20, 30] as const;

/** Versão dos textos aceitos. PROVISÓRIA até a revisão jurídica (OQ-09/OQ-11). */
export const CONSENT_VERSION = 'v0-rascunho';

export type Gender = 'mulher' | 'homem' | 'nao_binario';
export type Period = 'manha' | 'tarde' | 'noite';
export type Intent = 'namoro_serio' | 'casual' | 'amizade' | 'ainda_descobrindo';

export const GENDER_LABEL: Record<Gender, string> = {
  mulher: 'Mulher',
  homem: 'Homem',
  nao_binario: 'Não binário',
};
export const SEEKING_LABEL: Record<Gender, string> = {
  mulher: 'Mulheres',
  homem: 'Homens',
  nao_binario: 'Pessoas não binárias',
};
export const INTENT_LABEL: Record<Intent, string> = {
  namoro_serio: 'Namoro sério',
  casual: 'Casual',
  amizade: 'Amizade',
  ainda_descobrindo: 'Ainda descobrindo',
};
export const PRICE_LABEL: Record<1 | 2 | 3 | 4, string> = {
  1: '$ Econômico',
  2: '$$ Moderado',
  3: '$$$ Caprichado',
  4: '$$$$ Especial',
};
export const PERIOD_LABEL: Record<Period, string> = {
  manha: 'Manhã',
  tarde: 'Tarde',
  noite: 'Noite',
};
export const WEEKDAY_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;

/** Nome do dia por extenso, no mesmo índice de `WEEKDAY_SHORT` (nome acessível da grade, M14-26). */
export const WEEKDAY_LONG = [
  'Domingo',
  'Segunda',
  'Terça',
  'Quarta',
  'Quinta',
  'Sexta',
  'Sábado',
] as const;

/** Nome acessível de uma célula da grade de horários: "Segunda, manhã" (M14-26). */
export function slotA11yLabel({ weekday, period }: Slot): string {
  return `${WEEKDAY_LONG[weekday]}, ${PERIOD_LABEL[period].toLowerCase()}`;
}

/** Liga/desliga um item respeitando um limite máximo (não adiciona além do limite). */
export function toggleWithLimit<T>(list: readonly T[], item: T, max: number): T[] {
  if (list.includes(item)) return list.filter((x) => x !== item);
  if (list.length >= max) return [...list];
  return [...list, item];
}

export interface Slot {
  weekday: number;
  period: Period;
}

export const slotKey = (s: Slot) => `${s.weekday}-${s.period}`;

export function toggleSlot(slots: readonly Slot[], slot: Slot): Slot[] {
  const key = slotKey(slot);
  return slots.some((s) => slotKey(s) === key)
    ? slots.filter((s) => slotKey(s) !== key)
    : [...slots, slot];
}

export function basicsComplete(input: {
  displayName: string;
  photoCount: number;
  gender: Gender | null;
  seeking: readonly Gender[];
}): boolean {
  const name = input.displayName.trim();
  return (
    name.length >= 1 &&
    name.length <= 40 &&
    input.photoCount >= 1 &&
    input.gender !== null &&
    input.seeking.length >= 1
  );
}

export function foodComplete(input: {
  cuisines: readonly string[];
  outingStyles: readonly string[];
  /** M14 (R-P1): de 1 a 4 faixas. */
  priceRanges: readonly number[];
  intent: Intent | null;
}): boolean {
  return (
    input.cuisines.length >= MIN_CUISINES &&
    input.cuisines.length <= MAX_CUISINES &&
    input.outingStyles.length >= 1 &&
    input.priceRanges.length >= 1 &&
    input.priceRanges.length <= 4 &&
    input.intent !== null
  );
}

/** Traduz a lista de pendências devolvida pelo servidor (complete_onboarding). */
export function describeMissing(message: string): string[] {
  const match = /onboarding incomplete: ([a-z_,]+)/.exec(message);
  if (!match?.[1]) return [];
  const labels: Record<string, string> = {
    nome: 'seu nome',
    foto: 'pelo menos uma foto',
    dados_basicos: 'gênero e quem você quer conhecer',
    termos: 'aceitar os termos e a privacidade',
    gastronomia: 'seus gostos gastronômicos',
    disponibilidade: 'sua disponibilidade',
    respostas: 'pelo menos uma resposta do perfil',
  };
  return match[1].split(',').map((k) => labels[k] ?? k);
}

/**
 * Ordem das telas do cadastro (UX-4): a barra de progresso cobre todo o fluxo, inclusive data de
 * nascimento e aceite. Só visual — a navegação continua a mesma de cada tela.
 */
export const ONBOARDING_STEPS = [
  'birth-date',
  'consent',
  'basics',
  'food',
  'dietary',
  'favorites',
  'prompts',
  'details',
  'availability',
] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

/** Posição (1-based) e total do passo, para o StepHeader. */
export function onboardingStep(key: OnboardingStep): { step: number; total: number } {
  return { step: ONBOARDING_STEPS.indexOf(key) + 1, total: ONBOARDING_STEPS.length };
}

/**
 * Primeira posição livre (0–5): a foto nova entra ali. Com uma foto só na posição 2, a nova vai
 * para a 0 (o banco não deixa mover fotos já gravadas — UX3-OQ-01).
 */
export function firstFreePosition(photos: readonly { position: number }[]): number {
  const used = new Set(photos.map((p) => p.position));
  return [0, 1, 2, 3, 4, 5].find((p) => !used.has(p)) ?? photos.length;
}
