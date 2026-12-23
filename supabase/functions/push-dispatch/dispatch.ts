// Orquestra um lote reivindicado (public.push_claim) → envios ao FCM → relato (public.push_report).
// Sem dependências do Deno: o envio e a renovação do token OAuth são injetados (FCM simulado nos testes).
// Regras (M11P1-06, PROPOSTA):
//   - um envio por token de cada trabalho (pessoa × categoria; o banco já juntou os avisos);
//   - no máximo `concurrency` envios ao mesmo tempo e `maxSends` por lote (limite de taxa do nosso lado);
//   - 429/QUOTA_EXCEEDED: para de começar envios novos; o que falta volta com o Retry-After;
//   - 401/403 de autenticação: renova o access_token uma vez; se repetir, para o lote (tudo volta para a fila);
//   - token inválido (UNREGISTERED etc.) é relatado para ser apagado;
//   - nada de conteúdo é registrado: o relato e as estatísticas só têm ids da fila, ids de token e contagens.
import type { SendOutcome } from './fcm.ts';
import { buildFcmMessage, isCategory, normalizeDetail, type FcmMessage } from './templates.ts';

export interface ClaimToken {
  id: string;
  token: string;
}

export interface Job {
  ids: number[];
  category: string;
  lock_screen_detail: string;
  tokens: ClaimToken[];
}

export interface Claim {
  claim_id: string;
  jobs: Job[];
}

export interface JobResult {
  ids: number[];
  outcome: 'sent' | 'retry' | 'failed';
  retry_after_s?: number;
}

export interface DispatchReport {
  claim_id: string;
  results: JobResult[];
  invalid_tokens: string[];
}

export interface DispatchStats {
  jobs: number;
  sends: number;
  ok: number;
  invalid_tokens: number;
  retry: number;
  rejected: number;
  throttled: boolean;
  auth_failed: boolean;
}

export interface DispatchDeps {
  sendOne: (message: FcmMessage) => Promise<SendOutcome>;
  refreshAuth: () => Promise<void> | void;
  concurrency?: number;
  maxSends?: number;
}

type TaskResult = SendOutcome | { kind: 'skipped' };

export const parseClaim = (v: unknown): Claim | null => {
  if (!v || typeof v !== 'object') return null;
  const o = v as { claim_id?: unknown; jobs?: unknown };
  if (typeof o.claim_id !== 'string' || !Array.isArray(o.jobs)) return null;
  const jobs: Job[] = [];
  for (const j of o.jobs as Array<Record<string, unknown>>) {
    if (!j || !Array.isArray(j.ids) || !Array.isArray(j.tokens) || typeof j.category !== 'string') return null;
    jobs.push({
      ids: (j.ids as unknown[]).filter((x): x is number => typeof x === 'number'),
      category: j.category,
      lock_screen_detail: typeof j.lock_screen_detail === 'string' ? j.lock_screen_detail : 'nenhum',
      tokens: (j.tokens as Array<Record<string, unknown>>)
        .filter((t) => t && typeof t.id === 'string' && typeof t.token === 'string')
        .map((t) => ({ id: t.id as string, token: t.token as string })),
    });
  }
  return { claim_id: o.claim_id, jobs };
};

export const dispatchClaim = async (
  claim: Claim,
  deps: DispatchDeps,
): Promise<{ report: DispatchReport; stats: DispatchStats }> => {
  const concurrency = Math.max(1, Math.min(deps.concurrency ?? 10, 50));
  const maxSends = Math.max(1, deps.maxSends ?? 500);
  const stats: DispatchStats = {
    jobs: claim.jobs.length,
    sends: 0,
    ok: 0,
    invalid_tokens: 0,
    retry: 0,
    rejected: 0,
    throttled: false,
    auth_failed: false,
  };
  let retryAfter = 0;
  let authRefreshed = false;

  const tasks: Array<{ job: number; token: ClaimToken; message: FcmMessage | null }> = [];
  claim.jobs.forEach((job, i) => {
    const category = isCategory(job.category) ? job.category : null;
    for (const t of job.tokens) {
      tasks.push({
        job: i,
        token: t,
        message: category ? buildFcmMessage(t.token, category, normalizeDetail(job.lock_screen_detail)) : null,
      });
    }
  });
  const results: TaskResult[] = new Array(tasks.length);

  const runOne = async (idx: number): Promise<void> => {
    const task = tasks[idx];
    if (!task.message) {
      results[idx] = { kind: 'rejected' };
      return;
    }
    if (stats.throttled || stats.auth_failed || stats.sends >= maxSends) {
      results[idx] = { kind: 'skipped' };
      return;
    }
    stats.sends++;
    let r = await deps.sendOne(task.message);
    if (r.kind === 'auth' && !authRefreshed) {
      authRefreshed = true;
      try {
        await deps.refreshAuth();
      } catch {
        // sem token novo: o reenvio abaixo volta 'auth' e o lote para
      }
      r = await deps.sendOne(task.message);
    }
    if (r.kind === 'auth') stats.auth_failed = true;
    if (r.kind === 'retry') {
      retryAfter = Math.max(retryAfter, r.retryAfterSec);
      if (r.throttled) stats.throttled = true;
    }
    results[idx] = r;
  };

  let next = 0;
  const worker = async () => {
    while (next < tasks.length) {
      const idx = next++;
      await runOne(idx);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(tasks.length, 1)) }, worker));

  const invalid = new Set<string>();
  const report: DispatchReport = { claim_id: claim.claim_id, results: [], invalid_tokens: [] };
  claim.jobs.forEach((job, i) => {
    const mine = tasks.map((t, k) => ({ t, r: results[k] })).filter((x) => x.t.job === i);
    let anyOk = false;
    let anyRetry = false;
    for (const { t, r } of mine) {
      if (r.kind === 'ok') {
        anyOk = true;
        stats.ok++;
      } else if (r.kind === 'invalid_token') {
        invalid.add(t.token.id);
      } else if (r.kind === 'retry' || r.kind === 'skipped' || r.kind === 'auth') {
        anyRetry = true;
      } else if (r.kind === 'rejected') {
        stats.rejected++;
      }
    }
    if (anyOk) report.results.push({ ids: job.ids, outcome: 'sent' });
    else if (anyRetry) {
      stats.retry++;
      const wait = stats.auth_failed ? Math.max(retryAfter, 60) : retryAfter;
      report.results.push({ ids: job.ids, outcome: 'retry', retry_after_s: wait });
    } else report.results.push({ ids: job.ids, outcome: 'failed' });
  });
  report.invalid_tokens = [...invalid];
  stats.invalid_tokens = invalid.size;
  return { report, stats };
};
