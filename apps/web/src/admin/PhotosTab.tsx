import { useCallback, useId, useRef, useState, type FormEvent } from 'react';
import { ConfirmDialog } from '../components/Dialog';
import {
  NOTE_MAX,
  adminErrorMessage,
  formatDateTime,
  isUuid,
  listProfilePhotos,
  removePhoto,
  type ProfilePhoto,
} from '../lib/admin';
import { LoadStatus, Notice } from './LoadStatus';
import { useLoad } from './useLoad';

type Photo = ProfilePhoto & { url: string | null };

/** Moderação de fotos de uma conta (id vindo do detalhe da denúncia ou colado pelo admin). */
export function PhotosTab({ initialUserId }: { initialUserId: string | null }) {
  const [input, setInput] = useState(initialUserId ?? '');
  const [userId, setUserId] = useState<string | null>(
    initialUserId && isUuid(initialUserId) ? initialUserId : null,
  );
  const [inputError, setInputError] = useState<string | null>(null);
  const inputId = useId();

  function search(event: FormEvent) {
    event.preventDefault();
    const value = input.trim();
    if (!isUuid(value)) {
      setInputError(
        'Identificador inválido. Abra pelo detalhe da denúncia ("Moderar fotos desta conta") ou cole o identificador completo.',
      );
      return;
    }
    setInputError(null);
    setUserId(value);
  }

  return (
    <section className="board" aria-labelledby="fotos-titulo">
      <h2 id="fotos-titulo">Fotos</h2>
      <form className="invite-fields" onSubmit={search} noValidate>
        <label htmlFor={inputId}>
          Conta (identificador)
          <input
            id={inputId}
            value={input}
            autoComplete="off"
            aria-invalid={inputError ? true : undefined}
            aria-describedby={inputError ? `${inputId}-erro` : undefined}
            onChange={(e) => setInput(e.target.value)}
          />
        </label>
        <button type="submit">Buscar fotos</button>
      </form>
      {inputError ? (
        <p id={`${inputId}-erro`} className="error">
          {inputError}
        </p>
      ) : null}
      {userId ? <PhotoGrid key={userId} userId={userId} /> : null}
    </section>
  );
}

function PhotoGrid({ userId }: { userId: string }) {
  const { load, reload, retry } = useLoad(useCallback(() => listProfilePhotos(userId), [userId]));
  const [removing, setRemoving] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const submitting = useRef(false);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const photos = load.state === 'ok' ? load.data : [];

  async function remove(photo: Photo, reason: string) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setDialogError(null);
    const wasLast = photos.length === 1;
    try {
      const fileRemoved = await removePhoto(photo, reason);
      setRemoving(null);
      setNotice({
        kind: fileRemoved ? 'ok' : 'error',
        text: [
          'Foto removida.',
          wasLast ? 'Era a última foto: o perfil sai da descoberta até enviar outra.' : '',
          fileRemoved ? '' : 'O arquivo não pôde ser apagado do armazenamento; avise o suporte.',
        ]
          .filter(Boolean)
          .join(' '),
      });
      reload();
    } catch (e) {
      setDialogError(adminErrorMessage(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <Notice notice={notice} />
      <LoadStatus
        load={load}
        loadingText="Carregando fotos…"
        emptyText="Esta conta não tem fotos."
        isEmpty={(d) => d.length === 0}
        onRetry={retry}
      />
      {photos.length > 0 ? (
        <ul className="photos">
          {photos.map((p) => (
            <li key={p.photo_id}>
              <figure>
                {p.url ? (
                  <img src={p.url} alt={`Foto ${p.position + 1} do perfil`} />
                ) : (
                  <p className="muted">Pré-visualização indisponível.</p>
                )}
                <figcaption>
                  Posição {p.position + 1} · enviada em{' '}
                  <time dateTime={p.created_at}>{formatDateTime(p.created_at)}</time>
                </figcaption>
              </figure>
              <button
                type="button"
                className="danger"
                aria-label={`Remover foto ${p.position + 1}`}
                onClick={(e) => {
                  trigger.current = e.currentTarget;
                  setDialogError(null);
                  setRemoving(p);
                }}
              >
                Remover
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {removing ? (
        <ConfirmDialog
          title={`Remover foto ${removing.position + 1}`}
          confirmLabel="Remover foto"
          danger
          busy={busy}
          error={dialogError}
          description={
            <p className="muted">
              A foto é apagada e a remoção é registrada na auditoria.
              {photos.length === 1
                ? ' É a última foto: o perfil sai da descoberta até enviar outra.'
                : ''}
            </p>
          }
          note={{ label: 'Motivo', required: true, max: NOTE_MAX }}
          onCancel={() => {
            setRemoving(null);
            trigger.current?.focus();
          }}
          onConfirm={(reason) => void remove(removing, reason)}
        />
      ) : null}
    </>
  );
}
