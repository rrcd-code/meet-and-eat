/** `same-origin` usa o endereço do próprio painel (proxy do Vite em desenvolvimento). */
export function resolveSupabaseUrl(raw: string | undefined, origin: string): string | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  return value === 'same-origin' ? origin : value;
}

export type SendCodeFailure = 'network' | 'not_invited' | 'other';

/** Classifica a falha do envio de código para mostrar a causa real. */
export function classifySendCodeError(error: unknown): SendCodeFailure {
  const e = error as { name?: string; status?: number; code?: string; message?: string } | null;
  if (!e) return 'other';
  if (e.name === 'AuthRetryableFetchError' || e.name === 'TypeError' || e.status === 0) {
    return 'network';
  }
  if (e.code === 'otp_disabled' || /signups not allowed/i.test(e.message ?? '')) {
    return 'not_invited';
  }
  return 'other';
}
