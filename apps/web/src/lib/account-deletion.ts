// Página pública de exclusão de conta (US-34, exigência da Google Play).
// Mesmo fluxo do app (US-04): prova de posse do e-mail por código → Edge Function `delete-account`.
// Nunca registrar o e-mail em log.
import { classifySendCodeError } from './supabase-url';

export const DELETION_PATH = '/excluir-conta';

/** Aceita /excluir-conta e /excluir-conta/ (sem roteador: o Vite serve o index.html em qualquer caminho). */
export function isDeletionPath(pathname: string): boolean {
  return pathname.replace(/\/+$/, '') === DELETION_PATH;
}

/**
 * Resultado neutro do envio: `sent` vale tanto para "código enviado" quanto para "não existe conta"
 * (não revela se o e-mail tem cadastro). Só a falha de rede é mostrada como tal.
 */
export type SendResult = 'sent' | 'network';

export function classifyDeletionSend(error: unknown): SendResult {
  if (!error) return 'sent';
  // Qualquer resposta do servidor (inclusive 429 de limite de reenvio) fica neutra: não revela a conta.
  return classifySendCodeError(error) === 'network' ? 'network' : 'sent';
}

/** Status que não se autoexcluem (prepare_account_deletion recusa — OQ-18): pedido pelo suporte. */
const SUPPORT_ONLY = new Set(['underage', 'suspended', 'banned']);

export type AccountCheck =
  | { kind: 'support_only' }
  | { kind: 'ok'; role: 'user' | 'restaurant_operator' | 'admin' | 'unknown' };

export function checkAccount(
  profile: { platform_role?: unknown; status?: unknown } | null,
): AccountCheck {
  if (profile && typeof profile.status === 'string' && SUPPORT_ONLY.has(profile.status)) {
    return { kind: 'support_only' };
  }
  const role = profile?.platform_role;
  if (role === 'user' || role === 'restaurant_operator' || role === 'admin')
    return { kind: 'ok', role };
  return { kind: 'ok', role: 'unknown' };
}

/**
 * Falhas da Edge Function `delete-account`:
 * - 400 → prepare_account_deletion recusou (menor, suspensa, banida) → suporte;
 * - 401 → sessão inválida/expirada → pedir novo código;
 * - rede / 5xx → tentar de novo (todas as etapas são idempotentes).
 */
export type DeleteFailure = 'support_only' | 'session' | 'network' | 'retry';

export function classifyDeleteError(error: unknown): DeleteFailure {
  const e = error as { name?: string; context?: { status?: unknown } } | null;
  if (!e) return 'retry';
  if (e.name === 'FunctionsFetchError' || e.name === 'TypeError') return 'network';
  const status = typeof e.context?.status === 'number' ? e.context.status : undefined;
  if (status === 400 || status === 403) return 'support_only';
  if (status === 401) return 'session';
  return 'retry';
}

export interface DeletionApi {
  sendCode: (email: string) => Promise<SendResult>;
  verifyCode: (email: string, code: string) => Promise<void>;
  checkAccount: () => Promise<AccountCheck>;
  deleteAccount: () => Promise<void>;
  signOut: () => Promise<void>;
}
