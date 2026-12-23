/**
 * M11-C2 — "Mostrar no perfil" do bloco gastronômico (US-86). Leitura da própria linha de
 * `profile_food_visibility` (RLS "select own") e escrita só pela RPC `set_food_visibility` (M11-C1).
 */
import type { FoodVisibilityField } from '@meet-and-eat/shared';
import { normalizeFields } from './profile-food-rules';
import { supabase } from './supabase';

export interface FoodVisibility {
  fields: FoodVisibilityField[];
  /** Sem linha = conta anterior ao M11: tudo oculto até a pessoa escolher (D-26). */
  configured: boolean;
}

export async function loadFoodVisibility(): Promise<FoodVisibility> {
  const { data, error } = await supabase
    .from('profile_food_visibility')
    .select('visible_fields')
    .maybeSingle();
  if (error) throw error;
  const row = data as { visible_fields: string[] | null } | null;
  return { fields: normalizeFields(row?.visible_fields), configured: row !== null };
}

/** Substitui a lista inteira; `[]` oculta tudo. Vale na próxima leitura de quem vê. */
export async function saveFoodVisibility(
  fields: readonly FoodVisibilityField[],
): Promise<FoodVisibilityField[]> {
  const { data, error } = await supabase.rpc('set_food_visibility', { p_visible: [...fields] });
  if (error) throw error;
  return normalizeFields(data as string[] | null);
}
