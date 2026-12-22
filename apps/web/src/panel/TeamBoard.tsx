import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ConfirmDialog } from '../components/Dialog';
import { formatDateTime } from '../lib/reservation-view';
import { isValidEmail } from '../lib/panel';
import { roleLabel, type PanelRole } from '../lib/menu-view';
import {
  INVITATION_STATUS_LABEL,
  INVITE_NEUTRAL_MESSAGE,
  canInvite,
  canRemoveMember,
  canSeeInvitations,
  canSeeMembers,
  inviteMember,
  isLastOwner,
  listInvitations,
  listMembers,
  removeMember,
  revokeInvitation,
  teamErrorMessage,
  type TeamInvitation,
  type TeamMember,
} from '../lib/team';

type Load<T> =
  { state: 'loading' } | { state: 'error'; message: string } | { state: 'ok'; data: T };
type NoticeState = { kind: 'ok' | 'error'; text: string } | null;

interface Props {
  restaurantId: string;
  role: PanelRole;
  currentUserId: string | null;
  /** Depois que o próprio usuário sai do restaurante (recarrega a lista de restaurantes). */
  onLeft?: () => void;
}

function useList<T>(enabled: boolean, loader: () => Promise<T>) {
  const [load, setLoad] = useState<Load<T>>({ state: 'loading' });
  const seq = useRef(0);
  const reload = useCallback(() => {
    if (!enabled) return;
    const current = ++seq.current;
    loader()
      .then((data) => current === seq.current && setLoad({ state: 'ok', data }))
      .catch(
        (e: unknown) =>
          current === seq.current && setLoad({ state: 'error', message: teamErrorMessage(e) }),
      );
  }, [enabled, loader]);
  useEffect(reload, [reload]);
  return { load, reload, setLoad };
}

/** Equipe do restaurante (M8A-03/04/10): membros, convites pendentes, convidar, revogar e remover. */
export function TeamBoard({ restaurantId, role, currentUserId, onLeft }: Props) {
  const showMembers = canSeeMembers(role);
  const showInvitations = canSeeInvitations(role);
  const members = useList(
    showMembers,
    useCallback(() => listMembers(restaurantId), [restaurantId]),
  );
  const invitations = useList(
    showInvitations,
    useCallback(() => listInvitations(restaurantId), [restaurantId]),
  );
  const memberList = members.load.state === 'ok' ? members.load.data : [];
  const [notice, setNotice] = useState<NoticeState>(null);
  const [revoking, setRevoking] = useState<TeamInvitation | null>(null);
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const submitting = useRef(false);

  function closeDialog() {
    setRevoking(null);
    setRemoving(null);
    setDialogError(null);
    trigger.current?.focus();
  }

  async function run(action: () => Promise<void>, ok: string, after?: () => void) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setDialogError(null);
    try {
      await action();
      setRevoking(null);
      setRemoving(null);
      setNotice({ kind: 'ok', text: ok });
      // o botão que abriu o diálogo some da linha: o foco volta para o título da seção
      headingRef.current?.focus();
      after?.();
    } catch (e) {
      setDialogError(teamErrorMessage(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="board" aria-labelledby="equipe-titulo">
      <h2 id="equipe-titulo" ref={headingRef} tabIndex={-1}>
        Equipe
      </h2>
      {role === 'admin' ? (
        <p className="muted">
          Como admin, você vê a equipe e os convites. O dono é convidado na aba “Acessos”; gerentes
          e funcionários são convidados pelo dono.
        </p>
      ) : null}
      {role === 'gerente' ? (
        <p className="muted">
          Como gerente, você vê e revoga convites pendentes. Só o dono convida e remove pessoas da
          equipe.
        </p>
      ) : null}

      {canInvite(role) ? (
        <InviteMemberForm
          restaurantId={restaurantId}
          onSent={() => {
            setNotice({ kind: 'ok', text: INVITE_NEUTRAL_MESSAGE });
            invitations.reload();
          }}
        />
      ) : null}

      <div aria-live="polite">
        {notice ? (
          <p
            className={notice.kind === 'ok' ? 'success' : 'error'}
            role={notice.kind === 'error' ? 'alert' : undefined}
          >
            {notice.text}
          </p>
        ) : null}
      </div>

      {showMembers ? (
        <>
          <h3>Pessoas com acesso</h3>
          <ListStatus
            load={members.load}
            loadingText="Carregando equipe…"
            emptyText="Ninguém na equipe."
            onRetry={() => {
              members.setLoad({ state: 'loading' });
              members.reload();
            }}
          />
          {members.load.state === 'ok' && members.load.data.length > 0 ? (
            <table className="requests">
              <thead>
                <tr>
                  <th scope="col">Nome</th>
                  <th scope="col">E-mail</th>
                  <th scope="col">Papel</th>
                  <th scope="col">Desde</th>
                  <th scope="col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {members.load.data.map((m) => {
                  const self = m.user_id === currentUserId;
                  const who = m.display_name ?? m.email ?? 'membro';
                  return (
                    <tr key={m.user_id}>
                      <td>
                        {m.display_name ?? '—'}
                        {self ? <span className="badge badge-past">você</span> : null}
                      </td>
                      <td>{m.email ?? '—'}</td>
                      <td>{roleLabel(m.member_role)}</td>
                      <td>
                        <time dateTime={m.linked_at}>{formatDateTime(m.linked_at)}</time>
                      </td>
                      <td>
                        {canRemoveMember(role, m, currentUserId, memberList) ? (
                          <button
                            type="button"
                            className="secondary"
                            aria-label={self ? 'Sair do restaurante' : `Remover ${who} da equipe`}
                            onClick={(e) => {
                              trigger.current = e.currentTarget;
                              setDialogError(null);
                              setRemoving(m);
                            }}
                          >
                            {self ? 'Sair' : 'Remover'}
                          </button>
                        ) : isLastOwner(memberList, m, currentUserId) ? (
                          <span className="muted">
                            Único dono: para sair, o restaurante precisa de outro dono.
                          </span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : null}
        </>
      ) : null}

      {showInvitations ? (
        <>
          <h3>Convites</h3>
          <ListStatus
            load={invitations.load}
            loadingText="Carregando convites…"
            emptyText="Nenhum convite enviado."
            onRetry={() => {
              invitations.setLoad({ state: 'loading' });
              invitations.reload();
            }}
          />
          {invitations.load.state === 'ok' && invitations.load.data.length > 0 ? (
            <table className="requests">
              <thead>
                <tr>
                  <th scope="col">E-mail</th>
                  <th scope="col">Papel</th>
                  <th scope="col">Status</th>
                  <th scope="col">Validade</th>
                  <th scope="col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {invitations.load.data.map((i) => (
                  <tr key={i.invitation_id}>
                    <td>{i.email}</td>
                    <td>{roleLabel(i.member_role)}</td>
                    <td>
                      <span className={`badge badge-inv-${i.status}`}>
                        {INVITATION_STATUS_LABEL[i.status] ?? i.status}
                      </span>
                    </td>
                    <td>
                      <time dateTime={i.expires_at}>{formatDateTime(i.expires_at)}</time>
                    </td>
                    <td>
                      {i.status === 'pending' ? (
                        <button
                          type="button"
                          className="secondary"
                          aria-label={`Revogar convite de ${i.email}`}
                          onClick={(e) => {
                            trigger.current = e.currentTarget;
                            setDialogError(null);
                            setRevoking(i);
                          }}
                        >
                          Revogar
                        </button>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </>
      ) : null}

      {revoking ? (
        <ConfirmDialog
          title="Revogar convite"
          confirmLabel="Revogar"
          danger
          busy={busy}
          error={dialogError}
          description={
            <p className="muted">
              {revoking.email} não poderá mais aceitar este convite. A ação é registrada na
              auditoria.
            </p>
          }
          onCancel={closeDialog}
          onConfirm={() =>
            void run(
              () => revokeInvitation(revoking.invitation_id),
              `Convite de ${revoking.email} revogado.`,
              () => invitations.reload(),
            )
          }
        />
      ) : null}

      {removing ? (
        <ConfirmDialog
          title={removing.user_id === currentUserId ? 'Sair do restaurante' : 'Remover da equipe'}
          confirmLabel={removing.user_id === currentUserId ? 'Sair' : 'Remover'}
          danger
          busy={busy}
          error={dialogError}
          description={
            <p className="muted">
              {removing.user_id === currentUserId
                ? 'Você perde o acesso a este restaurante no painel.'
                : `${removing.display_name ?? removing.email ?? 'Esta pessoa'} (${roleLabel(removing.member_role).toLowerCase()}) perde o acesso a este restaurante.`}{' '}
              A ação é registrada na auditoria.
            </p>
          }
          onCancel={closeDialog}
          onConfirm={() => {
            const self = removing.user_id === currentUserId;
            void run(
              () => removeMember(restaurantId, removing.user_id),
              self ? 'Você saiu do restaurante.' : 'Pessoa removida da equipe.',
              () => {
                if (self) onLeft?.();
                else members.reload();
              },
            );
          }}
        />
      ) : null}
    </section>
  );
}

function ListStatus<T extends unknown[]>(props: {
  load: Load<T>;
  loadingText: string;
  emptyText: string;
  onRetry: () => void;
}) {
  const { load } = props;
  if (load.state === 'loading') return <p role="status">{props.loadingText}</p>;
  if (load.state === 'error')
    return (
      <div role="alert" className="notice error-box">
        <p className="error">{load.message}</p>
        <button type="button" className="secondary" onClick={props.onRetry}>
          Tentar novamente
        </button>
      </div>
    );
  if (load.data.length === 0) return <p className="notice">{props.emptyText}</p>;
  return null;
}

function InviteMemberForm({ restaurantId, onSent }: { restaurantId: string; onSent: () => void }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'gerente' | 'funcionario'>('funcionario');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const emailErrorId = `${id}-email-erro`;
  const hintId = `${id}-dica`;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    setError(null);
    if (!isValidEmail(email)) {
      setEmailError('Informe um e-mail válido.');
      emailRef.current?.focus();
      return;
    }
    setEmailError(null);
    submitting.current = true;
    setBusy(true);
    try {
      await inviteMember(restaurantId, email, role);
      setEmail('');
      onSent();
    } catch (e) {
      setError(teamErrorMessage(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="invite" onSubmit={submit} noValidate aria-labelledby={`${id}-titulo`}>
      <h3 id={`${id}-titulo`}>Convidar para a equipe</h3>
      <p id={hintId} className="muted">
        A pessoa recebe um e-mail e aceita o convite ao entrar no painel com esse mesmo e-mail. O
        convite vale por 7 dias. Use um e-mail dedicado ao restaurante.
      </p>
      <div className="invite-fields">
        <label htmlFor={`${id}-email`}>
          E-mail
          <input
            id={`${id}-email`}
            ref={emailRef}
            type="email"
            autoComplete="off"
            value={email}
            aria-invalid={emailError ? true : undefined}
            aria-describedby={emailError ? `${emailErrorId} ${hintId}` : hintId}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label htmlFor={`${id}-papel`}>
          Papel
          <select
            id={`${id}-papel`}
            value={role}
            onChange={(e) => setRole(e.target.value as 'gerente' | 'funcionario')}
          >
            <option value="funcionario">Funcionário (vê pedidos e marca itens esgotados)</option>
            <option value="gerente">Gerente (decide pedidos e edita o cardápio)</option>
          </select>
        </label>
        <button type="submit" disabled={busy}>
          {busy ? 'Enviando…' : 'Convidar'}
        </button>
      </div>
      {emailError ? (
        <p id={emailErrorId} role="alert" className="error">
          {emailError}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
    </form>
  );
}
