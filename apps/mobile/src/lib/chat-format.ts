// Formatação pura da lista de matches e do chat (UX-4). Sem rede: tudo recebe `now` para ser testável.
// Fuso: America/Recife com deslocamento fixo (mesma regra de plans-rules.ts).
import type { Message } from './chat';
import type { MatchSummary } from './discovery';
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
    };

/** Lista do chat com separadores de dia; mensagens já em ordem cronológica. */
export function chatItems(messages: readonly Message[], me: string | undefined, now: Date) {
  const items: ChatItem[] = [];
  let currentDay: string | null = null;
  messages.forEach((m, i) => {
    const day = dayKey(m.created_at);
    if (day !== currentDay) {
      currentDay = day;
      items.push({ kind: 'day', key: `day-${day}`, label: dayLabel(m.created_at, now) });
    }
    const next = messages[i + 1];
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

export interface Conversation {
  match: MatchSummary;
  last: Message;
}

/**
 * Separa os matches em "novos" (sem mensagens; carrossel) e conversas (com a última mensagem),
 * as conversas da mais recente para a mais antiga. Sem `last` (falha ao buscar), devolve null.
 */
export function splitMatches(
  matches: readonly MatchSummary[],
  last: ReadonlyMap<string, Message | null>,
): { fresh: MatchSummary[]; conversations: Conversation[] } {
  const fresh: MatchSummary[] = [];
  const conversations: Conversation[] = [];
  for (const match of matches) {
    const m = last.get(match.match_id);
    if (m) conversations.push({ match, last: m });
    else fresh.push(match);
  }
  fresh.sort((a, b) => b.created_at.localeCompare(a.created_at));
  conversations.sort((a, b) => b.last.id - a.last.id);
  return { fresh, conversations };
}

/** Prévia de uma linha: "Você: …" quando a última mensagem é minha. */
export function previewText(last: Message, me: string | undefined, max = 60): string {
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
