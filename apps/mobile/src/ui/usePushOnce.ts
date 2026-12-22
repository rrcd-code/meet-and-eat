// Nit GK PR #35 item 3: "Planejar", "Ajustar", "Aceitar" e "Ver surpresa" sem trava contra push duplo.
// Dois toques seguidos (antes da troca de tela) abrem a mesma tela uma vez só.
import { router } from 'expo-router';
import { useCallback, useRef } from 'react';

type Href = Parameters<typeof router.push>[0];

/** Janela em que um segundo push é ignorado. A tela nova cobre a anterior bem antes disso. */
export const PUSH_LOCK_MS = 1000;

function keyOf(href: Href): string {
  return typeof href === 'string' ? href : String((href as { pathname?: unknown }).pathname ?? '');
}

export function usePushOnce(): (href: Href) => void {
  const last = useRef<{ key: string; at: number } | null>(null);
  return useCallback((href: Href) => {
    const now = Date.now();
    const key = keyOf(href);
    if (last.current && last.current.key === key && now - last.current.at < PUSH_LOCK_MS) return;
    last.current = { key, at: now };
    router.push(href);
  }, []);
}
