import type { Session } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { loadAccountState, touchActivity, type AccountState } from '@/lib/auth';
import { supabase } from '@/lib/supabase';

interface SessionContextValue {
  session: Session | null;
  account: AccountState | null;
  loading: boolean;
  error: string | null;
  refreshAccount: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [account, setAccount] = useState<AccountState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshAccount = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user.id;
    if (!userId) {
      setAccount(null);
      return;
    }
    try {
      const state = await loadAccountState(userId);
      setAccount(state);
      setError(null);
      if (state.status === 'active') void touchActivity().catch(() => undefined);
    } catch {
      setError('Não foi possível carregar sua conta. Tente novamente.');
    }
  }, []);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      await refreshAccount();
      if (active) setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (!next) setAccount(null);
      // Não chamar o Supabase dentro do callback (recomendação do supabase-js): adia para o próximo ciclo.
      else setTimeout(() => void refreshAccount(), 0);
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [refreshAccount]);

  const value = useMemo(
    () => ({ session, account, loading, error, refreshAccount }),
    [session, account, loading, error, refreshAccount],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession precisa estar dentro de SessionProvider');
  return ctx;
}
