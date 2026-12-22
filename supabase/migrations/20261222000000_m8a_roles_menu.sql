-- Marco 8, fatia A (backend): papéis do restaurante e cardápio (D-18 US-38..41).
--   * restaurant_members.role: 'operator' → enum dono / gerente / funcionario (CONFIRMADO C-6). Os vínculos
--     existentes viram 'dono' (CONFIRMADO pelo usuário em 2026-12-22, fecha OQ-D18-10).
--   * Decidir pedidos de reserva: só admin/dono/gerente (D19-03); funcionário só lê (QA PR #31, P1).
--   * Quem convida: o admin da plataforma convida o dono (admin_link_operator, via Edge Function
--     invite-operator); o dono convida gerente e funcionário do PRÓPRIO restaurante. CONFIRMADO.
--     Convite do dono = convite pendente com aceite da pessoa (restaurant_invitations) — PROPOSTA, fecha M8A-09.
--   * Último dono ativo não sai do restaurante pela RPC de membro (last_owner) — PROPOSTA, análoga à D-15.
--   * Cardápio: categorias, itens (preço em centavos, obrigatório — PROPOSTA OQ-D18-03), tags de lista fechada,
--     disponibilidade, foto opcional em bucket de leitura pública (PROPOSTA OQ-D18-04) e moderação do admin.
--     Dono e gerente editam; funcionário só lê e liga/desliga a disponibilidade (CONFIRMADO C-6).
--   * Escrita só por RPC security definer com search_path vazio e audit_log. Leitura do app: só itens
--     disponíveis, não ocultos, de restaurante ativo, sem nenhum dado de membro.
-- Dados 100% sintéticos nos testes. Sem serviço externo novo.

-- ---------------------------------------------------------------------------
-- 1. Papéis do restaurante (operator → dono)
-- ---------------------------------------------------------------------------
create type public.restaurant_member_role as enum ('dono', 'gerente', 'funcionario');

alter table public.restaurant_members drop constraint if exists restaurant_members_role_check;
alter table public.restaurant_members alter column role drop default;
alter table public.restaurant_members
  alter column role type public.restaurant_member_role
  using (case when role = 'operator' then 'dono' else role end)::public.restaurant_member_role;
alter table public.restaurant_members alter column role set default 'dono';

create index restaurant_members_restaurant_role_idx on public.restaurant_members (restaurant_id, role);

-- Papel de quem está logado no restaurante: 'admin' (admin ativo), o papel do vínculo (operador ativo) ou null
create function private.restaurant_actor_role(p_restaurant uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when (select private.is_admin()) then 'admin'
    else (
      select rm.role::text from public.restaurant_members rm
      join public.profiles p on p.id = rm.user_id
      where rm.restaurant_id = p_restaurant and rm.user_id = (select auth.uid())
        and p.platform_role = 'restaurant_operator' and p.status = 'active'
    )
  end;
$$;

revoke all on function private.restaurant_actor_role(uuid) from public, anon, authenticated;

-- Pode editar o cardápio: admin, dono ou gerente (usado também nas políticas do Storage)
create function private.can_edit_menu(p_restaurant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- admin edita sempre; dono/gerente só com o restaurante ativo (Gatekeeper PR #31, P3)
  select case (select private.restaurant_actor_role(p_restaurant))
    when 'admin' then true
    when 'dono' then exists (select 1 from public.restaurants r where r.id = p_restaurant and r.status = 'active')
    when 'gerente' then exists (select 1 from public.restaurants r where r.id = p_restaurant and r.status = 'active')
    else false
  end;
$$;

revoke all on function private.can_edit_menu(uuid) from public, anon;
grant execute on function private.can_edit_menu(uuid) to authenticated;

-- Decide pedidos do restaurante: admin, dono ou gerente (D19-03). Funcionário só lê (can_operate_restaurant, M4).
create function private.can_decide_restaurant(p_restaurant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.restaurant_actor_role(p_restaurant)) in ('admin', 'dono', 'gerente'), false);
$$;

revoke all on function private.can_decide_restaurant(uuid) from public, anon, authenticated;

-- decide_reservation (última versão: 20261211050000_p3_hardening.sql) com a checagem de papel
create or replace function public.decide_reservation(p_request_id uuid, p_confirm boolean, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_restaurant uuid;
  v_status text;
  v_starts timestamptz;
  v_proposer uuid;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_confirm is null then raise exception 'invalid input' using errcode = '22023'; end if;
  select restaurant_id into v_restaurant from public.reservation_requests where id = p_request_id;
  if v_restaurant is null then perform private.biz_error('reservation_unavailable'); end if;
  if not (select private.can_decide_restaurant(v_restaurant)) then perform private.biz_error('not_allowed'); end if;
  if p_confirm then
    v_reason := null; -- na confirmação o motivo é ignorado
  elsif v_reason is not null and char_length(v_reason) > 200 then
    raise exception 'reason too long' using errcode = '22023';
  end if;

  -- trava a linha: entre duas decisões simultâneas, exatamente uma vence; a outra vê o status já mudado
  select status, starts_at, proposer_id into v_status, v_starts, v_proposer
    from public.reservation_requests where id = p_request_id for update;
  if v_status <> 'pending' or v_starts <= now() then perform private.biz_error('reservation_unavailable'); end if;

  perform private.set_reservation_status(
    p_request_id, case when p_confirm then 'confirmed' else 'declined' end, 'restaurante', v_uid,
    case when p_confirm then null else v_reason end
  );
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (v_uid, case when p_confirm then 'reservation_confirmed' else 'reservation_declined' end,
      'reservation_requests', p_request_id::text,
      jsonb_build_object('restaurant_id', v_restaurant, 'with_reason', (not p_confirm) and v_reason is not null));
  if p_confirm and v_proposer is not null then
    perform private.log_event(v_proposer, 'reserva_confirmada', '{}'::jsonb);
  end if;
end;
$$;

revoke all on function public.decide_reservation(uuid, boolean, text) from public, anon;
grant execute on function public.decide_reservation(uuid, boolean, text) to authenticated;

-- Admin vincula o DONO (o vínculo que já existia como gerente/funcionário sobe para dono)
create or replace function public.admin_link_operator(p_email text, p_restaurant_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_target uuid;
  v_role public.platform_role;
  v_status public.profile_status;
  v_prev_member public.restaurant_member_role;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not (select private.is_admin()) then perform private.biz_error('not_allowed'); end if;
  if not exists (select 1 from public.restaurants where id = p_restaurant_id) then
    perform private.biz_error('restaurant_unavailable');
  end if;
  select u.id into v_target from auth.users u where lower(u.email) = lower(btrim(coalesce(p_email, ''))) limit 1;
  select platform_role, status into v_role, v_status from public.profiles where id = v_target for update;
  if v_target is null or v_role is null then perform private.biz_error('user_not_found'); end if;
  if v_role = 'admin' or v_status in ('suspended', 'banned', 'underage', 'deleted') then
    perform private.biz_error('not_allowed');
  end if;
  -- conta já usada como usuário comum não vira operador (QA P2-2): o operador precisa de conta dedicada.
  if v_role = 'user' and (
    v_status <> 'pending_onboarding'
    or exists (select 1 from public.matches m where v_target in (m.user_a, m.user_b))
    or exists (select 1 from public.interactions i where v_target in (i.actor_id, i.target_id))
  ) then
    perform private.biz_error('account_in_use');
  end if;

  select role into v_prev_member from public.restaurant_members
    where restaurant_id = p_restaurant_id and user_id = v_target for update;

  update public.profiles set platform_role = 'restaurant_operator',
    status = case when status = 'pending_onboarding' then 'active'::public.profile_status else status end
    where id = v_target;
  insert into public.restaurant_members (restaurant_id, user_id, role, created_by)
    values (p_restaurant_id, v_target, 'dono', v_uid)
    on conflict (restaurant_id, user_id) do update set role = 'dono';
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (v_uid, 'operator_linked', 'restaurant_members', p_restaurant_id::text,
      jsonb_build_object('user_id', v_target, 'previous_role', v_role, 'member_role', 'dono',
        'previous_member_role', v_prev_member));
end;
$$;

revoke all on function public.admin_link_operator(text, uuid) from public, anon;
grant execute on function public.admin_link_operator(text, uuid) to authenticated;

-- Painel: restaurantes de quem está logado, agora com o papel (admin vê todos os ativos com 'admin')
drop function public.get_operator_restaurants();
create function public.get_operator_restaurants()
returns table (restaurant_id uuid, name text, member_role text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.name,
    case when (select private.is_admin()) then 'admin' else rm.role::text end
  from public.restaurants r
  left join public.restaurant_members rm
    on rm.restaurant_id = r.id and rm.user_id = (select auth.uid())
  where ((select private.is_admin()) and r.status = 'active')
     or (rm.user_id is not null and exists (
       select 1 from public.profiles p
       where p.id = rm.user_id and p.platform_role = 'restaurant_operator' and p.status = 'active'
     ))
  order by r.name;
$$;

revoke all on function public.get_operator_restaurants() from public, anon;
grant execute on function public.get_operator_restaurants() to authenticated;

-- Admin: lista de vínculos, agora com o papel
drop function public.admin_list_operators(uuid);
create function public.admin_list_operators(p_restaurant_id uuid default null)
returns table (
  user_id uuid,
  email text,
  display_name text,
  restaurant_id uuid,
  restaurant_name text,
  linked_at timestamptz,
  member_role text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select m.user_id, u.email::text, p.display_name, m.restaurant_id, r.name, m.created_at, m.role::text
  from public.restaurant_members m
  join public.restaurants r on r.id = m.restaurant_id
  join public.profiles p on p.id = m.user_id
  left join auth.users u on u.id = m.user_id
  where p_restaurant_id is null or m.restaurant_id = p_restaurant_id
  order by r.name, u.email, m.user_id;
end;
$$;

revoke all on function public.admin_list_operators(uuid) from public, anon;
grant execute on function public.admin_list_operators(uuid) to authenticated;

-- Busca de conta por e-mail para o convite feito pelo DONO (Edge Function invite-operator). Só service role:
-- o dono nunca consulta se um e-mail tem conta (evita enumeração de quem usa o app de relacionamento).
create function public.service_find_user_by_email(p_email text)
returns table (user_id uuid, created_at timestamptz, status text, platform_role text, links int)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.created_at::timestamptz, p.status::text, p.platform_role::text,
    (select count(*)::int from public.restaurant_members m where m.user_id = u.id)
  from auth.users u
  left join public.profiles p on p.id = u.id
  where lower(u.email) = lower(btrim(coalesce(p_email, '')))
  limit 1;
$$;

revoke all on function public.service_find_user_by_email(text) from public, anon, authenticated;
grant execute on function public.service_find_user_by_email(text) to service_role;

-- Convites de equipe (gerente/funcionário) com ACEITE — QA PR #31 reteste 2; fecha a OPEN QUESTION M8A-09 como
-- PROPOSTA. Todo convite do dono vira um convite pendente, exista ou não conta para o e-mail; o vínculo só nasce
-- quando a pessoa entra no painel com aquele e-mail e aceita. O dono vê a lista de convites (e-mail, papel, status)
-- igual nos dois casos: nada revela se o e-mail tem conta no app.
create table public.restaurant_invitations (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  email text not null check (char_length(email) between 3 and 254 and email = lower(btrim(email))
                             and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  role public.restaurant_member_role not null check (role in ('gerente', 'funcionario')),
  invited_by uuid references public.profiles (id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked', 'expired')),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references public.profiles (id) on delete set null
);

create unique index restaurant_invitations_pending_uidx
  on public.restaurant_invitations (restaurant_id, email) where status = 'pending';
create index restaurant_invitations_email_idx on public.restaurant_invitations (email) where status = 'pending';
create index restaurant_invitations_invited_by_idx on public.restaurant_invitations (invited_by);
create index restaurant_invitations_decided_by_idx on public.restaurant_invitations (decided_by);

alter table public.restaurant_invitations enable row level security;
revoke all on public.restaurant_invitations from public, anon, authenticated;
-- sem política: leitura e escrita só pelas RPCs abaixo

-- Status efetivo (pendente vencido = expirado, mesmo antes de alguém gravar)
create function private.invitation_status(p_status text, p_expires_at timestamptz)
returns text
language sql
stable
set search_path = ''
as $$
  select case when p_status = 'pending' and p_expires_at <= now() then 'expired' else p_status end;
$$;

revoke all on function private.invitation_status(text, timestamptz) from public, anon, authenticated;

-- Quem pede é dono ativo do restaurante (usado pelas RPCs chamadas pela Edge Function com service role)
create function private.require_owner(p_actor_id uuid, p_restaurant_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_actor_id is null or not exists (
    select 1 from public.restaurant_members rm join public.profiles p on p.id = rm.user_id
    where rm.restaurant_id = p_restaurant_id and rm.user_id = p_actor_id and rm.role = 'dono'
      and p.platform_role = 'restaurant_operator' and p.status = 'active'
  ) then
    perform private.biz_error('not_allowed');
  end if;
end;
$$;

revoke all on function private.require_owner(uuid, uuid) from public, anon, authenticated;

-- Cria (ou renova) o convite pendente. Só service role (Edge Function), ANTES de qualquer e-mail: confere papel,
-- dono ativo e o limite PROPOSTA de 20 tentativas por dono por hora. Não olha se o e-mail tem conta.
create function public.member_create_invitation(p_actor_id uuid, p_email text, p_restaurant_id uuid, p_role text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_max int := coalesce(((select value from public.app_config where key = 'limits') ->> 'member_invites_per_hour')::int, 20);
  v_days int := coalesce(((select value from public.app_config where key = 'limits') ->> 'member_invitation_days')::int, 7);
  v_id uuid;
begin
  if p_role is null or p_role not in ('gerente', 'funcionario') then perform private.biz_error('invalid_role'); end if;
  perform private.require_owner(p_actor_id, p_restaurant_id);
  if char_length(v_email) not between 3 and 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    perform private.biz_error('invalid_email');
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_actor_id::text, 18));
  if (select count(*) from public.audit_log a
      where a.actor_id = p_actor_id and a.action = 'member_invite_attempt'
        and a.created_at > now() - interval '1 hour') >= v_max then
    perform private.biz_error('rate_limited');
  end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (p_actor_id, 'member_invite_attempt', 'restaurant_members', p_restaurant_id::text,
      jsonb_build_object('member_role', p_role));

  update public.restaurant_invitations set status = 'expired'
    where restaurant_id = p_restaurant_id and email = v_email and status = 'pending' and expires_at <= now();
  update public.restaurant_invitations
    set role = p_role::public.restaurant_member_role, invited_by = p_actor_id,
        expires_at = now() + make_interval(days => v_days)
    where restaurant_id = p_restaurant_id and email = v_email and status = 'pending'
    returning id into v_id;
  if v_id is null then
    insert into public.restaurant_invitations (restaurant_id, email, role, invited_by, expires_at)
      values (p_restaurant_id, v_email, p_role::public.restaurant_member_role, p_actor_id,
        now() + make_interval(days => v_days))
      returning id into v_id;
  end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (p_actor_id, 'member_invitation_created', 'restaurant_invitations', v_id::text,
      jsonb_build_object('restaurant_id', p_restaurant_id, 'member_role', p_role));
  return v_id;
end;
$$;

revoke all on function public.member_create_invitation(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.member_create_invitation(uuid, text, uuid, text) to service_role;

-- Dono, gerente ou admin veem os convites do restaurante: só e-mail, papel e status (sem conta, sem id de usuário)
create function public.restaurant_list_invitations(p_restaurant_id uuid)
returns table (invitation_id uuid, email text, member_role text, status text, invited_at timestamptz, expires_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if coalesce((select private.restaurant_actor_role(p_restaurant_id)) not in ('admin', 'dono', 'gerente'), true) then
    perform private.biz_error('not_allowed');
  end if;
  return query
  select i.id, i.email, i.role::text, private.invitation_status(i.status, i.expires_at), i.created_at, i.expires_at
  from public.restaurant_invitations i
  where i.restaurant_id = p_restaurant_id
  order by i.created_at desc, i.id;
end;
$$;

revoke all on function public.restaurant_list_invitations(uuid) from public, anon;
grant execute on function public.restaurant_list_invitations(uuid) to authenticated;

-- Dono, gerente ou admin revogam convite pendente (não vencido)
create function public.restaurant_revoke_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_restaurant uuid;
  v_status text;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select restaurant_id, private.invitation_status(status, expires_at) into v_restaurant, v_status
    from public.restaurant_invitations where id = p_invitation_id for update;
  if v_restaurant is null
     or coalesce((select private.restaurant_actor_role(v_restaurant)) not in ('admin', 'dono', 'gerente'), true) then
    perform private.biz_error('not_allowed');
  end if;
  if v_status <> 'pending' then perform private.biz_error('invitation_unavailable'); end if;
  update public.restaurant_invitations set status = 'revoked', decided_at = now(), decided_by = v_uid
    where id = p_invitation_id;
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (v_uid, 'member_invitation_revoked', 'restaurant_invitations', p_invitation_id::text,
      jsonb_build_object('restaurant_id', v_restaurant));
end;
$$;

revoke all on function public.restaurant_revoke_invitation(uuid) from public, anon;
grant execute on function public.restaurant_revoke_invitation(uuid) to authenticated;

-- Convites pendentes para o e-mail de quem está logado (painel)
create function public.get_my_restaurant_invitations()
returns table (invitation_id uuid, restaurant_id uuid, restaurant_name text, member_role text, expires_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select i.id, i.restaurant_id, r.name, i.role::text, i.expires_at
  from public.restaurant_invitations i
  join public.restaurants r on r.id = i.restaurant_id
  join auth.users u on u.id = (select auth.uid())
  where i.email = lower(btrim(u.email)) and i.status = 'pending' and i.expires_at > now()
  order by i.created_at desc;
$$;

revoke all on function public.get_my_restaurant_invitations() from public, anon;
grant execute on function public.get_my_restaurant_invitations() to authenticated;

-- A pessoa convidada aceita (precisa estar logada com o MESMO e-mail). Vale para conta nova e existente, inclusive
-- quem já é membro de outro restaurante (aceite explícito). Conta já usada como usuário do app não vira operador
-- (QA P2-2, como no convite do admin): account_in_use, visto só pelo próprio titular.
create function public.accept_restaurant_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_inv record;
  v_role public.platform_role;
  v_status public.profile_status;
  v_prev public.restaurant_member_role;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select lower(btrim(u.email)) into v_email from auth.users u where u.id = v_uid;
  select i.* into v_inv from public.restaurant_invitations i where i.id = p_invitation_id for update;
  if v_inv.id is null or v_inv.email is distinct from v_email
     or private.invitation_status(v_inv.status, v_inv.expires_at) <> 'pending' then
    perform private.biz_error('invitation_unavailable');
  end if;
  select platform_role, status into v_role, v_status from public.profiles where id = v_uid for update;
  if v_role is null or v_role = 'admin' or v_status in ('suspended', 'banned', 'underage', 'deleted') then
    perform private.biz_error('not_allowed');
  end if;
  if v_role = 'user' and (
    v_status <> 'pending_onboarding'
    or exists (select 1 from public.matches m where v_uid in (m.user_a, m.user_b))
    or exists (select 1 from public.interactions i where v_uid in (i.actor_id, i.target_id))
  ) then
    perform private.biz_error('account_in_use');
  end if;

  select role into v_prev from public.restaurant_members
    where restaurant_id = v_inv.restaurant_id and user_id = v_uid for update;
  if v_prev = 'dono' then perform private.biz_error('member_is_owner'); end if;

  update public.profiles set platform_role = 'restaurant_operator',
    status = case when status = 'pending_onboarding' then 'active'::public.profile_status else status end
    where id = v_uid;
  insert into public.restaurant_members (restaurant_id, user_id, role, created_by)
    values (v_inv.restaurant_id, v_uid, v_inv.role, v_inv.invited_by)
    on conflict (restaurant_id, user_id) do update set role = excluded.role;
  update public.restaurant_invitations set status = 'accepted', decided_at = now(), decided_by = v_uid
    where id = p_invitation_id;
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (v_uid, 'member_invitation_accepted', 'restaurant_invitations', p_invitation_id::text,
      jsonb_build_object('restaurant_id', v_inv.restaurant_id, 'member_role', v_inv.role,
        'previous_member_role', v_prev, 'previous_role', v_role));
end;
$$;

revoke all on function public.accept_restaurant_invitation(uuid) from public, anon;
grant execute on function public.accept_restaurant_invitation(uuid) to authenticated;

-- Falha interna do convite do dono (busca de conta, envio do e-mail): só para o audit_log. O dono recebe a mesma
--    resposta neutra de sempre (Gatekeeper PR #31, P2).
create function public.member_invite_log(p_actor_id uuid, p_restaurant_id uuid, p_failure text, p_detail text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_failure is null or p_failure not in ('lookup_failed', 'invite_failed', 'notify_failed') then
    perform private.biz_error('invalid_value');
  end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (p_actor_id, 'member_invite_failed', 'restaurant_members', p_restaurant_id::text,
      jsonb_build_object('failure', p_failure, 'detail', left(p_detail, 100)));
end;
$$;

revoke all on function public.member_invite_log(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.member_invite_log(uuid, uuid, text, text) to service_role;

-- Dono (ou admin) vê a equipe do restaurante
create function public.restaurant_list_members(p_restaurant_id uuid)
returns table (user_id uuid, email text, display_name text, member_role text, linked_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if coalesce((select private.restaurant_actor_role(p_restaurant_id)) not in ('admin', 'dono'), true) then
    perform private.biz_error('not_allowed');
  end if;
  return query
  select m.user_id, u.email::text, p.display_name, m.role::text, m.created_at
  from public.restaurant_members m
  join public.profiles p on p.id = m.user_id
  left join auth.users u on u.id = m.user_id
  where m.restaurant_id = p_restaurant_id
  order by m.role, p.display_name, m.user_id;
end;
$$;

revoke all on function public.restaurant_list_members(uuid) from public, anon;
grant execute on function public.restaurant_list_members(uuid) to authenticated;

-- Remover membro: o dono remove gerente/funcionário; qualquer membro sai sozinho; o último dono ativo não sai
-- (last_owner — PROPOSTA, como a D-15). Dono não remove outro dono (só o admin, por admin_unlink_operator).
create function public.restaurant_remove_member(p_restaurant_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_actor text;
  v_target public.restaurant_member_role;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  v_actor := (select private.restaurant_actor_role(p_restaurant_id));
  if v_actor is null or v_actor = 'admin' then perform private.biz_error('not_allowed'); end if;
  -- trava o restaurante: duas saídas simultâneas de donos não deixam o restaurante sem dono
  perform 1 from public.restaurants where id = p_restaurant_id for update;
  select role into v_target from public.restaurant_members
    where restaurant_id = p_restaurant_id and user_id = p_user_id for update;
  if p_user_id = v_uid then
    if v_target = 'dono' and not exists (
      select 1 from public.restaurant_members rm join public.profiles p on p.id = rm.user_id
      where rm.restaurant_id = p_restaurant_id and rm.role = 'dono' and rm.user_id <> v_uid
        and p.platform_role = 'restaurant_operator' and p.status = 'active'
    ) then
      perform private.biz_error('last_owner');
    end if;
  else
    if v_actor <> 'dono' then perform private.biz_error('not_allowed'); end if;
    if v_target is null then return; end if;
    if v_target = 'dono' then perform private.biz_error('not_allowed'); end if;
  end if;
  delete from public.restaurant_members where restaurant_id = p_restaurant_id and user_id = p_user_id;
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (v_uid, 'member_removed', 'restaurant_members', p_restaurant_id::text,
      jsonb_build_object('user_id', p_user_id, 'member_role', v_target));
end;
$$;

revoke all on function public.restaurant_remove_member(uuid, uuid) from public, anon;
grant execute on function public.restaurant_remove_member(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Cardápio: catálogo de tags, categorias, itens
-- ---------------------------------------------------------------------------
-- Tags de lista fechada (CONFIRMADO: lista fechada com vegano, vegetariano, sem glúten, sem lactose…;
-- itens extras e rótulos PROPOSTA). dietary_restriction_key liga à restrição do usuário (US-36, M8-B).
create table public.catalog_menu_tags (
  key text primary key check (key ~ '^[a-z][a-z0-9_]*$'),
  label text not null check (char_length(label) between 1 and 40),
  dietary_restriction_key text references public.catalog_dietary_restrictions (key),
  active boolean not null default true,
  position smallint not null default 0
);

insert into public.catalog_menu_tags (key, label, dietary_restriction_key, position) values
  ('vegano', 'Vegano', 'vegano', 1),
  ('vegetariano', 'Vegetariano', 'vegetariano', 2),
  ('sem_gluten', 'Sem glúten', 'sem_gluten', 3),
  ('sem_lactose', 'Sem lactose', 'sem_lactose', 4),
  ('halal', 'Halal', 'halal', 5),
  ('kosher', 'Kosher', 'kosher', 6),
  ('sem_frutos_do_mar', 'Sem frutos do mar', 'alergia_frutos_do_mar', 7),
  ('sem_amendoim', 'Sem amendoim', 'alergia_amendoim', 8),
  ('apimentado', 'Apimentado', null, 9),
  ('para_compartilhar', 'Para compartilhar', null, 10);

create table public.menu_categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40 and name = btrim(name)),
  position integer not null default 0 check (position between 0 and 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (restaurant_id, id)
);

create unique index menu_categories_name_uidx on public.menu_categories (restaurant_id, lower(name));
create index menu_categories_restaurant_idx on public.menu_categories (restaurant_id, position);

create trigger menu_categories_set_updated_at
  before update on public.menu_categories
  for each row execute function private.set_updated_at();

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  category_id uuid not null,
  name text not null check (char_length(name) between 1 and 80 and name = btrim(name)),
  description text not null default '' check (char_length(description) <= 300),
  -- R$ 0,01–9.999,99 em centavos; preço obrigatório (PROPOSTA, OQ-D18-03)
  price_cents integer not null check (price_cents between 1 and 999999),
  is_available boolean not null default true,
  hidden_by_admin boolean not null default false,
  hidden_reason text check (hidden_reason is null or char_length(hidden_reason) between 1 and 200),
  photo_path text,
  position integer not null default 0 check (position between 0 and 100000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  -- a categoria é do mesmo restaurante (NO ACTION: excluir categoria com itens falha; cascata do restaurante passa)
  foreign key (restaurant_id, category_id) references public.menu_categories (restaurant_id, id),
  check (hidden_by_admin = (hidden_reason is not null)),
  check (photo_path is null or photo_path ~ (
    '^' || restaurant_id::text || '/' || id::text
    || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'))
);

create index menu_items_category_idx on public.menu_items (restaurant_id, category_id, position);
create index menu_items_updated_by_idx on public.menu_items (updated_by);
create unique index menu_items_photo_uidx on public.menu_items (photo_path) where photo_path is not null;

create trigger menu_items_set_updated_at
  before update on public.menu_items
  for each row execute function private.set_updated_at();

create table public.menu_item_tags (
  item_id uuid not null references public.menu_items (id) on delete cascade,
  tag_key text not null references public.catalog_menu_tags (key),
  primary key (item_id, tag_key)
);

create index menu_item_tags_tag_idx on public.menu_item_tags (tag_key);

-- Limites PROPOSTA (US-38): 30 categorias e 300 itens por restaurante; 20 convites de equipe por hora
update public.app_config
  set value = value || '{"menu_max_categories":30,"menu_max_items":300,"member_invites_per_hour":20,"member_invitation_days":7}'::jsonb
  where key = 'limits';

-- ---------------------------------------------------------------------------
-- 3. RLS e privilégios: leitura direta só do que o app pode ver; escrita só por RPC
-- ---------------------------------------------------------------------------
alter table public.catalog_menu_tags enable row level security;
alter table public.menu_categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.menu_item_tags enable row level security;

revoke all on public.catalog_menu_tags, public.menu_categories, public.menu_items, public.menu_item_tags
  from public, anon, authenticated;

grant select on public.catalog_menu_tags to authenticated;
create policy catalog_menu_tags_read on public.catalog_menu_tags for select to authenticated using (true);

-- Colunas liberadas: nada de updated_by (membro), hidden_reason ou flags internas
grant select (id, restaurant_id, name, position, updated_at) on public.menu_categories to authenticated;
grant select (id, restaurant_id, category_id, name, description, price_cents, photo_path, position, updated_at)
  on public.menu_items to authenticated;
grant select on public.menu_item_tags to authenticated;

-- Conta de quem lê está ativa (suspensa/banida/menor/pendente não lê o cardápio pelo app — Gatekeeper PR #31, P3)
create function private.is_active_account()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.status = 'active');
$$;

revoke all on function private.is_active_account() from public, anon;
grant execute on function private.is_active_account() to authenticated;

create policy menu_categories_read_active on public.menu_categories
  for select to authenticated
  using ((select private.is_active_account())
    and exists (select 1 from public.restaurants r where r.id = restaurant_id and r.status = 'active'));

create policy menu_items_read_visible on public.menu_items
  for select to authenticated
  using (
    is_available and not hidden_by_admin and (select private.is_active_account())
    and exists (select 1 from public.restaurants r where r.id = restaurant_id and r.status = 'active')
  );

-- herda a visibilidade do item (a RLS de menu_items vale dentro da subconsulta)
create policy menu_item_tags_read_visible on public.menu_item_tags
  for select to authenticated
  using (exists (select 1 from public.menu_items i where i.id = item_id));

-- ---------------------------------------------------------------------------
-- 4. RPCs do cardápio
-- ---------------------------------------------------------------------------
create function private.menu_require_editor(p_restaurant uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not (select private.can_edit_menu(p_restaurant)) then perform private.biz_error('not_allowed'); end if;
  return v_uid;
end;
$$;

revoke all on function private.menu_require_editor(uuid) from public, anon, authenticated;

-- Cria (p_category_id null) ou edita uma categoria. Posição nula = no fim.
create function public.menu_save_category(
  p_restaurant_id uuid, p_category_id uuid, p_name text, p_position integer default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.menu_require_editor(p_restaurant_id));
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
  v_max int := coalesce(((select value from public.app_config where key = 'limits') ->> 'menu_max_categories')::int, 30);
begin
  if char_length(v_name) not between 1 and 40 then perform private.biz_error('invalid_name'); end if;
  if p_position is not null and p_position not between 0 and 100000 then perform private.biz_error('invalid_position'); end if;
  perform 1 from public.restaurants where id = p_restaurant_id for update;
  if not found then perform private.biz_error('restaurant_unavailable'); end if;
  begin
    if p_category_id is null then
      if (select count(*) from public.menu_categories where restaurant_id = p_restaurant_id) >= v_max then
        perform private.biz_error('menu_limit_reached');
      end if;
      insert into public.menu_categories (restaurant_id, name, position)
        values (p_restaurant_id, v_name, coalesce(p_position,
          (select coalesce(max(position) + 1, 0) from public.menu_categories where restaurant_id = p_restaurant_id)))
        returning id into v_id;
      insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
        values (v_uid, 'menu_category_created', 'menu_categories', v_id::text,
          jsonb_build_object('restaurant_id', p_restaurant_id, 'name', v_name));
    else
      update public.menu_categories set name = v_name, position = coalesce(p_position, position)
        where id = p_category_id and restaurant_id = p_restaurant_id
        returning id into v_id;
      if v_id is null then perform private.biz_error('category_not_found'); end if;
      insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
        values (v_uid, 'menu_category_updated', 'menu_categories', v_id::text,
          jsonb_build_object('restaurant_id', p_restaurant_id, 'name', v_name));
    end if;
  exception when unique_violation then
    perform private.biz_error('category_exists');
  end;
  return v_id;
end;
$$;

revoke all on function public.menu_save_category(uuid, uuid, text, integer) from public, anon;
grant execute on function public.menu_save_category(uuid, uuid, text, integer) to authenticated;

-- Excluir categoria exige mover ou excluir os itens antes (US-38)
create function public.menu_delete_category(p_category_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_restaurant uuid := (select restaurant_id from public.menu_categories where id = p_category_id);
  v_uid uuid;
  v_name text;
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if v_restaurant is null then perform private.biz_error('category_not_found'); end if;
  v_uid := (select private.menu_require_editor(v_restaurant));
  if exists (select 1 from public.menu_items where category_id = p_category_id) then
    perform private.biz_error('category_not_empty');
  end if;
  delete from public.menu_categories where id = p_category_id returning name into v_name;
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (v_uid, 'menu_category_deleted', 'menu_categories', p_category_id::text,
      jsonb_build_object('restaurant_id', v_restaurant, 'name', v_name));
end;
$$;

revoke all on function public.menu_delete_category(uuid) from public, anon;
grant execute on function public.menu_delete_category(uuid) to authenticated;

-- Cria (p_item_id null) ou edita um item com as tags (substitui a lista). Não mexe em foto nem moderação.
create function public.menu_save_item(
  p_restaurant_id uuid,
  p_item_id uuid,
  p_category_id uuid,
  p_name text,
  p_description text,
  p_price_cents integer,
  p_tags text[] default '{}',
  p_is_available boolean default true,
  p_position integer default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.menu_require_editor(p_restaurant_id));
  v_name text := btrim(coalesce(p_name, ''));
  v_desc text := btrim(coalesce(p_description, ''));
  v_tags text[] := coalesce((select array_agg(distinct t order by t) from unnest(coalesce(p_tags, '{}')) t), '{}');
  v_id uuid;
  v_max int := coalesce(((select value from public.app_config where key = 'limits') ->> 'menu_max_items')::int, 300);
begin
  if char_length(v_name) not between 1 and 80 then perform private.biz_error('invalid_name'); end if;
  if char_length(v_desc) > 300 then perform private.biz_error('invalid_description'); end if;
  if p_price_cents is null or p_price_cents not between 1 and 999999 then perform private.biz_error('invalid_price'); end if;
  if p_position is not null and p_position not between 0 and 100000 then perform private.biz_error('invalid_position'); end if;
  if exists (select 1 from unnest(v_tags) t
             where t is null or not exists (select 1 from public.catalog_menu_tags k where k.key = t and k.active)) then
    perform private.biz_error('invalid_tag');
  end if;
  perform 1 from public.restaurants where id = p_restaurant_id for update;
  if not found then perform private.biz_error('restaurant_unavailable'); end if;
  if not exists (select 1 from public.menu_categories where id = p_category_id and restaurant_id = p_restaurant_id) then
    perform private.biz_error('category_not_found');
  end if;

  if p_item_id is null then
    if (select count(*) from public.menu_items where restaurant_id = p_restaurant_id) >= v_max then
      perform private.biz_error('menu_limit_reached');
    end if;
    insert into public.menu_items (restaurant_id, category_id, name, description, price_cents, is_available,
        position, updated_by)
      values (p_restaurant_id, p_category_id, v_name, v_desc, p_price_cents, coalesce(p_is_available, true),
        coalesce(p_position, (select coalesce(max(position) + 1, 0) from public.menu_items
                              where restaurant_id = p_restaurant_id and category_id = p_category_id)),
        v_uid)
      returning id into v_id;
  else
    update public.menu_items set category_id = p_category_id, name = v_name, description = v_desc,
        price_cents = p_price_cents, is_available = coalesce(p_is_available, is_available),
        position = coalesce(p_position, position), updated_by = v_uid
      where id = p_item_id and restaurant_id = p_restaurant_id
      returning id into v_id;
    if v_id is null then perform private.biz_error('item_not_found'); end if;
    delete from public.menu_item_tags where item_id = v_id;
  end if;
  insert into public.menu_item_tags (item_id, tag_key) select v_id, t from unnest(v_tags) t;

  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (v_uid, case when p_item_id is null then 'menu_item_created' else 'menu_item_updated' end,
      'menu_items', v_id::text,
      jsonb_build_object('restaurant_id', p_restaurant_id, 'name', v_name, 'price_cents', p_price_cents,
        'category_id', p_category_id, 'tags', to_jsonb(v_tags)));
  return v_id;
end;
$$;

revoke all on function public.menu_save_item(uuid, uuid, uuid, text, text, integer, text[], boolean, integer)
  from public, anon;
grant execute on function public.menu_save_item(uuid, uuid, uuid, text, text, integer, text[], boolean, integer)
  to authenticated;

-- Exclui o item; devolve o caminho da foto para o painel apagar o arquivo no Storage
create function public.menu_delete_item(p_item_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_restaurant uuid := (select restaurant_id from public.menu_items where id = p_item_id);
  v_uid uuid;
  v_photo text;
  v_name text;
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if v_restaurant is null then perform private.biz_error('item_not_found'); end if;
  v_uid := (select private.menu_require_editor(v_restaurant));
  delete from public.menu_items where id = p_item_id returning photo_path, name into v_photo, v_name;
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (v_uid, 'menu_item_deleted', 'menu_items', p_item_id::text,
      jsonb_build_object('restaurant_id', v_restaurant, 'name', v_name, 'had_photo', v_photo is not null));
  return v_photo;
end;
$$;

revoke all on function public.menu_delete_item(uuid) from public, anon;
grant execute on function public.menu_delete_item(uuid) to authenticated;

-- Disponível/esgotado: dono, gerente, funcionário ou admin (US-40). Idempotente.
create function public.menu_set_item_availability(p_item_id uuid, p_available boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_restaurant uuid := (select restaurant_id from public.menu_items where id = p_item_id);
  v_actor text;
  v_changed uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if v_restaurant is null then perform private.biz_error('item_not_found'); end if;
  v_actor := (select private.restaurant_actor_role(v_restaurant));
  if v_actor is null then perform private.biz_error('not_allowed'); end if;
  if v_actor <> 'admin' and not exists (select 1 from public.restaurants r where r.id = v_restaurant and r.status = 'active') then
    perform private.biz_error('not_allowed');
  end if;
  if p_available is null then perform private.biz_error('invalid_value'); end if;
  -- item ocultado pela moderação: o funcionário não mexe (dono/gerente/admin seguem podendo)
  if v_actor = 'funcionario' and (select hidden_by_admin from public.menu_items where id = p_item_id) then
    perform private.biz_error('item_hidden');
  end if;
  update public.menu_items set is_available = p_available, updated_by = v_uid
    where id = p_item_id and is_available is distinct from p_available
    returning id into v_changed;
  if v_changed is null then return; end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (v_uid, 'menu_item_availability_changed', 'menu_items', p_item_id::text,
      jsonb_build_object('restaurant_id', v_restaurant, 'is_available', p_available));
end;
$$;

revoke all on function public.menu_set_item_availability(uuid, boolean) from public, anon;
grant execute on function public.menu_set_item_availability(uuid, boolean) to authenticated;

-- Define (arquivo já enviado ao bucket) ou remove (null) a foto; devolve o caminho anterior para o painel apagar
create function public.menu_set_item_photo(p_item_id uuid, p_photo_path text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_restaurant uuid;
  v_hidden boolean;
  v_old text;
  v_uid uuid;
  v_size bigint;
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select restaurant_id, hidden_by_admin, photo_path into v_restaurant, v_hidden, v_old
    from public.menu_items where id = p_item_id for update;
  if v_restaurant is null then perform private.biz_error('item_not_found'); end if;
  v_uid := (select private.menu_require_editor(v_restaurant));
  if p_photo_path is not null then
    if v_hidden then perform private.biz_error('item_hidden'); end if;
    if p_photo_path !~ ('^' || v_restaurant::text || '/' || p_item_id::text
        || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$') then
      perform private.biz_error('invalid_photo_path');
    end if;
    select (o.metadata ->> 'size')::bigint into v_size
      from storage.objects o where o.bucket_id = 'menu-photos' and o.name = p_photo_path;
    if not found then perform private.biz_error('photo_not_uploaded'); end if;
    -- mínimo de 1 KB quando o Storage informa o tamanho (o máximo de 5 MB e o MIME ficam no bucket)
    if v_size is not null and v_size < 1024 then perform private.biz_error('photo_too_small'); end if;
  end if;
  if p_photo_path is not distinct from v_old then return null; end if;
  update public.menu_items set photo_path = p_photo_path, updated_by = v_uid where id = p_item_id;
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (v_uid, case when p_photo_path is null then 'menu_item_photo_removed' else 'menu_item_photo_set' end,
      'menu_items', p_item_id::text, jsonb_build_object('restaurant_id', v_restaurant));
  return v_old;
end;
$$;

revoke all on function public.menu_set_item_photo(uuid, text) from public, anon;
grant execute on function public.menu_set_item_photo(uuid, text) to authenticated;

-- US-41 (PROPOSTA): admin oculta/reexibe item com motivo. Ocultar também tira a foto (devolvida para o painel do
-- admin apagar o arquivo, que é público). Dono/gerente não reexibem: menu_save_item não mexe nesses campos.
create function public.admin_moderate_menu_item(p_item_id uuid, p_hidden boolean, p_reason text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.require_admin());
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_restaurant uuid;
  v_old text;
begin
  if p_hidden is null then perform private.biz_error('invalid_value'); end if;
  if p_hidden and (v_reason is null or char_length(v_reason) > 200) then perform private.biz_error('invalid_reason'); end if;
  select restaurant_id, photo_path into v_restaurant, v_old from public.menu_items where id = p_item_id for update;
  if v_restaurant is null then perform private.biz_error('item_not_found'); end if;
  if p_hidden then
    update public.menu_items set hidden_by_admin = true, hidden_reason = v_reason, photo_path = null, updated_by = v_uid
      where id = p_item_id;
  else
    update public.menu_items set hidden_by_admin = false, hidden_reason = null, updated_by = v_uid where id = p_item_id;
    v_old := null;
  end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (v_uid, case when p_hidden then 'menu_item_hidden' else 'menu_item_unhidden' end, 'menu_items',
      p_item_id::text, jsonb_build_object('restaurant_id', v_restaurant, 'reason', v_reason,
        'photo_removed', v_old is not null));
  return v_old;
end;
$$;

revoke all on function public.admin_moderate_menu_item(uuid, boolean, text) from public, anon;
grant execute on function public.admin_moderate_menu_item(uuid, boolean, text) to authenticated;

-- Painel: cardápio completo do restaurante (qualquer papel do restaurante ou admin), inclusive indisponíveis e
-- ocultos; categorias vazias aparecem com item nulo.
create function public.restaurant_get_menu(p_restaurant_id uuid)
returns table (
  category_id uuid, category_name text, category_position integer,
  item_id uuid, item_name text, description text, price_cents integer, tags text[], photo_path text,
  item_position integer, is_available boolean, hidden_by_admin boolean, hidden_reason text, updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if (select private.restaurant_actor_role(p_restaurant_id)) is null then perform private.biz_error('not_allowed'); end if;
  return query
  select c.id, c.name, c.position, i.id, i.name, i.description, i.price_cents,
    coalesce((select array_agg(t.tag_key order by t.tag_key) from public.menu_item_tags t where t.item_id = i.id), '{}'),
    i.photo_path, i.position, i.is_available, i.hidden_by_admin, i.hidden_reason, coalesce(i.updated_at, c.updated_at)
  from public.menu_categories c
  left join public.menu_items i on i.category_id = c.id and i.restaurant_id = c.restaurant_id
  where c.restaurant_id = p_restaurant_id
  order by c.position, c.name, i.position, i.name;
end;
$$;

revoke all on function public.restaurant_get_menu(uuid) from public, anon;
grant execute on function public.restaurant_get_menu(uuid) to authenticated;

-- App (US-35, M8-B): cardápio visível de um restaurante ativo. SECURITY INVOKER: a RLS e os grants de coluna
-- garantem que só saem itens disponíveis, não ocultos, de restaurante ativo, sem dados de membro.
create function public.get_restaurant_menu(p_restaurant_id uuid)
returns table (
  category_id uuid, category_name text, category_position integer,
  item_id uuid, item_name text, description text, price_cents integer, tags text[], photo_path text,
  item_position integer, updated_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.name, c.position, i.id, i.name, i.description, i.price_cents,
    coalesce((select array_agg(t.tag_key order by t.tag_key) from public.menu_item_tags t where t.item_id = i.id), '{}'),
    i.photo_path, i.position, i.updated_at
  from public.menu_items i
  join public.menu_categories c on c.id = i.category_id
  where i.restaurant_id = p_restaurant_id
  order by c.position, c.name, i.position, i.name;
$$;

revoke all on function public.get_restaurant_menu(uuid) from public, anon;
grant execute on function public.get_restaurant_menu(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Storage: fotos do cardápio (leitura pública — PROPOSTA OQ-D18-04, exceção ao ADR-008, que é para fotos
--    pessoais). Caminho <restaurant_id>/<item_id>/<uuid>.<ext>. Escrita só por dono/gerente/admin do restaurante.
--    EXIF: o painel reencoda a imagem antes do envio (responsabilidade do cliente, M8-A painel); o servidor não
--    processa imagem (sem serviço pago).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('menu-photos', 'menu-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Caminho válido, item existe no restaurante da pasta, não está oculto, e quem chama edita o cardápio dele
create function private.can_write_menu_photo(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_name ~ ('^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
                   || '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
                   || '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$')
    then exists (
      select 1 from public.menu_items i
      where i.restaurant_id = split_part(p_name, '/', 1)::uuid and i.id = split_part(p_name, '/', 2)::uuid
        and not i.hidden_by_admin
    ) and (select private.can_edit_menu(split_part(p_name, '/', 1)::uuid))
    else false
  end;
$$;

revoke all on function private.can_write_menu_photo(text) from public, anon;
grant execute on function private.can_write_menu_photo(text) to authenticated;

-- Membro (qualquer papel) ou admin lista/lê os arquivos do próprio restaurante pela API autenticada
create function private.can_read_menu_folder(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then (select private.restaurant_actor_role(split_part(p_name, '/', 1)::uuid)) is not null
    else (select private.is_admin())
  end;
$$;

revoke all on function private.can_read_menu_folder(text) from public, anon;
grant execute on function private.can_read_menu_folder(text) to authenticated;

-- Arquivo ainda referenciado por algum item (security definer: a RLS do app esconderia item esgotado/oculto)
create function private.menu_photo_in_use(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.menu_items i where i.photo_path = p_name);
$$;

revoke all on function private.menu_photo_in_use(text) from public, anon;
grant execute on function private.menu_photo_in_use(text) to authenticated;

create policy menu_photos_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'menu-photos' and private.can_write_menu_photo(name));

create policy menu_photos_select_members on storage.objects
  for select to authenticated
  using (bucket_id = 'menu-photos' and private.can_read_menu_folder(name));

-- arquivo ainda referenciado por um item não pode ser apagado: troque/remova a foto do item antes.
-- Admin apaga qualquer arquivo não referenciado (moderação/limpeza). Sem política de UPDATE (sem sobrescrever).
create policy menu_photos_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'menu-photos'
    and (
      (select private.is_admin())
      or case when split_part(name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then private.can_edit_menu(split_part(name, '/', 1)::uuid) else false end
    )
    and not private.menu_photo_in_use(name)
  );
