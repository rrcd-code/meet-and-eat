/**
 * M13 — identidade gastronômica gerada (docs/PRODUCT/M13-IDENTIDADE.md §3).
 *
 * Função pura, por regras fixas (sem ML, O2). Calculada **só** a partir do bloco `food` que quem vê
 * já recebe da API (`private.profile_food_block`): cozinhas e estilos visíveis. Favoritos, preço,
 * restrições, gênero, intenção e agenda nunca entram (D-33, D37-02, D37-04, OQ-06/06b); o tipo da
 * entrada impede passá-los. As flags `common` são ignoradas: o rótulo é o mesmo para qualquer
 * visualizador (M13-09). Devolve **só chaves**; os textos ficam no app (§3.9.1).
 *
 * Qualquer mudança de regra, família, ordem de desempate, lista de `S_k`, texto ou modelo de
 * explicação exige PR com `FOOD_IDENTITY_RULES_VERSION` + 1 e o documento atualizado.
 */
import type { ProfileFood } from './types';

export const FOOD_IDENTITY_RULES_VERSION = 1 as const;

/** Arquétipos da versão 1, na ordem de avaliação (§3.3). */
export const FOOD_IDENTITY_ARCHETYPES = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'] as const;
export type ArchetypeKey = (typeof FOOD_IDENTITY_ARCHETYPES)[number];

/** Os 7 estilos de saída da versão 1 (`S_k`, §3.2). Estilo fora desta lista não conta para nada. */
export const FOOD_IDENTITY_STYLES = [
  'jantar_romantico',
  'boteco',
  'brunch',
  'almoco',
  'cafe',
  'happy_hour',
  'experiencia_gastronomica',
] as const;
export type OutingStyleKey = (typeof FOOD_IDENTITY_STYLES)[number];

/** Chave que gera o sufixo regional (§3.4). Não é `CuisineKey`. */
export const FOOD_IDENTITY_REGIONAL_KEY = 'nordestina' as const;

/**
 * Famílias da tendência, na ordem de desempate (§3.5), com as chaves de cada uma na ordem da
 * tabela. A ordem do array é o desempate fixo.
 */
export const FOOD_IDENTITY_FAMILIES = [
  { key: 'asiatica', cuisines: ['japonesa', 'chinesa'] },
  { key: 'latina', cuisines: ['mexicana', 'peruana'] },
  { key: 'mediterranea', cuisines: ['italiana', 'pizza', 'portuguesa', 'arabe'] },
  { key: 'mar', cuisines: ['frutos_do_mar'] },
  { key: 'verde', cuisines: ['vegetariana', 'vegana'] },
  { key: 'brasa_petisco', cuisines: ['churrasco', 'hamburguer', 'petiscos'] },
  { key: 'doce', cuisines: ['cafe_doces'] },
] as const;
export type FamilyKey = (typeof FOOD_IDENTITY_FAMILIES)[number]['key'];
/** União fechada das 15 cozinhas com família (GK62-8). `nordestina` fica de fora. */
export type CuisineKey = (typeof FOOD_IDENTITY_FAMILIES)[number]['cuisines'][number];

export const FOOD_IDENTITY_CUISINES: readonly CuisineKey[] = FOOD_IDENTITY_FAMILIES.flatMap(
  (f) => f.cuisines,
);

export type FoodIdentityBasis = 'both' | 'cuisines' | 'styles';
export const FOOD_IDENTITY_BASES = [
  'both',
  'cuisines',
  'styles',
] as const satisfies readonly FoodIdentityBasis[];

export type FoodIdentityTendency =
  | { kind: 'family'; key: FamilyKey; tie: boolean }
  | { kind: 'cuisine'; key: CuisineKey; tie: boolean };

export interface FoodIdentity {
  version: typeof FOOD_IDENTITY_RULES_VERSION;
  archetype: ArchetypeKey;
  /** Sufixo " nordestino". */
  regional: boolean;
  tendency: FoodIdentityTendency | null;
  basis: FoodIdentityBasis;
}

export type FoodIdentityInput = Pick<ProfileFood, 'cuisines' | 'outing_styles'>;

const STYLE_SET: ReadonlySet<string> = new Set(FOOD_IDENTITY_STYLES);
const FAMILY_OF: ReadonlyMap<string, FamilyKey> = new Map(
  FOOD_IDENTITY_FAMILIES.flatMap((f) => f.cuisines.map((c) => [c, f.key] as const)),
);

/** Chaves como conjunto: ausente, `null` e `[]` dão vazio; duplicatas contam uma vez; comparação exata. */
function keySet(list: readonly { key: string }[] | null | undefined): Set<string> {
  const out = new Set<string>();
  if (!Array.isArray(list)) return out;
  for (const item of list) {
    if (item && typeof item.key === 'string') out.add(item.key);
  }
  return out;
}

function archetypeOf(b: number, sk: ReadonlySet<string>): ArchetypeKey {
  if (b >= 7) return 'A1';
  if (sk.size > 0) {
    const boemio = sk.has('boteco') || sk.has('happy_hour');
    if (boemio && !sk.has('jantar_romantico') && !sk.has('experiencia_gastronomica')) return 'A2';
    if (sk.has('experiencia_gastronomica')) return 'A3';
    if (sk.has('jantar_romantico')) return 'A4';
    // o que sobra com S_k não vazio é subconjunto de {brunch, cafe, almoco}
    return 'A5';
  }
  // S_k vazio: quem chama garante C não vazio
  return b <= 4 ? 'A6' : 'A7';
}

function tendencyOf(c: ReadonlySet<string>): FoodIdentityTendency | null {
  // C' = C \ {nordestina}; só chaves com família contam
  const counts = new Map<FamilyKey, string[]>();
  for (const key of c) {
    const family = FAMILY_OF.get(key);
    if (!family) continue;
    const list = counts.get(family) ?? [];
    list.push(key);
    counts.set(family, list);
  }
  let max = 0;
  for (const list of counts.values()) max = Math.max(max, list.length);
  if (max === 0) return null; // C' vazio ou só cozinhas sem família
  const winners = FOOD_IDENTITY_FAMILIES.filter((f) => (counts.get(f.key)?.length ?? 0) === max);
  const [winner] = winners;
  if (!winner) return null; // inalcançável com max > 0
  const tie = winners.length > 1;
  if (max >= 2) return { kind: 'family', key: winner.key, tie };
  // uma só chave na família vencedora: texto da chave
  const only = winner.cuisines.find((k) => c.has(k));
  return only ? { kind: 'cuisine', key: only, tie } : null;
}

/**
 * Identidade gastronômica (§3.2–3.5, §3.9). Total: para qualquer entrada devolve um resultado ou
 * `null` (sem rótulo: `C` vazio e `S_k` vazio, ou `food` nulo).
 */
export function foodIdentity(food: FoodIdentityInput | null | undefined): FoodIdentity | null {
  if (!food) return null;
  const c = keySet(food.cuisines);
  const sk = new Set([...keySet(food.outing_styles)].filter((s) => STYLE_SET.has(s)));
  if (c.size === 0 && sk.size === 0) return null;
  const basis: FoodIdentityBasis =
    c.size > 0 && sk.size > 0 ? 'both' : c.size > 0 ? 'cuisines' : 'styles';
  return {
    version: FOOD_IDENTITY_RULES_VERSION,
    archetype: archetypeOf(c.size, sk),
    regional: c.has(FOOD_IDENTITY_REGIONAL_KEY),
    tendency: tendencyOf(c),
    basis,
  };
}

export type CuisinesFieldState = 'hidden' | 'empty' | 'ok';
export type StylesFieldState = 'hidden' | 'empty' | 'unmapped' | 'ok';

/**
 * Estado de cada campo de origem (§3.7.1), **só para o perfil próprio**, sobre o card do dono.
 * Aqui (e só aqui) ausente ≠ vazio: `hidden` = chave ausente; `empty` = `null`/`[]` (itens saíram do
 * catálogo ativo); `unmapped` = só estilos fora de `S_k`; `ok` = ao menos um item que conta.
 */
export function foodIdentityFieldStates(food: FoodIdentityInput | null | undefined): {
  cuisines: CuisinesFieldState;
  outing_styles: StylesFieldState;
} {
  const cuisines: CuisinesFieldState =
    !food || food.cuisines === undefined
      ? 'hidden'
      : keySet(food.cuisines).size === 0
        ? 'empty'
        : 'ok';
  let outing_styles: StylesFieldState;
  if (!food || food.outing_styles === undefined) outing_styles = 'hidden';
  else {
    const s = keySet(food.outing_styles);
    if (s.size === 0) outing_styles = 'empty';
    else outing_styles = [...s].some((k) => STYLE_SET.has(k)) ? 'ok' : 'unmapped';
  }
  return { cuisines, outing_styles };
}
