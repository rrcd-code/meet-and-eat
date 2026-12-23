-- Marco 10, fatia E — endurecimento do banco (D-24 "Acabamento e pendências"; D-25 para o M10-01). Só migração
-- nova (Z-10): nenhuma migração mergeada é editada. Sem tabela nova e sem mudança de contrato das RPCs
-- (mesmos nomes, argumentos, colunas e códigos de erro).
--
--   1. GK32-2 — o aceite do convite de equipe trava o vínculo e o perfil de quem convidou antes de reconferir
--      (fecha a corrida "dono sai/é suspenso/é desvinculado × convite aceito"). GK31-1 já estava resolvido no
--      M8-B (20261222010000_m8b_accept_recheck.sql); aqui só fica à prova de corrida.
--   2. GK37-1 — exclusão da conta e conta que deixa de estar ativa passam a travar na ordem do resto do banco
--      (match → pedido → surpresa). Antes os gatilhos travavam surpresa → pedido → match e davam deadlock com
--      revogação da surpresa e com desfazer match (provado em supabase/tests/concurrency/gk37_delete_lock_order.sh).
--   3. M10-01 (D-25, aprovado) — a limpeza diária apaga o contador de curtidas dos dias anteriores ao dia de
--      Recife (só o dia atual é necessário para o limite; L-33).

-- ---------------------------------------------------------------------------
-- 1. GK32-2: aceite do convite com trava no vínculo de quem convidou
-- ---------------------------------------------------------------------------
-- private.invitation_inviter_ok continua `stable` (é usada na lista do convidado, onde não se trava nada); a
-- trava fica no aceite, ANTES da reconferência, para que a reconferência leia o estado já protegido:
--   * perfis de quem convidou e de quem aceita, em ordem de id (dois aceites cruzados não se travam);
--     `for no key update` não bloqueia chaves estrangeiras para o perfil (auditoria, mensagens);
--   * vínculo de quem convidou `for share` (desvincular/sair espera o aceite terminar, e vice-versa).
-- Ordem: convite → restaurante → perfis → vínculo, a mesma de restaurant_remove_member (restaurante → vínculo)
-- e de admin_link_operator (perfil → vínculo). Se o estado mudou, o mesmo erro neutro invitation_unavailable.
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
  if not found then perform private.biz_error('invitation_unavailable'); end if;
  -- GK PR #32 P3-2: trava quem convidou (perfil e vínculo) antes de reconferir
  perform 1 from public.profiles p where p.id in (v_uid, v_inv.invited_by) order by p.id for no key update;
  perform 1 from public.restaurant_members rm
    where rm.restaurant_id = v_inv.restaurant_id and rm.user_id = v_inv.invited_by for share;
  if not private.invitation_inviter_ok(v_inv.restaurant_id, v_inv.invited_by) then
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

-- ---------------------------------------------------------------------------
-- 2. GK37-1: ordem das travas quando a conta deixa de estar ativa ou é excluída
-- ---------------------------------------------------------------------------
-- Gatilhos AFTER do mesmo evento rodam em ordem alfabética: profiles_cancel_surprises_on_inactive (trava
-- surpresas) → profiles_m9_scrub_on_deleted → profiles_scrub_name_on_deleted (trava pedidos); depois
-- prepare_account_deletion encerra os matches (trava matches → pedidos → surpresas). O resto do banco trava
-- match → pedido → surpresa (M4; GK PR #37 P2-1). Este gatilho roda primeiro ("profiles_0…") e pega as travas
-- nessa ordem, cada grupo em ordem de id; os gatilhos e a função seguintes só retomam travas já obtidas.
create function private.on_profile_status_lock_order()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleting boolean := new.status = 'deleted' and old.status <> 'deleted';
begin
  if not (v_deleting or (old.status = 'active' and new.status <> 'active')) then
    return null;
  end if;
  if v_deleting then
    perform 1 from public.matches m
      where new.id in (m.user_a, m.user_b) and m.status = 'active'
      order by m.id for update;
  end if;
  perform 1 from public.reservation_requests rr
    where rr.id in (select s.reservation_id from public.surprises s
                    where private.surprise_is_open(s.status) and new.id in (s.creator_id, s.invitee_id))
       or (v_deleting and rr.proposer_id = new.id and rr.contact_first_name <> 'Cliente')
       or (v_deleting and rr.status in ('pending', 'confirmed') and rr.match_id in (
             select m.id from public.matches m where new.id in (m.user_a, m.user_b) and m.status = 'active'))
    order by rr.id for update;
  return null;
end;
$$;

revoke all on function private.on_profile_status_lock_order() from public, anon, authenticated;

create trigger profiles_0_lock_order_on_status
  after update of status on public.profiles
  for each row execute function private.on_profile_status_lock_order();

-- ---------------------------------------------------------------------------
-- 3. M10-01 (D-25): limpeza do contador diário de curtidas
-- ---------------------------------------------------------------------------
-- Mesma função do M9-A2 (20261223010000), com o contador: fica só o dia atual de Recife (o limite de curtidas
-- só lê o dia atual). Nova chave `daily_like_counters` nas contagens e no audit_log.
create or replace function private.purge_expired()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_events_m int := coalesce((select (value #>> '{}')::int from public.app_config where key = 'retention_events_months'), 13);
  v_res_m int := coalesce((select (value #>> '{}')::int from public.app_config where key = 'retention_reservations_months'), 12);
  v_arch_d int := coalesce((select (value #>> '{}')::int from public.app_config where key = 'retention_deleted_archive_days'), 90);
  v_notes_d int := private.surprise_rule('notes_retention_days');
  v_events int;
  v_requests int;
  v_history int;
  v_archive int;
  v_surprises int;
  v_surprise_notes int;
  v_games int;
  v_like_days int;
  v_result jsonb;
begin
  delete from public.events where created_at < now() - make_interval(months => v_events_m);
  get diagnostics v_events = row_count;

  perform private.surprise_tick();
  update public.surprises
    set creator_note = null, invitee_note = null, decline_text = null, menu_item_id = null,
        invitee_limits = '{}', notes_purged_at = now()
    where notes_purged_at is null and starts_at < now() - make_interval(days => v_notes_d)
      and not private.surprise_is_open(status);
  get diagnostics v_surprise_notes = row_count;

  select count(*)::int into v_history
  from public.reservation_status_history h
  join public.reservation_requests rr on rr.id = h.request_id
  where rr.starts_at < now() - make_interval(months => v_res_m);
  select count(*)::int into v_surprises
  from public.surprises s
  join public.reservation_requests rr on rr.id = s.reservation_id
  where rr.starts_at < now() - make_interval(months => v_res_m);
  delete from public.reservation_requests where starts_at < now() - make_interval(months => v_res_m);
  get diagnostics v_requests = row_count;

  delete from public.deleted_conversation_archive where created_at < now() - make_interval(days => v_arch_d);
  get diagnostics v_archive = row_count;

  delete from public.icebreaker_games where revealed_at is null and expires_at < now() - interval '30 days';
  get diagnostics v_games = row_count;

  -- D-25 / L-33: dias anteriores ao dia atual de Recife
  delete from public.daily_like_counters where day < private.recife_day(now());
  get diagnostics v_like_days = row_count;

  v_result := jsonb_build_object(
    'events', v_events,
    'reservation_requests', v_requests,
    'reservation_status_history', v_history,
    'deleted_conversation_archive', v_archive,
    'surprises', v_surprises,
    'surprise_notes', v_surprise_notes,
    'icebreaker_games_expired', v_games,
    'daily_like_counters', v_like_days);
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
  values ((select auth.uid()), 'retention_purge', 'retention', null,
    jsonb_build_object('counts', v_result,
      'origin', case when (select auth.uid()) is null then 'scheduled' else 'manual' end,
      'periods', jsonb_build_object('events_months', v_events_m, 'reservations_months', v_res_m,
        'deleted_archive_days', v_arch_d, 'surprise_notes_days', v_notes_d, 'daily_like_counters', 'dia_atual')));
  return v_result;
end;
$$;

revoke all on function private.purge_expired() from public, anon, authenticated;
