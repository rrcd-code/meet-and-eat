// Formatação pura da lista de matches e do chat (UX-4). Sem rede: tudo recebe `now` para ser testável.
// Fuso: America/Recife com deslocamento fixo (mesma regra de plans-rules.ts).
import type { Message } from './chat';
import type { MatchSummary } from './discovery';
import type { Game } from './game-rules';
import { RECIFE_OFFSET_MS } from './plans-rules';

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'] as const;
const WEEKDAYS_LONG = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
] as const;
const pad = (n: number) => String(n).padStart(2, '0');

function local(iso: string | Date): Date {
  const t = typeof iso === 'string' ? new Date(iso).getTime() : iso.getTime();
  return new Date(t + RECIFE_OFFSET_MS);
}

/** Dia no fuso de Recife como `YYYY-MM-DD` (chave do separador de dia). */
export function dayKey(iso: string | Date): string {
  const d = local(iso);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Diferença em dias de calendário (Recife) entre `iso` e `now` (0 = hoje, 1 = ontem). */
function daysAgo(iso: string, now: Date): number {
  const a = Date.parse(`${dayKey(iso)}T00:00:00Z`);
  const b = Date.parse(`${dayKey(now)}T00:00:00Z`);
  return Math.round((b - a) / DAY_MS);
}

/** "14:05" no horário de Recife. */
export function clockTime(iso: string): string {
  const d = local(iso);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** Hora curta da lista de conversas: "14:05" (hoje), "ontem", "seg" (até 6 dias) ou "12/12". */
export function listTime(iso: string, now: Date): string {
  const ago = daysAgo(iso, now);
  if (ago <= 0) return clockTime(iso);
  if (ago === 1) return 'ontem';
  const d = local(iso);
  if (ago < 7) return WEEKDAYS[d.getUTCDay()] ?? '';
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}`;
}

/** Texto do separador de dia no chat: "Hoje", "Ontem", "Segunda-feira" ou "12/12/2026". */
export function dayLabel(iso: string, now: Date): string {
  const ago = daysAgo(iso, now);
  if (ago <= 0) return 'Hoje';
  if (ago === 1) return 'Ontem';
  const d = local(iso);
  if (ago < 7) return WEEKDAYS_LONG[d.getUTCDay()] ?? '';
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}

export type ChatItem =
  | { kind: 'day'; key: string; label: string }
  | {
      kind: 'message';
      key: string;
      message: Message;
      mine: boolean;
      /** Última da sequência do mesmo remetente no mesmo dia: mostra a hora e o "rabinho". */
      lastOfGroup: boolean;
    }
  | {
      /** Jogo de perguntas como card da conversa (M11-J, D-27/D-28). */
      kind: 'game';
      key: string;
      game: Game;
    };

type Entry = { at: number; kind: 0 | 1; id: string; message?: Message; game?: Game };

/** Chave do card do jogo na lista (estável: o card é atualizado no lugar, D-28). */
export const gameItemKey = (gameId: string) => `game-${gameId}`;

/**
 * Linha do tempo do chat (M11-J, US-89): mensagens e jogos juntos, em ordem cronológica pelo
 * `created_at`, com separadores de dia. Desempate: mensagem antes de jogo e, no mesmo tipo, pelo id.
 * O card do jogo fica SEMPRE na posição do `created_at` (D-28): nem a resposta, nem a revisão, nem a
 * revelação o movem — a posição não pode contar nada sobre o estado da resposta do outro (§8.3-2).
 * Um card no meio quebra a sequência de mensagens (mostra a hora da mensagem anterior).
 */
export function chatItems(
  messages: readonly Message[],
  me: string | undefined,
  now: Date,
  games: readonly Game[] = [],
) {
  const entries: Entry[] = [
    ...messages.map((m) => ({
      at: Date.parse(m.created_at),
      kind: 0 as const,
      id: String(m.id).padStart(20, '0'),
      message: m,
    })),
    ...dedupeGames(games).map((g) => ({
      at: Date.parse(g.created_at),
      kind: 1 as const,
      id: g.game_id,
      game: g,
    })),
  ].sort((a, b) => a.at - b.at || a.kind - b.kind || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const items: ChatItem[] = [];
  let currentDay: string | null = null;
  entries.forEach((e, i) => {
    const iso = e.message ? e.message.created_at : (e.game as Game).created_at;
    const day = dayKey(iso);
    if (day !== currentDay) {
      currentDay = day;
      items.push({ kind: 'day', key: `day-${day}`, label: dayLabel(iso, now) });
    }
    if (e.game) {
      items.push({ kind: 'game', key: gameItemKey(e.game.game_id), game: e.game });
      return;
    }
    const m = e.message as Message;
    const next = entries[i + 1]?.message;
    const lastOfGroup = !next || next.sender_id !== m.sender_id || dayKey(next.created_at) !== day;
    items.push({
      kind: 'message',
      key: String(m.id),
      message: m,
      mine: !!me && m.sender_id === me,
      lastOfGroup,
    });
  });
  return items;
}

/** Um card por jogo, mesmo que a recarga traga a mesma linha duas vezes (a última vence). */
function dedupeGames(games: readonly Game[]): Game[] {
  const byId = new Map<string, Game>();
  for (const g of games) byId.set(g.game_id, g);
  return [...byId.values()];
}

export interface Conversation {
  match: MatchSummary;
  /** Última mensagem do match, do `get_my_matches` (M10-A; sem id: ordena pela hora). */
  last: Pick<Message, 'body' | 'sender_id' | 'created_at'>;
}

/**
 * Separa os matches em "novos" (sem mensagens; carrossel) e conversas, as conversas da mais
 * recente para a mais antiga. Usa a última mensagem que o `get_my_matches` já devolve (M10-A,
 * fecha a UX4-OQ-02: nada de uma consulta por match). `mine` vira o remetente para a prévia.
 */
export function splitMatches(
  matches: readonly MatchSummary[],
  me: string | undefined,
): { fresh: MatchSummary[]; conversations: Conversation[] } {
  const fresh: MatchSummary[] = [];
  const conversations: Conversation[] = [];
  for (const match of matches) {
    if (match.last_message_at && match.last_message_body != null) {
      conversations.push({
        match,
        last: {
          body: match.last_message_body,
          sender_id: match.last_message_mine ? (me ?? null) : match.other_id,
          created_at: match.last_message_at,
        },
      });
    } else fresh.push(match);
  }
  fresh.sort((a, b) => b.created_at.localeCompare(a.created_at));
  conversations.sort((a, b) => Date.parse(b.last.created_at) - Date.parse(a.last.created_at));
  return { fresh, conversations };
}

/** Teto do servidor para a contagem de não lidas (`get_my_matches`). */
export const UNREAD_CAP = 99;

/** Texto do contador: "3" ou "99+" no teto. Vazio sem não lidas. */
export function unreadBadge(count: number | null | undefined): string {
  const n = Math.max(0, Math.floor(count ?? 0));
  if (n === 0) return '';
  return n >= UNREAD_CAP ? `${UNREAD_CAP}+` : String(n);
}

/** Leitura para o TalkBack: "1 mensagem não lida", "3 mensagens não lidas", "mais de 99 …". */
export function unreadA11y(count: number | null | undefined): string {
  const n = Math.max(0, Math.floor(count ?? 0));
  if (n === 0) return '';
  if (n >= UNREAD_CAP) return `Mais de ${UNREAD_CAP} mensagens não lidas`;
  return n === 1 ? '1 mensagem não lida' : `${n} mensagens não lidas`;
}

/**
 * Até onde marcar como lida: o id da última mensagem mostrada, mas só se houver mensagem da OUTRA
 * pessoa depois da marca atual (as minhas não contam como não lidas; evita RPC à toa). null = nada.
 */
export function readMarkFor(
  messages: readonly Pick<Message, 'id' | 'sender_id'>[],
  me: string | undefined,
  marked: number,
): number | null {
  let max = 0;
  let unread = false;
  for (const m of messages) {
    if (m.id > max) max = m.id;
    if (m.id > marked && m.sender_id !== null && m.sender_id !== me) unread = true;
  }
  return unread ? max : null;
}

/** Prévia de uma linha: "Você: …" quando a última mensagem é minha. */
export function previewText(
  last: Pick<Message, 'body' | 'sender_id'>,
  me: string | undefined,
  max = 60,
): string {
  const body = last.body.replace(/\s+/g, ' ').trim();
  const short = body.length > max ? `${body.slice(0, max - 1).trimEnd()}…` : body;
  return last.sender_id !== null && last.sender_id === me ? `Você: ${short}` : short;
}

/** Primeiro nome para o carrossel (cabe embaixo do avatar). */
export function firstName(name: string | null): string {
  return (name ?? '').trim().split(/\s+/)[0] || 'Sem nome';
}

/**
 * Quebra-gelos de reserva quando a RPC `get_icebreakers` não devolve nada. Genéricos e sem dado
 * de ninguém (nenhuma exposição nova); os personalizados continuam vindo do servidor.
 */
export const FALLBACK_ICEBREAKERS: readonly string[] = [
  'Qual foi o melhor prato que você comeu em Recife?',
  'Doce ou salgado no café da manhã?',
  'Qual restaurante você sempre indica para os amigos?',
];

/** Junta os quebra-gelos do servidor com os de reserva, sem repetir, no máximo `max`. */
export function icebreakerChips(fromServer: readonly string[], max = 4): string[] {
  const list = fromServer.length > 0 ? fromServer : FALLBACK_ICEBREAKERS;
  return [...new Set(list.map((q) => q.trim()).filter(Boolean))].slice(0, max);
}
