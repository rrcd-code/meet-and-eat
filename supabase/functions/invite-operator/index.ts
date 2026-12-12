// Edge Function: convite de operador de restaurante por e-mail (US-31, Marco 5).
// POST { email, restaurant_id } com o JWT de um admin no Authorization.
// 1. Confere que quem chama é admin ativo chamando uma RPC de admin COM O JWT DE QUEM CHAMA.
// 2. Com a service role (só aqui, no servidor): confere o restaurante e, se a conta ainda não existe,
//    envia o convite (auth.admin.inviteUserByEmail — no ambiente local o e-mail cai no Mailpit).
// 3. Vincula chamando admin_link_operator COMO QUEM CHAMA (auditoria com o admin como autor; mantém a
//    proteção `account_in_use` para contas já usadas como usuário comum).
// Resposta: { status: 'invited' | 'linked' } ou { error: '<codigo>' }. Nunca expor a service role ao cliente.
import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': Deno.env.get('PANEL_ORIGIN') ?? '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Códigos de negócio das RPCs (errcode P0001, mensagem = código) → HTTP
const RPC_STATUS: Record<string, number> = {
  not_allowed: 403,
  user_not_found: 404,
  restaurant_unavailable: 404,
  account_in_use: 409,
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const authorization = req.headers.get('Authorization');
  if (!authorization) return json(401, { error: 'missing_authorization' });

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceKey) return json(500, { error: 'server_not_configured' });

  let body: { email?: unknown; restaurant_id?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'invalid_body' });
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const restaurantId = typeof body.restaurant_id === 'string' ? body.restaurant_id : '';
  if (!EMAIL_RE.test(email) || email.length > 254) return json(400, { error: 'invalid_email' });
  if (!UUID_RE.test(restaurantId)) return json(400, { error: 'invalid_restaurant' });

  // 1. Quem chama é admin? (a RPC checa private.is_admin() com o JWT de quem chama)
  const asCaller = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await asCaller.auth.getUser();
  if (userError || !userData.user) return json(401, { error: 'invalid_session' });
  const { error: adminError } = await asCaller.rpc('admin_list_operators', {
    p_restaurant_id: restaurantId,
  });
  if (adminError) {
    return adminError.message === 'not_allowed'
      ? json(403, { error: 'not_allowed' })
      : json(500, { error: 'admin_check_failed' });
  }

  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  // 2a. Restaurante existe? (antes de convidar, para não criar conta à toa)
  const { data: restaurant, error: restaurantError } = await admin
    .from('restaurants')
    .select('id')
    .eq('id', restaurantId)
    .maybeSingle();
  if (restaurantError) return json(500, { error: 'restaurant_check_failed' });
  if (!restaurant) return json(404, { error: 'restaurant_unavailable' });

  // 2b. Convida; se a conta já existe, o Auth recusa com email_exists e seguimos só com o vínculo
  let status: 'invited' | 'linked' = 'invited';
  const redirectTo = Deno.env.get('OPERATOR_INVITE_REDIRECT_URL') ?? undefined;
  const { error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo });
  if (inviteError) {
    const code = (inviteError as { code?: string }).code;
    if (code === 'email_exists' || inviteError.status === 422) {
      status = 'linked';
    } else {
      return json(502, { error: 'invite_failed' });
    }
  }

  // 3. Vínculo como o admin que chamou (auditado; mantém account_in_use)
  const { error: linkError } = await asCaller.rpc('admin_link_operator', {
    p_email: email,
    p_restaurant_id: restaurantId,
  });
  if (linkError) {
    const httpStatus = RPC_STATUS[linkError.message];
    return httpStatus
      ? json(httpStatus, { error: linkError.message })
      : json(500, { error: 'link_failed' });
  }

  return json(200, { status });
});
