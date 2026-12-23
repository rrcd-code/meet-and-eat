import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Dialog } from './components/Dialog';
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
import { canDecideReservations, roleLabel, type PanelRole } from './lib/menu-view';
import { canSeeTeam } from './lib/team-view';
import { CoverBoard } from './panel/CoverBoard';
import { LeaveRestaurant } from './panel/LeaveRestaurant';
import { MenuBoard } from './panel/MenuBoard';
import { MyInvitations } from './panel/MyInvitations';
import { SurpriseBoard } from './panel/SurpriseBoard';
import { TeamBoard } from './panel/TeamBoard';
import { useSurprises } from './panel/useSurprises';
import { SurpriseModeration } from './admin/SurpriseModeration';
import {
  latestSurpriseFor,
  pendingCount,
  statusLabel,
  type RestaurantSurprise,
} from './lib/surprise-view';

interface Props {
  /** Operador: cabeçalho próprio com "Sair". Admin (M4-11): embutido na área admin, sem cabeçalho. */
  onSignOut?: () => void;
  mode?: 'operator' | 'admin';
  /** Id de quem está logado (marca "você" na equipe e permite "Sair do restaurante"). */
  currentUserId?: string | null;
}

type Section = 'pedidos' | 'surpresas' | 'cardapio' | 'capa' | 'equipe';

type Load<T> =
  { state: 'loading' } | { state: 'error'; message: string } | { state: 'ok'; data: T };

export function RestaurantPanel({ onSignOut, mode = 'operator', currentUserId = null }: Props) {
  const isAdmin = mode === 'admin';
  const [restaurants, setRestaurants] = useState<Load<OperatorRestaurant[]>>({ state: 'loading' });
  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [section, setSection] = useState<Section>('pedidos');
  const [moderating, setModerating] = useState<string | null>(null);
  // GK32-1: aviso de sucesso depois de sair de um restaurante; recebe o foco (o botão que abriu some)
  const [leftNotice, setLeftNotice] = useState<string | null>(null);
  const leftNoticeRef = useRef<HTMLParagraphElement>(null);
  const selectId = useId();

  useEffect(() => {
    if (leftNotice) leftNoticeRef.current?.focus();
  }, [leftNotice]);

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
  // Sem papel na resposta: menor privilégio (só leitura). O servidor decide de qualquer forma (M8A-10).
  const role: PanelRole | null = current
    ? (current.member_role ?? (isAdmin ? 'admin' : 'funcionario'))
    : null;
  // Membro do restaurante: carrega sempre (badge) e atualiza a cada 30 s. Admin: só ao abrir a seção, sem
  // atualização automática, porque cada leitura dele é auditada (GK PR #34 P3-1).
  const surprises = useSurprises(
    restaurantId,
    role !== null && (!isAdmin || section === 'surpresas'),
    !isAdmin,
  );
  const surpriseList = surprises.load.state === 'ok' ? surprises.load.data : [];
  const pendingSurprises = pendingCount(surpriseList);
  const sections: { value: Section; label: string; badge?: number }[] = [
    { value: 'pedidos', label: 'Pedidos' },
    { value: 'surpresas', label: 'Surpresas', badge: isAdmin ? 0 : pendingSurprises },
    { value: 'cardapio', label: 'Cardápio' },
    { value: 'capa', label: 'Capa' },
    ...(canSeeTeam(role) ? [{ value: 'equipe' as const, label: 'Equipe' }] : []),
  ];
  const activeSection = sections.some((s) => s.value === section) ? section : 'pedidos';

  function onLeft(name: string) {
    setSection('pedidos');
    setModerating(null);
    setLeftNotice(name ? `Você saiu de ${name}.` : 'Você saiu do restaurante.');
    loadRestaurants();
  }

  const Container = isAdmin ? 'section' : 'main';
  return (
    <Container className="panel" aria-label={isAdmin ? 'Painel do restaurante' : undefined}>
      {isAdmin ? (
        <p className="muted">
          Como admin, você vê os pedidos de qualquer restaurante ativo e pode decidir por ele (ação
          auditada).
        </p>
      ) : (
        <header className="panel-header">
          <div>
            <h1>Painel do restaurante</h1>
            {current && list.length === 1 ? <p className="muted">{current.name}</p> : null}
            {role && role !== 'admin' ? (
              <p className="muted">
                Seu papel: <strong>{roleLabel(role)}</strong>
              </p>
            ) : null}
            {current && role && currentUserId ? (
              <LeaveRestaurant
                key={current.restaurant_id}
                restaurantId={current.restaurant_id}
                restaurantName={current.name}
                role={role}
                currentUserId={currentUserId}
                onLeft={() => onLeft(current.name)}
              />
            ) : null}
          </div>
          <button type="button" className="secondary" onClick={onSignOut}>
            Sair
          </button>
        </header>
      )}

      {leftNotice ? (
        <p ref={leftNoticeRef} tabIndex={-1} role="status" className="success">
          {leftNotice}
        </p>
      ) : null}

      {isAdmin ? null : <MyInvitations onAccepted={() => loadRestaurants()} />}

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
          {isAdmin
            ? 'Nenhum restaurante ativo.'
            : 'Nenhum restaurante vinculado a esta conta. Se recebeu um convite, aceite-o acima; senão, peça acesso ao dono do restaurante ou ao admin da plataforma.'}
        </p>
      ) : null}

      {list.length > 1 || (isAdmin && list.length > 0) ? (
        <label htmlFor={selectId} className="inline-label">
          Restaurante
          <select
            id={selectId}
            value={restaurantId ?? ''}
            onChange={(e) => {
              setModerating(null);
              setRestaurantId(e.target.value);
            }}
          >
            {list.map((r) => (
              <option key={r.restaurant_id} value={r.restaurant_id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {restaurantId && role ? (
        <>
          <nav aria-label="Seções do restaurante" className="admin-nav">
            {sections.map((s) => (
              <button
                key={s.value}
                type="button"
                className="chip"
                aria-current={activeSection === s.value ? 'page' : undefined}
                aria-label={s.badge ? `${s.label}, ${s.badge} aguardando decisão` : undefined}
                onClick={() => {
                  setModerating(null);
                  setLeftNotice(null);
                  setSection(s.value);
                }}
              >
                {s.label}
                {s.badge ? (
                  <span className="badge badge-count" aria-hidden="true">
                    {s.badge}
                  </span>
                ) : null}
              </button>
            ))}
          </nav>
          {activeSection === 'pedidos' ? (
            <RequestBoard
              key={restaurantId}
              restaurantId={restaurantId}
              allowDecide={canDecideReservations(role)}
              surprises={isAdmin ? [] : surpriseList}
              onOpenSurprises={() => setSection('surpresas')}
            />
          ) : null}
          {activeSection === 'surpresas' && moderating ? (
            <SurpriseModeration
              key={moderating}
              surpriseId={moderating}
              backLabel="Voltar às surpresas"
              onBack={() => {
                setModerating(null);
                surprises.refresh();
                // a lista volta a ser montada: o foco vai para o título dela
                window.setTimeout(() => document.getElementById('surpresas-titulo')?.focus(), 0);
              }}
            />
          ) : null}
          {activeSection === 'surpresas' && !moderating ? (
            <SurpriseBoard
              key={restaurantId}
              load={surprises.load}
              role={role}
              refreshing={surprises.refreshing}
              onRefresh={surprises.refresh}
              onModerate={isAdmin ? (id) => setModerating(id) : undefined}
            />
          ) : null}
          {activeSection === 'cardapio' ? (
            <MenuBoard key={restaurantId} restaurantId={restaurantId} role={role} />
          ) : null}
          {activeSection === 'capa' && current ? (
            <CoverBoard
              key={restaurantId}
              restaurantId={restaurantId}
              restaurantName={current.name}
              role={role}
              coverPath={current.cover_path ?? null}
              coverHidden={current.cover_hidden === true}
              coverHiddenReason={current.cover_hidden_reason ?? null}
              onChanged={loadRestaurants}
            />
          ) : null}
          {activeSection === 'equipe' ? (
            <TeamBoard
              key={restaurantId}
              restaurantId={restaurantId}
              role={role}
              currentUserId={currentUserId}
              onLeft={() => onLeft(current?.name ?? '')}
            />
          ) : null}
        </>
      ) : null}
    </Container>
  );
}

function RequestBoard({
  restaurantId,
  allowDecide,
  surprises,
  onOpenSurprises,
}: {
  restaurantId: string;
  allowDecide: boolean;
  /** Surpresas já carregadas (membros do restaurante): badge no pedido correspondente. */
  surprises: RestaurantSurprise[];
  onOpenSurprises: () => void;
}) {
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
      {allowDecide ? null : (
        <p className="muted">
          Como funcionário, você acompanha os pedidos. Confirmar ou recusar fica com o dono e o
          gerente.
        </p>
      )}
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
              const decidable = allowDecide && canDecide(r, now);
              const historyOpen = openHistory === r.request_id;
              return (
                <RequestRow
                  key={r.request_id}
                  request={r}
                  surprise={latestSurpriseFor(surprises, r.request_id)}
                  onOpenSurprises={onOpenSurprises}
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
  surprise: RestaurantSurprise | null;
  onOpenSurprises: () => void;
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
          {props.surprise ? (
            <p>
              <button
                type="button"
                className="link"
                onClick={props.onOpenSurprises}
                aria-label={`Ver surpresa deste pedido (${statusLabel(props.surprise.status)})`}
              >
                <span className="badge badge-surprise">Surpresa</span>{' '}
                {statusLabel(props.surprise.status)}
              </button>
            </p>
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

function DeclineDialog({ request, busy, error, onCancel, onSubmit }: DialogProps) {
  const [reason, setReason] = useState('');
  const reasonId = useId();
  const counterId = useId();
  const textRef = useRef<HTMLTextAreaElement>(null);

  return (
    // GK11-3: clicar no fundo (fora do diálogo) fecha, como Esc e "Voltar".
    <Dialog
      title={`Recusar pedido de ${request.contact_first_name}`}
      busy={busy}
      onCancel={onCancel}
      onSubmit={() => void onSubmit(reason)}
      initialFocus={textRef}
    >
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
    </Dialog>
  );
}
