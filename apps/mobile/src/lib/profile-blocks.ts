/**
 * Blocos do perfil detalhado (UX-2) derivados SÓ do que `get_discovery_feed` já expõe a quem vê.
 *
 * O feed devolve: nome, idade, bio, faixa de distância, score, até 3 motivos (texto montado no
 * servidor por `private.compute_score`), `has_common_slot` e as fotos. Gostos completos, estilo,
 * faixa de preço, favoritos e agenda da outra pessoa NÃO são expostos (RLS "select own"), então
 * aqui só aparece o que é EM COMUM e já está nos motivos. O resto é follow-up (exige RPC nova).
 */

/** Emoji decorativo por culinária do catálogo (rótulos de `catalog_cuisines`). */
export const CUISINE_EMOJI: Record<string, string> = {
  Nordestina: '🥘',
  'Frutos do mar': '🦐',
  Japonesa: '🍣',
  Italiana: '🍝',
  Pizza: '🍕',
  Hambúrguer: '🍔',
  Churrasco: '🥩',
  Árabe: '🧆',
  Mexicana: '🌮',
  Vegetariana: '🥗',
  Vegana: '🥦',
  Chinesa: '🥡',
  Portuguesa: '🐟',
  Peruana: '🍋',
  'Café e doces': '🍰',
  Petiscos: '🍢',
};

const CUISINES_PREFIX = 'Vocês dois curtem ';
const STYLE_PREFIX = 'Mesmo estilo de saída: ';
const SLOT_PREFIX = 'Ambos livres ';

export interface ProfileBlocks {
  /** Culinárias em comum (até 2, como o servidor limita). */
  commonCuisines: { label: string; emoji: string }[];
  /** Estilo de saída em comum, em minúsculas como vem do servidor. */
  commonStyle: string | null;
  /** Têm restaurante favorito em comum (o servidor não diz qual). */
  commonFavorite: boolean;
  samePrice: boolean;
  /** Primeiro horário em comum ("sexta à noite"), quando o motivo veio no top 3. */
  commonSlot: string | null;
  hasCommonSlot: boolean;
}

export function deriveProfileBlocks(reasons: string[], hasCommonSlot: boolean): ProfileBlocks {
  let commonCuisines: ProfileBlocks['commonCuisines'] = [];
  let commonStyle: string | null = null;
  let commonSlot: string | null = null;
  for (const r of reasons) {
    if (r.startsWith(CUISINES_PREFIX)) {
      commonCuisines = r
        .slice(CUISINES_PREFIX.length)
        .split(' e ')
        .map((label) => label.trim())
        .filter(Boolean)
        .map((label) => ({ label, emoji: CUISINE_EMOJI[label] ?? '🍽️' }));
    } else if (r.startsWith(STYLE_PREFIX)) {
      commonStyle = r.slice(STYLE_PREFIX.length).trim() || null;
    } else if (r.startsWith(SLOT_PREFIX)) {
      commonSlot = r.slice(SLOT_PREFIX.length).trim() || null;
    }
  }
  return {
    commonCuisines,
    commonStyle,
    commonFavorite: reasons.includes('Vocês têm restaurante favorito em comum'),
    samePrice: reasons.includes('Mesma faixa de preço'),
    commonSlot,
    hasCommonSlot,
  };
}

/** Ícone Ionicons para cada motivo (chips no cartão e no bloco "Por que combinam"). */
export function reasonIcon(
  reason: string,
):
  | 'restaurant-outline'
  | 'sparkles-outline'
  | 'heart-outline'
  | 'calendar-outline'
  | 'wallet-outline'
  | 'location-outline'
  | 'storefront-outline'
  | 'checkmark-circle-outline' {
  if (reason.startsWith(CUISINES_PREFIX)) return 'restaurant-outline';
  if (reason.startsWith('Vocês têm restaurante')) return 'storefront-outline';
  if (reason.startsWith(STYLE_PREFIX)) return 'sparkles-outline';
  if (reason.startsWith('Buscam')) return 'heart-outline';
  if (reason.startsWith(SLOT_PREFIX)) return 'calendar-outline';
  if (reason.startsWith('Mesma faixa')) return 'wallet-outline';
  if (reason.startsWith('Vocês estão perto')) return 'location-outline';
  return 'checkmark-circle-outline';
}
