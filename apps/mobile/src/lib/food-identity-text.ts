/**
 * M13 — textos da identidade gastronômica (docs/PRODUCT/M13-IDENTIDADE.md §3.3–3.8, §3.9.1).
 *
 * O shared (`foodIdentity`) devolve só chaves; aqui ficam os textos, em `Record`s exaustivos: o `tsc`
 * falha se faltar algum. Textos do rótulo (arquétipos, sufixo e tendências): CONFIRMADOS (D38-01).
 * Modelos da explicação e avisos do perfil próprio: PROPOSTA, PENDENTES DE APROVAÇÃO do dono.
 * Qualquer mudança aqui exige `FOOD_IDENTITY_RULES_VERSION` + 1 (§3.9.1).
 */
import type {
  ArchetypeKey,
  CuisineKey,
  CuisinesFieldState,
  FamilyKey,
  FoodIdentity,
  FoodIdentityBasis,
  FoodIdentityTendency,
  StylesFieldState,
} from '@meet-and-eat/shared';

/** §3.3 — CONFIRMADO (D38-01). O adjetivo concorda com "paladar", nunca com a pessoa (OQ-06). */
export const ARCHETYPE_TEXT: Record<ArchetypeKey, string> = {
  A1: 'Paladar explorador',
  A2: 'Paladar boêmio',
  A3: 'Paladar apreciador',
  A4: 'Paladar romântico',
  A5: 'Paladar diurno',
  A6: 'Paladar certeiro',
  A7: 'Paladar versátil',
};

/** §3.4 — CONFIRMADO (D38-01). */
export const REGIONAL_SUFFIX = ' nordestino';

/** §3.5, texto da família (≥ 2 chaves) — CONFIRMADO (D38-01). */
export const FAMILY_TEXT: Record<FamilyKey, string> = {
  asiatica: 'asiática',
  latina: 'latina',
  mediterranea: 'mediterrânea',
  mar: 'do mar',
  verde: 'verde',
  brasa_petisco: 'de brasa e petisco',
  doce: 'doce',
};

/**
 * §3.5, texto da chave (1 chave na família vencedora). CONFIRMADO por extensão na D38-01, com
 * ressalva (GK62-11, GK63-2, QA63-6); a lista é a mesma da D-38, da D38-01 e do M13 §3.5.
 * Mostrados ao dono: "japonesa", "italiana", "do mar", "vegana", "de churrascaria" e "doce".
 * Não mostrados: "chinesa", "mexicana", "peruana", "portuguesa", "árabe", "de pizzaria",
 * "vegetariana", "de hamburgueria" e "de petisco"; reconfirmar na demonstração no aparelho.
 */
export const CUISINE_TEXT: Record<CuisineKey, string> = {
  japonesa: 'japonesa',
  chinesa: 'chinesa',
  mexicana: 'mexicana',
  peruana: 'peruana',
  italiana: 'italiana',
  pizza: 'de pizzaria',
  portuguesa: 'portuguesa',
  arabe: 'árabe',
  frutos_do_mar: 'do mar',
  vegetariana: 'vegetariana',
  vegana: 'vegana',
  churrasco: 'de churrascaria',
  hamburguer: 'de hamburgueria',
  petiscos: 'de petisco',
  cafe_doces: 'doce',
};

export const A11Y_PREFIX = 'Identidade gastronômica: ';

export function tendencyText(t: FoodIdentityTendency): string {
  return t.kind === 'family' ? FAMILY_TEXT[t.key] : CUISINE_TEXT[t.key];
}

/**
 * §3.6 — `visual`: "Paladar boêmio nordestino · tendência japonesa" (espaço, U+00B7, espaço).
 * `a11y`: "Identidade gastronômica: Paladar boêmio nordestino, tendência japonesa" (sem "·", M13-A1).
 * `null` → `null`: nada é desenhado, nem texto de lugar (M13-07).
 */
export function formatFoodIdentity(
  result: FoodIdentity | null,
  mode: 'visual' | 'a11y',
): string | null {
  if (!result) return null;
  const head = `${ARCHETYPE_TEXT[result.archetype]}${result.regional ? REGIONAL_SUFFIX : ''}`;
  const sep = mode === 'visual' ? ' \u00B7 tendência ' : ', tendência ';
  const tail = result.tendency ? `${sep}${tendencyText(result.tendency)}` : '';
  return mode === 'visual' ? `${head}${tail}` : `${A11Y_PREFIX}${head}${tail}`;
}

// ---------------------------------------------------------------------------------------------
// §3.8 — explicação "Por que este rótulo?" (PROPOSTA, PENDENTE DE APROVAÇÃO do dono)
// ---------------------------------------------------------------------------------------------

export type FoodIdentityViewer = 'self' | 'other';

/** `{quem}`: verbo único "mostra" (nunca "curte" ou "é"). */
export const WHO_TEXT: Record<FoodIdentityViewer, string> = {
  self: 'você mostra',
  other: 'esta pessoa mostra',
};

export const EXPLANATION_ARCHETYPE: Record<ArchetypeKey, string> = {
  A1: 'Paladar explorador: {quem} 7 cozinhas ou mais.',
  A2: 'Paladar boêmio: {quem} boteco descontraído ou happy hour entre os estilos de saída.',
  A3: 'Paladar apreciador: {quem} experiência gastronômica entre os estilos de saída.',
  A4: 'Paladar romântico: {quem} jantar romântico entre os estilos de saída.',
  A5: 'Paladar diurno: entre os estilos de saída que contam para o rótulo, {quem} só brunch, café ou almoço.',
  A6: 'Paladar certeiro: {quem} até 4 cozinhas.',
  A7: 'Paladar versátil: {quem} 5 ou 6 cozinhas.',
};

export const EXPLANATION_REGIONAL = 'Nordestino: {quem} a cozinha nordestina.';

/** Chave: `${kind}-${tie ? 'tie' : 'notie'}`. `{texto}` = texto da família ou da chave. */
export const EXPLANATION_TENDENCY: Record<
  `${FoodIdentityTendency['kind']}-${'tie' | 'notie'}`,
  string
> = {
  'family-notie':
    'Tendência {texto}: é o grupo com mais cozinhas na lista, sem contar a nordestina.',
  'family-tie':
    'Tendência {texto}: empatou com outro grupo em número de cozinhas, sem contar a nordestina, e veio primeiro numa ordem fixa.',
  'cuisine-notie':
    'Tendência {texto}: é a única cozinha da lista, sem contar a nordestina, que entra num grupo.',
  'cuisine-tie':
    'Tendência {texto}: nenhum grupo tem mais de uma cozinha na lista, sem contar a nordestina; esta veio primeiro numa ordem fixa.',
};

export const EXPLANATION_BASIS: Record<FoodIdentityBasis, string> = {
  both: 'Calculado a partir das cozinhas e do estilo de saída que {quem} no perfil.',
  cuisines: 'Calculado a partir das cozinhas que {quem} no perfil.',
  styles: 'Calculado a partir do estilo de saída que {quem} no perfil.',
};

const fill = (tpl: string, who: FoodIdentityViewer, texto = '') =>
  tpl.replace('{quem}', WHO_TEXT[who]).replace('{texto}', texto);

/** Uma linha por parte presente, na ordem arquétipo → sufixo → tendência → fonte (§3.8). */
export function explainFoodIdentity(result: FoodIdentity, who: FoodIdentityViewer): string[] {
  const lines = [fill(EXPLANATION_ARCHETYPE[result.archetype], who)];
  if (result.regional) lines.push(fill(EXPLANATION_REGIONAL, who));
  if (result.tendency) {
    const t = result.tendency;
    lines.push(
      fill(EXPLANATION_TENDENCY[`${t.kind}-${t.tie ? 'tie' : 'notie'}`], who, tendencyText(t)),
    );
  }
  lines.push(fill(EXPLANATION_BASIS[result.basis], who));
  return lines;
}

export const WHY_BUTTON_LABEL = 'Por que este rótulo?';

// ---------------------------------------------------------------------------------------------
// §3.7.1 — avisos do perfil próprio (PROPOSTA, PENDENTE DE APROVAÇÃO do dono)
// ---------------------------------------------------------------------------------------------

export type OwnIdentityTextId =
  | 'H-parcial'
  | 'H-nulo'
  | 'F-c-oculto'
  | 'F-c-vazio'
  | 'F-s-oculto'
  | 'F-s-vazio'
  | 'F-s-nao-mapeado'
  | 'E-falha';

export const OWN_IDENTITY_TEXT: Record<OwnIdentityTextId, string> = {
  'H-parcial': 'É assim que os outros veem.',
  'H-nulo': 'Sua identidade gastronômica não aparece para ninguém agora.',
  'F-c-oculto': 'Suas cozinhas estão ocultas em Perfil > O que aparece no perfil.',
  'F-c-vazio':
    'As cozinhas que você escolheu saíram da lista do app. Escolha de novo para elas contarem.',
  'F-s-oculto': 'Seu estilo de saída está oculto em Perfil > O que aparece no perfil.',
  'F-s-vazio':
    'Os estilos de saída que você escolheu saíram da lista do app. Escolha de novo para eles contarem.',
  'F-s-nao-mapeado':
    'Os estilos de saída que você escolheu ainda não fazem parte da identidade gastronômica.',
  'E-falha': 'Não deu para carregar sua identidade gastronômica.',
};

export const RETRY_LABEL = 'Tentar de novo';

const CUISINE_NOTICE: Record<Exclude<CuisinesFieldState, 'ok'>, OwnIdentityTextId> = {
  hidden: 'F-c-oculto',
  empty: 'F-c-vazio',
};
const STYLE_NOTICE: Record<Exclude<StylesFieldState, 'ok'>, OwnIdentityTextId> = {
  hidden: 'F-s-oculto',
  empty: 'F-s-vazio',
  unmapped: 'F-s-nao-mapeado',
};

/**
 * Aviso do perfil próprio (tabela de estados da §3.7.1): cabeçalho + uma frase por campo que não
 * está ok, na ordem cozinhas → estilos. Sem campo fora de ok = sem aviso.
 */
export function ownIdentityNotice(
  hasLabel: boolean,
  states: { cuisines: CuisinesFieldState; outing_styles: StylesFieldState },
): OwnIdentityTextId[] {
  const fields: OwnIdentityTextId[] = [];
  if (states.cuisines !== 'ok') fields.push(CUISINE_NOTICE[states.cuisines]);
  if (states.outing_styles !== 'ok') fields.push(STYLE_NOTICE[states.outing_styles]);
  if (fields.length === 0) return [];
  return [hasLabel ? 'H-parcial' : 'H-nulo', ...fields];
}
