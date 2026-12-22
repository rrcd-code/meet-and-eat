// Edge Function: link de leitura assinado e curto para áudio (D-21 US-54, US-70). SQL não assina links: a RPC
// decide quem pode ouvir (como o usuário) e esta função assina com a service role.
// POST { answer_id } → authorize_profile_audio (dono ou quem pode ver o perfil; 10 min).
// POST { report_id } → admin_authorize_report_audio (só admin, só a CÓPIA da denúncia, antes do dia 85; auditado; 2 min).
// Erros: JSON `{ error: <código> }` (audio_unavailable, evidence_pending, evidence_unavailable, evidence_expired,
//   report_unavailable, not_allowed, not_authenticated, internal).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { jsonResponse, preflight } from '../_shared/cors.ts';
import { mapRpcError, reply, type Reply } from '../_shared/rpc-errors.ts';

Deno.serve(async (req) => {
  const send = (r: Reply) => jsonResponse(req, r.status, r.body);
  if (req.method === 'OPTIONS') return preflight(req);
  if (req.method !== 'POST') return send(reply(405, 'method_not_allowed'));
  const authorization = req.headers.get('Authorization');
  if (!authorization) return send(reply(401, 'not_authenticated'));
  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceKey) return send(reply(500, 'internal'));

  let body: { answer_id?: unknown; report_id?: unknown };
  try {
    body = await req.json();
  } catch {
    return send(reply(400, 'invalid_input'));
  }
  const asUser = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
  const call =
    typeof body.answer_id === 'string'
      ? asUser.rpc('authorize_profile_audio', { p_answer_id: body.answer_id })
      : typeof body.report_id === 'string'
        ? asUser.rpc('admin_authorize_report_audio', { p_report_id: body.report_id })
        : null;
  if (!call) return send(reply(400, 'invalid_input'));
  const { data, error } = await call;
  if (error) return send(mapRpcError(error));
  const grant = data as { bucket: string; path: string; expires_in: number; duration_ms?: number };

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: signed, error: signError } = await admin.storage.from(grant.bucket).createSignedUrl(grant.path, grant.expires_in);
  if (signError || !signed) return send(reply(404, 'audio_unavailable'));
  return jsonResponse(req, 200, { url: signed.signedUrl, expires_in: grant.expires_in, duration_ms: grant.duration_ms ?? null });
});
