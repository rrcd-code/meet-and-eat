// Cardápio no app (Marco 8-C, US-35/US-36). Leitura só pelo contrato do M8-A:
// `get_restaurant_menu` (SECURITY INVOKER + RLS: só itens disponíveis, não ocultos, de
// restaurante ativo, para conta ativa) e `catalog_menu_tags`. Fotos no bucket público
// `menu-photos` (PROPOSTA OQ-D18-04, M8A-06).
import type { MenuRow, MenuTag } from './menu-rules';
import { loadSavedDietary } from './onboarding';
import { supabase } from './supabase';

function check<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

export async function loadRestaurantMenu(restaurantId: string): Promise<MenuRow[]> {
  return (check(await supabase.rpc('get_restaurant_menu', { p_restaurant_id: restaurantId })) ??
    []) as MenuRow[];
}

export async function loadMenuTags(): Promise<MenuTag[]> {
  return (check(
    await supabase
      .from('catalog_menu_tags')
      .select('key, label, dietary_restriction_key')
      .eq('active', true)
      .order('position'),
  ) ?? []) as MenuTag[];
}

/**
 * Restrições de QUEM ESTÁ VENDO para o filtro "Compatível comigo" (US-36).
 * Lê só a própria linha de `dietary_private` (RLS do titular) e devolve vazio sem o
 * consentimento `restricoes_alimentares` ativo. Nunca recebe id do match nem da outra pessoa:
 * não existe caminho para restrições alheias (C-8, sem "bom para os dois").
 */
export async function loadMyDietaryFilter(): Promise<string[]> {
  const saved = await loadSavedDietary();
  return saved.authorized ? saved.restrictions : [];
}

/** URL pública da foto do item (bucket de leitura pública; sem URL assinada). */
export function menuPhotoUrl(path: string | null): string | null {
  if (!path) return null;
  return supabase.storage.from('menu-photos').getPublicUrl(path).data.publicUrl;
}
