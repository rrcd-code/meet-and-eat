// Tradução de erros do PostgREST/RPC para as Edge Functions de áudio (D-21). Sem dependências: testável no Node.
// Códigos de negócio (SQLSTATE P0001, mensagem = código) conhecidos viram 400 com o código; o resto nunca repassa a
// mensagem do banco ao cliente.
export type RpcError = { code?: unknown; message?: unknown } | null | undefined;
export type Reply = { status: number; body: { error: string } };

export const AUDIO_CODES: ReadonlySet<string> = new Set([
  'audio_invalid',
  'audio_too_long',
  'audio_too_short',
  'audio_too_large',
  'audio_limit',
  'audio_unavailable',
  'audio_upload_expired',
  'prompt_limit',
  'prompt_duplicate',
  'question_unavailable',
  'evidence_pending',
  'evidence_unavailable',
  'evidence_expired',
  'report_unavailable',
]);

export const reply = (status: number, error: string): Reply => ({ status, body: { error } });

export function mapRpcError(error: RpcError): Reply {
  const code = typeof error?.code === 'string' ? error.code : '';
  const message = typeof error?.message === 'string' ? error.message.trim() : '';
  if (code === 'P0001' && AUDIO_CODES.has(message)) return reply(400, message);
  if (code === 'P0001' && message === 'not_allowed') return reply(403, 'not_allowed');
  if (code === '28000') return reply(401, 'not_authenticated');
  if (code === '42501') return reply(403, 'not_allowed');
  if (code === '53400') return reply(429, 'rate_limit');
  return reply(500, 'internal');
}
