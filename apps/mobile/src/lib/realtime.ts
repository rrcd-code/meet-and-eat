/**
 * Tempo real do chat e do jogo (M10-B, D-24) pelo sinal SEM conteúdo `match_signals` (M10A-02,
 * supabase/migrations/20261223020000_m10a_reads_signals_cover.sql). O app só lê o TIPO do sinal
 * (`mensagem` | `jogo`) e recarrega pelas RPCs/leituras de sempre, que aplicam moderação e
 * visibilidade. Nada de mensagem, resposta ou marca de leitura passa por aqui.
 */
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabase';

export type SignalKind = 'mensagem' | 'jogo';
export const SIGNAL_KINDS: readonly SignalKind[] = ['mensagem', 'jogo'];

/** `connecting` até o canal confirmar; `live` assinado; `offline` falhou (o app cai no foco/puxar). */
export type SignalStatus = 'connecting' | 'live' | 'offline';

/** Só o tipo do sinal; qualquer outra coisa da linha é ignorada (DELETE em cascata chega vazio). */
export function signalKind(row: unknown): SignalKind | null {
  if (typeof row !== 'object' || row === null) return null;
  const kind = (row as { kind?: unknown }).kind;
  return kind === 'mensagem' || kind === 'jogo' ? kind : null;
}

/**
 * Assina os sinais de um match (INSERT/UPDATE em `match_signals`, RLS: só participantes do match
 * ativo). Nunca lança: se o Realtime não estiver disponível, avisa `offline` e devolve um
 * cancelamento vazio. O cancelamento remove o canal e silencia os avisos seguintes.
 */
export function subscribeMatchSignals(
  matchId: string,
  onSignal: (kind: SignalKind) => void,
  onStatus: (status: SignalStatus) => void,
): () => void {
  return subscribeSignals(`match-signals:${matchId}`, `match_id=eq.${matchId}`, onSignal, onStatus);
}

/**
 * M10-D: sinais de TODOS os matches da pessoa, para a lista de Matches ficar viva. Sem filtro: a
 * RLS de `match_signals` (`match_signals_select_participant`) só entrega linhas de matches ativos
 * de que a pessoa participa. Continua sem conteúdo: só o tipo chega aqui, e a lista recarrega por
 * `get_my_matches`. O nome do canal leva só o id da própria conta (nunca vai para outra pessoa).
 */
export function subscribeMyMatchSignals(
  userId: string,
  onSignal: (kind: SignalKind) => void,
  onStatus: (status: SignalStatus) => void,
): () => void {
  return subscribeSignals(`match-signals:mine:${userId}`, undefined, onSignal, onStatus);
}

function subscribeSignals(
  name: string,
  filter: string | undefined,
  onSignal: (kind: SignalKind) => void,
  onStatus: (status: SignalStatus) => void,
): () => void {
  let closed = false;
  let channel: RealtimeChannel | null = null;
  try {
    channel = supabase
      .channel(name)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'match_signals',
          ...(filter ? { filter } : {}),
        },
        (payload: { new?: unknown }) => {
          if (closed) return;
          const kind = signalKind(payload.new);
          if (kind) onSignal(kind);
        },
      )
      .subscribe((status: string) => {
        if (closed) return;
        if (status === 'SUBSCRIBED') onStatus('live');
        else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          onStatus('offline');
        }
      });
  } catch {
    onStatus('offline');
  }
  return () => {
    closed = true;
    if (!channel) return;
    try {
      void Promise.resolve(supabase.removeChannel(channel)).catch(() => undefined);
    } catch {
      // canal já fechado: nada a fazer
    }
  };
}
