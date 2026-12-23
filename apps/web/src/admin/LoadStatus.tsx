import type { Load } from './useLoad';

interface Props<T> {
  load: Load<T>;
  loadingText: string;
  emptyText: string;
  isEmpty: (data: T) => boolean;
  onRetry: () => void;
}

/** Estados comuns: carregando, erro com "Tentar novamente" e vazio. */
export function LoadStatus<T>({ load, loadingText, emptyText, isEmpty, onRetry }: Props<T>) {
  if (load.state === 'loading') return <p role="status">{loadingText}</p>;
  if (load.state === 'error')
    return (
      <div role="alert" className="notice error-box">
        <p className="error">{load.message}</p>
        <button type="button" className="secondary" onClick={onRetry}>
          Tentar novamente
        </button>
      </div>
    );
  if (isEmpty(load.data)) return <p className="notice">{emptyText}</p>;
  return null;
}

export function Notice({ notice }: { notice: { kind: 'ok' | 'error'; text: string } | null }) {
  return (
    <>
      {/* QA #48 P3-3: erro com role="alert" fora da região polite (sem região aninhada) */}
      <div aria-live="polite">
        {notice?.kind === 'ok' ? <p className="success">{notice.text}</p> : null}
      </div>
      {notice?.kind === 'error' ? (
        <p className="error" role="alert">
          {notice.text}
        </p>
      ) : null}
    </>
  );
}
