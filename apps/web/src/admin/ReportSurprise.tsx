// Denúncia com contexto `surpresa` (US-50): cópia guardada na denúncia e atalho para a moderação da surpresa.
// As duas leituras são auditadas no servidor; por isso só carregam quando o admin pede.
import { useEffect, useRef, useState } from 'react';
import {
  adminGetReportSurprise,
  formatDateTime,
  limitLabel,
  reasonLabel,
  statusLabel,
  surpriseErrorMessage,
  typeLabel,
  type ReportSurpriseSnapshot,
} from '../lib/surprises';
import { SurpriseModeration } from './SurpriseModeration';

type Load =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ok'; data: ReportSurpriseSnapshot };

export function ReportSurprise({ reportId }: { reportId: string }) {
  const [load, setLoad] = useState<Load>({ state: 'idle' });
  const [moderating, setModerating] = useState(false);
  // GK36-3: ao fechar a moderação, o foco volta para "Moderar a surpresa atual"
  const moderateButton = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef(false);
  useEffect(() => {
    if (!moderating && returnFocus.current) {
      returnFocus.current = false;
      moderateButton.current?.focus();
    }
  }, [moderating]);

  function fetchSnapshot() {
    setLoad({ state: 'loading' });
    adminGetReportSurprise(reportId)
      .then((data) => setLoad({ state: 'ok', data }))
      .catch((e: unknown) => setLoad({ state: 'error', message: surpriseErrorMessage(e) }));
  }

  return (
    <div className="report-surprise">
      <h3>Surpresa denunciada</h3>
      {load.state === 'idle' ? (
        <button type="button" className="secondary" onClick={fetchSnapshot}>
          Ver cópia da surpresa (leitura auditada)
        </button>
      ) : null}
      {load.state === 'loading' ? <p role="status">Carregando cópia da surpresa…</p> : null}
      {load.state === 'error' ? (
        <div role="alert" className="notice error-box">
          <p className="error">{load.message}</p>
          <button type="button" className="secondary" onClick={fetchSnapshot}>
            Tentar novamente
          </button>
        </div>
      ) : null}
      {load.state === 'ok' ? (
        <>
          <dl className="facts">
            <dt>Quem denunciou</dt>
            <dd>{load.data.reporter_role === 'criador' ? 'Quem preparou' : 'Convidado'}</dd>
            <dt>Status na denúncia</dt>
            <dd>{statusLabel(load.data.status)}</dd>
            <dt>Tipo</dt>
            <dd>{typeLabel(load.data.type)}</dd>
            <dt>Encontro</dt>
            <dd>
              <time dateTime={load.data.starts_at}>{formatDateTime(load.data.starts_at)}</time>
            </dd>
            <dt>Observação de quem preparou</dt>
            <dd>{load.data.creator_note ?? 'Sem texto.'}</dd>
            <dt>Limites do convidado</dt>
            <dd>
              {load.data.invitee_limits.length === 0
                ? 'Nenhum.'
                : load.data.invitee_limits.map((l) => limitLabel(l)).join('; ')}
            </dd>
            <dt>Observação do convidado</dt>
            <dd>{load.data.invitee_note ?? 'Sem texto.'}</dd>
            {load.data.decline_reason ? (
              <>
                <dt>Motivo do restaurante</dt>
                <dd>
                  {reasonLabel(load.data.decline_reason)}
                  {load.data.decline_text ? ` — ${load.data.decline_text}` : ''}
                </dd>
              </>
            ) : null}
            <dt>Copiada em</dt>
            <dd>
              <time dateTime={load.data.captured_at}>{formatDateTime(load.data.captured_at)}</time>
            </dd>
          </dl>
          {load.data.surprise_id && !moderating ? (
            <button
              ref={moderateButton}
              type="button"
              className="secondary"
              onClick={() => setModerating(true)}
            >
              Moderar a surpresa atual
            </button>
          ) : null}
          {!load.data.surprise_id ? (
            <p className="muted">A surpresa original não existe mais (retenção).</p>
          ) : null}
          {load.data.surprise_id && moderating ? (
            <SurpriseModeration
              surpriseId={load.data.surprise_id}
              backLabel="Fechar moderação"
              headingLevel={4}
              onBack={() => {
                returnFocus.current = true;
                setModerating(false);
              }}
            />
          ) : null}
        </>
      ) : null}
    </div>
  );
}
