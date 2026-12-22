import { useCallback, useId, useRef, useState, type FormEvent } from 'react';
import { ConfirmDialog } from '../components/Dialog';
import {
  adminErrorMessage,
  formatDateTime,
  inviteOperator,
  listOperators,
  listRestaurants,
  memberRoleLabel,
  unlinkOperator,
  type OperatorRow,
} from '../lib/admin';
import { isValidEmail } from '../lib/panel';
import { LoadStatus, Notice } from './LoadStatus';
import { useLoad } from './useLoad';

type NoticeState = { kind: 'ok' | 'error'; text: string } | null;

export function OperatorsTab() {
  const { load, reload, retry } = useLoad(useCallback(() => listOperators(), []));
  const [notice, setNotice] = useState<NoticeState>(null);
  const [unlinking, setUnlinking] = useState<OperatorRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const submitting = useRef(false);
  const trigger = useRef<HTMLButtonElement | null>(null);

  async function unlink(op: OperatorRow) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setDialogError(null);
    try {
      await unlinkOperator(op.user_id, op.restaurant_id);
      setUnlinking(null);
      setNotice({ kind: 'ok', text: `Acesso removido de ${op.restaurant_name}.` });
      reload();
    } catch (e) {
      setDialogError(adminErrorMessage(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="board" aria-labelledby="operadores-titulo">
      <h2 id="operadores-titulo">Acessos dos restaurantes</h2>
      <InviteForm
        onDone={(text) => {
          setNotice({ kind: 'ok', text });
          reload();
        }}
      />
      <Notice notice={notice} />
      <LoadStatus
        load={load}
        loadingText="Carregando acessos…"
        emptyText="Nenhum acesso vinculado."
        isEmpty={(d) => d.length === 0}
        onRetry={retry}
      />
      {load.state === 'ok' && load.data.length > 0 ? (
        <table className="requests">
          <thead>
            <tr>
              <th scope="col">Nome</th>
              <th scope="col">E-mail</th>
              <th scope="col">Restaurante</th>
              <th scope="col">Papel</th>
              <th scope="col">Vinculado em</th>
              <th scope="col">Ações</th>
            </tr>
          </thead>
          <tbody>
            {load.data.map((op) => (
              <tr key={`${op.user_id}-${op.restaurant_id}`}>
                <td>{op.display_name ?? '—'}</td>
                <td>{op.email ?? '—'}</td>
                <td>{op.restaurant_name}</td>
                <td>{memberRoleLabel(op.member_role)}</td>
                <td>
                  <time dateTime={op.linked_at}>{formatDateTime(op.linked_at)}</time>
                </td>
                <td>
                  <button
                    type="button"
                    className="secondary"
                    aria-label={`Desvincular ${op.email ?? op.display_name ?? 'acesso'} de ${op.restaurant_name}`}
                    onClick={(e) => {
                      trigger.current = e.currentTarget;
                      setDialogError(null);
                      setUnlinking(op);
                    }}
                  >
                    Desvincular
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {unlinking ? (
        <ConfirmDialog
          title="Desvincular acesso"
          confirmLabel="Desvincular"
          danger
          busy={busy}
          error={dialogError}
          description={
            <p className="muted">
              {unlinking.email ?? unlinking.display_name ?? 'Esta conta'} perde o acesso aos pedidos
              de {unlinking.restaurant_name}. A ação é registrada na auditoria.
            </p>
          }
          onCancel={() => {
            setUnlinking(null);
            trigger.current?.focus();
          }}
          onConfirm={() => void unlink(unlinking)}
        />
      ) : null}
    </section>
  );
}

function InviteForm({ onDone }: { onDone: (text: string) => void }) {
  const restaurants = useLoad(useCallback(() => listRestaurants(), []));
  const [email, setEmail] = useState('');
  const [restaurantId, setRestaurantId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; restaurant?: string }>({});
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const emailId = useId();
  const emailErrorId = `${emailId}-erro`;
  const restaurantErrorId = `${emailId}-restaurante-erro`;
  const restaurantSelectId = useId();
  const list = restaurants.load.state === 'ok' ? restaurants.load.data : [];

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    const restaurant = list.find((r) => r.restaurant_id === restaurantId);
    const found = {
      email: isValidEmail(email) ? undefined : 'Informe um e-mail válido.',
      restaurant: restaurant ? undefined : 'Escolha o restaurante.',
    };
    setFieldErrors(found);
    setError(null);
    if (found.email || found.restaurant || !restaurant) return;
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await inviteOperator(email, restaurant.restaurant_id);
      onDone(
        result === 'invited'
          ? `Convite enviado para ${email.trim().toLowerCase()}: dono de ${restaurant.name}.`
          : `Conta existente vinculada como dono de ${restaurant.name}.`,
      );
      setEmail('');
    } catch (e) {
      setError(adminErrorMessage(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="invite" onSubmit={submit} noValidate aria-labelledby="convite-titulo">
      <h3 id="convite-titulo">Convidar dono</h3>
      <p className="muted">
        O admin convida o dono; o dono convida gerentes e funcionários no painel do restaurante (aba
        Equipe). Conta nova recebe um convite por e-mail; conta existente é vinculada direto. Use um
        e-mail dedicado ao restaurante.
      </p>
      <div className="invite-fields">
        <label htmlFor={emailId}>
          E-mail
          <input
            id={emailId}
            type="email"
            autoComplete="off"
            value={email}
            aria-invalid={fieldErrors.email ? true : undefined}
            aria-describedby={fieldErrors.email ? emailErrorId : undefined}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label htmlFor={restaurantSelectId}>
          Restaurante
          <select
            id={restaurantSelectId}
            value={restaurantId}
            onChange={(e) => setRestaurantId(e.target.value)}
            disabled={restaurants.load.state !== 'ok'}
            aria-invalid={fieldErrors.restaurant ? true : undefined}
            aria-describedby={fieldErrors.restaurant ? restaurantErrorId : undefined}
          >
            <option value="">
              {restaurants.load.state === 'loading' ? 'Carregando…' : 'Escolha…'}
            </option>
            {list.map((r) => (
              <option key={r.restaurant_id} value={r.restaurant_id}>
                {r.name}
                {r.status === 'active' ? '' : ' (inativo)'}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={busy}>
          {busy ? 'Enviando…' : 'Convidar'}
        </button>
      </div>
      {restaurants.load.state === 'error' ? (
        <p role="alert" className="error">
          {restaurants.load.message}
        </p>
      ) : null}
      {fieldErrors.email ? (
        <p id={emailErrorId} role="alert" className="error">
          {fieldErrors.email}
        </p>
      ) : null}
      {fieldErrors.restaurant ? (
        <p id={restaurantErrorId} role="alert" className="error">
          {fieldErrors.restaurant}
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
