/**
 * M14-A1 — faixas de preço múltiplas (D-42, R-P1) e troca rápida "Minha faixa" no Descobrir (D-49 Q2,
 * R-P2/R-P2a). Regras puras, testáveis sem rede. O servidor (M14-B) revalida: 1 a 4 valores distintos
 * de 1 a 4, gravados ordenados (gatilho `validate_food_profile` e RPC `set_my_price_ranges`).
 *
 * Textos da §13 do M14-MELHORIAS (PROPOSTA, não vistos pelo dono), exceto o nome "Minha faixa"
 * (CONFIRMADO, D49-02) e a frase do estado oculto (QA68-S1, PROPOSTA).
 */
import type { PriceRange } from '@meet-and-eat/shared';
import { joinPt, PRICE_NAME, PRICE_SYMBOL } from './profile-food-rules';

export const PRICE_RANGES: readonly PriceRange[] = [1, 2, 3, 4];
/** Mínimo de 1 faixa (PROPOSTA, R-P1): a faixa continua obrigatória para concluir o cadastro. */
export const MIN_PRICE_RANGES = 1;

export function isPriceRange(v: unknown): v is PriceRange {
  return v === 1 || v === 2 || v === 3 || v === 4;
}

/** Lista limpa: só 1–4, sem repetição, em ordem crescente (igual ao que o servidor grava). */
export function normalizeRanges(list: readonly unknown[] | null | undefined): PriceRange[] {
  return PRICE_RANGES.filter((p) => (list ?? []).some((x) => Number(x) === p));
}

/** Liga/desliga uma faixa. Pode chegar a 0 (o botão de salvar fica desativado e o aviso aparece). */
export function togglePriceRange(list: readonly PriceRange[], p: PriceRange): PriceRange[] {
  return list.includes(p) ? list.filter((x) => x !== p) : normalizeRanges([...list, p]);
}

export function priceRangesValid(list: readonly PriceRange[]): boolean {
  return list.length >= MIN_PRICE_RANGES && list.length <= PRICE_RANGES.length;
}

export function sameRanges(a: readonly PriceRange[], b: readonly PriceRange[]): boolean {
  const x = normalizeRanges(a);
  const y = normalizeRanges(b);
  return x.length === y.length && x.every((p, i) => p === y[i]);
}

/** Nome acessível de cada chip: sem cifrão (§10), ex.: "Econômico, faixa 1 de 4". */
export function priceChipA11y(p: PriceRange): string {
  const name = PRICE_NAME[p];
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}, faixa ${p} de 4`;
}

/** Texto do botão do Descobrir (D49-02): "Minha faixa: $ $$". */
export function priceButtonText(list: readonly PriceRange[]): string {
  return `Minha faixa: ${normalizeRanges(list)
    .map((p) => PRICE_SYMBOL[p])
    .join(' ')}`;
}

/** Nome acessível do botão (§10): "Sua faixa de preço: econômico e moderado. Toque para trocar". */
export function priceButtonA11y(list: readonly PriceRange[]): string {
  return `Sua faixa de preço: ${joinPt(normalizeRanges(list).map((p) => PRICE_NAME[p]))}. Toque para trocar`;
}

/** Folha da troca rápida (M14-02a, §13). Nenhum texto fala em "hoje", renda ou salário. */
export const PRICE_SHEET_TEXT = {
  title: 'Sua faixa de preço',
  /** Variante com a R-P5 (CONFIRMADA pela D49-01). */
  hint: 'Escolha uma ou mais faixas. Ela muda os restaurantes sugeridos para você e conta na compatibilidade só com quem também mostra a faixa.',
  persistence: 'A troca altera a faixa salva no seu perfil e vale até você mudar de novo.',
  visible: 'Sua faixa aparece no seu perfil. Quem vê seu perfil verá a faixa nova.',
  hidden: 'Sua faixa não aparece no seu perfil.',
  /** QA68-S1: no estado oculto, a dica precisa dizer que a faixa não conta com ninguém (R-P5). */
  hiddenScore: 'Como sua faixa não aparece no perfil, ela não conta na compatibilidade.',
  /** Falha ao ler o "O que aparece no perfil" (texto PROPOSTA, fora da §13). */
  visibilityUnknown: 'Não foi possível ver agora se a sua faixa aparece no perfil.',
  shortcut: 'Mudar o que aparece no perfil',
  save: 'Salvar',
  saved: 'Faixa de preço atualizada no seu perfil',
  minError: 'Escolha pelo menos uma faixa.',
  saveError: 'Não foi possível salvar a faixa. Tente novamente.',
} as const;

/** Cadastro e Perfil → gostos (§13). */
export const PRICE_EDIT_TEXT = {
  label: 'Faixas de preço',
  hint: 'Escolha uma ou mais.',
  minError: 'Escolha pelo menos uma faixa.',
} as const;
