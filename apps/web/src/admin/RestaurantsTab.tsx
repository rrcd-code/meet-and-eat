import { useCallback, useRef, useState } from 'react';
import { ConfirmDialog } from '../components/Dialog';
import {
  adminErrorMessage,
  formatHoursSummary,
  listRestaurants,
  setRestaurantStatus,
  type AdminRestaurant,
} from '../lib/admin';
import { HoursEditor } from './HoursEditor';
import { LoadStatus, Notice } from './LoadStatus';
import { RestaurantForm } from './RestaurantForm';
import { useLoad } from './useLoad';

type View =
  | { kind: 'list' }
  | { kind: 'form'; restaurant: AdminRestaurant | null }
  | { kind: 'hours'; restaurant: AdminRestaurant };

export function RestaurantsTab() {
  const { load, reload, retry } = useLoad(useCallback(() => listRestaurants(), []));
  const [view, setView] = useState<View>({ kind: 'list' });
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [toggling, setToggling] = useState<AdminRestaurant | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const submitting = useRef(false);
  const trigger = useRef<HTMLButtonElement | null>(null);

  function openView(next: View, button: HTMLButtonElement) {
    trigger.current = button;
    setNotice(null);
    setView(next);
  }

  function backToList(text?: string) {
    setView({ kind: 'list' });
    if (text) {
      setNotice({ kind: 'ok', text });
      reload();
    }
    requestAnimationFrame(() => trigger.current?.focus());
  }

  async function toggle(r: AdminRestaurant) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setDialogError(null);
    const activate = r.status !== 'active';
    try {
      await setRestaurantStatus(r.restaurant_id, activate);
      setToggling(null);
      setNotice({ kind: 'ok', text: `${r.name} ${activate ? 'ativado' : 'desativado'}.` });
      reload();
      trigger.current?.focus();
    } catch (e) {
      setDialogError(adminErrorMessage(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      {view.kind === 'form' ? (
        <RestaurantForm
          restaurant={view.restaurant}
          onCancel={() => backToList()}
          onSaved={(name, created) => backToList(`${name} ${created ? 'criado' : 'atualizado'}.`)}
        />
      ) : null}
      {view.kind === 'hours' ? (
        <HoursEditor
          restaurant={view.restaurant}
          onCancel={() => backToList()}
          onSaved={() => backToList(`Horários de ${view.restaurant.name} salvos.`)}
        />
      ) : null}
      <section
        className="board"
        aria-labelledby="restaurantes-titulo"
        hidden={view.kind !== 'list'}
      >
        <div className="toolbar">
          <h2 id="restaurantes-titulo">Restaurantes</h2>
          <button
            type="button"
            onClick={(e) => openView({ kind: 'form', restaurant: null }, e.currentTarget)}
          >
            Novo restaurante
          </button>
        </div>
        <Notice notice={notice} />
        <LoadStatus
          load={load}
          loadingText="Carregando restaurantes…"
          emptyText="Nenhum restaurante cadastrado."
          isEmpty={(d) => d.length === 0}
          onRetry={retry}
        />
        {load.state === 'ok' && load.data.length > 0 ? (
          <table className="requests">
            <thead>
              <tr>
                <th scope="col">Nome</th>
                <th scope="col">Bairro</th>
                <th scope="col">Preço</th>
                <th scope="col">Status</th>
                <th scope="col">Operadores</th>
                <th scope="col">Horários</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {load.data.map((r) => (
                <tr key={r.restaurant_id}>
                  <td>{r.name}</td>
                  <td>{r.neighborhood}</td>
                  <td>{'$'.repeat(r.price_range)}</td>
                  <td>
                    <span
                      className={`badge badge-${r.status === 'active' ? 'confirmed' : 'cancelled'}`}
                    >
                      {r.status === 'active' ? 'Ativo' : 'Inativo'}
                    </span>
                  </td>
                  <td>{r.operators_count}</td>
                  <td>{formatHoursSummary(r.hours)}</td>
                  <td>
                    <div className="actions">
                      <button
                        type="button"
                        className="secondary"
                        aria-label={`Editar ${r.name}`}
                        onClick={(e) => openView({ kind: 'form', restaurant: r }, e.currentTarget)}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="secondary"
                        aria-label={`Horários de ${r.name}`}
                        onClick={(e) => openView({ kind: 'hours', restaurant: r }, e.currentTarget)}
                      >
                        Horários
                      </button>
                      <button
                        type="button"
                        className={r.status === 'active' ? 'danger' : 'secondary'}
                        aria-label={`${r.status === 'active' ? 'Desativar' : 'Ativar'} ${r.name}`}
                        onClick={(e) => {
                          trigger.current = e.currentTarget;
                          setDialogError(null);
                          setToggling(r);
                        }}
                      >
                        {r.status === 'active' ? 'Desativar' : 'Ativar'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </section>
      {toggling ? (
        <ConfirmDialog
          title={`${toggling.status === 'active' ? 'Desativar' : 'Ativar'} ${toggling.name}`}
          confirmLabel={toggling.status === 'active' ? 'Desativar' : 'Ativar'}
          danger={toggling.status === 'active'}
          busy={busy}
          error={dialogError}
          description={
            toggling.status === 'active' ? (
              <p className="warning-text">
                Atenção: propostas de encontro pendentes e pedidos de reserva futuros (pendentes ou
                confirmados) neste restaurante serão cancelados automaticamente.
              </p>
            ) : (
              <p className="muted">O restaurante volta a ficar disponível para novas propostas.</p>
            )
          }
          onCancel={() => {
            setToggling(null);
            trigger.current?.focus();
          }}
          onConfirm={() => void toggle(toggling)}
        />
      ) : null}
    </>
  );
}
