import { useCallback, useEffect, useRef, useState } from 'react';
import { adminErrorMessage } from '../lib/admin';

export type Load<T> =
  { state: 'loading' } | { state: 'error'; message: string } | { state: 'ok'; data: T };

/**
 * Carrega dados com `loader` (refaz quando `loader` muda). `reload()` mantém os dados atuais na tela até a
 * resposta chegar; respostas atrasadas de chamadas antigas são descartadas.
 */
export function useLoad<T>(loader: () => Promise<T>) {
  const [load, setLoad] = useState<Load<T>>({ state: 'loading' });
  const seq = useRef(0);

  const reload = useCallback(() => {
    const current = ++seq.current;
    loader()
      .then((data) => {
        if (current === seq.current) setLoad({ state: 'ok', data });
      })
      .catch((e: unknown) => {
        if (current === seq.current) setLoad({ state: 'error', message: adminErrorMessage(e) });
      });
  }, [loader]);

  useEffect(() => reload(), [reload]);

  const retry = useCallback(() => {
    setLoad({ state: 'loading' });
    reload();
  }, [reload]);

  return { load, reload, retry, setLoad };
}
