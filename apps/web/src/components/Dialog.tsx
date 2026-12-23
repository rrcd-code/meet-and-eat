import { useEffect, useId, useState, type FormEvent, type ReactNode, type RefObject } from 'react';

const FOCUSABLE =
  'button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

interface DialogProps {
  title: string;
  busy: boolean;
  onCancel: () => void;
  onSubmit: () => void;
  /** Elemento que recebe o foco ao abrir; sem ele, o primeiro focável. */
  initialFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
}

/**
 * Diálogo modal: foco preso dentro (Tab/Shift+Tab circulam), Esc, "Voltar" e clique no fundo fecham
 * (exceto durante o envio). Quem abre devolve o foco ao botão que o abriu.
 */
export function Dialog({ title, busy, onCancel, onSubmit, initialFocus, children }: DialogProps) {
  const titleId = useId();
  const [form, setForm] = useState<HTMLFormElement | null>(null);

  useEffect(() => {
    if (!form) return;
    const target = initialFocus?.current ?? form.querySelector<HTMLElement>(FOCUSABLE);
    target?.focus();
  }, [form, initialFocus]);

  // CI-46: durante o envio o botão fica desabilitado e o navegador pode mandar o foco para o <body>. Ao terminar
  // (ex.: erro do servidor), o foco volta para dentro do diálogo, e Esc funciona mesmo com o foco fora dele.
  useEffect(() => {
    if (busy || !form || form.contains(document.activeElement)) return;
    form.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }, [busy, form]);

  useEffect(() => {
    if (!form) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || form.contains(document.activeElement)) return;
      e.preventDefault();
      if (!busy) onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [form, busy, onCancel]);

  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit();
  }

  return (
    <div
      className="backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <form
        ref={setForm}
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
        <h2 id={titleId}>{title}</h2>
        {children}
      </form>
    </div>
  );
}

interface ConfirmProps {
  title: string;
  confirmLabel: string;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (note: string) => void;
  description?: ReactNode;
  /** Mostra campo de nota; `required` exige texto antes de confirmar. */
  note?: { label: string; required: boolean; max: number };
  danger?: boolean;
}

/** Confirmação com nota opcional/obrigatória. Erros aparecem dentro do diálogo, que segue aberto. */
export function ConfirmDialog(props: ConfirmProps) {
  const { title, confirmLabel, busy, error, onCancel, onConfirm, description, note } = props;
  const [text, setText] = useState('');
  const [touched, setTouched] = useState(false);
  const noteId = useId();
  const counterId = useId();
  const hintId = useId();
  const missing = note?.required === true && text.trim() === '';

  return (
    <Dialog
      title={title}
      busy={busy}
      onCancel={onCancel}
      onSubmit={() => {
        setTouched(true);
        if (missing || busy) return;
        onConfirm(text);
      }}
    >
      {description}
      {note ? (
        <>
          <label htmlFor={noteId}>
            {note.label}
            {note.required ? ' (obrigatória)' : ' (opcional)'}
          </label>
          <textarea
            id={noteId}
            rows={3}
            maxLength={note.max}
            value={text}
            aria-required={note.required}
            aria-invalid={touched && missing ? true : undefined}
            aria-describedby={`${counterId}${touched && missing ? ` ${hintId}` : ''}`}
            onChange={(e) => setText(e.target.value.slice(0, note.max))}
          />
          <p id={counterId} className="muted counter">
            {text.length}/{note.max}
          </p>
          {touched && missing ? (
            <p id={hintId} className="error">
              Escreva uma nota para registrar o motivo.
            </p>
          ) : null}
        </>
      ) : null}
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : null}
      <div className="actions">
        <button type="button" className="secondary" onClick={onCancel} disabled={busy}>
          Voltar
        </button>
        <button type="submit" className={props.danger ? 'danger' : undefined} disabled={busy}>
          {busy ? 'Aguarde…' : confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
