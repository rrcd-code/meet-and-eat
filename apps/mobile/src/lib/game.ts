/**
 * Jogo de perguntas (M9-E) e "Comentário da curtida" no topo do chat (US-65). Só RPCs do M9-A1/A2
 * (security definer) e a leitura do catálogo ativo; nenhuma tabela de jogo é lida direto (RLS fechada).
 */
import type { Game, GameQuestion } from './game-rules';
import { supabase } from './supabase';

function check<T>(res: { data: T; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data;
}

export async function loadGames(matchId: string): Promise<Game[]> {
  return (check(await supabase.rpc('get_icebreaker_games', { p_match: matchId })) ?? []) as Game[];
}

export async function loadGameCatalog(): Promise<GameQuestion[]> {
  return check(
    await supabase
      .from('catalog_icebreaker_questions')
      .select('key, label')
      .eq('active', true)
      .order('position'),
  ) as GameQuestion[];
}

/** Envia uma pergunta; `questionKey` nulo = "Surpreenda-me" (o servidor sorteia uma ainda não usada). */
export async function sendGame(matchId: string, questionKey: string | null): Promise<string> {
  return check(
    await supabase.rpc('send_icebreaker', { p_match: matchId, p_question_key: questionKey }),
  ) as string;
}

/** Responde (sem edição depois). Devolve 'revelada' ou 'aberta' (igual para qualquer espera). */
export async function answerGame(gameId: string, answer: string): Promise<string> {
  return check(
    await supabase.rpc('answer_icebreaker', { p_game: gameId, p_answer: answer }),
  ) as string;
}

/** Curtida com comentário entre os dois do match (get_match_like_comments). */
export interface MatchLikeComment {
  from_me: boolean;
  target_kind: 'foto' | 'resposta' | 'audio';
  target_ref: string;
  target_removed: boolean;
  comment: string;
  created_at: string;
}

export async function loadMatchLikeComments(matchId: string): Promise<MatchLikeComment[]> {
  return (check(await supabase.rpc('get_match_like_comments', { p_match: matchId })) ??
    []) as MatchLikeComment[];
}
