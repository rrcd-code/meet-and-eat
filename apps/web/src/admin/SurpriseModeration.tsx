// Moderação da surpresa pelo admin (M8C-03/05/10): ocultar/reexibir observações e cancelar com nota.
// O admin NÃO aceita nem recusa pelo restaurante. Leitura auditada no servidor (admin_get_surprise).
// Os ids de usuário que a RPC devolve nunca são exibidos.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '../components/Dialog';
import {
  ADMIN_NOTE_MAX,
  NOTE_FIELD_LABEL,
  actorLabel,
  adminCancelSurprise,
  adminGetSurprise,
  adminModerateNote,
  formatDateTime,
  isOpenStatus,
  limitLabel,
  reasonLabel,
  statusLabel,
  surpriseErrorMessage,
  typeLabel,
  type AdminSurprise,
  type NoteField,
} from '../lib/surprises';

type Load =
  { state: 'loading' } | { state: 'error'; message: string } | { state: 'ok'; data: AdminSurprise };

type Pending = { kind: 'hide' | 'show'; field: NoteField } | { kind: 'cancel' };

interface Props {
  surpriseId: string;
  onBack?: () => void;
  backLabel?: string;
  /** Avisa quem abriu (ex.: recarregar a lista do painel). */
  onChanged?: () => void;
  /** Nível do título (GK36-3): 2 na tela própria; embutida sob um h3 (denúncia), 4. Subtítulos usam +1. */
  headingLevel?: 2 | 3 | 4;
}

type Heading = 'h2' | 'h3' | 'h4' | 'h5';

export function SurpriseModeration({
  surpriseId,
  onBack,
  backLabel,
  onChanged,
  headingLevel = 2,
}: Props) {
  const Title = `h${headingLevel}` as Heading;
  const Sub = `h${headingLevel + 1}` as Heading;
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const submitting = useRef(false);
  const trigger = useRef<HTMLButtonElement | null>(null);

  const reload = useCallback(() => {
    adminGetSurprise(surpriseId)
      .then((data) => setLoad({ state: 'ok', data }))
      .catch((e: unknown) => setLoad({ state: 'error', message: surpriseErrorMessage(e) }));
  }, [surpriseId]);

  useEffect(reload, [reload]);
  // Ao abrir, o foco vai para o título (a lista que tinha o botão "Moderar" sai da tela)
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => titleRef.current?.focus(), []);

  function open(next: Pending, button: HTMLButtonElement) {
    trigger.current = button;
    setError(null);
    setPending(next);
  }

  function close() {
    setPending(null);
    setError(null);
    trigger.current?.focus();
  }

  async function run(action: Pending, note: string) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      if (action.kind === 'cancel') await adminCancelSurprise(surpriseId, note);
      else await adminModerateNote(surpriseId, action.field, action.kind === 'hide', note);
      setNotice(
        action.kind === 'cancel'
          ? 'Surpresa cancelada pela moderação.'
          : action.kind === 'hide'
            ? `${NOTE_FIELD_LABEL[action.field]} ocultada.`
            : `${NOTE_FIELD_LABEL[action.field]} reexibida.`,
      );
      setPending(null);
      trigger.current?.focus();
      reload();
      onChanged?.();
    } catch (e) {
      setError(surpriseErrorMessage(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="board" aria-labelledby="moderacao-surpresa-titulo">
      <div className="toolbar">
        <Title id="moderacao-surpresa-titulo" ref={titleRef} tabIndex={-1}>
          Moderação da surpresa
        </Title>
        {onBack ? (
          <button type="button" className="secondary" onClick={onBack}>
            {backLabel ?? 'Voltar'}
          </button>
        ) : null}
      </div>
      <p className="muted">
        Leitura registrada na auditoria. Aceitar ou recusar a surpresa fica com o restaurante.
      </p>
      <div aria-live="polite">{notice ? <p className="success">{notice}</p> : null}</div>
      {load.state === 'loading' ? <p role="status">Carregando surpresa…</p> : null}
      {load.state === 'error' ? (
        <div role="alert" className="notice error-box">
          <p className="error">{load.message}</p>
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
      ) : null}
      {load.state === 'ok' ? <Body s={load.data} busy={busy} onAction={open} Sub={Sub} /> : null}

      {pending ? (
        <ConfirmDialog
          title={
            pending.kind === 'cancel'
              ? 'Cancelar a surpresa (moderação)'
              : `${pending.kind === 'hide' ? 'Ocultar' : 'Reexibir'}: ${NOTE_FIELD_LABEL[pending.field].toLowerCase()}`
          }
          confirmLabel={
            pending.kind === 'cancel'
              ? 'Cancelar surpresa'
              : pending.kind === 'hide'
                ? 'Ocultar'
                : 'Reexibir'
          }
          danger={pending.kind !== 'show'}
          busy={busy}
          error={error}
          description={
            <p className="muted">
              {pending.kind === 'cancel'
                ? 'A surpresa vai para cancelada com ator admin. Não há como desfazer.'
                : pending.kind === 'hide'
                  ? 'O texto deixa de aparecer para o restaurante. A ação é auditada.'
                  : 'O texto volta a aparecer para o restaurante. A ação é auditada.'}
            </p>
          }
          note={{ label: 'Nota', required: pending.kind !== 'show', max: ADMIN_NOTE_MAX }}
          onCancel={close}
          onConfirm={(note) => void run(pending, note)}
        />
      ) : null}
    </section>
  );
}

function Body({
  s,
  Sub,
  busy,
  onAction,
}: {
  s: AdminSurprise;
  Sub: Heading;
  busy: boolean;
  onAction: (p: Pending, b: HTMLButtonElement) => void;
}) {
  const notes: { field: NoteField; text: string | null; hidden: boolean }[] = [
    { field: 'criador', text: s.creator_note, hidden: s.creator_note_hidden },
    { field: 'convidado', text: s.invitee_note, hidden: s.invitee_note_hidden },
    { field: 'restaurante', text: s.decline_text, hidden: s.decline_text_hidden },
  ];
  return (
    <div className="detail">
      <dl className="facts">
        <dt>Status</dt>
        <dd>{statusLabel(s.status)}</dd>
        <dt>Tipo</dt>
        <dd>{typeLabel(s.type)}</dd>
        {(s.attempt ?? 1) > 1 ? (
          <>
            <dt>Tentativa</dt>
            <dd>2ª ideia (a anterior foi recusada pelo restaurante)</dd>
          </>
        ) : null}
        {s.menu_item_id || s.menu_item_unavailable ? (
          <>
            <dt>Item do cardápio</dt>
            <dd>
              {s.menu_item_id ? 'Escolhido' : 'Escolhido e excluído'}
              {s.menu_item_unavailable ? (
                <>
                  {' '}
                  <span className="badge badge-item-unavailable">
                    {s.menu_item_id ? 'item indisponível' : 'item excluído'}
                  </span>
                </>
              ) : null}
            </dd>
          </>
        ) : null}
        <dt>Encontro</dt>
        <dd>
          <time dateTime={s.starts_at}>{formatDateTime(s.starts_at)}</time>
        </dd>
        <dt>Limites do convidado</dt>
        <dd>
          {s.invitee_limits.length === 0
            ? 'Nenhum.'
            : s.invitee_limits.map((l) => limitLabel(l)).join('; ')}
        </dd>
        {s.decline_reason ? (
          <>
            <dt>Motivo do restaurante</dt>
            <dd>{reasonLabel(s.decline_reason)}</dd>
          </>
        ) : null}
      </dl>

      <Sub>Observações</Sub>
      <ul className="moderation-notes">
        {notes.map((n) => (
          <li key={n.field}>
            <strong>{NOTE_FIELD_LABEL[n.field]}</strong>{' '}
            {n.hidden ? <span className="badge badge-cancelled">Oculta pela moderação</span> : null}
            {n.text ? <p className="quote">{n.text}</p> : <p className="muted">Sem texto.</p>}
            {n.text ? (
              <button
                type="button"
                className="secondary"
                disabled={busy}
                aria-label={`${n.hidden ? 'Reexibir' : 'Ocultar'} ${NOTE_FIELD_LABEL[n.field].toLowerCase()}`}
                onClick={(e) =>
                  onAction({ kind: n.hidden ? 'show' : 'hide', field: n.field }, e.currentTarget)
                }
              >
                {n.hidden ? 'Reexibir' : 'Ocultar'}
              </button>
            ) : null}
          </li>
        ))}
      </ul>

      <Sub>Histórico</Sub>
      {s.history.length === 0 ? (
        <p className="muted">Sem histórico.</p>
      ) : (
        <ol className="history" aria-label="Histórico da surpresa">
          {s.history.map((h, i) => (
            <li key={`${h.at}-${i}`}>
              <strong>
                {h.from ? `${statusLabel(h.from)} → ` : 'Criada: '}
                {statusLabel(h.to)}
              </strong>{' '}
              · {actorLabel(h.actor)} · <time dateTime={h.at}>{formatDateTime(h.at)}</time>
            </li>
          ))}
        </ol>
      )}

      {isOpenStatus(s.status) ? (
        <div className="actions">
          <button
            type="button"
            className="danger"
            disabled={busy}
            onClick={(e) => onAction({ kind: 'cancel' }, e.currentTarget)}
          >
            Cancelar surpresa (moderação)
          </button>
        </div>
      ) : null}
    </div>
  );
}
