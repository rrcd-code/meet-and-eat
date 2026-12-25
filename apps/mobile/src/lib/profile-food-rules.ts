/**
 * M11-C2 — regras puras do bloco gastronômico do perfil (D-26, D-28, D-29; M11-PLANO §2).
 *
 * O servidor (M11-C1, `private.profile_food_block`) já entrega só o que pode aparecer: campo oculto
 * é chave ausente, agenda e favoritos chegam só como interseção (no máximo 3), favoritos só com match
 * ativo e nada vem "em comum" na pré-visualização do próprio perfil. Aqui só formatamos.
 */
import {
  FOOD_VISIBILITY_FIELDS,
  type FoodCatalogItem,
  type FoodVisibilityField,
  type ProfileFood,
  type Slot,
} from '@meet-and-eat/shared';

export const PRICE_SYMBOL: Record<1 | 2 | 3 | 4, string> = { 1: '$', 2: '$$', 3: '$$$', 4: '$$$$' };
export const PRICE_NAME: Record<1 | 2 | 3 | 4, string> = {
  1: 'econômico',
  2: 'moderado',
  3: 'caprichado',
  4: 'especial',
};

/** "$$ · moderado" na tela; o leitor de tela recebe o nome por extenso (sem cifrões). */
export function priceText(p: 1 | 2 | 3 | 4): { text: string; a11y: string } {
  return {
    text: `${PRICE_SYMBOL[p]} · ${PRICE_NAME[p]}`,
    a11y: `Faixa de preço: ${PRICE_NAME[p]}, ${p} de 4`,
  };
}

/** "a", "a e b", "a, b e c" (lista em pt-BR para o leitor de tela). */
export function joinPt(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`;
}

/**
 * M14 §13: uma faixa = `priceText`; várias = "$ · econômico, $$ · moderado". O leitor de tela recebe os
 * nomes por extenso, nunca os cifrões (§10): "Faixas de preço: econômico e moderado".
 */
export function priceListText(
  list: readonly (1 | 2 | 3 | 4)[],
): { text: string; a11y: string } | null {
  const first = list[0];
  if (first === undefined) return null;
  if (list.length === 1) return priceText(first);
  return {
    text: list.map((p) => priceText(p).text).join(', '),
    a11y: `Faixas de preço: ${joinPt(list.map((p) => PRICE_NAME[p]))}`,
  };
}

const WEEKDAY_ABBR = ['dom.', 'seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.'] as const;
const WEEKDAY_FULL = [
  'domingo',
  'segunda',
  'terça',
  'quarta',
  'quinta',
  'sexta',
  'sábado',
] as const;
const PERIOD_TEXT: Record<Slot['period'], string> = {
  manha: 'de manhã',
  tarde: 'à tarde',
  noite: 'à noite',
};

/** "sáb. à noite" na tela e "sábado à noite" para o leitor de tela. Só período, nunca horário. */
export function slotText(s: Slot): { text: string; a11y: string } {
  return {
    text: `${WEEKDAY_ABBR[s.weekday]} ${PERIOD_TEXT[s.period]}`,
    a11y: `${WEEKDAY_FULL[s.weekday]} ${PERIOD_TEXT[s.period]}`,
  };
}

export const NO_COMMON_SLOT = 'Sem horário em comum ainda';

/** US-83: o rótulo do leitor de tela termina em ", em comum" só nos itens em comum. */
export function itemA11yLabel(item: FoodCatalogItem): string {
  return item.common ? `${item.label}, em comum` : item.label;
}

/** Em comum primeiro, mantendo a ordem do catálogo dentro de cada grupo. */
export function commonFirst(items: readonly FoodCatalogItem[]): FoodCatalogItem[] {
  return [...items.filter((i) => i.common), ...items.filter((i) => !i.common)];
}

/** Linha curta do cartão do Descobrir: até 3 cozinhas (em comum primeiro) e "+N". */
export function cardCuisineLine(
  food: ProfileFood | null | undefined,
  max = 3,
): { text: string; a11y: string } | null {
  const list = food?.cuisines;
  if (!list || list.length === 0) return null;
  const sorted = commonFirst(list);
  const shown = sorted.slice(0, max);
  const extra = sorted.length - shown.length;
  return {
    text: `${shown.map((c) => c.label).join(' · ')}${extra > 0 ? ` +${extra}` : ''}`,
    a11y: `Cozinhas favoritas: ${sorted.map(itemA11yLabel).join('; ')}`,
  };
}

/** Há alguma coisa do bloco para mostrar? (bloco vazio = tudo oculto ou nada preenchido) */
export function hasFoodContent(food: ProfileFood | null | undefined, preview = false): boolean {
  if (!food) return false;
  return (
    (food.cuisines?.length ?? 0) > 0 ||
    (food.outing_styles?.length ?? 0) > 0 ||
    (food.price_ranges?.length ?? 0) > 0 ||
    (!preview && food.common_slots !== undefined) ||
    (food.common_favorites?.length ?? 0) > 0
  );
}

/**
 * Textos de "Mostrar no perfil" por campo (tela "O que aparece no perfil"). As frases sobre a
 * identidade gastronômica nas dicas de cozinhas e estilo são do M13 §5.1 (PROPOSTA, não mostradas ao dono).
 */
export const FOOD_FIELD_INFO: Record<FoodVisibilityField, { title: string; hint: string }> = {
  cuisines: {
    title: 'Cozinhas favoritas',
    hint: 'A lista que você escolheu. As que vocês têm em comum aparecem destacadas. Também forma sua identidade gastronômica.',
  },
  outing_styles: {
    title: 'Estilo de saída',
    hint: 'Como você gosta de sair, com os estilos em comum destacados. Também forma sua identidade gastronômica.',
  },
  price_range: {
    title: 'Faixa de preço',
    // L-M14-5 (PROPOSTA): nenhum texto do app fala em renda ou salário
    hint: 'Começa desligada: ligue só se quiser. Ela só conta na compatibilidade com quem também mostra a faixa.',
  },
  common_slots: {
    title: 'Horários em comum',
    hint: 'Só os dias e períodos que vocês dois têm livres (até 3). Sua agenda inteira nunca aparece.',
  },
  common_favorites: {
    title: 'Restaurantes favoritos em comum',
    hint: 'Só depois do match e só os que vocês dois marcaram (até 3).',
  },
};

/** Liga/desliga um campo e devolve a lista na ordem fixa (a mesma que o servidor grava). */
export function toggleField(
  list: readonly FoodVisibilityField[],
  field: FoodVisibilityField,
  on: boolean,
): FoodVisibilityField[] {
  const set = new Set(list);
  if (on) set.add(field);
  else set.delete(field);
  return FOOD_VISIBILITY_FIELDS.filter((f) => set.has(f));
}

/** Filtra o que veio do banco para as chaves conhecidas (defesa contra valor inesperado). */
export function normalizeFields(raw: readonly string[] | null | undefined): FoodVisibilityField[] {
  const known = new Set<string>(raw ?? []);
  return FOOD_VISIBILITY_FIELDS.filter((f) => known.has(f));
}

/**
 * Nota no fim da tela "O que aparece no perfil" (M13 §5.1, PROPOSTA, não mostrada ao dono).
 */
export const FOOD_IDENTITY_VISIBILITY_NOTE =
  'Sua identidade gastronômica (por exemplo, "Paladar boêmio") é calculada só com as cozinhas e o estilo de saída que estiverem visíveis aqui. Com os dois ocultos, ela não aparece.';

/**
 * Aviso do cadastro (D-28, D-29): o que aparece no perfil e que dá para ocultar depois.
 * Texto exato CONFIRMADO pelo dono na D38-02 (M13 §5.1, M13-20).
 */
export const SIGNUP_VISIBILITY_NOTICE =
  'Suas cozinhas e seu estilo de saída aparecem no seu perfil e formam sua identidade gastronômica, um rótulo como "Paladar boêmio" que aparece no seu perfil e no Descobrir. Para quem vê, também aparecem os horários que vocês dois têm livres e, só depois do match, os restaurantes favoritos em comum. A faixa de preço fica oculta. Você pode ocultar cada item quando quiser em Perfil > O que aparece no perfil.';

/** Mesmo aviso, na etapa da disponibilidade. */
export const SIGNUP_SLOTS_NOTICE =
  'Quem vê seu perfil enxerga só os dias e períodos que vocês dois têm livres (até 3), nunca sua agenda inteira. Dá para ocultar depois em Perfil > O que aparece no perfil.';

/** Mesmo aviso, na etapa dos favoritos. */
export const SIGNUP_FAVORITES_NOTICE =
  'Depois de um match, a outra pessoa vê só os restaurantes favoritos que vocês dois marcaram (até 3). Dá para ocultar depois em Perfil > O que aparece no perfil.';

/**
 * Conta criada antes do M11-C1 (sem linha de visibilidade, D-26) ou leitura com falha: nada
 * aparece até a pessoa escolher, então o aviso não pode dizer o contrário (QA #55).
 */
export const SIGNUP_HIDDEN_NOTICE =
  'Por enquanto, seus gostos, horários e favoritos não aparecem no seu perfil. Depois do cadastro, você escolhe o que mostrar em Perfil > O que aparece no perfil.';
