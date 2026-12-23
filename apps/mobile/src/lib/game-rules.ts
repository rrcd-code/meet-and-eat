/**
 * Jogo de perguntas com revelação (D-21 §2.5, US-66..US-69; Marco 9-E). Regras puras, sem rede.
 * O servidor (20261223010000_m9a2_icebreaker_game.sql) decide tudo; aqui só ajudamos a pessoa a
 * não tentar o que vai ser recusado e traduzimos os códigos de erro para pt-BR neutro.
 *
 * Privacidade (GK #41 P2): resposta pendente de revisão ou ocultada pela moderação é, para os dois,
 * igual a "ainda não respondeu". O app não tem nem recebe nenhum campo que diferencie esses casos:
 * a tela de espera é sempre a mesma. O autor vê a própria resposta como "enviada".
 */
import { dayKey } from './chat-format';

/** Linha de get_icebreaker_games (a resposta do outro só vem depois da revelação). */
export interface Game {
  game_id: string;
  question_key: string;
  question: string;
  sent_by_me: boolean;
  status: 'aguardando' | 'revelada' | 'expirada';
  my_answer: string | null;
  other_answer: string | null;
  pending_for_me: boolean;
  created_at: string;
  expires_at: string;
  revealed_at: string | null;
}

export interface GameQuestion {
  key: string;
  label: string;
}

// Limites (app_config.profile_rules; PROPOSTA OQ-D21-10). O servidor revalida.
export const GAME_OPEN_PER_MATCH = 1;
export const GAME_PER_DAY_PER_MATCH = 3;
export const GAME_ANSWER_MIN = 1;
export const GAME_ANSWER_MAX = 200;

/** O que a tela mostra para um jogo, do meu ponto de vista. */
export type GameView = 'responder' | 'aguardando' | 'revelada' | 'expirada';

export function gameView(g: Pick<Game, 'status' | 'my_answer'>): GameView {
  if (g.status === 'revelada') return 'revelada';
  if (g.status === 'expirada') return 'expirada';
  return g.my_answer ? 'aguardando' : 'responder';
}

/** Perguntas esperando a minha resposta (indicador discreto; não mexe nas não lidas — US-68). */
export function pendingForMe(games: readonly Game[]): number {
  return games.filter((g) => g.pending_for_me && g.status === 'aguardando').length;
}

export function pendingLabel(n: number): string | null {
  if (n <= 0) return null;
  return n === 1 ? '1 pergunta para você' : `${n} perguntas para você`;
}

export type SendBlock = 'aberta' | 'dia' | null;

/**
 * Posso mandar outra pergunta agora? `aberta` = já tenho uma sem revelar nesta conversa;
 * `dia` = já mandei 3 hoje (America/Recife) nesta conversa. O servidor tem a palavra final.
 */
export function sendBlock(games: readonly Game[], now: Date): SendBlock {
  const mine = games.filter((g) => g.sent_by_me);
  if (mine.filter((g) => g.status === 'aguardando').length >= GAME_OPEN_PER_MATCH) return 'aberta';
  const today = dayKey(now);
  if (mine.filter((g) => dayKey(g.created_at) === today).length >= GAME_PER_DAY_PER_MATCH)
    return 'dia';
  return null;
}

export const SEND_BLOCK_TEXT: Record<Exclude<SendBlock, null>, string> = {
  aberta:
    'Sua pergunta ainda está em jogo. Quando as respostas forem reveladas, você pode mandar outra.',
  dia: `Você já mandou ${GAME_PER_DAY_PER_MATCH} perguntas hoje nesta conversa. Amanhã tem mais.`,
};

/** Perguntas do catálogo que ainda não apareceram nesta conversa. */
export function availableQuestions(
  catalog: readonly GameQuestion[],
  games: readonly Pick<Game, 'question_key'>[],
): GameQuestion[] {
  const used = new Set(games.map((g) => g.question_key));
  return catalog.filter((q) => !used.has(q.key));
}

/** Igual ao servidor (clean_user_text): espaços colapsados e aparados. */
export function cleanAnswer(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function answerError(text: string): string | null {
  const n = cleanAnswer(text).length;
  if (n < GAME_ANSWER_MIN) return 'Escreva sua resposta.';
  if (n > GAME_ANSWER_MAX) return `Use no máximo ${GAME_ANSWER_MAX} caracteres.`;
  return null;
}

// ---------------------------------------------------------------------------
// Erros → pt-BR. Neutros: nunca dizem nada sobre moderação, revisão ou o motivo de uma recusa.
// ---------------------------------------------------------------------------
export const CHAT_UNAVAILABLE = 'Esta conversa não está mais disponível.';

const GAME_ERROR_COPY: Record<string, string> = {
  game_limit:
    'Por agora não dá para mandar outra pergunta nesta conversa. Tente de novo mais tarde.',
  question_unavailable: 'Essa pergunta não está disponível nesta conversa. Escolha outra.',
  game_unavailable: 'Esta pergunta não está mais disponível.',
  game_expired: 'O prazo desta pergunta acabou.',
  game_answered: 'Você já respondeu esta pergunta.',
  answer_invalid: `A resposta precisa ter de ${GAME_ANSWER_MIN} a ${GAME_ANSWER_MAX} caracteres.`,
  answer_not_allowed: 'Não use contatos, links, @ ou nomes de redes sociais. Combine pelo chat.',
  'no active match': CHAT_UNAVAILABLE,
};

export function gameErrorCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null;
  const msg = (error as { message?: unknown }).message;
  const m = typeof msg === 'string' ? msg.trim() : '';
  return m in GAME_ERROR_COPY ? m : null;
}

export function gameErrorMessage(error: unknown, fallback: string): string {
  const code = gameErrorCode(error);
  return code ? (GAME_ERROR_COPY[code] as string) : fallback;
}

/** O jogo saiu (expirou, foi respondido em outro aparelho ou não existe mais): recarregar a lista. */
export function shouldReloadGames(error: unknown): boolean {
  const c = gameErrorCode(error);
  return (
    c === 'game_unavailable' ||
    c === 'game_expired' ||
    c === 'game_answered' ||
    c === 'question_unavailable' ||
    c === 'game_limit'
  );
}
