// Convite feito pelo DONO (gerente/funcionário). Módulo puro (sem APIs do Deno), testado no Vitest do painel
// (apps/web/src/lib/invite-owner-response.test.ts).
//
// Regra (QA e Gatekeeper do PR #31): nada do que o dono vê pode revelar se o e-mail tem conta no app.
//   * O convite vira SEMPRE um convite pendente (member_create_invitation), sem olhar a conta. O vínculo só nasce
//     quando a pessoa entra no painel com esse e-mail e aceita (accept_restaurant_invitation).
//   * Erros só antes de olhar a conta, e só os que dependem de quem chama ou do pedido
//     (not_allowed, invalid_role, invalid_email, rate_limited — tentativas do próprio dono por hora).
//   * Depois, o aviso por e-mail roda em segundo plano: conta nova recebe o convite do Auth (cria a conta, sem
//     vínculo); conta existente recebe o código de acesso ao painel. Qualquer falha vai só para o audit_log.
//   * A resposta é sempre { status: 'sent' } (HTTP 200), depois de um atraso FIXO que não espera o aviso.

export const OWNER_NEUTRAL_STATUS = 'sent';

/** Atraso fixo da resposta do fluxo do dono (ms). */
export const OWNER_RESPONSE_DELAY_MS = 2000;

/** Desfechos internos registrados no audit_log (member_invite_log). */
export type OwnerFailure = 'lookup_failed' | 'invite_failed' | 'notify_failed';

const CREATE_ERRORS: Record<string, number> = {
  not_allowed: 403,
  invalid_role: 400,
  invalid_email: 400,
  rate_limited: 429,
};

export type OwnerResponse = { http: number; body: { status: string } | { error: string } };

export const NEUTRAL: OwnerResponse = { http: 200, body: { status: OWNER_NEUTRAL_STATUS } };

/** Resposta para um erro ao criar o convite (antes de qualquer consulta à conta alvo). */
export function createErrorResponse(errorCode: string): OwnerResponse {
  const http = CREATE_ERRORS[errorCode];
  return http ? { http, body: { error: errorCode } } : { http: 500, body: { error: 'invitation_failed' } };
}

type RpcResult<T> = { data: T | null; error: { message: string } | null };
type AuthResult = { error: { code?: string } | null };

export interface OwnerInviteDeps {
  createInvitation(): Promise<RpcResult<unknown>>;
  findUser(): Promise<RpcResult<{ user_id: string }[]>>;
  /** Conta nova: convite do Auth (cria a conta e manda o e-mail). */
  inviteNewAccount(): Promise<AuthResult>;
  /** Conta existente: código de acesso ao painel por e-mail (sem criar conta). */
  notifyExistingAccount(): Promise<AuthResult>;
  logFailure(failure: OwnerFailure, detail: string | null): Promise<void>;
  sleep(ms: number): Promise<void>;
  /** EdgeRuntime.waitUntil, quando existe: mantém o aviso vivo depois da resposta. */
  waitUntil?: (p: Promise<unknown>) => void;
}

/** Aviso por e-mail. Nunca lança: falhas viram registro no audit_log. */
export async function notifyInvitee(deps: OwnerInviteDeps): Promise<void> {
  const log = async (f: OwnerFailure, d: string | null) => {
    try {
      await deps.logFailure(f, d);
    } catch {
      // sem saída para o dono
    }
  };
  try {
    const found = await deps.findUser();
    if (found.error) return await log('lookup_failed', found.error.message.slice(0, 100));
    const exists = (found.data ?? []).length > 0;
    if (!exists) {
      const r = await deps.inviteNewAccount();
      if (!r.error) return;
      const code = r.error.code ?? null;
      // corrida: a conta passou a existir entre a busca e o convite → manda o código de acesso
      if (code !== 'email_exists' && code !== 'user_already_exists') return await log('invite_failed', code);
    }
    const n = await deps.notifyExistingAccount();
    if (n.error) await log('notify_failed', n.error.code ?? null);
  } catch (e) {
    await log('notify_failed', e instanceof Error ? e.message.slice(0, 100) : null);
  }
}

/** Fluxo completo do dono (depois de confirmar com o JWT que quem chama é dono do restaurante). */
export async function runOwnerInvite(deps: OwnerInviteDeps): Promise<OwnerResponse> {
  const created = await deps.createInvitation();
  if (created.error) return createErrorResponse(created.error.message);

  // O aviso não é esperado: a resposta sai sempre após o mesmo atraso fixo.
  const work = notifyInvitee(deps);
  if (deps.waitUntil) deps.waitUntil(work);
  await deps.sleep(OWNER_RESPONSE_DELAY_MS);
  return NEUTRAL;
}
