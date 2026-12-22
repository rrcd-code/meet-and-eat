// Resposta do convite feito pelo DONO (gerente/funcionário). Módulo puro (sem APIs do Deno) para ser testado no
// Vitest do painel. Regra (QA PR #31, P2): a resposta NÃO pode revelar se o e-mail tem conta no app. Todo desfecho
// que depende da conta alvo (convite novo, conta existente recusada, troca de papel, nada a mudar) vira a mesma
// resposta neutra; só saem códigos que dependem de quem chama ou do pedido.

export type OwnerLinkOutcome = 'linked' | 'role_changed' | 'unchanged' | 'not_eligible';

export const OWNER_NEUTRAL_STATUS = 'sent';

/** Tempo mínimo de resposta do fluxo do dono (ms): aproxima o caminho com e sem envio de e-mail. */
export const OWNER_MIN_RESPONSE_MS = 1500;

// Erros que não dependem da conta alvo (ou que o dono já sabe: membro dono do próprio restaurante)
const CALLER_ERRORS: Record<string, number> = {
  not_allowed: 403,
  invalid_role: 400,
  rate_limited: 429,
  member_is_owner: 409,
};

export function ownerInviteResponse(
  outcome: OwnerLinkOutcome | null,
  errorCode: string | null,
): { http: number; body: { status: string } | { error: string } } {
  if (errorCode) {
    const http = CALLER_ERRORS[errorCode];
    return http ? { http, body: { error: errorCode } } : { http: 500, body: { error: 'link_failed' } };
  }
  if (outcome === null) return { http: 500, body: { error: 'link_failed' } };
  return { http: 200, body: { status: OWNER_NEUTRAL_STATUS } };
}

/** Quanto falta esperar para a resposta sair no mínimo em `min` ms desde `startedAt`. */
export function remainingDelay(startedAt: number, now: number, min = OWNER_MIN_RESPONSE_MS): number {
  return Math.max(0, min - (now - startedAt));
}
