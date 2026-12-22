-- Marco 8, fatia A — PR do painel web: ajuste pequeno de banco pedido pelo Gatekeeper do PR #31 (P3-1).
--   O aceite do convite de equipe passa a conferir de novo, no momento do aceite, que (a) o restaurante segue
--   ativo e (b) quem convidou ainda é dono ativo do restaurante. Se não, o convite fica indisponível
--   (invitation_unavailable, mesmo código neutro de convite vencido/revogado) e some da lista do convidado.
--   Sem tabela nova, sem mudança de contrato (mesmos nomes, argumentos e colunas). PROPOSTA (DECISION-LOG M8A-12).

-- Quem convidou continua dono ativo do restaurante (null = conta excluída → não vale)
create function private.invitation_inviter_ok(p_restaurant_id uuid, p_invited_by uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_invited_by is not null and exists (
    select 1 from public.restaurant_members rm join public.profiles p on p.id = rm.user_id
    where rm.restaurant_id = p_restaurant_id and rm.user_id = p_invited_by and rm.role = 'dono'
      and p.platform_role = 'restaurant_operator' and p.status = 'active'
  );
$$;

revoke all on function private.invitation_inviter_ok(uuid, uuid) from public, anon, authenticated;

create or replace function public.get_my_restaurant_invitations()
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
    and r.status = 'active' and private.invitation_inviter_ok(i.restaurant_id, i.invited_by)
  order by i.created_at desc;
$$;

revoke all on function public.get_my_restaurant_invitations() from public, anon;
grant execute on function public.get_my_restaurant_invitations() to authenticated;

-- A pessoa convidada aceita (precisa estar logada com o MESMO e-mail). Vale para conta nova e existente, inclusive
-- quem já é membro de outro restaurante (aceite explícito). Conta já usada como usuário do app não vira operador
-- (QA P2-2, como no convite do admin): account_in_use, visto só pelo próprio titular.
create or replace function public.accept_restaurant_invitation(p_invitation_id uuid)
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
  -- Gatekeeper PR #31, P3-1: o restaurante segue ativo e quem convidou segue dono ativo dele. Mesmo código neutro
  -- (o convidado não fica sabendo o porquê); a trava na linha do restaurante evita corrida com a desativação.
  perform 1 from public.restaurants r where r.id = v_inv.restaurant_id and r.status = 'active' for share;
  if not found or not private.invitation_inviter_ok(v_inv.restaurant_id, v_inv.invited_by) then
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
