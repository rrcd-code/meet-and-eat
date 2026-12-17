import { useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  FUNNEL_STEPS,
  MAX_MONTHS,
  addMonths,
  adminErrorMessage,
  formatMonth,
  formatRate,
  lastClosedMonth,
  lastD30Month,
  metricsD30,
  metricsFunnel,
  validateMonthRange,
  type D30Row,
  type FunnelRow,
} from '../lib/admin';
import type { Load } from './useLoad';

/** Métricas agregadas (US-33). Nunca por pessoa; células com 1 a 4 pessoas vêm ocultas (M5-04). */
export function MetricsTab({ now }: { now?: Date }) {
  // data fixada ao abrir a aba (o mês corrente não muda durante a sessão de uso)
  const [today] = useState(() => now ?? new Date());
  return (
    <section className="board" aria-labelledby="metricas-titulo">
      <h2 id="metricas-titulo">Métricas</h2>
      <p className="muted">
        Só meses já encerrados, até {MAX_MONTHS} por consulta. Para proteger a privacidade,
        contagens de 1 a 4 pessoas aparecem como <strong>&lt;5</strong> (oculto) e as demais são
        arredondadas para baixo ao múltiplo de 5. Cada consulta é registrada na auditoria.
      </p>
      <FunnelSection maxMonth={lastClosedMonth(today)} />
      <D30Section maxMonth={lastD30Month(today)} />
    </section>
  );
}

function useMonthQuery<T>(maxMonth: string, fetch: (from: string, to: string) => Promise<T>) {
  const [from, setFrom] = useState(addMonths(maxMonth, -2));
  const [to, setTo] = useState(maxMonth);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [result, setResult] = useState<Load<T> | null>(null);
  const running = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (running.current) return;
    const problem = validateMonthRange(from, to, maxMonth);
    setRangeError(problem);
    if (problem) return;
    running.current = true;
    setResult({ state: 'loading' });
    try {
      setResult({ state: 'ok', data: await fetch(from, to) });
    } catch (e) {
      setResult({ state: 'error', message: adminErrorMessage(e) });
    } finally {
      running.current = false;
    }
  }

  const range: RangeQuery = {
    from,
    setFrom,
    to,
    setTo,
    rangeError,
    submit,
    loading: result?.state === 'loading',
  };
  return { range, result };
}

interface RangeQuery {
  from: string;
  setFrom: (v: string) => void;
  to: string;
  setTo: (v: string) => void;
  rangeError: string | null;
  submit: (e: FormEvent) => void;
  loading: boolean;
}

function RangeForm(props: { label: string; maxMonth: string; query: RangeQuery }) {
  const { label, maxMonth, query } = props;
  const fromId = useId();
  const toId = useId();
  const errId = useId();
  return (
    <form
      className="invite-fields"
      onSubmit={(e) => void query.submit(e)}
      noValidate
      aria-label={label}
    >
      <label htmlFor={fromId}>
        De
        <input
          id={fromId}
          type="month"
          max={maxMonth}
          value={query.from}
          aria-describedby={query.rangeError ? errId : undefined}
          onChange={(e) => query.setFrom(e.target.value)}
        />
      </label>
      <label htmlFor={toId}>
        Até
        <input
          id={toId}
          type="month"
          max={maxMonth}
          value={query.to}
          aria-describedby={query.rangeError ? errId : undefined}
          onChange={(e) => query.setTo(e.target.value)}
        />
      </label>
      <button type="submit" disabled={query.loading}>
        Consultar
      </button>
      {query.rangeError ? (
        <p id={errId} role="alert" className="error">
          {query.rangeError}
        </p>
      ) : null}
    </form>
  );
}

function Result<T>({
  result,
  children,
}: {
  result: Load<T> | null;
  children: (d: T) => ReactNode;
}) {
  if (!result) return null;
  if (result.state === 'loading') return <p role="status">Consultando…</p>;
  if (result.state === 'error')
    return (
      <p role="alert" className="error">
        {result.message}
      </p>
    );
  return <>{children(result.data)}</>;
}

/** Célula de contagem: oculta vira "<5" com explicação acessível. */
function Count({ value, suppressed }: { value: number; suppressed: boolean }) {
  if (suppressed)
    return (
      <abbr className="suppressed" title="Oculto: entre 1 e 4 pessoas">
        &lt;5<span className="sr-only"> (oculto)</span>
      </abbr>
    );
  return <>{value}</>;
}

function FunnelSection({ maxMonth }: { maxMonth: string }) {
  const query = useMonthQuery<FunnelRow[]>(maxMonth, metricsFunnel);
  return (
    <section className="metric" aria-labelledby="funil-titulo">
      <h3 id="funil-titulo">Funil por mês</h3>
      <RangeForm label="Período do funil" maxMonth={maxMonth} query={query.range} />
      <Result result={query.result}>
        {(rows) => {
          const months = [...new Set(rows.map((r) => r.month))];
          if (months.length === 0) return <p className="notice">Sem dados no período.</p>;
          return months.map((month) => {
            const monthRows = rows.filter((r) => r.month === month);
            const max = Math.max(5, ...monthRows.map((r) => r.people));
            return (
              <table key={month} className="requests metrics">
                <caption>{formatMonth(month)}</caption>
                <thead>
                  <tr>
                    <th scope="col">Etapa</th>
                    <th scope="col">Pessoas</th>
                    <th scope="col" aria-hidden="true" />
                  </tr>
                </thead>
                <tbody>
                  {FUNNEL_STEPS.map(({ step, label }) => {
                    const row = monthRows.find((r) => r.step === step);
                    const people = row?.people ?? 0;
                    return (
                      <tr key={step}>
                        <th scope="row">{label}</th>
                        <td>
                          <Count value={people} suppressed={row?.suppressed ?? false} />
                        </td>
                        <td aria-hidden="true" className="bar-cell">
                          <span
                            className={`bar${row?.suppressed ? ' bar-suppressed' : ''}`}
                            style={{ width: `${row?.suppressed ? 0 : (people / max) * 100}%` }}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            );
          });
        }}
      </Result>
    </section>
  );
}

function D30Section({ maxMonth }: { maxMonth: string }) {
  const query = useMonthQuery<D30Row[]>(maxMonth, metricsD30);
  return (
    <section className="metric" aria-labelledby="d30-titulo">
      <h3 id="d30-titulo">Retenção D30 por coorte</h3>
      <p className="muted">
        Coorte = quem concluiu o onboarding no mês; retida = algum uso entre o 30º e o 37º dia
        (PROPOSTA). A coorte inteira fica oculta quando retidos ou não retidos são menos de 5. Só
        coortes encerradas há mais de 38 dias.
      </p>
      <RangeForm label="Período da coorte D30" maxMonth={maxMonth} query={query.range} />
      <Result result={query.result}>
        {(rows) =>
          rows.length === 0 ? (
            <p className="notice">Sem dados no período.</p>
          ) : (
            <table className="requests metrics">
              <caption>Retenção D30</caption>
              <thead>
                <tr>
                  <th scope="col">Coorte</th>
                  <th scope="col">Pessoas na coorte</th>
                  <th scope="col">Retidas no D30</th>
                  <th scope="col">Taxa</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.cohort_month}>
                    <th scope="row">{formatMonth(r.cohort_month)}</th>
                    {r.suppressed ? (
                      <td colSpan={3}>
                        <span className="suppressed">oculto</span> — poucas pessoas para mostrar sem
                        risco de identificação
                      </td>
                    ) : (
                      <>
                        <td>{r.cohort_size}</td>
                        <td>{r.retained_d30}</td>
                        <td>
                          {formatRate(r.rate)}
                          <span
                            aria-hidden="true"
                            className="bar"
                            style={{ width: `${(r.rate ?? 0) * 100}%` }}
                          />
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )
        }
      </Result>
    </section>
  );
}
