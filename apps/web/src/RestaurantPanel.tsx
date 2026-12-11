import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  DECLINE_REASON_MAX,
  FILTERS,
  REFRESH_MS,
  STATUS_LABEL,
  actorLabel,
  canDecide,
  decideReservation,
  errorMessage,
  formatDateTime,
  getOperatorRestaurants,
  getRequestHistory,
  getRestaurantRequests,
  isPastPending,
  type HistoryEntry,
  type OperatorRestaurant,
  type RestaurantRequest,
  type StatusFilter,
} from './lib/reservations';

interface Props {
  onSignOut: () => void;
}

type Load<T> =
  { state: 'loading' } | { state: 'error'; message: string } | { state: 'ok'; data: T };

export function RestaurantPanel({ onSignOut }: Props) {
  const [restaurants, setRestaurants] = useState<Load<OperatorRestaurant[]>>({ state: 'loading' });
  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const selectId = useId();

  const loadRestaurants = useCallback(() => {
    getOperatorRestaurants()
      .then((data) => {
        setRestaurants({ state: 'ok', data });
        setRestaurantId((current) =>
          current && data.some((r) => r.restaurant_id === current)
            ? current
            : (data[0]?.restaurant_id ?? null),
        );
      })
      .catch((e: unknown) => setRestaurants({ state: 'error', message: errorMessage(e) }));
  }, []);

  useEffect(loadRestaurants, [loadRestaurants]);

  const list = restaurants.state === 'ok' ? restaurants.data : [];
  const current = list.find((r) => r.restaurant_id === restaurantId) ?? null;

  return (
    <main className="panel">
      <header className="panel-header">
        <div>
          <h1>Painel do restaurante</h1>
          {current && list.length === 1 ? <p className="muted">{current.name}</p> : null}
        </div>
        <button type="button" className="secondary" onClick={onSignOut}>
          Sair
        </button>
      </header>

      {restaurants.state === 'loading' ? <p role="status">Carregando restaurantes…</p> : null}
      {restaurants.state === 'error' ? (
        <div role="alert" className="notice error-box">
          <p className="error">{restaurants.message}</p>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setRestaurants({ state: 'loading' });
              loadRestaurants();
            }}
          >
            Tentar novamente
          </button>
        </div>
      ) : null}
      {restaurants.state === 'ok' && list.length === 0 ? (
        <p className="notice">
          Nenhum restaurante vinculado a esta conta. Peça ao admin da plataforma para vincular seu
          acesso.
        </p>
      ) : null}

      {list.length > 1 ? (
        <label htmlFor={selectId} className="inline-label">
          Restaurante
          <select
            id={selectId}
            value={restaurantId ?? ''}
            onChange={(e) => setRestaurantId(e.target.value)}
          >
            {list.map((r) => (
              <option key={r.restaurant_id} value={r.restaurant_id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {restaurantId ? <RequestBoard key={restaurantId} restaurantId={restaurantId} /> : null}
    </main>
  );
}

function RequestBoard({ restaurantId }: { restaurantId: string }) {
  const [filter, setFilter] = useState<StatusFilter>('pending');
  const [requests, setRequests] = useState<Load<RestaurantRequest[]>>({ state: 'loading' });
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [declineError, setDeclineError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [openHistory, setOpenHistory] = useState<string | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);
  const [declining, setDeclining] = useState<RestaurantRequest | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const submitting = useRef(false);
  const loadSeq = useRef(0);
  const declineTrigger = useRef<HTMLButtonElement | null>(null);

  const load = useCallback(() => {
    const seq = ++loadSeq.current;
    getRestaurantRequests(restaurantId, filter)
      .then((data) => {
        if (seq !== loadSeq.current) return;
        setRequests({ state: 'ok', data });
        setRefreshError(null);
        setNow(Date.now());
      })
      .catch((e: unknown) => {
        if (seq !== loadSeq.current) return;
        const message = errorMessage(e);
        // Falha ao atualizar não apaga a última lista: mantém os dados e mostra um aviso.
        setRequests((prev) => (prev.state === 'ok' ? prev : { state: 'error', message }));
        setRefreshError(message);
      })
      .finally(() => {
        if (seq === loadSeq.current) setRefreshing(false);
      });
  }, [restaurantId, filter]);

  // O estado "carregando" é ligado por quem muda o filtro ou pede nova tentativa (eventos).
  useEffect(() => load(), [load]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    load();
  }, [load]);

  // Atualiza a cada 30 s só com a aba visível; ao voltar para a aba, atualiza na hora.
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    const timer = window.setInterval(tick, REFRESH_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [refresh]);

  async function decide(request: RestaurantRequest, confirm: boolean, reason?: string) {
    if (submitting.current) return false; // proteção contra duplo envio
    submitting.current = true;
    setBusyId(request.request_id);
    setNotice(null);
    setDeclineError(null);
    let ok = false;
    try {
      await decideReservation(request.request_id, confirm, reason);
      setNotice({
        kind: 'ok',
        text: `Pedido de ${request.contact_first_name} ${confirm ? 'confirmado' : 'recusado'}.`,
      });
      ok = true;
      return true;
    } catch (e) {
      // Na recusa o erro aparece dentro do diálogo, que continua aberto.
      if (confirm) setNotice({ kind: 'error', text: errorMessage(e) });
      else setDeclineError(errorMessage(e));
      return false;
    } finally {
      submitting.current = false;
      setBusyId(null);
      // GK11-2: recusa que falhou não recarrega a lista (o diálogo segue aberto com o erro).
      if (ok || confirm) {
        setHistoryVersion((v) => v + 1);
        refresh();
      }
    }
  }

  function closeDecline() {
    setDeclining(null);
    setDeclineError(null);
    declineTrigger.current?.focus();
  }

  return (
    <section className="board" aria-label="Pedidos de reserva">
      <div className="toolbar">
        <div className="filters" role="group" aria-label="Filtrar por status">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              className="chip"
              aria-pressed={filter === f.value}
              onClick={() => {
                if (f.value === filter) return;
                setRequests({ state: 'loading' });
                setFilter(f.value);
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="secondary"
          onClick={() => refresh()}
          disabled={refreshing || requests.state === 'loading'}
        >
          {refreshing ? 'Atualizando…' : 'Atualizar'}
        </button>
      </div>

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

      {requests.state === 'ok' && refreshError ? (
        <div role="alert" className="notice warning-box">
          <p>Não foi possível atualizar a lista; mostrando a última carregada. {refreshError}</p>
          <button type="button" className="secondary" onClick={() => refresh()}>
            Tentar novamente
          </button>
        </div>
      ) : null}

      {requests.state === 'loading' ? <p role="status">Carregando pedidos…</p> : null}
      {requests.state === 'error' ? (
        <div role="alert" className="notice error-box">
          <p className="error">{requests.message}</p>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              setRequests({ state: 'loading' });
              load();
            }}
          >
            Tentar novamente
          </button>
        </div>
      ) : null}
      {requests.state === 'ok' && requests.data.length === 0 ? (
        <p className="notice">Nenhum pedido neste filtro.</p>
      ) : null}

      {requests.state === 'ok' && requests.data.length > 0 ? (
        <table className="requests">
          <thead>
            <tr>
              <th scope="col">Nome</th>
              <th scope="col">Pessoas</th>
              <th scope="col">Data e horário</th>
              <th scope="col">Status</th>
              <th scope="col">Ações</th>
            </tr>
          </thead>
          <tbody>
            {requests.data.map((r) => {
              const past = isPastPending(r, now);
              const decidable = canDecide(r, now);
              const historyOpen = openHistory === r.request_id;
              return (
                <RequestRow
                  key={r.request_id}
                  request={r}
                  past={past}
                  decidable={decidable}
                  busy={busyId !== null}
                  historyOpen={historyOpen}
                  historyVersion={historyVersion}
                  onConfirm={() => void decide(r, true)}
                  onDecline={(button) => {
                    declineTrigger.current = button;
                    setDeclining(r);
                  }}
                  onToggleHistory={() => setOpenHistory(historyOpen ? null : r.request_id)}
                />
              );
            })}
          </tbody>
        </table>
      ) : null}

      {declining ? (
        <DeclineDialog
          request={declining}
          busy={busyId !== null}
          error={declineError}
          onCancel={closeDecline}
          onSubmit={async (reason) => {
            const ok = await decide(declining, false, reason);
            if (ok) closeDecline();
          }}
        />
      ) : null}
    </section>
  );
}

interface RowProps {
  request: RestaurantRequest;
  past: boolean;
  decidable: boolean;
  busy: boolean;
  historyOpen: boolean;
  historyVersion: number;
  onConfirm: () => void;
  onDecline: (button: HTMLButtonElement) => void;
  onToggleHistory: () => void;
}

function RequestRow(props: RowProps) {
  const { request: r, past, decidable, busy, historyOpen } = props;
  const historyId = `historico-${r.request_id}`;
  return (
    <>
      <tr>
        <td>{r.contact_first_name}</td>
        <td>{r.party_size}</td>
        <td>
          <time dateTime={r.starts_at}>{formatDateTime(r.starts_at)}</time>
        </td>
        <td>
          <span className={`badge badge-${r.status}`}>{STATUS_LABEL[r.status]}</span>
          {past ? <span className="badge badge-past">horário passou</span> : null}
          {r.status === 'declined' && r.decline_reason ? (
            <p className="reason">Motivo: {r.decline_reason}</p>
          ) : null}
        </td>
        <td>
          <div className="actions">
            {decidable ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={props.onConfirm}
                  aria-label={`Confirmar pedido de ${r.contact_first_name}`}
                >
                  Confirmar
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={(e) => props.onDecline(e.currentTarget)}
                  aria-label={`Recusar pedido de ${r.contact_first_name}`}
                >
                  Recusar
                </button>
              </>
            ) : null}
            <button
              type="button"
              className="link"
              aria-expanded={historyOpen}
              aria-controls={historyOpen ? historyId : undefined}
              onClick={props.onToggleHistory}
            >
              {historyOpen ? 'Ocultar histórico' : 'Histórico'}
            </button>
          </div>
        </td>
      </tr>
      {historyOpen ? (
        <tr className="history-row">
          <td colSpan={5} id={historyId}>
            <HistoryPanel requestId={r.request_id} version={props.historyVersion} />
          </td>
        </tr>
      ) : null}
    </>
  );
}

function HistoryPanel({ requestId, version }: { requestId: string; version: number }) {
  const [history, setHistory] = useState<Load<HistoryEntry[]>>({ state: 'loading' });

  useEffect(() => {
    let alive = true;
    getRequestHistory(requestId)
      .then((data) => alive && setHistory({ state: 'ok', data }))
      .catch((e: unknown) => alive && setHistory({ state: 'error', message: errorMessage(e) }));
    return () => {
      alive = false;
    };
  }, [requestId, version]);

  if (history.state === 'loading') return <p role="status">Carregando histórico…</p>;
  if (history.state === 'error')
    return (
      <p role="alert" className="error">
        {history.message}
      </p>
    );
  if (history.data.length === 0) return <p className="muted">Sem histórico.</p>;
  return (
    <ol className="history" aria-label="Histórico do pedido">
      {history.data.map((h, i) => (
        <li key={`${h.at}-${i}`}>
          <strong>
            {h.from_status ? `${STATUS_LABEL[h.from_status]} → ` : 'Criado: '}
            {STATUS_LABEL[h.to_status]}
          </strong>{' '}
          · {actorLabel(h.actor)} · <time dateTime={h.at}>{formatDateTime(h.at)}</time>
        </li>
      ))}
    </ol>
  );
}

interface DialogProps {
  request: RestaurantRequest;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (reason: string) => Promise<void>;
}

const FOCUSABLE =
  'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

function DeclineDialog({ request, busy, error, onCancel, onSubmit }: DialogProps) {
  const [reason, setReason] = useState('');
  const titleId = useId();
  const reasonId = useId();
  const counterId = useId();
  const textRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => textRef.current?.focus(), []);

  function submit(event: FormEvent) {
    event.preventDefault();
    void onSubmit(reason);
  }

  return (
    // GK11-3: clicar no fundo (fora do diálogo) fecha, como Esc e "Voltar".
    <div
      className="backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <form
        className="card dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onSubmit={submit}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            if (!busy) onCancel();
            return;
          }
          if (e.key !== 'Tab') return;
          // Mantém o foco dentro do diálogo (Tab e Shift+Tab circulam).
          const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE));
          const first = items[0];
          const last = items[items.length - 1];
          if (!first || !last) {
            e.preventDefault();
            return;
          }
          const active = document.activeElement;
          if (e.shiftKey && (active === first || !e.currentTarget.contains(active))) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && (active === last || !e.currentTarget.contains(active))) {
            e.preventDefault();
            first.focus();
          }
        }}
      >
        <h2 id={titleId}>Recusar pedido de {request.contact_first_name}</h2>
        <p className="muted">{formatDateTime(request.starts_at)}</p>
        <label htmlFor={reasonId}>Motivo (opcional)</label>
        <textarea
          id={reasonId}
          ref={textRef}
          rows={3}
          maxLength={DECLINE_REASON_MAX}
          value={reason}
          aria-describedby={counterId}
          onChange={(e) => setReason(e.target.value.slice(0, DECLINE_REASON_MAX))}
        />
        <p id={counterId} className="muted counter">
          {reason.length}/{DECLINE_REASON_MAX}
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
          <button type="submit" disabled={busy}>
            {busy ? 'Aguarde…' : 'Recusar pedido'}
          </button>
        </div>
      </form>
    </div>
  );
}
