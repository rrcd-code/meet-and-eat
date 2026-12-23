import { useEffect, useState } from 'react';
import { COVER_URL_REFRESH_MS, signedCoverUrl } from '../lib/cover';

/**
 * URL assinada curta da capa (bucket privado): pede ao montar/trocar o caminho, renova antes de vencer, ao voltar
 * para a aba e quando a imagem falha. Falha na renovação periódica mantém a última URL (a imagem já carregada
 * segue na tela). Depois de uma imagem quebrada, a URL é descartada (`renew(true)`/`fail()`): se renovar falhar,
 * quem usa o hook vê `failed` sem URL e pode oferecer "Tentar novamente" (QA #48 P3-1).
 */
export function useSignedCoverUrl(path: string | null) {
  const [state, setState] = useState<{ path: string; url: string | null; failed: boolean } | null>(
    null,
  );
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!path) return;
    let alive = true;
    const sign = () => {
      signedCoverUrl(path).then(
        (url) => {
          if (alive) setState({ path, url, failed: false });
        },
        () => {
          if (alive)
            setState((s) => ({ path, url: s?.path === path ? s.url : null, failed: true }));
        },
      );
    };
    sign();
    const timer = window.setInterval(sign, COVER_URL_REFRESH_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') sign();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [path, nonce]);

  const current = path && state?.path === path ? state : null;
  return {
    url: current?.url ?? null,
    failed: current?.failed ?? false,
    /** Pede nova URL; `drop` descarta a atual (quebrada) antes. */
    renew: (drop = false) => {
      if (drop && path) setState({ path, url: null, failed: false });
      setNonce((n) => n + 1);
    },
    /** A URL atual não serve e não adianta pedir de novo agora: mostra o erro. */
    fail: () => {
      if (path) setState({ path, url: null, failed: true });
    },
  };
}
