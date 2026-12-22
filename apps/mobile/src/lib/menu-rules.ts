// Regras puras do cardápio no app (Marco 8-C, US-35/US-36). Sem rede: testáveis isoladamente.
// Contrato: public.get_restaurant_menu (supabase/migrations/20261222000000_m8a_roles_menu.sql),
// SECURITY INVOKER + RLS — itens indisponíveis, ocultos pelo admin ou de restaurante inativo
// não chegam ao app (M8A-08/M8A-11).

/** Linha de `get_restaurant_menu`: um item por linha, já ordenado por categoria e posição. */
export interface MenuRow {
  category_id: string;
  category_name: string;
  category_position: number;
  item_id: string;
  item_name: string;
  description: string;
  price_cents: number;
  tags: string[];
  photo_path: string | null;
  item_position: number;
  updated_at: string;
}

/** Linha de `catalog_menu_tags` (lista fechada; `dietary_restriction_key` liga à restrição do usuário). */
export interface MenuTag {
  key: string;
  label: string;
  dietary_restriction_key: string | null;
}

export interface MenuItem {
  id: string;
  name: string;
  description: string;
  priceCents: number;
  tags: string[];
  photoPath: string | null;
}

export interface MenuSection {
  id: string;
  title: string;
  data: MenuItem[];
}

/**
 * Agrupa por categoria mantendo a ordem do servidor (posição do restaurante). Não reordena:
 * a RPC já devolve `order by c.position, c.name, i.position, i.name`.
 */
export function groupMenu(rows: readonly MenuRow[]): MenuSection[] {
  const sections: MenuSection[] = [];
  const byId = new Map<string, MenuSection>();
  for (const r of rows) {
    let s = byId.get(r.category_id);
    if (!s) {
      s = { id: r.category_id, title: r.category_name, data: [] };
      byId.set(r.category_id, s);
      sections.push(s);
    }
    s.data.push({
      id: r.item_id,
      name: r.item_name,
      description: r.description,
      priceCents: r.price_cents,
      tags: r.tags ?? [],
      photoPath: r.photo_path,
    });
  }
  return sections;
}

/**
 * Preço em reais a partir de centavos: 1290 → "R$ 12,90"; 999999 → "R$ 9.999,99".
 * Formatação manual (não `Intl`) para sair igual no Hermes e no Jest, com espaço comum.
 */
export function formatPrice(cents: number): string {
  if (!Number.isFinite(cents)) return '';
  const negative = cents < 0;
  const abs = Math.round(Math.abs(cents));
  const reais = Math.floor(abs / 100).toString();
  const centavos = (abs % 100).toString().padStart(2, '0');
  const withDots = reais.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${negative ? '-' : ''}R$ ${withDots},${centavos}`;
}

/** Texto do preço para o leitor de tela: "12 reais e 90 centavos". */
export function spokenPrice(cents: number): string {
  const abs = Math.round(Math.abs(cents));
  const reais = Math.floor(abs / 100);
  const centavos = abs % 100;
  const r = reais === 1 ? '1 real' : `${String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} reais`;
  if (centavos === 0) return r;
  const c = centavos === 1 ? '1 centavo' : `${centavos} centavos`;
  return reais === 0 ? c : `${r} e ${c}`;
}

/** "Atualizado em dd/mm": a alteração mais recente entre os itens visíveis (fuso de Recife). */
export function lastUpdatedLabel(rows: readonly MenuRow[]): string | null {
  let max = -Infinity;
  for (const r of rows) {
    const t = Date.parse(r.updated_at);
    if (Number.isFinite(t) && t > max) max = t;
  }
  if (!Number.isFinite(max)) return null;
  // Recife é UTC-3 o ano todo (sem horário de verão desde 2019)
  const d = new Date(max - 3 * 3600_000);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `Atualizado em ${dd}/${mm}`;
}

/**
 * Filtro pessoal (US-36). Recebe SÓ as restrições de quem está vendo, e só quando o
 * consentimento `restricoes_alimentares` está ativo (ver `loadMyDietaryFilter`). Nunca recebe
 * nada da outra pessoa do match: não há "bom para os dois" (C-8, CONFIRMADO).
 *
 * Retorna as tags exigidas: para cada restrição minha que tem tag no catálogo, a tag
 * correspondente. Restrições sem tag ficam de fora e são avisadas na tela (`unmatched`).
 */
export function requiredTags(
  myRestrictions: readonly string[],
  catalog: readonly MenuTag[],
): { tags: string[]; unmatched: string[] } {
  const tagByRestriction = new Map<string, string>();
  for (const t of catalog) {
    if (t.dietary_restriction_key) tagByRestriction.set(t.dietary_restriction_key, t.key);
  }
  const tags: string[] = [];
  const unmatched: string[] = [];
  for (const r of new Set(myRestrictions)) {
    const tag = tagByRestriction.get(r);
    if (tag) tags.push(tag);
    else unmatched.push(r);
  }
  return { tags, unmatched };
}

/**
 * O item "combina com suas restrições" quando tem TODAS as tags exigidas. Sem inferência
 * (ex.: "vegano" não conta como "vegetariano"): as tags são autodeclaradas pelo restaurante
 * (R-02), então o app só repete o que o restaurante marcou.
 */
export function isCompatible(item: Pick<MenuItem, 'tags'>, required: readonly string[]): boolean {
  if (required.length === 0) return false;
  return required.every((t) => item.tags.includes(t));
}

/** Seções só com os itens compatíveis; categorias que ficam vazias somem. */
export function filterCompatible(
  sections: readonly MenuSection[],
  required: readonly string[],
): MenuSection[] {
  return sections
    .map((s) => ({ ...s, data: s.data.filter((i) => isCompatible(i, required)) }))
    .filter((s) => s.data.length > 0);
}

export function countItems(sections: readonly MenuSection[]): number {
  return sections.reduce((n, s) => n + s.data.length, 0);
}

/** Rótulos legíveis das tags do item, na ordem do catálogo; tag desconhecida é ignorada. */
export function tagLabels(tags: readonly string[], catalog: readonly MenuTag[]): string[] {
  return catalog.filter((t) => tags.includes(t.key)).map((t) => t.label);
}

/** Nome acessível da linha do item (TalkBack lê a linha como um bloco só). */
export function itemAccessibilityLabel(
  item: MenuItem,
  labels: readonly string[],
  compatible: boolean,
): string {
  const parts = [`${item.name}, ${spokenPrice(item.priceCents)}`];
  if (item.description) parts.push(item.description);
  if (labels.length > 0) parts.push(`Etiquetas: ${labels.join(', ')}`);
  if (compatible) parts.push('Combina com suas restrições');
  return parts.join('. ');
}
