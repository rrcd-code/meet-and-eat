// Envio de UMA mensagem ao FCM HTTP v1 e classificação da resposta. Sem dependências do Deno.
// Códigos: https://firebase.google.com/docs/reference/fcm/rest/v1/ErrorCode
//   200                                  → ok
//   404 UNREGISTERED / 403 SENDER_ID_MISMATCH / 400 sobre o token de registro → invalid_token (apagar o token)
//   400 outro INVALID_ARGUMENT           → rejected (falha definitiva do aviso; NÃO apaga token — evita apagar
//                                          todos se o payload tiver um defeito)
//   401 / 403 de autenticação            → auth (renova o access_token uma vez; se repetir, para o lote)
//   429 / 500 / 503 / falha de rede      → retry (respeita Retry-After)
import type { FetchLike } from './google-auth.ts';
import type { FcmMessage } from './templates.ts';

export const FCM_BASE_URL = 'https://fcm.googleapis.com';

export type SendOutcome =
  | { kind: 'ok' }
  | { kind: 'invalid_token' }
  | { kind: 'rejected' }
  | { kind: 'auth' }
  | { kind: 'retry'; retryAfterSec: number; throttled: boolean };

interface FcmErrorBody {
  error?: {
    status?: string;
    message?: string;
    details?: Array<{ '@type'?: string; errorCode?: string }>;
  };
}

const fcmErrorCode = (b: FcmErrorBody | null): string | null => {
  for (const d of b?.error?.details ?? []) {
    if (typeof d?.errorCode === 'string') return d.errorCode;
  }
  return typeof b?.error?.status === 'string' ? b.error.status : null;
};

export const parseRetryAfter = (v: string | null): number => {
  if (!v) return 0;
  const n = Number(v);
  if (Number.isFinite(n) && n >= 0) return Math.min(Math.ceil(n), 3600);
  const at = Date.parse(v);
  if (Number.isFinite(at)) return Math.min(Math.max(Math.ceil((at - Date.now()) / 1000), 0), 3600);
  return 0;
};

export const classifyResponse = (status: number, body: FcmErrorBody | null, retryAfter: string | null): SendOutcome => {
  if (status >= 200 && status < 300) return { kind: 'ok' };
  const code = fcmErrorCode(body);
  const msg = (body?.error?.message ?? '').toLowerCase();
  if (status === 404 || code === 'UNREGISTERED') return { kind: 'invalid_token' };
  if (code === 'SENDER_ID_MISMATCH') return { kind: 'invalid_token' };
  if (status === 400) return msg.includes('registration token') ? { kind: 'invalid_token' } : { kind: 'rejected' };
  if (status === 401 || status === 403 || code === 'THIRD_PARTY_AUTH_ERROR') return { kind: 'auth' };
  if (status === 429 || code === 'QUOTA_EXCEEDED') {
    return { kind: 'retry', retryAfterSec: parseRetryAfter(retryAfter) || 60, throttled: true };
  }
  if (status >= 500) return { kind: 'retry', retryAfterSec: parseRetryAfter(retryAfter), throttled: false };
  return { kind: 'rejected' };
};

export const sendFcm = async (
  fetchFn: FetchLike,
  projectId: string,
  accessToken: string,
  message: FcmMessage,
  baseUrl: string = FCM_BASE_URL,
): Promise<SendOutcome> => {
  let res: Response;
  try {
    res = await fetchFn(`${baseUrl}/v1/projects/${encodeURIComponent(projectId)}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(message),
    });
  } catch {
    return { kind: 'retry', retryAfterSec: 0, throttled: false };
  }
  const body = res.ok ? null : ((await res.json().catch(() => null)) as FcmErrorBody | null);
  if (res.ok) await res.body?.cancel().catch(() => undefined);
  return classifyResponse(res.status, body, res.headers.get('Retry-After'));
};
