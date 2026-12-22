import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ConfirmDialog, Dialog } from '../components/Dialog';
import {
  CATEGORY_NAME_MAX,
  ITEM_DESCRIPTION_MAX,
  ITEM_NAME_MAX,
  canEditMenu,
  canToggleAvailability,
  centsToInput,
  deleteCategory,
  deleteItem,
  formatBRL,
  getMenu,
  getMenuTags,
  groupMenu,
  menuErrorCode,
  menuErrorMessage,
  photoUrl,
  removeItemPhoto,
  saveCategory,
  saveItem,
  setAvailability,
  uploadItemPhoto,
  validateCategoryName,
  validateItem,
  validatePhotoFile,
  type ItemForm,
  type ItemFormErrors,
  type MenuCategory,
  type MenuItem,
  type MenuTag,
  type PanelRole,
} from '../lib/menu';

type Load =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ok'; categories: MenuCategory[]; tags: MenuTag[] };
type NoticeState = { kind: 'ok' | 'error'; text: string } | null;

/** Erros que indicam que a tela está desatualizada (papel mudou, item/categoria sumiu): recarrega. */
const STALE = new Set(['not_allowed', 'item_not_found', 'category_not_found', 'item_hidden']);

type DialogState =
  | { kind: 'category'; category: MenuCategory | null }
  | { kind: 'item'; item: MenuItem | null; categoryId: string }
  | { kind: 'delete-category'; category: MenuCategory }
  | { kind: 'delete-item'; item: MenuItem }
  | { kind: 'remove-photo'; item: MenuItem }
  | null;

/** Cardápio do restaurante no painel (D-18 US-38..41). Dono/gerente/admin editam; funcionário só a disponibilidade. */
export function MenuBoard({ restaurantId, role }: { restaurantId: string; role: PanelRole }) {
  const editor = canEditMenu(role);
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [notice, setNotice] = useState<NoticeState>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rowBusy, setRowBusy] = useState<string | null>(null);
  const submitting = useRef(false);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const photoTarget = useRef<MenuItem | null>(null);
  const seq = useRef(0);

  const reload = useCallback(() => {
    const current = ++seq.current;
    Promise.all([getMenu(restaurantId), getMenuTags()])
      .then(([rows, tags]) => {
        if (current === seq.current) setLoad({ state: 'ok', categories: groupMenu(rows), tags });
      })
      .catch((e: unknown) => {
        if (current === seq.current) setLoad({ state: 'error', message: menuErrorMessage(e) });
      });
  }, [restaurantId]);

  useEffect(reload, [reload]);

  const tags = load.state === 'ok' ? load.tags : [];
  const categories = load.state === 'ok' ? load.categories : [];
  const tagLabel = (key: string) => tags.find((t) => t.key === key)?.label ?? key;

  function open(next: DialogState, button: HTMLButtonElement) {
    trigger.current = button;
    setDialogError(null);
    setDialog(next);
  }

  function closeDialog() {
    setDialog(null);
    setDialogError(null);
    trigger.current?.focus();
  }

  /** Ação de diálogo: erro fica dentro do diálogo; sucesso fecha, avisa e recarrega. */
  async function runDialog(action: () => Promise<string>, focusHeading = false) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setDialogError(null);
    try {
      const text = await action();
      setDialog(null);
      setNotice({ kind: 'ok', text });
      if (focusHeading) headingRef.current?.focus();
      else trigger.current?.focus();
      reload();
    } catch (e) {
      setDialogError(menuErrorMessage(e));
      if (STALE.has(menuErrorCode(e))) reload();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  /** Ação direta na linha (disponibilidade, foto): erro vira aviso no topo. */
  async function runRow(itemId: string, action: () => Promise<string>) {
    if (submitting.current) return;
    submitting.current = true;
    setRowBusy(itemId);
    setNotice(null);
    try {
      setNotice({ kind: 'ok', text: await action() });
    } catch (e) {
      setNotice({ kind: 'error', text: menuErrorMessage(e) });
    } finally {
      submitting.current = false;
      setRowBusy(null);
      reload();
    }
  }

  function pickPhoto(item: MenuItem, button: HTMLButtonElement) {
    trigger.current = button;
    photoTarget.current = item;
    if (fileRef.current) {
      fileRef.current.value = '';
      fileRef.current.click();
    }
  }

  function onFile(file: File | undefined) {
    const item = photoTarget.current;
    if (!file || !item) return;
    const invalid = validatePhotoFile(file);
    if (invalid) {
      setNotice({ kind: 'error', text: invalid });
      return;
    }
    void runRow(item.id, async () => {
      const cleaned = await uploadItemPhoto(restaurantId, item.id, file);
      return cleaned
        ? `Foto de ${item.name} salva.`
        : `Foto de ${item.name} salva. A foto antiga não pôde ser apagada do armazenamento.`;
    });
  }

  return (
    <section className="board" aria-labelledby="cardapio-titulo">
      <div className="toolbar">
        <h2 id="cardapio-titulo" ref={headingRef} tabIndex={-1}>
          Cardápio
        </h2>
        {editor && load.state === 'ok' ? (
          <button
            type="button"
            onClick={(e) => open({ kind: 'category', category: null }, e.currentTarget)}
          >
            Nova categoria
          </button>
        ) : null}
      </div>
      {role === 'funcionario' ? (
        <p className="muted">
          Como funcionário, você vê o cardápio e marca itens como disponíveis ou esgotados. Dono e
          gerente editam os itens.
        </p>
      ) : (
        <p className="muted">
          Itens esgotados ou ocultados pela moderação não aparecem no app. As etiquetas (vegano, sem
          glúten…) são informadas pelo restaurante: confira antes de marcar. Fotos sem pessoas
          identificáveis.
        </p>
      )}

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

      {load.state === 'loading' ? <p role="status">Carregando cardápio…</p> : null}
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
      {load.state === 'ok' && categories.length === 0 ? (
        <p className="notice">
          {editor
            ? 'O cardápio está vazio. Comece criando uma categoria (ex.: Entradas, Pratos, Bebidas).'
            : 'O cardápio ainda não foi cadastrado.'}
        </p>
      ) : null}

      {categories.map((cat) => (
        <section key={cat.id} className="menu-category" aria-labelledby={`cat-${cat.id}`}>
          <div className="toolbar">
            <h3 id={`cat-${cat.id}`}>{cat.name}</h3>
            {editor ? (
              <div className="actions">
                <button
                  type="button"
                  onClick={(e) =>
                    open({ kind: 'item', item: null, categoryId: cat.id }, e.currentTarget)
                  }
                  aria-label={`Novo item em ${cat.name}`}
                >
                  Novo item
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={(e) => open({ kind: 'category', category: cat }, e.currentTarget)}
                  aria-label={`Renomear categoria ${cat.name}`}
                >
                  Renomear
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={(e) => open({ kind: 'delete-category', category: cat }, e.currentTarget)}
                  aria-label={`Excluir categoria ${cat.name}`}
                >
                  Excluir
                </button>
              </div>
            ) : null}
          </div>
          {cat.items.length === 0 ? <p className="muted">Nenhum item nesta categoria.</p> : null}
          <ul className="menu-items">
            {cat.items.map((item) => (
              <MenuItemRow
                key={item.id}
                item={item}
                role={role}
                editor={editor}
                busy={rowBusy === item.id}
                disabled={rowBusy !== null || busy}
                tagLabel={tagLabel}
                onToggle={(available) =>
                  void runRow(item.id, async () => {
                    await setAvailability(item.id, available);
                    return `${item.name}: ${available ? 'disponível' : 'esgotado'}.`;
                  })
                }
                onEdit={(b) => open({ kind: 'item', item, categoryId: item.categoryId }, b)}
                onDelete={(b) => open({ kind: 'delete-item', item }, b)}
                onPickPhoto={(b) => pickPhoto(item, b)}
                onRemovePhoto={(b) => open({ kind: 'remove-photo', item }, b)}
              />
            ))}
          </ul>
        </section>
      ))}

      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => onFile(e.currentTarget.files?.[0])}
      />

      {dialog?.kind === 'category' ? (
        <CategoryDialog
          category={dialog.category}
          busy={busy}
          error={dialogError}
          onCancel={closeDialog}
          onSubmit={(name) =>
            void runDialog(async () => {
              await saveCategory(restaurantId, dialog.category?.id ?? null, name);
              return dialog.category ? 'Categoria renomeada.' : `Categoria ${name.trim()} criada.`;
            }, dialog.category === null)
          }
        />
      ) : null}
      {dialog?.kind === 'item' ? (
        <ItemDialog
          item={dialog.item}
          categoryId={dialog.categoryId}
          categories={categories}
          tags={tags}
          busy={busy}
          error={dialogError}
          onCancel={closeDialog}
          onSubmit={(form) =>
            void runDialog(async () => {
              await saveItem(restaurantId, dialog.item?.id ?? null, form);
              return dialog.item
                ? `${form.name.trim()} atualizado.`
                : `${form.name.trim()} criado.`;
            }, dialog.item === null)
          }
        />
      ) : null}
      {dialog?.kind === 'delete-category' ? (
        <ConfirmDialog
          title={`Excluir categoria ${dialog.category.name}`}
          confirmLabel="Excluir"
          danger
          busy={busy}
          error={dialogError}
          description={
            <p className="muted">
              {dialog.category.items.length > 0
                ? 'Esta categoria tem itens: mova ou exclua os itens antes.'
                : 'A categoria vazia será excluída.'}
            </p>
          }
          onCancel={closeDialog}
          onConfirm={() =>
            void runDialog(async () => {
              await deleteCategory(dialog.category.id);
              return 'Categoria excluída.';
            }, true)
          }
        />
      ) : null}
      {dialog?.kind === 'delete-item' ? (
        <ConfirmDialog
          title={`Excluir ${dialog.item.name}`}
          confirmLabel="Excluir"
          danger
          busy={busy}
          error={dialogError}
          description={
            <p className="muted">
              O item e a foto saem do cardápio. A ação é registrada na auditoria.
            </p>
          }
          onCancel={closeDialog}
          onConfirm={() =>
            void runDialog(async () => {
              const cleaned = await deleteItem(dialog.item.id);
              return cleaned
                ? 'Item excluído.'
                : 'Item excluído. A foto não pôde ser apagada do armazenamento.';
            }, true)
          }
        />
      ) : null}
      {dialog?.kind === 'remove-photo' ? (
        <ConfirmDialog
          title={`Remover foto de ${dialog.item.name}`}
          confirmLabel="Remover foto"
          danger
          busy={busy}
          error={dialogError}
          onCancel={closeDialog}
          onConfirm={() =>
            void runDialog(async () => {
              const cleaned = await removeItemPhoto(dialog.item.id);
              return cleaned
                ? 'Foto removida.'
                : 'Foto removida do item. O arquivo não pôde ser apagado do armazenamento.';
            }, true)
          }
        />
      ) : null}
    </section>
  );
}

interface RowProps {
  item: MenuItem;
  role: PanelRole;
  editor: boolean;
  busy: boolean;
  disabled: boolean;
  tagLabel: (key: string) => string;
  onToggle: (available: boolean) => void;
  onEdit: (button: HTMLButtonElement) => void;
  onDelete: (button: HTMLButtonElement) => void;
  onPickPhoto: (button: HTMLButtonElement) => void;
  onRemovePhoto: (button: HTMLButtonElement) => void;
}

function MenuItemRow(props: RowProps) {
  const { item, editor } = props;
  const toggleId = useId();
  const toggleable = canToggleAvailability(props.role, item);
  return (
    <li className={`menu-item${item.isAvailable && !item.hiddenByAdmin ? '' : ' menu-item-off'}`}>
      {item.photoPath ? (
        <img className="menu-photo" src={photoUrl(item.photoPath)} alt={`Foto de ${item.name}`} />
      ) : (
        <div className="menu-photo menu-photo-empty" aria-hidden="true" />
      )}
      <div className="menu-item-body">
        <p className="menu-item-title">
          <strong>{item.name}</strong>{' '}
          <span className="menu-price">{formatBRL(item.priceCents)}</span>
        </p>
        {item.description ? <p className="muted">{item.description}</p> : null}
        {item.tags.length > 0 ? (
          <ul className="tag-list" aria-label="Etiquetas">
            {item.tags.map((t) => (
              <li key={t} className="badge">
                {props.tagLabel(t)}
              </li>
            ))}
          </ul>
        ) : null}
        {!item.isAvailable ? <span className="badge badge-declined">Esgotado</span> : null}
        {item.hiddenByAdmin ? (
          <p className="notice warning-box">
            <strong>Ocultado pela moderação.</strong> Não aparece no app e só o admin pode reexibir.
            {item.hiddenReason ? ` Motivo: ${item.hiddenReason}` : null}
          </p>
        ) : null}
      </div>
      <div className="menu-item-actions">
        <label htmlFor={toggleId} className="check">
          <input
            id={toggleId}
            type="checkbox"
            checked={item.isAvailable}
            disabled={!toggleable || props.disabled}
            aria-label={`Disponível: ${item.name}`}
            aria-busy={props.busy || undefined}
            onChange={(e) => props.onToggle(e.currentTarget.checked)}
          />
          Disponível
          {props.busy ? <span className="muted"> (salvando…)</span> : null}
        </label>
        {editor ? (
          <div className="actions">
            <button
              type="button"
              className="secondary"
              disabled={props.disabled}
              onClick={(e) => props.onEdit(e.currentTarget)}
              aria-label={`Editar ${item.name}`}
            >
              Editar
            </button>
            {!item.hiddenByAdmin ? (
              <button
                type="button"
                className="secondary"
                disabled={props.disabled}
                onClick={(e) => props.onPickPhoto(e.currentTarget)}
                aria-label={`${item.photoPath ? 'Trocar' : 'Enviar'} foto de ${item.name}`}
              >
                {item.photoPath ? 'Trocar foto' : 'Enviar foto'}
              </button>
            ) : null}
            {item.photoPath ? (
              <button
                type="button"
                className="secondary"
                disabled={props.disabled}
                onClick={(e) => props.onRemovePhoto(e.currentTarget)}
                aria-label={`Remover foto de ${item.name}`}
              >
                Remover foto
              </button>
            ) : null}
            <button
              type="button"
              className="secondary"
              disabled={props.disabled}
              onClick={(e) => props.onDelete(e.currentTarget)}
              aria-label={`Excluir ${item.name}`}
            >
              Excluir
            </button>
          </div>
        ) : null}
      </div>
    </li>
  );
}

function CategoryDialog(props: {
  category: MenuCategory | null;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (name: string) => void;
}) {
  const [name, setName] = useState(props.category?.name ?? '');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  return (
    <Dialog
      title={props.category ? 'Renomear categoria' : 'Nova categoria'}
      busy={props.busy}
      onCancel={props.onCancel}
      initialFocus={ref}
      onSubmit={() => {
        const invalid = validateCategoryName(name);
        setFieldError(invalid);
        if (invalid) {
          ref.current?.focus();
          return;
        }
        if (!props.busy) props.onSubmit(name);
      }}
    >
      <label htmlFor={id}>
        Nome da categoria
        <input
          id={id}
          ref={ref}
          value={name}
          maxLength={CATEGORY_NAME_MAX}
          aria-required="true"
          aria-invalid={fieldError ? true : undefined}
          aria-describedby={fieldError ? `${id}-erro` : undefined}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      {fieldError ? (
        <p id={`${id}-erro`} className="error">
          {fieldError}
        </p>
      ) : null}
      {props.error ? (
        <p role="alert" className="error">
          {props.error}
        </p>
      ) : null}
      <div className="actions">
        <button type="button" className="secondary" onClick={props.onCancel} disabled={props.busy}>
          Voltar
        </button>
        <button type="submit" disabled={props.busy}>
          {props.busy ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </Dialog>
  );
}

function ItemDialog(props: {
  item: MenuItem | null;
  categoryId: string;
  categories: MenuCategory[];
  tags: MenuTag[];
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onSubmit: (form: ItemForm) => void;
}) {
  const { item } = props;
  const [form, setForm] = useState<ItemForm>(() => ({
    name: item?.name ?? '',
    description: item?.description ?? '',
    price: item ? centsToInput(item.priceCents) : '',
    categoryId: item?.categoryId ?? props.categoryId,
    tags: item?.tags ?? [],
    isAvailable: item?.isAvailable ?? true,
  }));
  const [errors, setErrors] = useState<ItemFormErrors>({});
  const id = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const descRef = useRef<HTMLTextAreaElement>(null);
  const priceRef = useRef<HTMLInputElement>(null);
  const catRef = useRef<HTMLSelectElement>(null);
  const set = <K extends keyof ItemForm>(key: K, value: ItemForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }));
  const describe = (field: keyof ItemFormErrors, extra?: string) =>
    [errors[field] ? `${id}-${field}-erro` : null, extra].filter(Boolean).join(' ') || undefined;

  function submit() {
    const found = validateItem(form);
    setErrors(found);
    const first = (['name', 'description', 'price', 'categoryId'] as const).find((k) => found[k]);
    if (first) {
      ({ name: nameRef, description: descRef, price: priceRef, categoryId: catRef })[
        first
      ].current?.focus();
      return;
    }
    if (!props.busy) props.onSubmit(form);
  }

  const fieldError = (field: keyof ItemFormErrors) =>
    errors[field] ? (
      <p id={`${id}-${field}-erro`} className="error">
        {errors[field]}
      </p>
    ) : null;

  return (
    <Dialog
      title={item ? `Editar ${item.name}` : 'Novo item'}
      busy={props.busy}
      onCancel={props.onCancel}
      onSubmit={submit}
      initialFocus={nameRef}
    >
      <label htmlFor={`${id}-nome`}>
        Nome
        <input
          id={`${id}-nome`}
          ref={nameRef}
          value={form.name}
          maxLength={ITEM_NAME_MAX}
          aria-required="true"
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={describe('name')}
          onChange={(e) => set('name', e.target.value)}
        />
      </label>
      {fieldError('name')}
      <label htmlFor={`${id}-descricao`}>
        Descrição (opcional)
        <textarea
          id={`${id}-descricao`}
          ref={descRef}
          rows={3}
          maxLength={ITEM_DESCRIPTION_MAX}
          value={form.description}
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={describe('description', `${id}-contador`)}
          onChange={(e) => set('description', e.target.value.slice(0, ITEM_DESCRIPTION_MAX))}
        />
      </label>
      <p id={`${id}-contador`} className="muted counter">
        {form.description.length}/{ITEM_DESCRIPTION_MAX}
      </p>
      {fieldError('description')}
      <label htmlFor={`${id}-preco`}>
        Preço (R$)
        <input
          id={`${id}-preco`}
          ref={priceRef}
          inputMode="decimal"
          placeholder="0,00"
          value={form.price}
          aria-required="true"
          aria-invalid={errors.price ? true : undefined}
          aria-describedby={describe('price')}
          onChange={(e) => set('price', e.target.value)}
        />
      </label>
      {fieldError('price')}
      <label htmlFor={`${id}-categoria`}>
        Categoria
        <select
          id={`${id}-categoria`}
          ref={catRef}
          value={form.categoryId}
          aria-invalid={errors.categoryId ? true : undefined}
          aria-describedby={describe('categoryId')}
          onChange={(e) => set('categoryId', e.target.value)}
        >
          <option value="">Escolha…</option>
          {props.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      {fieldError('categoryId')}
      <fieldset>
        <legend>Etiquetas</legend>
        <div className="checks">
          {props.tags.map((t) => (
            <label key={t.key} className="check">
              <input
                type="checkbox"
                checked={form.tags.includes(t.key)}
                onChange={(e) =>
                  set(
                    'tags',
                    e.currentTarget.checked
                      ? [...form.tags, t.key]
                      : form.tags.filter((k) => k !== t.key),
                  )
                }
              />
              {t.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="check">
        <input
          type="checkbox"
          checked={form.isAvailable}
          onChange={(e) => set('isAvailable', e.currentTarget.checked)}
        />
        Disponível
      </label>
      {props.error ? (
        <p role="alert" className="error">
          {props.error}
        </p>
      ) : null}
      <div className="actions">
        <button type="button" className="secondary" onClick={props.onCancel} disabled={props.busy}>
          Voltar
        </button>
        <button type="submit" disabled={props.busy}>
          {props.busy ? 'Salvando…' : 'Salvar'}
        </button>
      </div>
    </Dialog>
  );
}
