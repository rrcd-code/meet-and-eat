import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  SIGNAL_KINDS,
  subscribeMatchSignals,
  type SignalKind,
  type SignalStatus,
} from './realtime';

/** Junta sinais próximos numa recarga só (rajada de mensagens = 1 leitura). */
export const SIGNAL_DEBOUNCE_MS = 400;

/**
 * Assina os sinais do match enquanto a tela está em foco (sai no blur/desmontagem) e chama
 * `onChange` com os tipos que mudaram, agrupados por `debounceMs`. Recarrega tudo quando:
 * o canal confirma (cobre o intervalo entre a 1ª leitura e a assinatura e as reconexões), a tela
 * volta a ter foco ou o app volta do segundo plano. Se o Realtime falhar, devolve `offline` e o
 * app segue com foco/puxar para atualizar.
 */
export function useMatchSignals(
  matchId: string | undefined,
  onChange: (kinds: readonly SignalKind[]) => void,
  debounceMs: number = SIGNAL_DEBOUNCE_MS,
): SignalStatus {
  const handler = useRef(onChange);
  useEffect(() => {
    handler.current = onChange;
  });
  const [status, setStatus] = useState<SignalStatus>('connecting');
  const firstFocus = useRef(true);

  useFocusEffect(
    useCallback(() => {
      if (!matchId) return;
      let active = true;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const pending = new Set<SignalKind>();
      const flush = () => {
        timer = null;
        if (!active || pending.size === 0) return;
        const kinds = [...pending];
        pending.clear();
        handler.current(kinds);
      };
      const queue = (kinds: readonly SignalKind[]) => {
        for (const k of kinds) pending.add(k);
        if (timer === null) timer = setTimeout(flush, debounceMs);
      };

      // voltou para a tela: sinais do tempo fora não chegaram
      if (firstFocus.current) firstFocus.current = false;
      else queue(SIGNAL_KINDS);

      setStatus('connecting');
      const unsubscribe = subscribeMatchSignals(
        matchId,
        (kind) => queue([kind]),
        (s) => {
          if (!active) return;
          setStatus(s);
          if (s === 'live') queue(SIGNAL_KINDS);
        },
      );
      const appState = AppState.addEventListener('change', (s) => {
        if (s === 'active') queue(SIGNAL_KINDS);
      });
      return () => {
        active = false;
        if (timer !== null) clearTimeout(timer);
        unsubscribe();
        appState.remove();
      };
    }, [matchId, debounceMs]),
  );

  return status;
}
