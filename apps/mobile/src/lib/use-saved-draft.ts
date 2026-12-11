import { useEffect, useRef, useState } from 'react';

export const DRAFT_LOAD_ERROR =
  'Não foi possível carregar o que você já salvou. Você pode preencher de novo.';

/**
 * Retomada do onboarding (US-10): carrega uma vez o que já está salvo e aplica
 * no formulário. Falha não bloqueia: o formulário fica vazio e a tela mostra
 * um aviso não bloqueante.
 */
export function useSavedDraft<T>(
  load: () => Promise<T>,
  apply: (saved: T) => void,
): { loading: boolean; error: string | null } {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadRef = useRef(load);
  const applyRef = useRef(apply);

  useEffect(() => {
    let active = true;
    loadRef
      .current()
      .then((saved) => {
        if (active) applyRef.current(saved);
      })
      .catch(() => {
        if (active) setError(DRAFT_LOAD_ERROR);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return { loading, error };
}
