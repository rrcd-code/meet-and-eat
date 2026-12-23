import { useEffect, useState } from 'react';
import { COVER_URL_REFRESH_MS, signedCoverUrl } from '../lib/cover';

/**
 * URL assinada curta da capa (bucket privado): pede ao montar/trocar o caminho, renova antes de vencer, ao voltar
 * para a aba e uma vez se a imagem falhar (URL vencida). Falha ao renovar mantém a última URL.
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
    renew: () => setNonce((n) => n + 1),
  };
}
