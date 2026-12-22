// Surpresas no painel do restaurante (M8-C painel, D-18 US-45/46/48/49, D19-03).
// Mostra só o que `restaurant_list_surprises` devolve: nenhum nome nem id de usuário é exibido.
import { useEffect, useId, useRef, useState } from 'react';
import { ConfirmDialog, Dialog } from '../components/Dialog';
import type { PanelRole } from '../lib/menu-view';
import {
  DECLINE_REASONS,
  DECLINE_TEXT_MAX,
  acceptSurprise,
  cancelSurpriseByRestaurant,
  canActOnSurprise,
  declineSurprise,
  decideDeadline,
  formatDateTime,
  limitLabel,
  menuItemText,
  reasonLabel,
  recipientText,
  showDecision,
  showRestaurantCancel,
  statusLabel,
  surpriseErrorMessage,
  typeLabel,
  type RestaurantSurprise,
} from '../lib/surprises';

export type SurpriseLoad =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ok'; data: RestaurantSurprise[] };

interface Props {
  load: SurpriseLoad;
  role: PanelRole;
  refreshing: boolean;
  onRefresh: () => void;
  /** Admin: abre a moderação (admin_get_surprise). Ausente para membros do restaurante. */
  onModerate?: (surpriseId: string, button: HTMLButtonElement) => void;
  now?: number;
}

type Pending =
  | { kind: 'accept'; surprise: RestaurantSurprise }
  | { kind: 'decline'; surprise: RestaurantSurprise }
  | { kind: 'cancel'; surprise: RestaurantSurprise };

export function SurpriseBoard({ load, role, refreshing, onRefresh, onModerate, now }: Props) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const submitting = useRef(false);
  const trigger = useRef<HTMLButtonElement | null>(null);
  // Relógio para esconder botões cujo prazo exibido passou (o servidor é quem decide)
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const at = now ?? clock;
  const isAdmin = role === 'admin';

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

  async function run(action: Pending, reason?: string, text?: string) {
    if (submitting.current) return; // proteção contra duplo envio
    submitting.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const id = action.surprise.surprise_id;
      if (action.kind === 'accept') await acceptSurprise(id);
      else if (action.kind === 'decline') await declineSurprise(id, reason ?? '', text);
      else await cancelSurpriseByRestaurant(id, reason ?? '', text);
      setNotice({
        kind: 'ok',
        text: {
          accept: 'Surpresa aceita. Ela fica confirmada para o encontro.',
          decline: 'Surpresa recusada. Quem preparou verá o motivo.',
          cancel: 'Surpresa cancelada.',
        }[action.kind],
      });
      setPending(null);
      trigger.current?.focus();
      onRefresh();
    } catch (e) {
      // O erro aparece no diálogo, que segue aberto; a lista é atualizada (o estado pode ter mudado).
      setError(surpriseErrorMessage(e));
      onRefresh();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="board" aria-labelledby="surpresas-titulo">
      <div className="toolbar">
        <h2 id="surpresas-titulo" tabIndex={-1}>
          Surpresas
        </h2>
        <button
          type="button"
          className="secondary"
          onClick={onRefresh}
          disabled={refreshing || load.state === 'loading'}
        >
          {refreshing ? 'Atualizando…' : 'Atualizar'}
        </button>
      </div>
      <p className="muted">
        Aparecem aqui só as surpresas que o convidado já aceitou. Custos combinados e pagos no
        restaurante.
        {isAdmin
          ? ' Como admin, você modera as observações e pode cancelar com nota; aceitar ou recusar fica com o restaurante.'
          : canActOnSurprise(role)
            ? ''
            : ' Como funcionário, você vê os detalhes para preparar a surpresa; aceitar, recusar ou cancelar fica com o dono e o gerente.'}
      </p>

      <div aria-live="polite">
        {notice ? (
          <p className={notice.kind === 'ok' ? 'success' : 'error'}>{notice.text}</p>
        ) : null}
      </div>

      {load.state === 'loading' ? <p role="status">Carregando surpresas…</p> : null}
      {load.state === 'error' ? (
        <div role="alert" className="notice error-box">
          <p className="error">{load.message}</p>
          <button type="button" className="secondary" onClick={onRefresh}>
            Tentar novamente
          </button>
        </div>
      ) : null}
      {load.state === 'ok' && load.data.length === 0 ? (
        <p className="notice">Nenhuma surpresa para este restaurante.</p>
      ) : null}

      {load.state === 'ok' && load.data.length > 0 ? (
        <ul className="surprises" aria-label="Lista de surpresas">
          {load.data.map((s) => (
            <SurpriseCard
              key={s.surprise_id}
              surprise={s}
              role={role}
              now={at}
              busy={busy}
              onAction={open}
              onModerate={onModerate}
            />
          ))}
        </ul>
      ) : null}

      {pending?.kind === 'accept' ? (
        <ConfirmDialog
          title="Aceitar a surpresa"
          confirmLabel="Aceitar surpresa"
          busy={busy}
          error={error}
          description={
            <p className="muted">
              {recipientText(pending.surprise)} · {typeLabel(pending.surprise.surprise_type)} ·{' '}
              {formatDateTime(pending.surprise.starts_at)}. A equipe se compromete a respeitar os
              limites do convidado. A decisão fica registrada no histórico.
            </p>
          }
          onCancel={close}
          onConfirm={() => void run(pending)}
        />
      ) : null}
      {pending?.kind === 'decline' || pending?.kind === 'cancel' ? (
        <ReasonDialog
          kind={pending.kind}
          surprise={pending.surprise}
          busy={busy}
          error={error}
          onCancel={close}
          onSubmit={(reason, text) => void run(pending, reason, text)}
        />
      ) : null}
    </section>
  );
}

interface CardProps {
  surprise: RestaurantSurprise;
  role: PanelRole;
  now: number;
  busy: boolean;
  onAction: (p: Pending, b: HTMLButtonElement) => void;
  onModerate?: (surpriseId: string, button: HTMLButtonElement) => void;
}

function SurpriseCard({ surprise: s, role, now, busy, onAction, onModerate }: CardProps) {
  const headingId = useId();
  const decide = showDecision(s, role, now);
  const cancel = showRestaurantCancel(s, role, now);
  const limits = s.invitee_limits ?? [];
  const label = recipientText(s);
  const item = menuItemText(s);
  const deadline = decideDeadline(s);
  return (
    <li className="card surprise" aria-labelledby={headingId}>
      <h3 id={headingId}>{label}</h3>
      <p>
        <span className={`badge badge-surprise-${s.status}`}>{statusLabel(s.status)}</span>
      </p>
      <dl className="facts">
        <dt>Encontro</dt>
        <dd>
          <time dateTime={s.starts_at}>{formatDateTime(s.starts_at)}</time>
        </dd>
        {s.status === 'aguardando_restaurante' ? (
          <>
            <dt>Decidir até</dt>
            <dd>
              <time dateTime={deadline.toISOString()}>{formatDateTime(deadline)}</time>{' '}
              <span className="muted">(depois disso a surpresa expira)</span>
            </dd>
          </>
        ) : null}
        {s.status === 'confirmada' ? (
          <>
            <dt>Cancelamento</dt>
            <dd>Possível até o horário do encontro, com motivo.</dd>
          </>
        ) : null}
        {s.surprise_type ? (
          <>
            <dt>Tipo</dt>
            <dd>{typeLabel(s.surprise_type)}</dd>
          </>
        ) : null}
        {(s.attempt ?? 1) > 1 ? (
          <>
            <dt>Tentativa</dt>
            <dd>Nova ideia de quem preparou (a anterior foi recusada pelo restaurante)</dd>
          </>
        ) : null}
        {item ? (
          <>
            <dt>Item do cardápio</dt>
            <dd>
              {item.name ?? <span className="muted">Item escolhido</span>}
              {item.unavailable ? (
                <>
                  {' '}
                  <span className="badge badge-item-unavailable">
                    {item.name ? 'item indisponível' : 'item excluído'}
                  </span>{' '}
                  <span className="muted">
                    {item.name
                      ? '(esgotado ou oculto no cardápio depois da escolha; decida se ainda dá para fazer)'
                      : '(o item foi excluído do cardápio depois da escolha; decida se ainda dá para fazer)'}
                  </span>
                </>
              ) : null}
            </dd>
          </>
        ) : null}
        {s.creator_note ? (
          <>
            <dt>Observação de quem preparou</dt>
            <dd className="quote">{s.creator_note}</dd>
          </>
        ) : null}
        {s.invitee_limits !== null ? (
          <>
            <dt>Limites do convidado</dt>
            <dd>
              {limits.length === 0 ? (
                'Nenhum limite marcado.'
              ) : (
                <ul className="limits">
                  {limits.map((l) => (
                    <li key={l}>{limitLabel(l)}</li>
                  ))}
                </ul>
              )}
            </dd>
          </>
        ) : null}
        {s.invitee_note ? (
          <>
            <dt>Observação do convidado</dt>
            <dd className="quote">{s.invitee_note}</dd>
          </>
        ) : null}
        {s.decline_reason ? (
          <>
            <dt>Motivo do restaurante</dt>
            <dd>
              {reasonLabel(s.decline_reason)}
              {s.decline_text ? ` — ${s.decline_text}` : ''}
            </dd>
          </>
        ) : null}
        {s.decided_at ? (
          <>
            <dt>Decidido em</dt>
            <dd>
              <time dateTime={s.decided_at}>{formatDateTime(s.decided_at)}</time>
            </dd>
          </>
        ) : null}
      </dl>
      {decide || cancel || onModerate ? (
        <div className="actions">
          {decide ? (
            <>
              <button
                type="button"
                disabled={busy}
                aria-label={`Aceitar: ${label}`}
                onClick={(e) => onAction({ kind: 'accept', surprise: s }, e.currentTarget)}
              >
                Aceitar
              </button>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                aria-label={`Recusar: ${label}`}
                onClick={(e) => onAction({ kind: 'decline', surprise: s }, e.currentTarget)}
              >
                Recusar
              </button>
            </>
          ) : null}
          {cancel ? (
            <button
              type="button"
              className="danger"
              disabled={busy}
              aria-label={`Cancelar: ${label}`}
              onClick={(e) => onAction({ kind: 'cancel', surprise: s }, e.currentTarget)}
            >
              Cancelar surpresa
            </button>
          ) : null}
          {onModerate ? (
            <button
              type="button"
              className="secondary"
              aria-label={`Moderar: ${label}`}
              onClick={(e) => onModerate(s.surprise_id, e.currentTarget)}
            >
              Moderar
            </button>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

interface ReasonProps {
  kind: 'decline' | 'cancel';
  surprise: RestaurantSurprise;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (reason: string, text: string) => void;
}

/** Recusa ou cancelamento: motivo da lista fechada (obrigatório) + texto curto opcional (≤ 200, moderado). */
export function ReasonDialog({ kind, surprise, busy, error, onCancel, onSubmit }: ReasonProps) {
  const [reason, setReason] = useState('');
  const [text, setText] = useState('');
  const [touched, setTouched] = useState(false);
  const selectRef = useRef<HTMLSelectElement>(null);
  const selectId = useId();
  const textId = useId();
  const counterId = useId();
  const hintId = useId();
  const missing = reason === '';
  const decline = kind === 'decline';

  return (
    <Dialog
      title={decline ? 'Recusar a surpresa' : 'Cancelar a surpresa confirmada'}
      busy={busy}
      onCancel={onCancel}
      initialFocus={selectRef}
      onSubmit={() => {
        setTouched(true);
        if (missing || busy) return;
        onSubmit(reason, text);
      }}
    >
      <p className="muted">
        {recipientText(surprise)} · {formatDateTime(surprise.starts_at)}.{' '}
        {decline
          ? 'Quem preparou verá o motivo; o convidado vê só que a surpresa não vai acontecer.'
          : 'Quem preparou e o convidado veem o cancelamento no app.'}
      </p>
      <label htmlFor={selectId}>Motivo (obrigatório)</label>
      <select
        id={selectId}
        ref={selectRef}
        value={reason}
        aria-required="true"
        aria-invalid={touched && missing ? true : undefined}
        aria-describedby={touched && missing ? hintId : undefined}
        onChange={(e) => setReason(e.target.value)}
      >
        <option value="">Escolha um motivo</option>
        {DECLINE_REASONS.map((r) => (
          <option key={r.value} value={r.value}>
            {r.label}
          </option>
        ))}
      </select>
      {touched && missing ? (
        <p id={hintId} className="error">
          Escolha um motivo para continuar.
        </p>
      ) : null}
      <label htmlFor={textId}>Explicação para quem preparou (opcional)</label>
      <textarea
        id={textId}
        rows={3}
        maxLength={DECLINE_TEXT_MAX}
        value={text}
        aria-describedby={counterId}
        onChange={(e) => setText(e.target.value.slice(0, DECLINE_TEXT_MAX))}
      />
      <p id={counterId} className="muted counter">
        {text.length}/{DECLINE_TEXT_MAX} · sem contato, links, @, e-mails ou telefones
      </p>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
      <div className="actions">
        <button type="button" className="secondary" onClick={onCancel} disabled={busy}>
          Voltar
        </button>
        <button type="submit" className="danger" disabled={busy}>
          {busy ? 'Aguarde…' : decline ? 'Recusar surpresa' : 'Cancelar surpresa'}
        </button>
      </div>
    </Dialog>
  );
}
