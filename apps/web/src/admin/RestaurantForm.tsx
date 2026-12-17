import { useCallback, useId, useRef, useState, type FormEvent } from 'react';
import {
  EMPTY_RESTAURANT_FORM,
  adminErrorMessage,
  formFromRestaurant,
  loadCatalogs,
  upsertRestaurant,
  validateRestaurant,
  type AdminRestaurant,
  type CatalogItem,
  type RestaurantForm as FormState,
  type RestaurantFormErrors,
} from '../lib/admin';
import { useLoad } from './useLoad';

interface Props {
  restaurant: AdminRestaurant | null;
  onCancel: () => void;
  onSaved: (name: string, created: boolean) => void;
}

/** Criar (restaurant = null) ou editar. Validação igual à do banco; erro do servidor em português. */
export function RestaurantForm({ restaurant, onCancel, onSaved }: Props) {
  const [form, setForm] = useState<FormState>(() =>
    restaurant ? formFromRestaurant(restaurant) : EMPTY_RESTAURANT_FORM,
  );
  const [errors, setErrors] = useState<RestaurantFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const { load: catalogs } = useLoad(useCallback(() => loadCatalogs(), []));
  const ids = { name: useId(), neighborhood: useId(), address: useId(), price: useId() };
  const latId = useId();
  const lngId = useId();

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting.current) return;
    const result = validateRestaurant(form);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setServerError(null);
    submitting.current = true;
    setBusy(true);
    try {
      await upsertRestaurant(restaurant?.restaurant_id ?? null, result.data);
      onSaved(result.data.name, restaurant === null);
    } catch (e) {
      setServerError(adminErrorMessage(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  const field = (
    key: 'name' | 'neighborhood' | 'address',
    label: string,
    id: string,
    max: number,
  ) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        value={form[key]}
        maxLength={max}
        aria-invalid={errors[key] ? true : undefined}
        aria-describedby={errors[key] ? `${id}-erro` : undefined}
        onChange={(e) => set(key, e.target.value)}
      />
      {errors[key] ? (
        <p id={`${id}-erro`} className="error">
          {errors[key]}
        </p>
      ) : null}
    </div>
  );

  return (
    <form className="board admin-form" onSubmit={submit} noValidate aria-labelledby="form-titulo">
      <h2 id="form-titulo">{restaurant ? `Editar ${restaurant.name}` : 'Novo restaurante'}</h2>
      {field('name', 'Nome', ids.name, 80)}
      {field('neighborhood', 'Bairro', ids.neighborhood, 80)}
      {field('address', 'Endereço', ids.address, 200)}
      <div className="field">
        <label htmlFor={ids.price}>Faixa de preço</label>
        <select
          id={ids.price}
          value={form.price_range}
          onChange={(e) => set('price_range', e.target.value)}
        >
          {[1, 2, 3, 4].map((p) => (
            <option key={p} value={String(p)}>
              {'$'.repeat(p)}
            </option>
          ))}
        </select>
      </div>
      {catalogs.state === 'loading' ? <p role="status">Carregando catálogos…</p> : null}
      {catalogs.state === 'error' ? (
        <p role="alert" className="error">
          {catalogs.message}
        </p>
      ) : null}
      {catalogs.state === 'ok' ? (
        <>
          <CheckboxGroup
            legend="Cozinhas"
            items={catalogs.data.cuisines}
            selected={form.cuisines}
            onChange={(v) => set('cuisines', v)}
          />
          <CheckboxGroup
            legend="Opções alimentares"
            items={catalogs.data.dietary}
            selected={form.dietary_options}
            onChange={(v) => set('dietary_options', v)}
          />
        </>
      ) : null}
      <fieldset className="coords">
        <legend>Localização (opcional: as duas ou nenhuma)</legend>
        <div className="field">
          <label htmlFor={latId}>Latitude</label>
          <input
            id={latId}
            inputMode="decimal"
            value={form.lat}
            aria-invalid={errors.lat ? true : undefined}
            aria-describedby={errors.lat ? `${latId}-erro` : undefined}
            onChange={(e) => set('lat', e.target.value)}
          />
          {errors.lat ? (
            <p id={`${latId}-erro`} className="error">
              {errors.lat}
            </p>
          ) : null}
        </div>
        <div className="field">
          <label htmlFor={lngId}>Longitude</label>
          <input
            id={lngId}
            inputMode="decimal"
            value={form.lng}
            aria-invalid={errors.lng ? true : undefined}
            aria-describedby={errors.lng ? `${lngId}-erro` : undefined}
            onChange={(e) => set('lng', e.target.value)}
          />
          {errors.lng ? (
            <p id={`${lngId}-erro`} className="error">
              {errors.lng}
            </p>
          ) : null}
        </div>
      </fieldset>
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
          {busy ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </form>
  );
}

function CheckboxGroup(props: {
  legend: string;
  items: CatalogItem[];
  selected: string[];
  onChange: (v: string[]) => void;
}) {
  const { legend, items, selected, onChange } = props;
  return (
    <fieldset className="checks">
      <legend>{legend}</legend>
      {items.map((item) => (
        <label key={item.key} className="check">
          <input
            type="checkbox"
            checked={selected.includes(item.key)}
            onChange={(e) =>
              onChange(
                e.target.checked ? [...selected, item.key] : selected.filter((k) => k !== item.key),
              )
            }
          />
          {item.label}
        </label>
      ))}
    </fieldset>
  );
}
