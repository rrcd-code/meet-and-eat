import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDateTime } from '../lib/reservation-view';
import { roleLabel } from '../lib/menu-view';
import {
  acceptInvitation,
  getMyInvitations,
  teamErrorMessage,
  type MyInvitation,
} from '../lib/team';

type Load =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ok'; data: MyInvitation[] };

interface Props {
  /** Chamado depois de um aceite: quem usa recarrega o papel/os restaurantes. */
  onAccepted: (invitation: MyInvitation) => void;
  /** Mostra o texto quando não há convite (tela de acesso restrito). */
  emptyText?: string;
}

/**
 * Convites de equipe pendentes para o e-mail de quem está logado (M8A-03). Aceitar cria o vínculo com o papel do
 * convite. Não há "recusar" no servidor (M8A-09 item 4): "Agora não" só esconde nesta sessão e o convite vence
 * sozinho.
 */
export function MyInvitations({ onAccepted, emptyText }: Props) {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const statusRef = useRef<HTMLDivElement>(null);
  const [focusStatus, setFocusStatus] = useState(0);
  const submitting = useRef(false);

  const reload = useCallback(() => {
    getMyInvitations()
      .then((data) => setLoad({ state: 'ok', data }))
      .catch((e: unknown) => setLoad({ state: 'error', message: teamErrorMessage(e) }));
  }, []);

  useEffect(reload, [reload]);

  // Depois de esconder o último convite, o título some: o foco vai para o aviso (QA PR #32, P3-3)
  useEffect(() => {
    if (focusStatus > 0) statusRef.current?.focus();
  }, [focusStatus]);

  async function accept(inv: MyInvitation) {
    if (submitting.current) return;
    submitting.current = true;
    setBusyId(inv.invitation_id);
    setError(null);
    setNotice(null);
    try {
      await acceptInvitation(inv.invitation_id);
      setNotice(
        `Convite aceito: você agora é ${roleLabel(inv.member_role).toLowerCase()} em ${inv.restaurant_name}.`,
      );
      onAccepted(inv);
      reload();
    } catch (e) {
      setError(teamErrorMessage(e));
      reload();
    } finally {
      submitting.current = false;
      setBusyId(null);
    }
  }

  function later(inv: MyInvitation) {
    const remaining =
      load.state === 'ok'
        ? load.data.filter(
            (i) => !hidden.has(i.invitation_id) && i.invitation_id !== inv.invitation_id,
          )
        : [];
    setHidden((prev) => new Set(prev).add(inv.invitation_id));
    setError(null);
    if (remaining.length === 0) {
      setNotice('Convite escondido nesta sessão. Ele continua válido até vencer.');
      setFocusStatus((n) => n + 1);
    } else {
      // o botão some: o foco vai para o título da seção, não para o topo da página
      headingRef.current?.focus();
    }
  }

  const visible = load.state === 'ok' ? load.data.filter((i) => !hidden.has(i.invitation_id)) : [];
  const status = (
    <div aria-live="polite" ref={statusRef} tabIndex={-1}>
      {notice ? <p className="success">{notice}</p> : null}
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
    </div>
  );

  if (load.state === 'loading') return emptyText ? <p role="status">Procurando convites…</p> : null;
  if (load.state === 'error')
    return (
      <div role="alert" className="notice error-box">
        <p className="error">Não foi possível carregar seus convites. {load.message}</p>
        <button
          type="button"
          className="secondary"
          onClick={() => {
            setLoad({ state: 'loading' });
            reload();
          }}
        >
          Tentar novamente
        </button>
      </div>
    );
  if (visible.length === 0)
    // P2-1 (QA PR #32): erro do aceite aparece mesmo quando a lista recarregada volta vazia
    return emptyText || notice || error ? (
      <>
        {status}
        {emptyText ? <p className="muted">{emptyText}</p> : null}
      </>
    ) : null;

  return (
    <section className="invitations-box" aria-labelledby="meus-convites-titulo">
      <h2 id="meus-convites-titulo" ref={headingRef} tabIndex={-1}>
        {visible.length === 1 ? 'Você tem um convite de equipe' : 'Você tem convites de equipe'}
      </h2>
      {status}
      <ul className="invitation-list">
        {visible.map((inv) => (
          <li key={inv.invitation_id}>
            <p>
              <strong>{inv.restaurant_name}</strong> convidou você como{' '}
              <strong>{roleLabel(inv.member_role).toLowerCase()}</strong>.
            </p>
            <p className="muted">
              Válido até <time dateTime={inv.expires_at}>{formatDateTime(inv.expires_at)}</time>. Se
              não quiser, ignore: o convite vence sozinho.
            </p>
            <div className="actions">
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void accept(inv)}
                aria-label={`Aceitar convite de ${inv.restaurant_name}`}
              >
                {busyId === inv.invitation_id ? 'Aceitando…' : 'Aceitar'}
              </button>
              <button
                type="button"
                className="secondary"
                disabled={busyId !== null}
                onClick={() => later(inv)}
                aria-label={`Agora não: convite de ${inv.restaurant_name}`}
              >
                Agora não
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
