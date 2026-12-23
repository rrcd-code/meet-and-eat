import { useCallback, useRef, useState, type ReactNode } from 'react';
import { ReportSurprise } from './ReportSurprise';
import { ConfirmDialog } from '../components/Dialog';
import {
  ACTION_TEXT,
  NOTE_MAX,
  REPORT_FILTERS,
  REPORT_STATUS_LABEL,
  accountStatusLabel,
  adminErrorMessage,
  categoryLabel,
  contextLabel,
  formatDateTime,
  getReport,
  listReports,
  reinstateAccount,
  resolveReport,
  senderLabel,
  type ReportAction,
  type ReportDetail,
  type ReportRow,
  type GameEvidence,
  type ProfileEvidence,
  type ReportStatus,
} from '../lib/admin';
import { LoadStatus, Notice } from './LoadStatus';
import { useLoad } from './useLoad';

interface Props {
  onOpenPhotos: (userId: string) => void;
  /** Abre a aba Moderação com o conteúdo atual da conta (Marco 9). */
  onOpenContent?: (userId: string) => void;
}

export function ReportsTab({ onOpenPhotos, onOpenContent }: Props) {
  const [filter, setFilter] = useState<ReportStatus>('open');
  const [selected, setSelected] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const openButton = useRef<HTMLButtonElement | null>(null);
  const loader = useCallback(() => listReports(filter), [filter]);
  const { load, reload, retry, setLoad } = useLoad(loader);

  return (
    <>
      {selected ? (
        <ReportDetailView
          reportId={selected}
          onOpenPhotos={onOpenPhotos}
          onOpenContent={onOpenContent}
          onChanged={(text) => {
            setNotice({ kind: 'ok', text });
            reload();
          }}
          onBack={() => {
            setSelected(null);
            // a fila fica montada (oculta) enquanto o detalhe está aberto: o foco volta ao botão "Ver"
            requestAnimationFrame(() => openButton.current?.focus());
          }}
        />
      ) : null}
      <ReportQueue hidden={selected !== null}>
        <div className="toolbar">
          <div className="filters" role="group" aria-label="Filtrar denúncias por status">
            {REPORT_FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                className="chip"
                aria-pressed={filter === f.value}
                onClick={() => {
                  if (f.value === filter) return;
                  setLoad({ state: 'loading' });
                  setFilter(f.value);
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
          <button type="button" className="secondary" onClick={reload}>
            Atualizar
          </button>
        </div>
        {/* com o detalhe aberto, o aviso aparece lá; ao voltar, a fila mostra a última ação */}
        <Notice notice={selected ? null : notice} />
        <LoadStatus
          load={load}
          loadingText="Carregando denúncias…"
          emptyText="Nenhuma denúncia neste filtro."
          isEmpty={(d) => d.length === 0}
          onRetry={retry}
        />
        {load.state === 'ok' && load.data.length > 0 ? (
          <table className="requests">
            <thead>
              <tr>
                <th scope="col">Recebida em</th>
                <th scope="col">Categoria</th>
                <th scope="col">Contexto</th>
                <th scope="col">Conta denunciada</th>
                <th scope="col">Denúncias contra</th>
                <th scope="col">Evidência</th>
                <th scope="col">Ações</th>
              </tr>
            </thead>
            <tbody>
              {load.data.map((r) => (
                <ReportRowView
                  key={r.report_id}
                  report={r}
                  onOpen={(button) => {
                    openButton.current = button;
                    setNotice(null);
                    setSelected(r.report_id);
                  }}
                />
              ))}
            </tbody>
          </table>
        ) : null}
      </ReportQueue>
    </>
  );
}

function ReportQueue({ hidden, children }: { hidden: boolean; children: ReactNode }) {
  return (
    <section className="board" aria-labelledby="denuncias-titulo" hidden={hidden}>
      <h2 id="denuncias-titulo">Denúncias</h2>
      {children}
    </section>
  );
}

function ReportRowView({
  report: r,
  onOpen,
}: {
  report: ReportRow;
  onOpen: (b: HTMLButtonElement) => void;
}) {
  return (
    <tr>
      <td>
        <time dateTime={r.created_at}>{formatDateTime(r.created_at)}</time>
      </td>
      <td>{categoryLabel(r.category)}</td>
      <td>{contextLabel(r.context)}</td>
      <td>
        {r.reported_display_name ?? 'Sem nome'}{' '}
        <span className={`badge badge-account-${r.reported_status ?? 'none'}`}>
          {accountStatusLabel(r.reported_status)}
        </span>
      </td>
      <td>{r.reports_against_count}</td>
      <td>{r.has_evidence ? 'Sim' : 'Não'}</td>
      <td>
        <button
          type="button"
          className="secondary"
          onClick={(e) => onOpen(e.currentTarget)}
          aria-label={`Ver denúncia contra ${r.reported_display_name ?? 'conta sem nome'}`}
        >
          Ver
        </button>
      </td>
    </tr>
  );
}

type Pending = { kind: 'resolve'; action: ReportAction } | { kind: 'reinstate' };

interface DetailProps {
  reportId: string;
  onBack: () => void;
  onChanged: (text: string) => void;
  onOpenPhotos: (userId: string) => void;
  onOpenContent?: (userId: string) => void;
}

function ReportDetailView({
  reportId,
  onBack,
  onChanged,
  onOpenPhotos,
  onOpenContent,
}: DetailProps) {
  const loader = useCallback(() => getReport(reportId), [reportId]);
  const { load, reload, retry } = useLoad(loader);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const submitting = useRef(false);
  const trigger = useRef<HTMLButtonElement | null>(null);

  function open(next: Pending, button: HTMLButtonElement) {
    trigger.current = button;
    setError(null);
    setPending(next);
  }

  function close() {
    setPending(null);
    setError(null);
    trigger.current?.focus();
  }

  async function run(report: ReportDetail, action: Pending, note: string) {
    if (submitting.current) return; // proteção contra duplo envio
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      if (action.kind === 'resolve') {
        await resolveReport(report.report_id, action.action, note);
      } else {
        await reinstateAccount(report.reported_id, note);
      }
      const text =
        action.kind === 'reinstate'
          ? 'Conta reativada.'
          : {
              archive: 'Denúncia arquivada.',
              warn: 'Conta advertida.',
              suspend: 'Conta suspensa.',
              ban: 'Conta banida.',
            }[action.action];
      setPending(null);
      setNotice({ kind: 'ok', text });
      onChanged(text);
      reload();
    } catch (e) {
      setError(adminErrorMessage(e));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="board" aria-labelledby="detalhe-titulo">
      <div className="toolbar">
        <h2 id="detalhe-titulo">Detalhe da denúncia</h2>
        <button type="button" className="secondary" onClick={onBack}>
          Voltar à fila
        </button>
      </div>
      <Notice notice={notice} />
      <LoadStatus
        load={load}
        loadingText="Carregando denúncia…"
        emptyText=""
        isEmpty={() => false}
        onRetry={retry}
      />
      {load.state === 'ok' ? (
        <ReportBody
          report={load.data}
          busy={busy}
          onAction={open}
          onOpenPhotos={() => onOpenPhotos(load.data.reported_id)}
          onOpenContent={onOpenContent ? () => onOpenContent(load.data.reported_id) : undefined}
        />
      ) : null}
      {pending && load.state === 'ok' ? (
        <ConfirmDialog
          title={
            pending.kind === 'reinstate'
              ? 'Reativar conta suspensa'
              : ACTION_TEXT[pending.action].title
          }
          confirmLabel={
            pending.kind === 'reinstate' ? 'Reativar' : ACTION_TEXT[pending.action].confirm
          }
          danger={pending.kind === 'resolve' && pending.action !== 'archive'}
          busy={busy}
          error={error}
          description={
            <p className="muted">
              Conta: {load.data.reported_display_name ?? 'Sem nome'}.{' '}
              {pending.kind === 'resolve'
                ? (ACTION_TEXT[pending.action].warning ?? '')
                : 'Volta a ativa se o perfil estiver completo; senão, ao cadastro.'}{' '}
              A ação é registrada na auditoria.
            </p>
          }
          note={{
            label: 'Nota',
            required: pending.kind === 'resolve' && ACTION_TEXT[pending.action].noteRequired,
            max: NOTE_MAX,
          }}
          onCancel={close}
          onConfirm={(note) => void run(load.data, pending, note)}
        />
      ) : null}
    </section>
  );
}

interface BodyProps {
  report: ReportDetail;
  busy: boolean;
  onAction: (p: Pending, b: HTMLButtonElement) => void;
  onOpenPhotos: () => void;
  onOpenContent?: () => void;
}

function ReportBody({ report: r, busy, onAction, onOpenPhotos, onOpenContent }: BodyProps) {
  const actions: ReportAction[] = ['archive', 'warn', 'suspend', 'ban'];
  return (
    <div className="detail">
      <dl className="facts">
        <dt>Status</dt>
        <dd>{REPORT_STATUS_LABEL[r.status] ?? r.status}</dd>
        <dt>Recebida em</dt>
        <dd>
          <time dateTime={r.created_at}>{formatDateTime(r.created_at)}</time>
        </dd>
        <dt>Categoria</dt>
        <dd>{categoryLabel(r.category)}</dd>
        <dt>Contexto</dt>
        <dd>{contextLabel(r.context)}</dd>
        <dt>Conta denunciada</dt>
        <dd>
          {r.reported_display_name ?? 'Sem nome'} ({accountStatusLabel(r.reported_status)})
        </dd>
        <dt>Denúncias contra esta conta</dt>
        <dd>{r.reports_against_count}</dd>
        <dt>Advertências anteriores</dt>
        <dd>{r.warnings_count}</dd>
      </dl>

      <h3>Relato</h3>
      <p className="quote">{r.description ? r.description : 'Sem texto livre.'}</p>

      <h3>Evidência (mensagens copiadas na denúncia)</h3>
      {r.evidence.length === 0 ? (
        <p className="muted">Sem mensagens anexadas.</p>
      ) : (
        <ol className="evidence">
          {r.evidence.map((m, i) => (
            <li key={`${m.sent_at}-${i}`} className={`evidence-${m.sender}`}>
              <strong>{senderLabel(m.sender)}</strong> ·{' '}
              <time dateTime={m.sent_at}>{formatDateTime(m.sent_at)}</time>
              <p>{m.body}</p>
            </li>
          ))}
        </ol>
      )}
      <p className="muted">A identidade de quem denunciou não é exibida.</p>

      {r.profile_evidence ? <ProfileEvidenceView evidence={r.profile_evidence} /> : null}
      {r.game_evidence && r.game_evidence.length > 0 ? (
        <GameEvidenceView evidence={r.game_evidence} />
      ) : null}

      {r.context === 'surpresa' ? (
        <ReportSurprise key={r.report_id} reportId={r.report_id} />
      ) : null}

      <div className="actions">
        {r.status === 'open'
          ? actions.map((a) => (
              <button
                key={a}
                type="button"
                className={a === 'archive' ? 'secondary' : a === 'ban' ? 'danger' : undefined}
                disabled={busy}
                onClick={(e) => onAction({ kind: 'resolve', action: a }, e.currentTarget)}
              >
                {ACTION_TEXT[a].label}
              </button>
            ))
          : null}
        {r.reported_status === 'suspended' ? (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={(e) => onAction({ kind: 'reinstate' }, e.currentTarget)}
          >
            Reativar conta
          </button>
        ) : null}
        <button type="button" className="link" onClick={onOpenPhotos}>
          Moderar fotos desta conta
        </button>
        {onOpenContent ? (
          <button type="button" className="link" onClick={onOpenContent}>
            Moderar conteúdo desta conta
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** Cópia do perfil feita na denúncia (contexto `card`): só leitura; a ação é no conteúdo atual. */
function ProfileEvidenceView({ evidence: e }: { evidence: ProfileEvidence }) {
  const answers = (e.respostas ?? []).filter((a) => a.texto);
  return (
    <>
      <h3>Cópia do perfil na denúncia</h3>
      <dl className="facts">
        <dt>Bio</dt>
        <dd>{e.bio ?? 'Sem bio.'}</dd>
        <dt>Profissão</dt>
        <dd>{e.profissao ?? 'Sem profissão.'}</dd>
        {answers.map((a) => (
          <div key={a.id} className="facts-row">
            <dt>{a.pergunta}</dt>
            <dd>
              {a.texto}
              {a.oculta ? ' (já estava oculta)' : ''}
            </dd>
          </div>
        ))}
        {e.comentario ? (
          <>
            <dt>Comentário enviado a quem denunciou</dt>
            <dd>{e.comentario.texto}</dd>
          </>
        ) : null}
      </dl>
    </>
  );
}

/** Cópia do jogo: só perguntas e respostas reveladas + a resposta de quem denunciou (US-69). */
function GameEvidenceView({ evidence }: { evidence: GameEvidence[] }) {
  return (
    <>
      <h3>Cópia do jogo de perguntas</h3>
      <ol className="evidence">
        {evidence.map((g, i) => (
          <li key={`${g.em}-${i}`}>
            <strong>{g.pergunta}</strong> · enviada por {senderLabel(g.enviada_por).toLowerCase()} ·{' '}
            <time dateTime={g.em}>{formatDateTime(g.em)}</time>
            <p>Denunciante: {g.resposta_denunciante ?? 'Sem resposta.'}</p>
            <p>
              Denunciado:{' '}
              {g.revelada
                ? (g.resposta_denunciado ?? 'Sem resposta.')
                : 'Não revelada (não copiada).'}
            </p>
          </li>
        ))}
      </ol>
    </>
  );
}
