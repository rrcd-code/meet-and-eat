// Edge Function: convite de membro de restaurante por e-mail (US-31, Marco 5; papéis no Marco 8-A, D-18).
// POST { email, restaurant_id, role? } — role: 'dono' (padrão) | 'gerente' | 'funcionario'.
//   * dono: só o ADMIN convida (fluxo abaixo, inalterado).
//   * gerente/funcionario: só o DONO do restaurante convida (inviteMember, mais abaixo). CONFIRMADO 2026-12-22.
//     Resposta neutra { status: 'sent' } (não revela se o e-mail tem conta no app).
// Fluxo do admin (role = dono), com o JWT de um admin no Authorization:
// 1. Confere que quem chama é admin ativo chamando uma RPC de admin COM O JWT DE QUEM CHAMA.
// 2. Com a service role (só aqui, no servidor): confere o restaurante e, se a conta NÃO existia antes desta
//    chamada (admin_find_user_by_email),
//    envia o convite (auth.admin.inviteUserByEmail — no ambiente local o e-mail cai no Mailpit).
// 3. Vincula chamando admin_link_operator COMO QUEM CHAMA (auditoria com o admin como autor; mantém a
//    proteção `account_in_use` para contas já usadas como usuário comum).
// Resposta: { status: 'invited' | 'linked' } ou { error: '<codigo>' } (conta alvo inelegível: `account_not_eligible`). Nunca expor a service role ao cliente.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { jsonResponse, preflight } from '../_shared/cors.ts';
import { ownerInviteResponse, remainingDelay, type OwnerLinkOutcome } from './owner-response.ts';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Códigos de negócio das RPCs (errcode P0001, mensagem = código) → HTTP
const RPC_STATUS: Record<string, number> = {
  not_allowed: 403,
  user_not_found: 404,
  restaurant_unavailable: 404,
  account_in_use: 409,
  account_not_eligible: 409,
};

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch {
    // erro inesperado também sai com CORS e sem detalhes internos
    return jsonResponse(req, 500, { error: 'internal_error' });
  }
});

async function handle(req: Request): Promise<Response> {
  const json = (status: number, body: unknown) => jsonResponse(req, status, body);
  if (req.method === 'OPTIONS') return preflight(req);
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const authorization = req.headers.get('Authorization');
  if (!authorization) return json(401, { error: 'missing_authorization' });

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceKey) return json(500, { error: 'server_not_configured' });

  let body: { email?: unknown; restaurant_id?: unknown; role?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'invalid_body' });
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const restaurantId = typeof body.restaurant_id === 'string' ? body.restaurant_id : '';
  if (!EMAIL_RE.test(email) || email.length > 254) return json(400, { error: 'invalid_email' });
  if (!UUID_RE.test(restaurantId)) return json(400, { error: 'invalid_restaurant' });
  const role = body.role === undefined || body.role === null ? 'dono' : body.role;
  if (role !== 'dono' && role !== 'gerente' && role !== 'funcionario') {
    return json(400, { error: 'invalid_role' });
  }

  // 1. Quem chama é admin? (a RPC checa private.is_admin() com o JWT de quem chama)
  const asCaller = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await asCaller.auth.getUser();
  if (userError || !userData.user) return json(401, { error: 'invalid_session' });
  if (role !== 'dono') {
    return inviteMember(json, asCaller, url, serviceKey, userData.user.id, email, restaurantId, role);
  }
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

  // 2b. A conta já existe? (RPC de admin, com o JWT de quem chama). O Auth reenvia o convite para conta existente
  // ainda não confirmada e devolve o id dela, então só a ausência ANTES da chamada prova que a conta é nova.
  type FoundUser = { user_id: string; created_at: string; status: string | null; links: number };
  const findUser = async (): Promise<FoundUser | null | 'error'> => {
    const { data, error } = await asCaller.rpc('admin_find_user_by_email', { p_email: email });
    if (error) return 'error';
    return ((data as FoundUser[] | null) ?? [])[0] ?? null;
  };
  const before = await findUser();
  if (before === 'error') return json(500, { error: 'user_lookup_failed' });

  // 2c. Convida só conta nova; conta existente segue direto para o vínculo
  let status: 'invited' | 'linked' = 'linked';
  let createdHere: string | null = null;
  if (before === null) {
    const redirectTo = Deno.env.get('OPERATOR_INVITE_REDIRECT_URL') ?? undefined;
    const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
      redirectTo,
    });
    if (inviteError) {
      const code = (inviteError as { code?: string }).code;
      // corrida: outra chamada criou a conta entre a busca e o convite → só vínculo, nunca desfazer
      if (code !== 'email_exists' && code !== 'user_already_exists') {
        return json(502, { error: 'invite_failed' });
      }
    } else {
      status = 'invited';
      createdHere = invited.user?.id ?? null;
    }
  }

  // 3. Vínculo como o admin que chamou (auditado; mantém account_in_use)
  const { error: linkError } = await asCaller.rpc('admin_link_operator', {
    p_email: email,
    p_restaurant_id: restaurantId,
  });
  if (linkError) {
    // Desfaz só a conta que ESTA chamada criou e só se ela continua sem vínculo nenhum e pendente
    // (se uma chamada concorrente já a vinculou a algum restaurante, nada é apagado).
    let rolledBack = false;
    if (createdHere) {
      const now = await findUser();
      if (
        now !== 'error' &&
        now !== null &&
        now.user_id === createdHere &&
        now.links === 0 &&
        now.status === 'pending_onboarding'
      ) {
        const { error: deleteError } = await admin.auth.admin.deleteUser(createdHere);
        rolledBack = !deleteError;
      }
    }
    // Quem chama já foi confirmado como admin no passo 1: aqui `not_allowed` vem da conta ALVO (admin, suspensa,
    // banida, menor ou excluída) e vira um código próprio, para o painel não dizer "sua conta não tem permissão".
    const code = linkError.message === 'not_allowed' ? 'account_not_eligible' : linkError.message;
    const httpStatus = RPC_STATUS[code];
    const error = httpStatus ? code : 'link_failed';
    return json(httpStatus ?? 500, createdHere ? { error, rolled_back: rolledBack } : { error });
  }

  return json(200, { status });
}

type Json = (status: number, body: unknown) => Response;
type FoundUser = { user_id: string; created_at: string; status: string | null; links: number };

// Dono convida gerente/funcionário do PRÓPRIO restaurante (QA PR #31: P2/P3 corrigidos).
// 1. Confere com o JWT de quem chama que ele é dono do restaurante (get_operator_restaurants traz o papel).
// 2. member_invite_precheck (service role) ANTES de qualquer e-mail: papel, dono e limite de tentativas/hora.
// 3. Busca a conta (service_find_user_by_email, só service role), convida só e-mail sem conta e vincula com
//    member_link_by_owner (só conta criada nesta chamada ou quem já é membro deste restaurante).
// 4. Resposta NEUTRA ({ status: 'sent' }) para qualquer desfecho que dependa da conta alvo, com tempo mínimo de
//    resposta: o dono não descobre se o e-mail tem conta no app. O desfecho real fica no audit_log.
async function inviteMember(
  json: Json,
  // deno-lint-ignore no-explicit-any
  asCaller: any,
  url: string,
  serviceKey: string,
  callerId: string,
  email: string,
  restaurantId: string,
  role: 'gerente' | 'funcionario',
): Promise<Response> {
  const startedAt = Date.now();
  const respond = async (http: number, body: unknown) => {
    await new Promise((r) => setTimeout(r, remainingDelay(startedAt, Date.now())));
    return json(http, body);
  };

  const { data: mine, error: mineError } = await asCaller.rpc('get_operator_restaurants');
  if (mineError) return json(500, { error: 'role_check_failed' });
  const rows = (mine as { restaurant_id: string; member_role: string }[] | null) ?? [];
  if (!rows.some((r) => r.restaurant_id === restaurantId && r.member_role === 'dono')) {
    return json(403, { error: 'not_allowed' });
  }

  const service = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { error: preError } = await service.rpc('member_invite_precheck', {
    p_actor_id: callerId,
    p_restaurant_id: restaurantId,
    p_role: role,
  });
  if (preError) {
    const r = ownerInviteResponse(null, preError.message);
    return respond(r.http, r.body);
  }

  const findUser = async (): Promise<FoundUser | null | 'error'> => {
    const { data, error } = await service.rpc('service_find_user_by_email', { p_email: email });
    if (error) return 'error';
    return ((data as FoundUser[] | null) ?? [])[0] ?? null;
  };
  const before = await findUser();
  if (before === 'error') return respond(500, { error: 'user_lookup_failed' });

  let createdHere: string | null = null;
  if (before === null) {
    const redirectTo = Deno.env.get('OPERATOR_INVITE_REDIRECT_URL') ?? undefined;
    const { data: invited, error: inviteError } = await service.auth.admin.inviteUserByEmail(email, {
      redirectTo,
    });
    if (inviteError) {
      const code = (inviteError as { code?: string }).code;
      if (code !== 'email_exists' && code !== 'user_already_exists') {
        return respond(502, { error: 'invite_failed' });
      }
    } else {
      createdHere = invited.user?.id ?? null;
    }
  }

  const { data: outcome, error: linkError } = await service.rpc('member_link_by_owner', {
    p_actor_id: callerId,
    p_email: email,
    p_restaurant_id: restaurantId,
    p_role: role,
    p_new_user_id: createdHere,
  });

  if ((linkError || outcome === 'not_eligible') && createdHere) {
    // Desfaz só a conta criada NESTA chamada, se continua sem vínculo e pendente (resultado não vai para o dono)
    const now = await findUser();
    if (
      now !== 'error' &&
      now !== null &&
      now.user_id === createdHere &&
      now.links === 0 &&
      now.status === 'pending_onboarding'
    ) {
      await service.auth.admin.deleteUser(createdHere);
    }
  }

  const r = ownerInviteResponse(
    linkError ? null : ((outcome as OwnerLinkOutcome | null) ?? null),
    linkError ? linkError.message : null,
  );
  return respond(r.http, r.body);
}
