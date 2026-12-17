// Edge Function: exclusão de conta (US-04).
// 1. Identifica o usuário pelo JWT da requisição.
// 2. Chama prepare_account_deletion() como o próprio usuário (apaga/anonimiza no banco, marca 'deleted').
// 3. Com a service role (só no servidor), apaga os arquivos do storage e o usuário do Auth;
//    o "on delete cascade" remove o restante. Nunca expor a service role ao app.
// Todas as etapas são idempotentes: se algo falhar no meio, o app pode chamar de novo
// (a conta fica 'deleted' e a tela de bloqueio oferece "Concluir exclusão").
import { createClient } from 'npm:@supabase/supabase-js@2';
import { jsonResponse, preflight } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  const json = (status: number, body: unknown) => jsonResponse(req, status, body);
  if (req.method === 'OPTIONS') return preflight(req);
  if (req.method !== 'POST') return json(405, { error: 'method not allowed' });

  const authorization = req.headers.get('Authorization');
  if (!authorization) return json(401, { error: 'missing authorization' });

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceKey) return json(500, { error: 'server not configured' });

  const asUser = createClient(url, anonKey, { global: { headers: { Authorization: authorization } } });
  const { data: userData, error: userError } = await asUser.auth.getUser();
  if (userError || !userData.user) return json(401, { error: 'invalid session' });
  const userId = userData.user.id;

  const { data: paths, error: prepError } = await asUser.rpc('prepare_account_deletion');
  if (prepError) return json(400, { error: 'could not prepare deletion' });

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  // Arquivos registrados + qualquer sobra na pasta do usuário
  const { data: listed, error: listError } = await admin.storage
    .from('profile-photos')
    .list(userId, { limit: 100 });
  if (listError) return json(500, { error: 'could not list photos' });
  const toRemove = new Set<string>([...((paths as string[] | null) ?? [])]);
  for (const f of listed ?? []) toRemove.add(`${userId}/${f.name}`);
  if (toRemove.size > 0) {
    const { error } = await admin.storage.from('profile-photos').remove([...toRemove]);
    if (error) return json(500, { error: 'could not remove photos' });
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
  if (deleteError) return json(500, { error: 'could not delete user' });

  return json(200, { deleted: true });
});
