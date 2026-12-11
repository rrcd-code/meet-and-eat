import type { Session } from '@supabase/supabase-js';
import { useEffect, useState } from 'react';
import { Login } from './Login';
import { RestaurantPanel } from './RestaurantPanel';
import { loadRole, sendCode, signOut, verifyCode } from './lib/api';
import { panelAreaFor, type PanelArea } from './lib/panel';
import { supabase } from './lib/supabase';

const AREA_TEXT: Record<Exclude<PanelArea, 'restaurante'>, { title: string; body: string }> = {
  admin: {
    title: 'Administração',
    body: 'Cadastro de restaurantes e denúncias chegam nos próximos marcos.',
  },
  restrito: {
    title: 'Acesso restrito',
    body: 'Esta conta não tem acesso ao painel. Use o app Meet & Eat no Android.',
  },
};

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [roleState, setRoleState] = useState<{ userId: string; area: PanelArea } | null>(null);
  const [ready, setReady] = useState(false);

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
  }, [userId]);

  const area = roleState && roleState.userId === userId ? roleState.area : null;

  if (!ready) return <main className="center">Carregando…</main>;
  if (!session)
    return (
      <main className="center">
        <Login onSendCode={sendCode} onVerify={verifyCode} />
      </main>
    );
  if (!area) return <main className="center">Carregando…</main>;

  if (area === 'restaurante') return <RestaurantPanel onSignOut={() => void signOut()} />;

  const text = AREA_TEXT[area];
  return (
    <main className="center">
      <section className="card">
        <h1>{text.title}</h1>
        <p>{text.body}</p>
        <button type="button" onClick={() => void signOut()}>
          Sair
        </button>
      </section>
    </main>
  );
}
