// Autenticação de quem chama a push-dispatch: só o agendador do banco (pg_cron → pg_net), com o cabeçalho
// `x-push-dispatch-secret` igual ao segredo PUSH_DISPATCH_SECRET (Supabase secrets + Vault). Sem Deno.
// A função é publicada com verify_jwt = false (config.jsonc) porque o agendador não tem JWT de usuário;
// esta conferência substitui a do gateway. Segredo curto (< 32 caracteres) = função desligada.

export const SECRET_HEADER = 'x-push-dispatch-secret';

const enc = new TextEncoder();

// Comparação em tempo constante (para o mesmo tamanho)
export const timingSafeEqual = (a: string, b: string): boolean => {
  const x = enc.encode(a);
  const y = enc.encode(b);
  let diff = x.length ^ y.length;
  const n = Math.max(x.length, y.length);
  for (let i = 0; i < n; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
};

export const isAuthorized = (provided: string | null, expected: string | undefined | null): boolean => {
  if (!expected || expected.length < 32) return false;
  if (!provided) return false;
  return timingSafeEqual(provided, expected);
};
