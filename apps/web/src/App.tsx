import type { Session } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { AdminPanel } from './admin/AdminPanel';
import { DeleteAccountPage } from './DeleteAccountPage';
import { Login } from './Login';
import { RestaurantPanel } from './RestaurantPanel';
import { MyInvitations } from './panel/MyInvitations';
import { isDeletionPath } from './lib/account-deletion';
import { deletionApi } from './lib/account-deletion-api';
import { loadRole, sendCode, signOut, verifyCode } from './lib/api';
import { panelAreaFor, type PanelArea } from './lib/panel';
import { supabase } from './lib/supabase';

/** Sem roteador: a página pública de exclusão (US-34) não depende de sessão; o resto é o painel. */
export default function App() {
  if (isDeletionPath(window.location.pathname)) return <DeleteAccountPage api={deletionApi} />;
  return <Panel />;
}

function Panel() {
  const [session, setSession] = useState<Session | null>(null);
  const [roleState, setRoleState] = useState<{ userId: string; area: PanelArea } | null>(null);
  const [ready, setReady] = useState(false);
  const [roleVersion, setRoleVersion] = useState(0);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user.id ?? null;
  useEffect(() => {
    if (!userId) return;
    loadRole(userId)
      .then(({ role, status }) => setRoleState({ userId, area: panelAreaFor(role, status) }))
      .catch(() => setRoleState({ userId, area: 'restrito' }));
  }, [userId, roleVersion]);

  const area = roleState && roleState.userId === userId ? roleState.area : null;

  if (!ready) return <main className="center">Carregando…</main>;
  if (!session)
    return (
      <main className="center">
        <Login onSendCode={sendCode} onVerify={verifyCode} />
      </main>
    );
  if (!area) return <main className="center">Carregando…</main>;

  if (area === 'restaurante')
    return <RestaurantPanel onSignOut={() => void signOut()} currentUserId={userId} />;
  if (area === 'admin') return <AdminPanel onSignOut={() => void signOut()} />;

  return (
    <main className="center">
      <section className="card">
        <h1>Acesso restrito</h1>
        {/* Convite de equipe (M8A-03): quem foi convidado aceita aqui e ganha o acesso pelo papel do convite */}
        <MyInvitations
          onAccepted={() => setRoleVersion((v) => v + 1)}
          emptyText="Esta conta não tem acesso ao painel. Use o app Meet & Eat no Android."
        />
        <button type="button" onClick={() => void signOut()}>
          Sair
        </button>
      </section>
    </main>
  );
}
