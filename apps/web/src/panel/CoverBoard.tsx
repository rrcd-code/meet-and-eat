import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { ConfirmDialog } from '../components/Dialog';
import {
  COVER_ACCEPT,
  COVER_REASON_MAX,
  canEditCover,
  coverErrorMessage,
  hideCover,
  removeCover,
  unhideCover,
  uploadCover,
  validateCoverFile,
} from '../lib/cover';
import type { PanelRole } from '../lib/menu-view';
import { useSignedCoverUrl } from './useSignedCoverUrl';

interface Props {
  restaurantId: string;
  restaurantName: string;
  role: PanelRole;
  coverPath: string | null;
  coverHidden: boolean;
  coverHiddenReason: string | null;
  /** Recarrega a lista de restaurantes (o caminho da capa vem de get_operator_restaurants). */
  onChanged: () => void;
}

type Notice = { kind: 'ok' | 'error'; text: string } | null;
type DialogKind = 'remove' | 'hide' | 'unhide' | null;

/** Capa do restaurante (D-24 / M10-C): dono e gerente trocam e removem; funcionário vê; admin modera. */
export function CoverBoard({
  restaurantId,
  restaurantName,
  role,
  coverPath,
  coverHidden,
  coverHiddenReason,
  onChanged,
}: Props) {
  const editor = canEditCover(role);
  const isAdmin = role === 'admin';
  const [notice, setNotice] = useState<Notice>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [selected, setSelected] = useState<{ file: File; preview: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const submitting = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  /**
   * GK48-1: trava anti-laço por CAMINHO, não por URL (o token da URL assinada muda a cada
   * assinatura). Uma nova tentativa automática por caminho; se a imagem quebrar de novo, desiste
   * (para de assinar e de renovar a cada 45 s) e mostra "Tentar novamente", que zera a trava.
   */
  const retriedFor = useRef<string | null>(null);
  const [gaveUpFor, setGaveUpFor] = useState<string | null>(null);
  const gaveUp = coverPath !== null && gaveUpFor === coverPath;
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const image = useSignedCoverUrl(coverHidden || gaveUp ? null : coverPath);

  // libera a pré-visualização local quando ela sai da tela
  useEffect(() => {
    const preview = selected?.preview;
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [selected]);

  function focusHeading() {
    requestAnimationFrame(() => headingRef.current?.focus());
  }

  function clearSelection() {
    setSelected(null);
    if (fileRef.current) fileRef.current.value = '';
  }

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    setNotice(null);
    if (!file) return;
    const invalid = validateCoverFile(file);
    if (invalid) {
      setFileError(invalid);
      clearSelection();
      fileRef.current?.focus();
      return;
    }
    setFileError(null);
    const preview = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null;
    setSelected({ file, preview });
  }

  async function save() {
    if (!selected || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setNotice(null);
    try {
      const cleaned = await uploadCover(restaurantId, selected.file);
      clearSelection();
      setNotice({
        kind: 'ok',
        text: cleaned
          ? 'Capa salva.'
          : 'Capa salva. A capa anterior não pôde ser apagada do armazenamento.',
      });
      onChanged();
      focusHeading();
    } catch (e) {
      setNotice({ kind: 'error', text: coverErrorMessage(e) });
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  function openDialog(kind: DialogKind, button: HTMLButtonElement) {
    trigger.current = button;
    setDialogError(null);
    setNotice(null);
    setDialog(kind);
  }

  function closeDialog() {
    setDialog(null);
    setDialogError(null);
    trigger.current?.focus();
  }

  async function runDialog(action: () => Promise<string>) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setDialogError(null);
    try {
      const text = await action();
      setDialog(null);
      setNotice({ kind: 'ok', text });
      onChanged();
      focusHeading();
    } catch (e) {
      setDialogError(coverErrorMessage(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  const hasCover = !coverHidden && coverPath !== null;

  return (
    <section className="board" aria-labelledby="capa-titulo">
      <h2 id="capa-titulo" ref={headingRef} tabIndex={-1}>
        Capa do restaurante
      </h2>
      <p className="muted">
        A capa aparece para quem usa o app nas sugestões de restaurante. Use uma foto do ambiente ou
        de pratos, sem pessoas identificáveis.
      </p>
      {role === 'funcionario' ? (
        <p className="muted">Como funcionário, você vê a capa. Dono e gerente trocam ou removem.</p>
      ) : null}

      {/* QA #48 P3-3: sucesso na região polite; erro com role="alert" fora dela (sem região aninhada) */}
      <div aria-live="polite">
        {notice?.kind === 'ok' ? <p className="success">{notice.text}</p> : null}
      </div>
      {notice?.kind === 'error' ? (
        <p className="error" role="alert">
          {notice.text}
        </p>
      ) : null}

      {coverHidden ? (
        <div className="notice">
          <p>
            <strong>Capa ocultada pela moderação.</strong>
            {coverHiddenReason ? ` Motivo: ${coverHiddenReason}` : ''}
          </p>
          <p className="muted">
            {isAdmin
              ? 'O restaurante só pode enviar outra capa depois que você liberar.'
              : 'Uma nova capa só pode ser enviada depois que a administração liberar.'}
          </p>
        </div>
      ) : null}

      {hasCover ? (
        image.url && !gaveUp ? (
          <img
            className="cover-photo"
            src={image.url}
            alt={`Capa de ${restaurantName}`}
            onError={() => {
              // URL vencida: descarta e pede outra, UMA vez por caminho. Quebrou de novo (arquivo ilegível
              // ou sumiu): mostra o erro com "Tentar novamente", sem laço.
              if (retriedFor.current === coverPath) {
                setGaveUpFor(coverPath);
                image.fail();
                return;
              }
              retriedFor.current = coverPath;
              image.renew(true);
            }}
          />
        ) : gaveUp || image.failed ? (
          <div className="notice error-box" role="alert">
            <p className="error">Não foi possível carregar a capa agora.</p>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                retriedFor.current = null;
                setGaveUpFor(null);
                image.renew(true);
              }}
            >
              Tentar novamente
            </button>
          </div>
        ) : (
          <p role="status">Carregando capa…</p>
        )
      ) : !coverHidden ? (
        <p className="notice">Este restaurante ainda não tem capa.</p>
      ) : null}

      {editor && !coverHidden ? (
        <div className="cover-edit">
          <label htmlFor={inputId}>{hasCover ? 'Trocar a capa' : 'Escolher uma capa'}</label>
          <input
            ref={fileRef}
            id={inputId}
            type="file"
            accept={COVER_ACCEPT}
            disabled={busy}
            aria-invalid={fileError ? true : undefined}
            aria-describedby={fileError ? `${hintId} ${errorId}` : hintId}
            onChange={onFile}
          />
          <p id={hintId} className="muted">
            JPEG, PNG ou WebP, de 1 KB a 5 MB. Os dados de localização e da câmera são removidos
            antes do envio.
          </p>
          {fileError ? (
            <p id={errorId} className="error" role="alert">
              {fileError}
            </p>
          ) : null}
          {selected ? (
            <div className="cover-preview">
              {selected.preview ? (
                <img
                  className="cover-photo"
                  src={selected.preview}
                  alt="Pré-visualização da nova capa"
                />
              ) : null}
              <div className="actions">
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => {
                    clearSelection();
                    fileRef.current?.focus();
                  }}
                >
                  Cancelar
                </button>
                <button type="button" disabled={busy} onClick={() => void save()}>
                  {busy ? 'Enviando…' : hasCover ? 'Salvar nova capa' : 'Salvar capa'}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="actions">
        {editor && hasCover ? (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={(e) => openDialog('remove', e.currentTarget)}
          >
            Remover capa
          </button>
        ) : null}
        {isAdmin && hasCover ? (
          <button
            type="button"
            className="danger"
            disabled={busy}
            onClick={(e) => openDialog('hide', e.currentTarget)}
          >
            Ocultar capa (moderação)
          </button>
        ) : null}
        {isAdmin && coverHidden ? (
          <button
            type="button"
            disabled={busy}
            onClick={(e) => openDialog('unhide', e.currentTarget)}
          >
            Permitir nova capa
          </button>
        ) : null}
      </div>

      {dialog === 'remove' ? (
        <ConfirmDialog
          title={`Remover a capa de ${restaurantName}`}
          confirmLabel="Remover capa"
          danger
          busy={busy}
          error={dialogError}
          description={
            <p className="muted">
              O restaurante fica sem capa no app até alguém enviar outra. A ação é registrada na
              auditoria.
            </p>
          }
          onCancel={closeDialog}
          onConfirm={() =>
            void runDialog(async () =>
              (await removeCover(restaurantId))
                ? 'Capa removida.'
                : 'Capa removida. O arquivo não pôde ser apagado do armazenamento.',
            )
          }
        />
      ) : null}
      {dialog === 'hide' ? (
        <ConfirmDialog
          title={`Ocultar a capa de ${restaurantName}`}
          confirmLabel="Ocultar capa"
          danger
          busy={busy}
          error={dialogError}
          note={{ label: 'Motivo', required: true, max: COVER_REASON_MAX }}
          description={
            <p className="muted">
              A capa sai do app na hora e o restaurante não pode enviar outra até você liberar. O
              motivo aparece para a equipe do restaurante. A ação é registrada na auditoria.
            </p>
          }
          onCancel={closeDialog}
          onConfirm={(reason) =>
            void runDialog(async () =>
              (await hideCover(restaurantId, reason))
                ? 'Capa ocultada.'
                : 'Capa ocultada. O arquivo não pôde ser apagado do armazenamento.',
            )
          }
        />
      ) : null}
      {dialog === 'unhide' ? (
        <ConfirmDialog
          title={`Permitir nova capa para ${restaurantName}`}
          confirmLabel="Permitir nova capa"
          busy={busy}
          error={dialogError}
          description={
            <p className="muted">
              O restaurante volta a poder enviar uma capa. A capa ocultada não volta. A ação é
              registrada na auditoria.
            </p>
          }
          onCancel={closeDialog}
          onConfirm={() =>
            void runDialog(async () => {
              await unhideCover(restaurantId);
              return 'O restaurante já pode enviar uma nova capa.';
            })
          }
        />
      ) : null}
    </section>
  );
}
