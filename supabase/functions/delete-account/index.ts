// Edge Function: exclusão de conta (US-04).
// 1. Identifica o usuário pelo JWT da requisição.
// 2. Chama prepare_account_deletion() como o próprio usuário (apaga/anonimiza no banco, marca 'deleted').
// 3. Com a service role (só no servidor), apaga os arquivos do storage e o usuário do Auth;
//    o "on delete cascade" remove o restante. Nunca expor a service role ao app.
// Todas as etapas são idempotentes: se algo falhar no meio, o app pode chamar de novo
// (a conta fica 'deleted' e a tela de bloqueio oferece "Concluir exclusão").
// Erros: JSON `{ error: <código> }` com status por código (QA20-2) — contrato em ./errors.ts.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { jsonResponse, preflight } from '../_shared/cors.ts';
import { errorReply, mapPrepareError, type DeleteErrorCode, type ErrorReply } from './errors.ts';

Deno.serve(async (req) => {
  const json = (status: number, body: unknown) => jsonResponse(req, status, body);
  const reply = (r: ErrorReply) => json(r.status, r.body);
  const fail = (code: DeleteErrorCode) => reply(errorReply(code));
  if (req.method === 'OPTIONS') return preflight(req);
  if (req.method !== 'POST') return fail('method_not_allowed');

  const authorization = req.headers.get('Authorization');
  if (!authorization) return fail('not_authenticated');

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceKey) return fail('internal');

  const asUser = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: userData, error: userError } = await asUser.auth.getUser();
  if (userError || !userData.user) return fail('not_authenticated');
  const userId = userData.user.id;

  const { data: paths, error: prepError } = await asUser.rpc('prepare_account_deletion');
  // recusas (menor, suspensa, banida, último admin) → 400 com o código; inesperado → 500 `internal`
  if (prepError) return reply(mapPrepareError(prepError));

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  // Arquivos registrados + qualquer sobra na pasta do usuário
  const { data: listed, error: listError } = await admin.storage
    .from('profile-photos')
    .list(userId, { limit: 100 });
  if (listError) return fail('internal');
  const toRemove = new Set<string>([...((paths as string[] | null) ?? [])]);
  for (const f of listed ?? []) toRemove.add(`${userId}/${f.name}`);
  if (toRemove.size > 0) {
    const { error } = await admin.storage.from('profile-photos').remove([...toRemove]);
    if (error) return fail('internal');
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) return fail('internal');

  return json(200, { deleted: true });
});
