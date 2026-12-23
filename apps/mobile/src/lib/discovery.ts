import type { ProfileFood } from '@meet-and-eat/shared';
import * as Location from 'expo-location';
import type { Intent } from './onboarding-rules';
import type { ProfileDetails } from './profile-extras-rules';
import type { PublicPhoto, PublicPrompt } from './profile-extras';
import { supabase } from './supabase';

/** Alvo de "Curtir isto" (US-64). Áudio está ADIADO (D-23): só foto e resposta. */
export type LikeTargetKind = 'foto' | 'resposta';

/** Curtida com comentário recebida (US-65): o servidor põe esses cartões na frente do feed. */
export interface LikedMe {
  comment: string;
  target_kind: LikeTargetKind | 'audio';
  target_ref: string;
  /** O conteúdo meu que foi curtido não existe mais (ou foi ocultado). */
  target_removed: boolean;
  created_at: string;
}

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
  /** M9-A1: intenção sempre visível, campos marcados como visíveis, respostas e fotos com id. */
  intent?: Intent | null;
  details?: ProfileDetails | null;
  prompts?: PublicPrompt[] | null;
  photos?: PublicPhoto[] | null;
  liked_me?: LikedMe | null;
  /** M11-C1/C2: bloco gastronômico visível (mesmo do get_profile_card). Ausente/null = servidor antigo. */
  food?: ProfileFood | null;
}

export interface MatchSummary {
  match_id: string;
  other_id: string;
  display_name: string | null;
  photo_path: string | null;
  created_at: string;
  /** M10-A (get_my_matches): hora da última mensagem do match (null sem mensagens). */
  last_message_at?: string | null;
  /** M10-A: texto da última mensagem (null sem mensagens) e se fui eu que mandei. */
  last_message_body?: string | null;
  last_message_mine?: boolean;
  /** M10-A: mensagens do outro depois da minha marca de leitura (teto 99). */
  unread_count?: number;
  /** M10-A: unread_count > 0 (ponto de não lida). */
  has_unread?: boolean;
  /** M10-A: há pergunta do jogo aberta esperando a minha resposta. */
  game_pending_for_me?: boolean;
}

export interface SuggestedRestaurant {
  restaurant_id: string;
  name: string;
  neighborhood: string;
  address: string;
  reason: string;
  /** M10-A: caminho da capa no bucket PRIVADO restaurant-covers (null sem capa): baixar pela API autenticada ou link assinado curto (≤ 60 s), nunca getPublicUrl. */
  cover_path?: string | null;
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

export interface LikeTarget {
  kind: LikeTargetKind;
  ref: string;
  /** Comentário opcional (1–140 caracteres, sem contatos). */
  comment?: string | null;
}

/**
 * Curtir ou passar. Com `target`, é "Curtir isto" (foto/resposta) com comentário opcional — conta
 * como 1 curtida dentro do limite diário. Retorna o id do match quando a curtida é recíproca.
 */
export async function interact(
  targetId: string,
  type: 'like' | 'pass',
  target?: LikeTarget,
): Promise<string | null> {
  const params: Record<string, unknown> = { p_target: targetId, p_type: type };
  if (target && type === 'like') {
    params.p_like_target_kind = target.kind;
    params.p_like_target_ref = target.ref;
    const comment = target.comment?.trim();
    if (comment) params.p_comment = comment;
  }
  return check(await supabase.rpc('interact', params)) as string | null;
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
