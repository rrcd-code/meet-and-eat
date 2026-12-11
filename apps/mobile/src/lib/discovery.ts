import * as Location from 'expo-location';
import { supabase } from './supabase';

export interface Candidate {
  profile_id: string;
  display_name: string | null;
  age: number;
  bio: string | null;
  distance_km: number | null;
  score: number;
  reasons: string[];
  has_common_slot: boolean;
  photo_paths: string[];
}

export interface MatchSummary {
  match_id: string;
  other_id: string;
  display_name: string | null;
  photo_path: string | null;
  created_at: string;
}

export interface SuggestedRestaurant {
  restaurant_id: string;
  name: string;
  neighborhood: string;
  address: string;
  reason: string;
}

export type ReportCategory =
  | 'perfil_falso'
  | 'assedio'
  | 'conteudo_improprio'
  | 'parece_menor'
  | 'aconteceu_no_encontro'
  | 'golpe'
  | 'outro';

export const REPORT_LABEL: Record<ReportCategory, string> = {
  perfil_falso: 'Perfil falso',
  assedio: 'Assédio ou ofensa',
  conteudo_improprio: 'Conteúdo impróprio',
  parece_menor: 'Parece menor de idade',
  aconteceu_no_encontro: 'Algo aconteceu no encontro',
  golpe: 'Golpe ou pedido de dinheiro',
  outro: 'Outro motivo',
};

function check<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

export type LocationResult = 'ok' | 'negada';

/** Pede só a localização aproximada; o servidor arredonda para ~1 km e não guarda histórico (ADR-007). */
export async function updateApproxLocation(): Promise<LocationResult> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') return 'negada';
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low });
  check(
    await supabase.rpc('set_approx_location', {
      p_lat: pos.coords.latitude,
      p_lng: pos.coords.longitude,
    }),
  );
  return 'ok';
}

export async function loadFeed(): Promise<Candidate[]> {
  return check(await supabase.rpc('get_discovery_feed', { p_limit: 20 })) as Candidate[];
}

/** Retorna o id do match quando a curtida é recíproca. */
export async function interact(targetId: string, type: 'like' | 'pass'): Promise<string | null> {
  return check(await supabase.rpc('interact', { p_target: targetId, p_type: type })) as
    string | null;
}

export async function undoLastPass(): Promise<string> {
  return check(await supabase.rpc('undo_last_pass')) as string;
}

export async function loadMatches(): Promise<MatchSummary[]> {
  return check(await supabase.rpc('get_my_matches')) as MatchSummary[];
}

export async function loadMatchRestaurants(matchId: string): Promise<SuggestedRestaurant[]> {
  return check(
    await supabase.rpc('get_match_restaurants', { p_match: matchId }),
  ) as SuggestedRestaurant[];
}

export async function unmatch(matchId: string): Promise<void> {
  check(await supabase.rpc('unmatch', { p_match: matchId }));
}

export async function blockUser(targetId: string): Promise<void> {
  check(await supabase.rpc('block_user', { p_target: targetId }));
}

export async function reportUser(input: {
  targetId: string;
  context: 'card' | 'chat' | 'encontro';
  category: ReportCategory;
  description?: string;
}): Promise<void> {
  check(
    await supabase.rpc('report_user', {
      p_target: input.targetId,
      p_context: input.context,
      p_category: input.category,
      p_description: input.description?.trim() || null,
    }),
  );
}

export async function photoUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const { data } = await supabase.storage.from('profile-photos').createSignedUrl(path, 600);
  return data?.signedUrl ?? null;
}

export function isRateLimited(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && (error as { code?: string }).code === '53400'
  );
}
