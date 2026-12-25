/**
 * M14-A1 — leitura da própria faixa e troca rápida do Descobrir (R-P2, R-P7: é o mesmo dado do Perfil).
 * A faixa é lida da própria linha de `food_profiles` (RLS "select own") e a visibilidade da própria linha
 * de `profile_food_visibility`; a troca rápida grava só pela RPC `set_my_price_ranges` (M14-B, só conta
 * `active`). O cadastro e Perfil → gostos continuam gravando pelo `saveFood` (mesma coluna `price_ranges`).
 */
import type { PriceRange } from '@meet-and-eat/shared';
import { normalizeRanges } from './price-range-rules';
import { loadFoodVisibility } from './profile-food';
import { supabase } from './supabase';

export interface MyPriceState {
  ranges: PriceRange[];
  /** `price_range` em `visible_fields` (D-26: conta sem linha = oculto); `null` = a leitura falhou. */
  visible: boolean | null;
}

export async function loadMyPriceRanges(): Promise<PriceRange[]> {
  const { data, error } = await supabase.from('food_profiles').select('price_ranges').maybeSingle();
  if (error) throw error;
  return normalizeRanges((data as { price_ranges: number[] | null } | null)?.price_ranges);
}

/** Faixas e visibilidade; a visibilidade é `null` se só a leitura dela falhar. */
export async function loadMyPriceState(): Promise<MyPriceState> {
  const [ranges, vis] = await Promise.all([
    loadMyPriceRanges(),
    loadFoodVisibility().catch(() => null),
  ]);
  return { ranges, visible: vis ? vis.fields.includes('price_range') : null };
}

/** Troca rápida (uma chamada): devolve a lista como o servidor gravou (ordenada). */
export async function setMyPriceRanges(ranges: readonly PriceRange[]): Promise<PriceRange[]> {
  const { data, error } = await supabase.rpc('set_my_price_ranges', { p_ranges: [...ranges] });
  if (error) throw error;
  return normalizeRanges(data as number[] | null);
}
