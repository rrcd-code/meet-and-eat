// Convite feito pelo DONO (gerente/funcionário). Módulo puro (sem APIs do Deno), testado no Vitest do painel
// (apps/web/src/lib/invite-owner-response.test.ts).
//
// Regra (QA e Gatekeeper do PR #31): a resposta ao dono NÃO pode revelar se o e-mail tem conta no app.
//   * Antes de olhar a conta alvo, só saem erros que dependem de quem chama ou do pedido
//     (not_allowed, invalid_role, rate_limited — tentativas do próprio dono por hora).
//   * Depois da pré-checagem, TODO desfecho vira a mesma resposta neutra { status: 'sent' } (HTTP 200): convite
//     novo, conta existente recusada, troca de papel, membro dono, falha de envio do e-mail (inclusive limite de envio
//     do Auth/SMTP), falha de busca ou de vínculo. O desfecho real vai só para o audit_log (o dono não lê).
//   * Tempo: a resposta sai depois de um atraso FIXO, que não depende do processamento (o processamento continua em
//     segundo plano via EdgeRuntime.waitUntil). Sem waitUntil, espera o processamento e completa até o piso.

export type OwnerLinkOutcome = 'linked' | 'role_changed' | 'unchanged' | 'not_eligible';

/** Desfechos internos registrados no audit_log (member_invite_log). */
export type OwnerFailure = 'lookup_failed' | 'invite_failed' | 'link_failed';

export const OWNER_NEUTRAL_STATUS = 'sent';

/** Atraso fixo da resposta do fluxo do dono (ms). */
export const OWNER_RESPONSE_DELAY_MS = 2000;

const PRECHECK_ERRORS: Record<string, number> = {
  not_allowed: 403,
  invalid_role: 400,
  rate_limited: 429,
};

export type OwnerResponse = { http: number; body: { status: string } | { error: string } };

export const NEUTRAL: OwnerResponse = { http: 200, body: { status: OWNER_NEUTRAL_STATUS } };

/** Resposta para um erro da pré-checagem (antes de qualquer consulta à conta alvo). */
export function precheckResponse(errorCode: string): OwnerResponse {
  const http = PRECHECK_ERRORS[errorCode];
  return http ? { http, body: { error: errorCode } } : { http: 500, body: { error: 'precheck_failed' } };
}

type FoundUser = { user_id: string; status: string | null; links: number };
type RpcResult<T> = { data: T | null; error: { message: string } | null };

export interface OwnerInviteDeps {
  precheck(): Promise<RpcResult<unknown>>;
  findUser(): Promise<RpcResult<FoundUser[]>>;
  /** Convite por e-mail (Auth). code = código do erro do Auth, se houver. */
  invite(): Promise<{ userId: string | null; error: { code?: string } | null }>;
  link(newUserId: string | null): Promise<RpcResult<OwnerLinkOutcome>>;
  deleteUser(userId: string): Promise<void>;
  logFailure(failure: OwnerFailure, detail: string | null): Promise<void>;
  sleep(ms: number): Promise<void>;
  /** EdgeRuntime.waitUntil, quando existe: o processamento segue depois da resposta. */
  waitUntil?: (p: Promise<unknown>) => void;
}

/** Tudo o que depende da conta alvo. Nunca lança: falhas viram registro no audit_log. */
export async function processOwnerInvite(deps: OwnerInviteDeps): Promise<void> {
  try {
    const found = await deps.findUser();
    if (found.error) return await deps.logFailure('lookup_failed', found.error.message);
    const before = (found.data ?? [])[0] ?? null;

    let createdHere: string | null = null;
    if (before === null) {
      const invited = await deps.invite();
      if (invited.error) {
        const code = invited.error.code ?? null;
        // corrida: a conta passou a existir → segue só para o vínculo (que recusa conta não criada aqui)
        if (code !== 'email_exists' && code !== 'user_already_exists') {
          return await deps.logFailure('invite_failed', code);
        }
      } else {
        createdHere = invited.userId;
      }
    }

    const linked = await deps.link(createdHere);
    if (linked.error) await deps.logFailure('link_failed', linked.error.message);
    if ((linked.error || linked.data === 'not_eligible') && createdHere) {
      // desfaz só a conta criada NESTA chamada, se continua sem vínculo e pendente
      const now = await deps.findUser();
      const row = (now.data ?? [])[0];
      if (!now.error && row && row.user_id === createdHere && row.links === 0 && row.status === 'pending_onboarding') {
        await deps.deleteUser(createdHere);
      }
    }
  } catch (e) {
    try {
      await deps.logFailure('link_failed', e instanceof Error ? e.message.slice(0, 100) : null);
    } catch {
      // sem saída para o dono
    }
  }
}

/** Fluxo completo do dono (depois de confirmar com o JWT que quem chama é dono do restaurante). */
export async function runOwnerInvite(deps: OwnerInviteDeps): Promise<OwnerResponse> {
  const pre = await deps.precheck();
  if (pre.error) return precheckResponse(pre.error.message);

  const work = processOwnerInvite(deps);
  if (deps.waitUntil) {
    deps.waitUntil(work);
    await deps.sleep(OWNER_RESPONSE_DELAY_MS);
  } else {
    const started = Date.now();
    await work;
    await deps.sleep(Math.max(0, OWNER_RESPONSE_DELAY_MS - (Date.now() - started)));
  }
  return NEUTRAL;
}
