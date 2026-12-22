import { usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';

export type LoadStatus = 'loading' | 'error' | 'ready';

/**
 * Estado comum das telas de edição do perfil (UX-3, QA #27):
 * - P2-1: só libera salvar quando a carga inicial terminou com sucesso; falha → erro + "Tentar novamente".
 * - P3-1: pede confirmação ao sair com alterações não salvas (Voltar, voltar do Android).
 * - P3-2: guarda síncrona por ref contra salvar duas vezes no mesmo tick.
 */
export function useEditForm<T>({
  load,
  apply,
  snapshot,
  current,
}: {
  load: () => Promise<T>;
  /** Copia os dados carregados para o estado da tela. */
  apply: (data: T) => void;
  /** Representação comparável dos dados carregados (mesma forma de `current`). */
  snapshot: (data: T) => unknown;
  /** Representação comparável do formulário agora. */
  current: unknown;
}) {
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [attempt, setAttempt] = useState(0);
  const [baseline, setBaseline] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [leaving, setLeaving] = useState(false);
  const loadRef = useRef(load);
  const applyRef = useRef(apply);
  const snapshotRef = useRef(snapshot);
  useEffect(() => {
    loadRef.current = load;
    applyRef.current = apply;
    snapshotRef.current = snapshot;
  });

  useEffect(() => {
    let alive = true;
    loadRef
      .current()
      .then((data) => {
        if (!alive) return;
        applyRef.current(data);
        setBaseline(JSON.stringify(snapshotRef.current(data)));
        setStatus('ready');
      })
      .catch(() => alive && setStatus('error'));
    return () => {
      alive = false;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setStatus('loading');
    setAttempt((a) => a + 1);
  }, []);

  const dirty = status === 'ready' && baseline !== null && JSON.stringify(current) !== baseline;
  const disablePrevention = usePreventRemove(dirty && !leaving, ({ repeat }) => {
    Alert.alert('Descartar alterações?', 'Você tem alterações que ainda não foram salvas.', [
      { text: 'Continuar editando', style: 'cancel' },
      { text: 'Descartar', style: 'destructive', onPress: repeat },
    ]);
  });

  /** Executa a gravação uma única vez por vez; devolve `true` se gravou. */
  const save = useCallback(
    async (fn: () => Promise<void>): Promise<boolean> => {
      if (savingRef.current) return false;
      savingRef.current = true;
      setSaving(true);
      try {
        await fn();
        // sair depois de salvar não pede confirmação
        setLeaving(true);
        disablePrevention();
        return true;
      } finally {
        savingRef.current = false;
        setSaving(false);
      }
    },
    [disablePrevention],
  );

  return { status, retry, ready: status === 'ready', dirty, saving, save };
}
