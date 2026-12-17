import { useRef, useState, type FormEvent } from 'react';
import {
  CLOSE_TIMES,
  OPEN_TIMES,
  WEEKDAYS,
  adminErrorMessage,
  setRestaurantHours,
  validateHours,
  type AdminRestaurant,
  type HoursRange,
} from '../lib/admin';

interface Props {
  restaurant: AdminRestaurant;
  onCancel: () => void;
  onSaved: () => void;
}

type Row = HoursRange & { key: number };

/** Editor por dia da semana: várias faixas por dia, abertura < fechamento, sem sobreposição. */
export function HoursEditor({ restaurant, onCancel, onSaved }: Props) {
  const nextKey = useRef(restaurant.hours.length);
  const [rows, setRows] = useState<Row[]>(() => restaurant.hours.map((h, i) => ({ ...h, key: i })));
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  function update(key: number, patch: Partial<HoursRange>) {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    const found = validateHours(rows);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setServerError(null);
    submitting.current = true;
    setBusy(true);
    try {
      await setRestaurantHours(
        restaurant.restaurant_id,
        rows.map(({ weekday, opens, closes }) => ({ weekday, opens, closes })),
      );
      onSaved();
    } catch (e) {
      setServerError(adminErrorMessage(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <form
      className="board admin-form"
      onSubmit={submit}
      noValidate
      aria-labelledby="horarios-titulo"
    >
      <h2 id="horarios-titulo">Horários de {restaurant.name}</h2>
      <p className="muted">
        Horário de Recife, intervalos de 30 min. Use várias faixas para almoço e jantar. Dia sem
        faixa = fechado.
      </p>
      {errors[-1] ? (
        <p role="alert" className="error">
          {errors[-1]}
        </p>
      ) : null}
      {WEEKDAYS.map((day, weekday) => {
        const dayRows = rows.filter((r) => r.weekday === weekday);
        const errorId = `dia-${weekday}-erro`;
        return (
          <fieldset
            key={day}
            className="day"
            aria-describedby={errors[weekday] ? errorId : undefined}
          >
            <legend>{day}</legend>
            {dayRows.length === 0 ? <p className="muted">Fechado</p> : null}
            {dayRows.map((r, i) => (
              <div key={r.key} className="range">
                <label>
                  Abre
                  <select
                    aria-label={`${day}, faixa ${i + 1}: abre`}
                    value={r.opens}
                    onChange={(e) => update(r.key, { opens: e.target.value })}
                  >
                    {OPEN_TIMES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Fecha
                  <select
                    aria-label={`${day}, faixa ${i + 1}: fecha`}
                    value={r.closes}
                    onChange={(e) => update(r.key, { closes: e.target.value })}
                  >
                    {CLOSE_TIMES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  className="link"
                  onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                  aria-label={`Remover faixa ${i + 1} de ${day}`}
                >
                  Remover
                </button>
              </div>
            ))}
            {errors[weekday] ? (
              <p id={errorId} role="alert" className="error">
                {errors[weekday]}
              </p>
            ) : null}
            <button
              type="button"
              className="link"
              onClick={() =>
                setRows((rs) => [
                  ...rs,
                  { weekday, opens: '11:00', closes: '15:00', key: nextKey.current++ },
                ])
              }
              aria-label={`Adicionar faixa em ${day}`}
            >
              + Adicionar faixa
            </button>
          </fieldset>
        );
      })}
      {serverError ? (
        <p role="alert" className="error">
          {serverError}
        </p>
      ) : null}
      <div className="actions">
        <button type="button" className="secondary" onClick={onCancel} disabled={busy}>
          Cancelar
        </button>
        <button type="submit" disabled={busy}>
          {busy ? 'Salvando…' : 'Salvar horários'}
        </button>
      </div>
    </form>
  );
}
