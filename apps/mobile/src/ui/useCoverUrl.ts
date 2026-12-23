import { useCallback, useEffect, useRef, useState } from 'react';
import { COVER_SIGN_RETRY_MS, coverRefreshDelay, signCover } from '@/lib/covers';

/**
 * Link assinado curto da capa (M10-B). Assina ao montar/trocar de caminho, renova antes de vencer
 * enquanto a tela está montada e, se a imagem falhar, tenta assinar de novo UMA vez; depois disso
 * (ou se a capa não for mais assinável: oculta, trocada, sem rede) devolve null e a tela mostra a
 * capa ilustrada. Assinatura recusada (rede?) tenta de novo uma vez depois de COVER_SIGN_RETRY_MS.
 */
export function useCoverUrl(path: string | null | undefined): {
  uri: string | null;
  onError: () => void;
} {
  const [state, setState] = useState<{ path: string; uri: string } | null>(null);
  const [nonce, setNonce] = useState(0);
  /** Caminho para o qual a imagem falhou mesmo depois de assinar de novo: fica na ilustrada. */
  const [gaveUpFor, setGaveUpFor] = useState<string | null>(null);
  const retriedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!path) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let failures = 0;
    const run = () => {
      void signCover(path).then((signed) => {
        if (!alive) return;
        if (!signed) {
          setState(null);
          // QA #49 P3-2: pode ter sido a rede; uma nova tentativa depois. Capa oculta/trocada
          // continua recusada e fica na ilustrada (sem laço).
          if (failures++ === 0) timer = setTimeout(run, COVER_SIGN_RETRY_MS);
          return;
        }
        failures = 0;
        setState({ path, uri: signed.url });
        timer = setTimeout(run, coverRefreshDelay(signed.expiresAt, Date.now()));
      });
    };
    run();
    return () => {
      alive = false;
      if (timer !== null) clearTimeout(timer);
    };
  }, [path, nonce]);

  const onError = useCallback(() => {
    if (!path) return;
    if (retriedFor.current === path) {
      setGaveUpFor(path);
      return;
    }
    retriedFor.current = path;
    setNonce((n) => n + 1);
  }, [path]);

  // link de outro caminho (troca em andamento) nunca aparece
  const uri = path && gaveUpFor !== path && state?.path === path ? state.uri : null;
  return { uri, onError };
}
