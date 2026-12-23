import { useCallback, useEffect, useRef, useState } from 'react';
import { coverRefreshDelay, signCover } from '@/lib/covers';

/**
 * Link assinado curto da capa (M10-B). Assina ao montar/trocar de caminho, renova antes de vencer
 * enquanto a tela está montada e, se a imagem falhar, tenta assinar de novo UMA vez; depois disso
 * (ou se a capa não for mais assinável: oculta, trocada, sem rede) devolve null e a tela mostra a
 * capa ilustrada.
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
    const run = () => {
      void signCover(path).then((signed) => {
        if (!alive) return;
        if (!signed) {
          setState(null);
          return;
        }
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
