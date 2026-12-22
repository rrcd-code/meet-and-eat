import { useCallback, useEffect, useRef, useState } from 'react';
import { REFRESH_MS } from '../lib/reservation-view';
import { listSurprises, surpriseErrorMessage } from '../lib/surprises';
import type { SurpriseLoad } from './SurpriseBoard';

/**
 * Lista de surpresas do restaurante. `enabled` falso não chama a RPC (o admin só carrega ao abrir a seção,
 * porque cada leitura dele é auditada — GK PR #34 P3-1). `poll` liga a atualização a cada 30 s com a aba visível.
 */
export function useSurprises(restaurantId: string | null, enabled: boolean, poll: boolean) {
  // O resultado guarda a chave (restaurante) de quem pediu: trocar de restaurante volta a "carregando" sem
  // setState síncrono no efeito.
  const key = enabled && restaurantId ? restaurantId : null;
  const [stored, setStored] = useState<{ key: string; load: SurpriseLoad } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const seq = useRef(0);

  const fetchNow = useCallback(() => {
    if (!key) return;
    const mine = ++seq.current;
    listSurprises(key)
      .then((data) => {
        if (mine === seq.current) setStored({ key, load: { state: 'ok', data } });
      })
      .catch((e: unknown) => {
        if (mine !== seq.current) return;
        const message = surpriseErrorMessage(e);
        // Falha ao atualizar mantém a última lista do mesmo restaurante
        setStored((prev) =>
          prev && prev.key === key && prev.load.state === 'ok'
            ? prev
            : { key, load: { state: 'error', message } },
        );
      })
      .finally(() => {
        if (mine === seq.current) setRefreshing(false);
      });
  }, [key]);

  useEffect(fetchNow, [fetchNow]);

  useEffect(() => {
    if (!poll || !key) return;
    const tick = () => {
      if (document.visibilityState === 'visible') fetchNow();
    };
    const timer = window.setInterval(tick, REFRESH_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [poll, key, fetchNow]);

  const load: SurpriseLoad =
    stored && key && stored.key === key ? stored.load : { state: 'loading' };
  // "Atualizando…" só quando a pessoa pede (evento); a carga inicial mostra "Carregando…"
  const refresh = useCallback(() => {
    if (!key) return;
    setRefreshing(true);
    fetchNow();
  }, [key, fetchNow]);
  return { load, refreshing, refresh };
}
