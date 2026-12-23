import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ConfirmDialog } from '../components/Dialog';
import { NOTE_MAX, adminErrorMessage, formatDateTime } from '../lib/admin';
import {
  clearReview,
  commentTargetLabel,
  daysRemaining,
  daysRemainingLabel,
  getProfileContent,
  kindLabel,
  listReviewQueue,
  moderateContent,
  paginate,
  pendingKey,
  shortId,
  targetFor,
  type ModerationTarget,
  type PendingItem,
  type ProfileContent,
  type UserInReview,
} from '../lib/moderation';
import { LoadStatus, Notice } from './LoadStatus';
import { useLoad } from './useLoad';

type NoticeState = { kind: 'ok' | 'error'; text: string } | null;

/** Ação aguardando confirmação: ocultar/aprovar um conteúdo ou liberar a revisão de uma conta. */
type PendingAction =
  | { kind: 'moderate'; target: ModerationTarget; hide: boolean; what: string; text: string | null }
  | { kind: 'clear'; userId: string };

/**
 * Moderação de conteúdo (Marco 9, US-70 parte texto; áudio ADIADO, D-23): fila de pendentes, contas em
 * revisão (M9A1-03) e conteúdo atual de uma conta. Autorização e auditoria são do banco.
 */
export function ModerationTab({ initialUserId }: { initialUserId: string | null }) {
  const [userId, setUserId] = useState<string | null>(initialUserId);
  const [notice, setNotice] = useState<NoticeState>(null);
  const openButton = useRef<HTMLButtonElement | null>(null);
  const { load, reload, retry } = useLoad(listReviewQueue);
  const [pendingPage, setPendingPage] = useState(1);
  const [reviewPage, setReviewPage] = useState(1);
  // QA42-3: relógio do "Restam" renovado a cada recarga ("Atualizar", ação concluída ou volta da conta)
  const [now, setNow] = useState(() => new Date());
  const refresh = useCallback(() => {
    setNow(new Date());
    reload();
  }, [reload]);
  const actions = useModerationActions((text) => {
    setNotice({ kind: 'ok', text });
    refresh();
  });

  const openContent = (id: string, button: HTMLButtonElement) => {
    openButton.current = button;
    setNotice(null);
    setUserId(id);
  };

  return (
    <>
      {userId ? (
        <ContentView
          userId={userId}
          onChanged={refresh}
          onBack={() => {
            setUserId(null);
            // QA #48 P3-2: a volta da conta também renova a fila e o relógio do "Restam"
            refresh();
            requestAnimationFrame(() => openButton.current?.focus());
          }}
        />
      ) : null}
      <section className="board" aria-labelledby="moderacao-titulo" hidden={userId !== null}>
        <div className="toolbar">
          <h2 id="moderacao-titulo">Moderação de conteúdo</h2>
          <button type="button" className="secondary" onClick={refresh}>
            Atualizar
          </button>
        </div>
        <p className="muted">
          Conteúdo pendente nasce oculto (conta em revisão ou texto igual a um já ocultado) e só
          aparece para outras pessoas depois de aprovado. Toda leitura e ação é registrada na
          auditoria.
        </p>
        <Notice notice={userId ? null : notice} />
        <LoadStatus
          load={load}
          loadingText="Carregando fila de moderação…"
          emptyText=""
          isEmpty={() => false}
          onRetry={retry}
        />
        {load.state === 'ok' ? (
          <>
            <PendingList
              items={load.data.pending}
              page={pendingPage}
              onPage={setPendingPage}
              busy={actions.busy}
              onAction={actions.open}
              onOpenContent={openContent}
            />
            <ReviewList
              users={load.data.users_in_review}
              now={now}
              page={reviewPage}
              onPage={setReviewPage}
              busy={actions.busy}
              onAction={actions.open}
              onOpenContent={openContent}
            />
          </>
        ) : null}
      </section>
      {actions.dialog}
    </>
  );
}

// ---------------------------------------------------------------------------
// Ações com confirmação (compartilhadas pela fila e pelo conteúdo da conta)
// ---------------------------------------------------------------------------
function useModerationActions(onDone: (text: string) => void) {
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submitting = useRef(false);
  const trigger = useRef<HTMLButtonElement | null>(null);

  const open = useCallback((action: PendingAction, button: HTMLButtonElement) => {
    trigger.current = button;
    setError(null);
    setPending(action);
  }, []);

  function close() {
    setPending(null);
    setError(null);
    trigger.current?.focus();
  }

  async function run(action: PendingAction, note: string) {
    if (submitting.current) return; // proteção contra duplo envio
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      let text: string;
      if (action.kind === 'clear') {
        await clearReview(action.userId, note);
        text = 'Revisão encerrada. Conteúdo já pendente continua na fila.';
      } else {
        await moderateContent(action.target, action.hide, note);
        text = action.hide ? 'Conteúdo ocultado.' : 'Conteúdo aprovado.';
      }
      setPending(null);
      onDone(text);
      // o botão que abriu pode sumir com a atualização (item saiu da fila); se ainda existir, recebe o foco
      requestAnimationFrame(() => {
        if (trigger.current?.isConnected) trigger.current.focus();
      });
    } catch (e) {
      setError(adminErrorMessage(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  let dialog: ReactNode = null;
  if (pending) {
    const hide = pending.kind === 'moderate' && pending.hide;
    dialog = (
      <ConfirmDialog
        title={
          pending.kind === 'clear'
            ? 'Encerrar revisão da conta'
            : hide
              ? `Ocultar ${pending.what.toLowerCase()}`
              : `Aprovar ${pending.what.toLowerCase()}`
        }
        confirmLabel={pending.kind === 'clear' ? 'Encerrar revisão' : hide ? 'Ocultar' : 'Aprovar'}
        danger={hide}
        busy={busy}
        error={error}
        description={
          <>
            {pending.kind === 'moderate' && pending.text ? (
              <p className="quote">{pending.text}</p>
            ) : null}
            <p className="muted">
              {pending.kind === 'clear'
                ? `Conta ${shortId(pending.userId)}: o conteúdo novo deixa de nascer oculto. O que já está pendente continua na fila. `
                : hide
                  ? 'O conteúdo deixa de aparecer para outras pessoas e a conta fica em revisão por 30 dias. '
                  : 'O conteúdo volta a aparecer para quem pode ver o perfil. '}
              A ação é registrada na auditoria.
            </p>
          </>
        }
        note={{ label: 'Nota', required: hide, max: NOTE_MAX }}
        onCancel={close}
        onConfirm={(note) => void run(pending, note)}
      />
    );
  }

  return { open, busy, dialog };
}

// ---------------------------------------------------------------------------
// Fila de pendentes
// ---------------------------------------------------------------------------
interface ListProps {
  page: number;
  onPage: (p: number) => void;
  busy: boolean;
  onAction: (a: PendingAction, b: HTMLButtonElement) => void;
  onOpenContent: (userId: string, b: HTMLButtonElement) => void;
}

function PendingList({
  items,
  page,
  onPage,
  busy,
  onAction,
  onOpenContent,
}: ListProps & {
  items: PendingItem[];
}) {
  const current = paginate(items, page);
  return (
    <section className="board" aria-labelledby="pendentes-titulo">
      <h3 id="pendentes-titulo">Conteúdo pendente ({current.total})</h3>
      {current.total === 0 ? (
        <p className="notice">Nenhum conteúdo pendente de revisão.</p>
      ) : (
        <>
          <table className="requests">
            <thead>
              <tr>
                <th scope="col">Tipo</th>
                <th scope="col">Texto</th>
                <th scope="col">Pendente desde</th>
                <th scope="col">Conta</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {current.items.map((item) => {
                const what = kindLabel(item.kind);
                const target = targetFor(item);
                return (
                  <tr key={pendingKey(item)}>
                    <td>{what}</td>
                    <td className="quote-cell">{item.text ?? 'Sem texto.'}</td>
                    <td>
                      {item.created_at ? (
                        <time dateTime={item.created_at}>{formatDateTime(item.created_at)}</time>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      <span title={item.user_id}>{shortId(item.user_id)}</span>
                    </td>
                    <td>
                      <div className="actions">
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Aprovar ${what.toLowerCase()} da conta ${shortId(item.user_id)}`}
                          onClick={(e) =>
                            onAction(
                              { kind: 'moderate', target, hide: false, what, text: item.text },
                              e.currentTarget,
                            )
                          }
                        >
                          Aprovar
                        </button>
                        <button
                          type="button"
                          className="danger"
                          disabled={busy}
                          aria-label={`Ocultar ${what.toLowerCase()} da conta ${shortId(item.user_id)}`}
                          onClick={(e) =>
                            onAction(
                              { kind: 'moderate', target, hide: true, what, text: item.text },
                              e.currentTarget,
                            )
                          }
                        >
                          Ocultar
                        </button>
                        {/* QA42-2: também no jogo (user_id é o autor da resposta) */}
                        <button
                          type="button"
                          className="link"
                          aria-label={`Ver conteúdo da conta ${shortId(item.user_id)}`}
                          onClick={(e) => onOpenContent(item.user_id, e.currentTarget)}
                        >
                          Ver conta
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Pager label="Páginas do conteúdo pendente" page={current} onPage={onPage} />
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Contas em revisão (M9A1-03)
// ---------------------------------------------------------------------------
function ReviewList({
  users,
  now,
  page,
  onPage,
  busy,
  onAction,
  onOpenContent,
}: ListProps & {
  users: UserInReview[];
  now: Date;
}) {
  const current = paginate(users, page);
  return (
    <section className="board" aria-labelledby="revisao-titulo">
      <h3 id="revisao-titulo">Contas em revisão ({current.total})</h3>
      <p className="muted">
        A revisão dura 30 dias desde a última ocultação. Enquanto ela durar, texto novo ou editado
        da conta nasce pendente.
      </p>
      {current.total === 0 ? (
        <p className="notice">Nenhuma conta em revisão.</p>
      ) : (
        <>
          <table className="requests">
            <thead>
              <tr>
                <th scope="col">Conta</th>
                <th scope="col">Última ocultação</th>
                <th scope="col">Revisão até</th>
                <th scope="col">Restam</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {current.items.map((u) => (
                <tr key={u.user_id}>
                  <td>
                    <span title={u.user_id}>{shortId(u.user_id)}</span>
                  </td>
                  <td>
                    <time dateTime={u.last_hide_at}>{formatDateTime(u.last_hide_at)}</time>
                  </td>
                  <td>
                    <time dateTime={u.review_until}>{formatDateTime(u.review_until)}</time>
                  </td>
                  <td>{daysRemainingLabel(daysRemaining(u.review_until, now))}</td>
                  <td>
                    <div className="actions">
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy}
                        aria-label={`Encerrar revisão da conta ${shortId(u.user_id)}`}
                        onClick={(e) =>
                          onAction({ kind: 'clear', userId: u.user_id }, e.currentTarget)
                        }
                      >
                        Encerrar revisão
                      </button>
                      <button
                        type="button"
                        className="link"
                        aria-label={`Ver conteúdo da conta ${shortId(u.user_id)}`}
                        onClick={(e) => onOpenContent(u.user_id, e.currentTarget)}
                      >
                        Ver conta
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager label="Páginas das contas em revisão" page={current} onPage={onPage} />
        </>
      )}
    </section>
  );
}

function Pager({
  label,
  page,
  onPage,
}: {
  label: string;
  page: { page: number; pages: number };
  onPage: (p: number) => void;
}) {
  if (page.pages <= 1) return null;
  return (
    <nav aria-label={label} className="actions">
      <button
        type="button"
        className="secondary"
        disabled={page.page <= 1}
        onClick={() => onPage(page.page - 1)}
      >
        Anterior
      </button>
      <span aria-live="polite">
        Página {page.page} de {page.pages}
      </span>
      <button
        type="button"
        className="secondary"
        disabled={page.page >= page.pages}
        onClick={() => onPage(page.page + 1)}
      >
        Próxima
      </button>
    </nav>
  );
}

// ---------------------------------------------------------------------------
// Conteúdo atual de uma conta (admin_get_profile_content, leitura auditada)
// ---------------------------------------------------------------------------
interface ContentProps {
  userId: string;
  onBack: () => void;
  onChanged: () => void;
}

function ContentView({ userId, onBack, onChanged }: ContentProps) {
  const loader = useCallback(() => getProfileContent(userId), [userId]);
  const { load, reload, retry } = useLoad(loader);
  const [notice, setNotice] = useState<NoticeState>(null);
  const actions = useModerationActions((text) => {
    setNotice({ kind: 'ok', text });
    reload();
    onChanged();
  });

  return (
    <section className="board" aria-labelledby="conteudo-titulo">
      <div className="toolbar">
        <h2 id="conteudo-titulo">Conteúdo da conta {shortId(userId)}</h2>
        <button type="button" className="secondary" onClick={onBack}>
          Voltar à moderação
        </button>
      </div>
      <p className="muted">
        Conteúdo atual do perfil (não é a cópia da denúncia). A leitura é registrada na auditoria.
      </p>
      <Notice notice={notice} />
      <LoadStatus
        load={load}
        loadingText="Carregando conteúdo da conta…"
        emptyText=""
        isEmpty={() => false}
        onRetry={retry}
      />
      {load.state === 'ok' ? (
        <ContentBody content={load.data} busy={actions.busy} onAction={actions.open} />
      ) : null}
      {actions.dialog}
    </section>
  );
}

interface Row {
  key: string;
  what: string;
  label: string;
  text: string | null;
  hidden: boolean;
  note: string | null;
  target: ModerationTarget;
}

function contentRows(c: ProfileContent): Row[] {
  const rows: Row[] = [];
  if (c.bio?.text) {
    rows.push({
      key: 'bio',
      what: 'Bio',
      label: 'Bio',
      text: c.bio.text,
      hidden: c.bio.hidden,
      note: c.bio.hidden_note,
      target: { kind: 'bio', id: c.user_id },
    });
  }
  if (c.profession?.text) {
    rows.push({
      key: 'profissao',
      what: 'Profissão',
      label: 'Profissão',
      text: c.profession.text,
      hidden: c.profession.hidden,
      note: c.profession.hidden_note,
      target: { kind: 'profissao', id: c.user_id },
    });
  }
  for (const p of c.prompts) {
    // áudio ADIADO (D-23): só respostas em texto são moderadas aqui
    if (p.kind !== 'texto') continue;
    rows.push({
      key: `resposta:${p.id}`,
      what: 'Resposta do perfil',
      label: p.prompt,
      text: p.answer,
      hidden: p.hidden,
      note: p.hidden_note,
      target: { kind: 'resposta', id: p.id },
    });
  }
  for (const cm of c.comments_sent) {
    rows.push({
      key: `comentario:${cm.id}`,
      what: 'Comentário da curtida',
      label: `Comentário enviado (curtida em ${commentTargetLabel(cm.target_kind)})`,
      text: cm.comment,
      hidden: cm.hidden,
      note: cm.hidden_note,
      target: { kind: 'comentario', id: cm.id },
    });
  }
  return rows;
}

function ContentBody({
  content,
  busy,
  onAction,
}: {
  content: ProfileContent;
  busy: boolean;
  onAction: (a: PendingAction, b: HTMLButtonElement) => void;
}) {
  const rows = contentRows(content);
  if (rows.length === 0) return <p className="notice">Esta conta não tem texto livre no perfil.</p>;
  return (
    <ul className="evidence">
      {rows.map((r) => (
        <li key={r.key}>
          <strong>{r.label}</strong>{' '}
          <span className={`badge ${r.hidden ? 'badge-declined' : 'badge-confirmed'}`}>
            {r.hidden ? 'Oculto' : 'Visível'}
          </span>
          <p>{r.text ?? 'Sem texto.'}</p>
          {r.hidden && r.note ? <p className="muted">Nota: {r.note}</p> : null}
          <div className="actions">
            <button
              type="button"
              className={r.hidden ? undefined : 'danger'}
              disabled={busy}
              aria-label={`${r.hidden ? 'Aprovar' : 'Ocultar'}: ${r.label}`}
              onClick={(e) =>
                onAction(
                  {
                    kind: 'moderate',
                    target: r.target,
                    hide: !r.hidden,
                    what: r.what,
                    text: r.text,
                  },
                  e.currentTarget,
                )
              }
            >
              {r.hidden ? 'Aprovar' : 'Ocultar'}
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
