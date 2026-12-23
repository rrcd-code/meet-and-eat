// Edge Function: resposta em áudio do perfil (D-21 US-53; 30 s garantidos no servidor, D21-05).
// POST { action: 'upload_url', prompt_key } → reserva staging/<perfil>/<id>.m4a (RPC audio_begin_upload, como o usuário)
//   e devolve um link de upload assinado de 1 uso para esse caminho. O cliente não grava no bucket de outro jeito.
// POST { action: 'finalize', path } → baixa o arquivo (service role), valida o MP4 sem transcodificar (_shared/mp4.ts),
//   RECONSTRÓI um M4A canônico só com as amostras AAC-LC validadas (M9A2-03: os bytes enviados nunca são guardados),
//   grava esse arquivo em final/<perfil>/<id>.m4a e grava a resposta (RPC audio_finalize, só service role). Recusado → apaga o
//   staging na hora; não finalizado em 1 h → o storage-janitor apaga. O arquivo anterior (troca) sai pela fila.
// Erros: JSON `{ error: <código> }` (audio_too_long, audio_too_short, audio_too_large, audio_invalid, prompt_limit,
//   prompt_duplicate, question_unavailable, audio_upload_expired, rate_limit, not_authenticated, internal).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { jsonResponse, preflight } from '../_shared/cors.ts';
import { AUDIO_LIMITS, rebuildCanonicalM4a } from '../_shared/mp4.ts';
import { mapRpcError, reply, type Reply } from '../_shared/rpc-errors.ts';

const BUCKET = 'profile-audio';
const HARD_DOWNLOAD_CAP = 5 * 1024 * 1024;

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

  const asUser = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: userData, error: userError } = await asUser.auth.getUser();
  if (userError || !userData.user) return send(reply(401, 'not_authenticated'));
  const userId = userData.user.id;
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  let body: { action?: unknown; prompt_key?: unknown; path?: unknown };
  try {
    body = await req.json();
  } catch {
    return send(reply(400, 'invalid_input'));
  }

  if (body.action === 'upload_url') {
    if (typeof body.prompt_key !== 'string') return send(reply(400, 'invalid_input'));
    const { data: path, error } = await asUser.rpc('audio_begin_upload', { p_prompt_key: body.prompt_key });
    if (error) return send(mapRpcError(error));
    const { data: signed, error: signError } = await admin.storage.from(BUCKET).createSignedUploadUrl(path as string);
    if (signError || !signed) return send(reply(500, 'internal'));
    return jsonResponse(req, 200, { path, token: signed.token, signed_url: signed.signedUrl });
  }

  if (body.action !== 'finalize') return send(reply(400, 'invalid_input'));
  const staging = typeof body.path === 'string' ? body.path : '';
  // só o próprio staging (o banco confere de novo dono, validade de 1 h e uso único)
  if (!new RegExp(`^staging/${userId}/[0-9a-f-]{36}\\.m4a$`).test(staging)) return send(reply(400, 'invalid_input'));

  const removeStaging = () => admin.storage.from(BUCKET).remove([staging]);
  const { data: blob, error: downloadError } = await admin.storage.from(BUCKET).download(staging);
  if (downloadError || !blob) return send(reply(400, 'audio_upload_expired'));
  if (blob.size > HARD_DOWNLOAD_CAP) {
    await removeStaging();
    return send(reply(400, 'audio_too_large'));
  }
  const check = rebuildCanonicalM4a(new Uint8Array(await blob.arrayBuffer()), AUDIO_LIMITS);
  if (!check.ok) {
    await removeStaging();
    return send(reply(400, check.code));
  }

  const finalPath = `final/${userId}/${crypto.randomUUID()}.m4a`;
  const { error: uploadError } = await admin.storage
    .from(BUCKET)
    .upload(finalPath, check.bytes, { contentType: 'audio/mp4', upsert: false });
  if (uploadError) return send(reply(500, 'internal'));
  const { data: answerId, error: rpcError } = await admin.rpc('audio_finalize', {
    p_profile: userId,
    p_staging_path: staging,
    p_final_path: finalPath,
    p_duration_ms: check.durationMs,
  });
  if (rpcError) {
    await admin.storage.from(BUCKET).remove([finalPath, staging]);
    return send(mapRpcError(rpcError));
  }
  await removeStaging();
  return jsonResponse(req, 200, { answer_id: answerId, duration_ms: check.durationMs });
});
