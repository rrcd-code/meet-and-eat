-- M13-C1 — Conta suspensa ou banida: bloqueio no banco, exceção de revogação e ferramentas do admin.
-- Especificação: docs/SECURITY/D39-LGPD-CONTA-BANIDA.md §5 (itens 1, 2 e 3) e DECISION-LOG D-39, D-40 e D-41.
-- Nunca edite migrações já mergeadas: esta só redefine (create or replace) as funções e recria as políticas.
--
-- 1. Lista positiva de status (D39-01, D41-02, D40-05 item 1) nas 10 RPCs e nas 2 políticas do QA65-1. Nenhuma
--    delas cita 'suspended' nem 'banned': vale só o que cada uma precisa.
--      * status = 'active' (e platform_role = 'user'): cancel_reservation, withdraw_date_proposal, undo_last_pass,
--        cancel_surprise, revoke_surprise, get_match_plans, get_my_surprises (helpers is_active_user/require_active_user).
--      * ('pending_onboarding', 'active'), o mesmo conjunto que já cria/edita esses dados: get_like_quota e
--        get_my_profile_extras (usadas no onboarding de prompts/detalhes) e unregister_push_token (o mesmo de
--        register_push_token) via require_profile_editor; dietary_delete_own e o delete de foto órfã no Storage via
--        can_edit_own (o mesmo de insert/update e de photos_delete_own).
--    Efeito colateral (deliberado, lista positiva): 'underage' e 'deleted' também passam a ser recusados nessas 12.
--    As mensagens de erro são as que cada função já usava (neutras, sem citar a suspensão nem o banimento); as
--    leituras em SQL (get_match_plans, get_my_surprises) voltam vazio, como já faziam para quem não é usuário.
-- 2. consents_revoke_own com exceção por tipo (D40-01, D41-01): 'suspended' e 'banned' revogam só
--    genero_preferencia e restricoes_alimentares (os gatilhos de eliminação continuam apagando os dados). Os outros
--    status seguem como antes desta migração, inclusive para termos/privacidade (lista positiva:
--    pending_onboarding, active, underage, deleted). Para sair dos Termos, a suspensa/banida pede a exclusão.
-- 3. Admin (D40-03, D41-03, D40-02): admin_cancel_reservation, admin_withdraw_date_proposal e
--    admin_export_user_data — security definer, search_path vazio, require_admin, nota obrigatória e auditoria
--    (admin_audit). Valem só quando a conta dona (quem propôs) está 'suspended' ou 'banned'.
--    A exclusão de conta pelo admin fica para o M13-C1b (precisa de Edge Function com service role para Storage e
--    Auth, e a guarda contra novo cadastro é HIPÓTESE do jurídico).
-- 6. QA do PR #67 (seção 6): unmatch (QA67-1), get_my_matches, card e fotos de outra pessoa (QA67-2) também com
--    lista positiva; leituras diretas do próprio dado (QA67-3) e get_profile_card(self) com can_edit_own
--    (PROPOSTA que decorre da D-39 "Bloquear tudo" e da D41-02, não decisão nova).
-- Ordem das travas (M4, GK37-1, m10e): perfil → match → pedido de reserva/proposta → surpresa.

-- ---------------------------------------------------------------------------
-- 1. Helpers: conta ativa de usuário comum
-- ---------------------------------------------------------------------------
create function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.platform_role = 'user' and p.status = 'active'
  );
$$;

revoke all on function private.is_active_user() from public, anon;
grant execute on function private.is_active_user() to authenticated;

-- Mesma mensagem neutra de require_regular_user (não revela o motivo da recusa)
create function private.require_active_user()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.is_active_user()) then
    raise exception 'not allowed for this account' using errcode = '42501';
  end if;
end;
$$;

revoke all on function private.require_active_user() from public, anon;
grant execute on function private.require_active_user() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. As 10 RPCs do QA65-1 (corpo igual ao da última definição; só a checagem de conta muda)
-- ---------------------------------------------------------------------------
create or replace function public.cancel_reservation(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_r public.reservation_requests;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into v_r from public.reservation_requests where id = p_request_id for update;
  if v_r.id is null or not (select private.is_active_user()) or v_r.status not in ('pending', 'confirmed') or v_r.starts_at <= now()
     or not exists (
       select 1 from public.matches m where m.id = v_r.match_id and v_uid in (m.user_a, m.user_b)
     ) then
    perform private.biz_error('reservation_unavailable');
  end if;
  perform private.set_reservation_status(p_request_id, 'cancelled', 'cliente', v_uid);
end;
$$;


create or replace function public.withdraw_date_proposal(p_proposal_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  -- proposta vencida não é retirada (aparece como 'expired')
  update public.date_proposals set status = 'withdrawn'
    where id = p_proposal_id and proposer_id = v_uid and status = 'pending'
      and starts_at >= now() + interval '1 hour' and (select private.is_active_user());
  if not found then perform private.biz_error('proposal_unavailable'); end if;
end;
$$;


create or replace function public.undo_last_pass()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_last record;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  perform private.require_active_user();
  select target_id, type, created_at into v_last from public.interactions
    where actor_id = v_uid order by created_at desc limit 1;
  if v_last is null or v_last.type <> 'pass' or v_last.created_at < now() - interval '10 minutes' then
    raise exception 'nothing to undo' using errcode = 'P0002';
  end if;
  -- denúncia esconde o card com um "pass"; esse não pode ser desfeito (QA)
  if exists (select 1 from public.reports r where r.reporter_id = v_uid and r.reported_id = v_last.target_id) then
    raise exception 'nothing to undo' using errcode = 'P0002';
  end if;
  -- uma vez por card (BR-06)
  insert into public.pass_undos (actor_id, target_id) values (v_uid, v_last.target_id)
  on conflict do nothing;
  if not found then
    raise exception 'already undone once' using errcode = 'P0002';
  end if;
  delete from public.interactions where actor_id = v_uid and target_id = v_last.target_id;
  return v_last.target_id;
end;
$$;


create or replace function public.cancel_surprise(p_surprise_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_s public.surprises;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not (select private.is_active_user()) then perform private.biz_error('surprise_unavailable'); end if;
  select * into v_s from public.surprises where id = p_surprise_id and creator_id = v_uid for update;
  if v_s.id is null
     or not private.surprise_is_open(private.surprise_effective_status(v_s.status, v_s.invitee_deadline, v_s.starts_at))
     or now() >= v_s.starts_at then
    perform private.biz_error('surprise_unavailable');
  end if;
  perform private.set_surprise_status(v_s.id, 'cancelada', 'criador', v_uid);
end;
$$;


create or replace function public.revoke_surprise(p_surprise_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_s public.surprises;
  v_cancelled boolean;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  -- GK PR #37 P2-1: o consentimento é um fato da reserva. Trava o pedido da reserva (a mesma trava que
  -- create_surprise segura ao criar a tentativa 2) ANTES de escolher a tentativa atual: quem chega depois da
  -- criação vê a tentativa 2; a criação que chega depois da revogação vê invitee_revoked_at e é recusada.
  perform 1 from public.reservation_requests rr
    where rr.id = (select s.reservation_id from public.surprises s
                   where s.id = p_surprise_id and v_uid in (s.creator_id, s.invitee_id))
    for update;
  -- D-20 (e): o convidado usa o id estável (tentativa 1); a ação vai para a tentativa atual da reserva
  p_surprise_id := coalesce(private.surprise_invitee_current(p_surprise_id, v_uid), p_surprise_id);
  if not (select private.is_active_user()) then perform private.biz_error('surprise_unavailable'); end if;
  select * into v_s from public.surprises where id = p_surprise_id and invitee_id = v_uid for update;
  if v_s.id is null then perform private.biz_error('surprise_unavailable'); end if;
  select rr.status = 'cancelled' into v_cancelled from public.reservation_requests rr where rr.id = v_s.reservation_id;
  if private.surprise_invitee_status(v_s, coalesce(v_cancelled, true)) not in ('aguardando_confirmacao', 'confirmada') then
    perform private.biz_error('surprise_unavailable');
  end if;
  if now() >= v_s.starts_at - make_interval(hours => private.surprise_rule('revoke_min_hours_before')) then
    perform private.biz_error('too_late');
  end if;
  update public.surprises set invitee_revoked_at = now() where id = v_s.id;
  if private.surprise_is_open(private.surprise_effective_status(v_s.status, v_s.invitee_deadline, v_s.starts_at)) then
    perform private.set_surprise_status(v_s.id, 'revogada', 'convidado', v_uid);
  else
    insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
      values (v_uid, 'surprise_revoked_after_end', 'surprises', v_s.id::text,
        jsonb_build_object('status', v_s.status, 'restaurant_id', v_s.restaurant_id));
  end if;
end;
$$;


create or replace function public.unregister_push_token(p_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile_editor();
begin
  delete from public.push_tokens where token = btrim(coalesce(p_token, '')) and profile_id = v_uid;
  return found;
end;
$$;


create or replace function public.get_match_plans(p_match_id uuid)
returns table (
  proposal_id uuid,
  proposed_by_me boolean,
  restaurant_id uuid,
  restaurant_name text,
  restaurant_neighborhood text,
  starts_at timestamptz,
  proposal_status text,
  reservation_id uuid,
  reservation_status text,
  decline_reason text,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select dp.id,
    dp.proposer_id = (select auth.uid()),
    r.id, r.name, r.neighborhood,
    dp.starts_at,
    -- proposta pendente cujo horário passou do prazo é mostrada como vencida
    case when dp.status = 'pending' and dp.starts_at < now() + interval '1 hour' then 'expired' else dp.status end,
    rr.id, rr.status, rr.decline_reason,
    greatest(dp.updated_at, rr.updated_at)
  from public.date_proposals dp
  join public.matches m on m.id = dp.match_id
  join public.restaurants r on r.id = dp.restaurant_id
  left join public.reservation_requests rr on rr.proposal_id = dp.id
  where dp.match_id = p_match_id and (select auth.uid()) in (m.user_a, m.user_b)
    and (select private.is_active_user())
  order by dp.created_at desc
  limit 10;
$$;


create or replace function public.get_my_surprises(p_reservation_id uuid default null)
returns table (
  surprise_id uuid,
  reservation_id uuid,
  my_role text,
  status text,
  surprise_type text,
  creator_note text,
  creator_note_hidden boolean,
  menu_item_id uuid,
  menu_item_name text,
  invitee_limits text[],
  invitee_note text,
  decline_reason text,
  decline_text text,
  starts_at timestamptz,
  invitee_deadline timestamptz,
  can_respond boolean,
  can_edit boolean,
  can_revoke boolean,
  can_cancel boolean,
  created_at timestamptz,
  updated_at timestamptz,
  can_create_again boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select s.*, (s.creator_id = (select auth.uid())) as is_creator,
      private.surprise_effective_status(s.status, s.invitee_deadline, s.starts_at) as eff,
      private.surprise_invitee_status(s, coalesce((select rr.status = 'cancelled' from public.reservation_requests rr
        where rr.id = s.reservation_id), true)) as inv,
      private.surprise_can_retry(s) as retry,
      -- D-20 (e): identidade estável para o convidado (id e criação da tentativa 1)
      coalesce((select f.id from public.surprises f where f.reservation_id = s.reservation_id and f.attempt = 1), s.id) as root_id,
      coalesce((select f.created_at from public.surprises f where f.reservation_id = s.reservation_id and f.attempt = 1),
        s.created_at) as root_created_at
    from public.surprises s
    where (select auth.uid()) in (s.creator_id, s.invitee_id)
      and (p_reservation_id is null or s.reservation_id = p_reservation_id)
      and (select private.is_active_user())
      -- D-20 (d): para o convidado, só a tentativa mais nova da reserva (a anterior não existe na visão dele)
      and (s.creator_id = (select auth.uid()) or not exists (
        select 1 from public.surprises n where n.reservation_id = s.reservation_id and n.attempt > s.attempt))
  )
  select case when m.is_creator then m.id else m.root_id end, m.reservation_id,
    case when m.is_creator then 'criador' else 'convidado' end,
    case when m.is_creator then m.eff::text else m.inv end,
    case when m.is_creator then m.surprise_type::text end,
    case when m.is_creator and not m.creator_note_hidden then m.creator_note end,
    case when m.is_creator then m.creator_note_hidden end,
    case when m.is_creator then m.menu_item_id end,
    case when m.is_creator then (select i.name from public.menu_items i where i.id = m.menu_item_id) end,
    m.invitee_limits::text[],
    case when not m.invitee_note_hidden then m.invitee_note end,
    case when m.is_creator then m.decline_reason::text end,
    case when m.is_creator and not m.decline_text_hidden then m.decline_text end,
    m.starts_at, m.invitee_deadline,
    (not m.is_creator and m.inv = 'aguardando_resposta'),
    (m.is_creator and m.eff = 'ajuste_necessario'
      and now() < m.starts_at - make_interval(hours => private.surprise_rule('restaurant_min_hours_before'))),
    (not m.is_creator and m.inv in ('aguardando_confirmacao', 'confirmada')
      and now() < m.starts_at - make_interval(hours => private.surprise_rule('revoke_min_hours_before'))),
    (m.is_creator and private.surprise_is_open(m.eff) and now() < m.starts_at),
    case when m.is_creator then m.created_at else m.root_created_at end,
    case when m.is_creator then m.updated_at end,
    -- indicação para o app; create_surprise confere tudo de novo (reserva, match, bloqueio, limite de 30 dias)
    (m.is_creator and m.retry
      and now() <= m.starts_at - make_interval(hours => private.surprise_rule('create_min_hours')))
  from mine m
  order by m.starts_at desc, m.created_at desc
  limit 50;
$$;


create or replace function public.get_like_quota()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_day date := private.recife_day(now());
  v_limit int := private.profile_rule('daily_like_limit');
  v_used int;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  perform private.require_profile_editor();
  select used into v_used from public.daily_like_counters where profile_id = v_uid and day = v_day;
  return jsonb_build_object('limit', v_limit, 'used', coalesce(v_used, 0),
    'remaining', greatest(v_limit - coalesce(v_used, 0), 0),
    'resets_at', ((v_day + 1)::timestamp at time zone 'America/Recife'));
end;
$$;


create or replace function public.get_my_profile_extras()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  perform private.require_profile_editor();
  return jsonb_build_object(
    'intent', (select relationship_intent from public.food_profiles where profile_id = v_uid),
    'intent_confirm_needed', coalesce((select intent_confirm_needed from public.food_profiles where profile_id = v_uid), false),
    'details', coalesce((select jsonb_build_object(
        'drinking', d.drinking, 'smoking', d.smoking, 'exercise', d.exercise, 'height_cm', d.height_cm,
        'sign', d.sign, 'has_children', d.has_children, 'children_plans', d.children_plans,
        'profession', d.profession, 'education', d.education)
      from public.profile_details d where d.profile_id = v_uid), '{}'::jsonb),
    'hidden_fields', coalesce((select to_jsonb(hidden_fields) from public.profile_details where profile_id = v_uid), '[]'::jsonb),
    'profession_hidden_by_moderation', coalesce((select profession_hidden_at is not null from public.profile_details where profile_id = v_uid), false),
    'bio_hidden_by_moderation', coalesce((select bio_hidden_at is not null from public.profiles where id = v_uid), false),
    'prompts', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'prompt_key', a.prompt_key, 'prompt', c.label,
          'prompt_active', c.active, 'position', a.position, 'kind', a.kind, 'answer', a.answer_text,
          'hidden_by_moderation', a.hidden_at is not null) order by a.position)
      from public.profile_prompt_answers a join public.catalog_profile_prompts c on c.key = a.prompt_key
      where a.profile_id = v_uid), '[]'::jsonb),
    'intent_filter', coalesce((select to_jsonb(intents) from public.discovery_filters where profile_id = v_uid), '[]'::jsonb),
    'like_quota', public.get_like_quota()
  );
end;
$$;


-- ---------------------------------------------------------------------------
-- 3. Políticas
-- ---------------------------------------------------------------------------
-- Restrições alimentares: apagar exige a conta liberada para edição, como inserir e alterar. A suspensa/banida
-- apaga revogando o consentimento restricoes_alimentares (o gatilho erase_on_dietary_consent_revoke apaga tudo).
drop policy dietary_delete_own on public.dietary_private;
create policy dietary_delete_own on public.dietary_private
  for delete to authenticated
  using ((select private.can_edit_own(profile_id)));

-- Foto órfã no Storage (arquivo sem registro): mesma regra do envio e de photos_delete_own
drop policy profile_photos_delete_own on storage.objects;
create policy profile_photos_delete_own on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (select 1 from public.profile_photos ph where ph.path = name)
    and (select private.can_edit_own((select auth.uid())))
  );

-- Revogação: genero_preferencia e restricoes_alimentares para qualquer status (direito do titular, D40-01);
-- termos e privacidade só para os status que já revogavam antes, menos suspended/banned (D41-01).
-- O tipo não é alterável (grant update só em revoked_at); a checagem vai no using e no with check.
create function private.can_revoke_consent(p_type public.consent_type)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_type in ('genero_preferencia', 'restricoes_alimentares')
    or exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.status in ('pending_onboarding', 'active', 'underage', 'deleted')
    );
$$;

revoke all on function private.can_revoke_consent(public.consent_type) from public, anon;
grant execute on function private.can_revoke_consent(public.consent_type) to authenticated;

drop policy consents_revoke_own on public.consents;
create policy consents_revoke_own on public.consents
  for update to authenticated
  using (profile_id = (select auth.uid()) and revoked_at is null and (select private.can_revoke_consent(type)))
  with check (profile_id = (select auth.uid()) and revoked_at is not null and (select private.can_revoke_consent(type)));

-- ---------------------------------------------------------------------------
-- 4. Admin: reserva e convite de encontro de conta suspensa ou banida (D40-03, D41-03)
-- ---------------------------------------------------------------------------
-- "Dono" é quem propôs (reservation_requests.proposer_id / date_proposals.proposer_id). A outra pessoa do match,
-- se ativa, já cancela pelo app (cancel_reservation aceita os dois participantes).
-- Aviso sem conteúdo: o restaurante vê o pedido cancelado pelo 'sistema' (mesmo registro de quando o restaurante é
-- desativado; o admin fica só no audit_log, que o restaurante não lê). A outra pessoa recebe o push genérico de
-- "reserva" ("Seu encontro teve uma atualização"). O gatilho de push pula esse aviso porque a contraparte não está
-- ativa (counterpart_inactive); aqui ele é enfileirado sem contraparte, e push_ineligible continua exigindo que a
-- destinatária esteja ativa, com a categoria ligada, o match ativo e um aparelho. Bloqueio entre os dois: sem aviso.

create function private.notify_other_without_owner(p_match uuid, p_owner uuid, p_event text, p_ref uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_other uuid;
begin
  select case when m.user_a = p_owner then m.user_b else m.user_a end into v_other
    from public.matches m where m.id = p_match and p_owner in (m.user_a, m.user_b);
  if v_other is null or private.is_blocked_between(v_other, p_owner) then return; end if;
  perform private.push_enqueue(v_other, null, p_match, 'reserva', p_event, p_ref);
end;
$$;

revoke all on function private.notify_other_without_owner(uuid, uuid, text, uuid) from public, anon, authenticated;

create function public.admin_cancel_reservation(p_request_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_admin();
  v_note text := private.admin_note(p_note);
  v_owner uuid;
  v_status public.profile_status;
  v_r public.reservation_requests;
begin
  if v_note is null then perform private.biz_error('invalid_note'); end if;
  select proposer_id into v_owner from public.reservation_requests where id = p_request_id;
  if v_owner is null then perform private.biz_error('reservation_unavailable'); end if;
  -- perfil primeiro (a reativação da conta espera), depois match e pedido
  select status into v_status from public.profiles where id = v_owner for share;
  if v_status is null or v_status::text not in ('suspended', 'banned') then
    perform private.biz_error('account_not_blocked');
  end if;
  perform 1 from public.matches m
    where m.id = (select rr.match_id from public.reservation_requests rr where rr.id = p_request_id) for update;
  select * into v_r from public.reservation_requests where id = p_request_id for update;
  if v_r.id is null or v_r.proposer_id is distinct from v_owner or v_r.status not in ('pending', 'confirmed')
     or v_r.starts_at <= now() then
    perform private.biz_error('reservation_unavailable');
  end if;
  -- a surpresa da reserva é cancelada pelo gatilho de sempre (reservation_requests_cancel_surprise)
  perform private.set_reservation_status(v_r.id, 'cancelled', 'sistema', null);
  if v_r.match_id is not null then
    perform private.notify_other_without_owner(v_r.match_id, v_owner, 'reserva_cancelled', v_r.id);
  end if;
  perform private.admin_audit('reservation_cancelled_by_admin', 'reservation_requests', v_r.id::text,
    jsonb_build_object('note', v_note, 'owner_status', v_status, 'from_status', v_r.status));
end;
$$;

revoke all on function public.admin_cancel_reservation(uuid, text) from public, anon;
grant execute on function public.admin_cancel_reservation(uuid, text) to authenticated;

-- Convite pendente vira 'cancelled' (como no cancelamento pelo sistema), não 'withdrawn': quem propôs não retirou.
create function public.admin_withdraw_date_proposal(p_proposal_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_admin();
  v_note text := private.admin_note(p_note);
  v_owner uuid;
  v_status public.profile_status;
  v_p public.date_proposals;
begin
  if v_note is null then perform private.biz_error('invalid_note'); end if;
  select proposer_id into v_owner from public.date_proposals where id = p_proposal_id;
  if v_owner is null then perform private.biz_error('proposal_unavailable'); end if;
  select status into v_status from public.profiles where id = v_owner for share;
  if v_status is null or v_status::text not in ('suspended', 'banned') then
    perform private.biz_error('account_not_blocked');
  end if;
  -- mesma ordem de respond_date_proposal: match, depois proposta
  perform 1 from public.matches m
    where m.id = (select dp.match_id from public.date_proposals dp where dp.id = p_proposal_id) for update;
  select * into v_p from public.date_proposals where id = p_proposal_id for update;
  -- vencida (menos de 1 h para o horário) já aparece como 'expired' e não é retirada, como no app
  if v_p.id is null or v_p.proposer_id is distinct from v_owner or v_p.status <> 'pending'
     or v_p.starts_at < now() + interval '1 hour' then
    perform private.biz_error('proposal_unavailable');
  end if;
  update public.date_proposals set status = 'cancelled' where id = v_p.id;
  perform private.notify_other_without_owner(v_p.match_id, v_owner, 'encontro_cancelled', v_p.id);
  perform private.admin_audit('date_proposal_withdrawn_by_admin', 'date_proposals', v_p.id::text,
    jsonb_build_object('note', v_note, 'owner_status', v_status));
end;
$$;

revoke all on function public.admin_withdraw_date_proposal(uuid, text) from public, anon;
grant execute on function public.admin_withdraw_date_proposal(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Admin: cópia dos dados da própria pessoa (D40-02; atendimento do pedido por e-mail em até 15 dias)
-- ---------------------------------------------------------------------------
-- Só para conta de usuário 'suspended' ou 'banned' (quem não tem outro caminho; D40-02). Nota obrigatória (ex.:
-- número do pedido de suporte) e auditoria sem conteúdo ('user_data_exported', só a nota e as seções).
-- Minimização (PROPOSTA, documentada em docs/SECURITY/D39-LGPD-CONTA-BANIDA.md §6):
--   * entra o que a pessoa informou ou fez: conta, dados privados, consentimentos, perfil gastronômico,
--     restrições, disponibilidade, favoritos, detalhes, prompts, fotos (caminho), filtros, preferências de aviso,
--     mensagens ENVIADAS por ela, as próprias respostas do quebra-gelo, comentários de curtida que ela fez,
--     propostas e pedidos de reserva feitos por ela, surpresas que criou, a parte dela nas surpresas em que é
--     convidada e as denúncias que ela fez;
--   * não entra nenhum identificador, nome, foto ou texto de outra pessoa: nada de mensagens recebidas, respostas
--     do outro no jogo, id do outro no match, como o match acabou (só ativo/encerrado, GK67-1), alvos de curtidas/passes/bloqueios (só contagens), quem a denunciou
--     ou as denúncias contra ela (OPEN QUESTION), notas e ids de admin, motivo de recusa escrito pelo restaurante
--     sobre surpresa, dados de surpresa que o convidado não pode ver (D-20) e tokens de aparelho (só a contagem).
create function public.admin_export_user_data(p_user_id uuid, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_admin();
  v_note text := private.admin_note(p_note);
  v_p public.profiles;
  v_out jsonb;
begin
  if v_note is null then perform private.biz_error('invalid_note'); end if;
  select * into v_p from public.profiles where id = p_user_id;
  if v_p.id is null or v_p.platform_role <> 'user' then perform private.biz_error('profile_unavailable'); end if;
  if v_p.status::text not in ('suspended', 'banned') then perform private.biz_error('account_not_blocked'); end if;

  v_out := jsonb_build_object(
    'gerado_em', now(),
    'conta', jsonb_build_object(
      'id', v_p.id,
      'email', (select u.email from auth.users u where u.id = v_p.id),
      'nome', v_p.display_name, 'bio', v_p.bio, 'status', v_p.status,
      'criada_em', v_p.created_at, 'ultimo_acesso', v_p.last_active_at,
      'foto_removida_pela_moderacao_em', v_p.photo_removed_at, 'bio_oculta_pela_moderacao_em', v_p.bio_hidden_at),
    'dados_privados', (select jsonb_build_object('nascimento', pp.birth_date, 'genero', pp.gender,
        'quero_conhecer', pp.seeking, 'bairro', pp.neighborhood, 'raio_km', pp.radius_km,
        'lat_aprox', pp.lat_rounded, 'lng_aprox', pp.lng_rounded, 'localizacao_em', pp.location_updated_at)
      from public.profile_private pp where pp.profile_id = v_p.id),
    'consentimentos', coalesce((select jsonb_agg(jsonb_build_object('tipo', c.type, 'versao', c.version,
        'concedido_em', c.granted_at, 'revogado_em', c.revoked_at) order by c.id)
      from public.consents c where c.profile_id = v_p.id), '[]'::jsonb),
    'perfil_gastronomico', (select jsonb_build_object('cozinhas', f.cuisines, 'estilos', f.outing_styles,
        'faixa_preco', f.price_range, 'intencao', f.relationship_intent)
      from public.food_profiles f where f.profile_id = v_p.id),
    'restricoes_alimentares', (select to_jsonb(d.restrictions) from public.dietary_private d where d.profile_id = v_p.id),
    'visibilidade_do_perfil', (select to_jsonb(v.visible_fields) from public.profile_food_visibility v
      where v.profile_id = v_p.id),
    'disponibilidade', coalesce((select jsonb_agg(jsonb_build_object('dia', a.weekday, 'periodo', a.period)
        order by a.weekday, a.period) from public.availability a where a.profile_id = v_p.id), '[]'::jsonb),
    'restaurantes_favoritos', coalesce((select jsonb_agg(jsonb_build_object('restaurante', r.name, 'em', fr.created_at)
        order by fr.created_at) from public.favorite_restaurants fr join public.restaurants r on r.id = fr.restaurant_id
      where fr.profile_id = v_p.id), '[]'::jsonb),
    'detalhes', (select jsonb_build_object('bebida', d.drinking, 'fumo', d.smoking, 'exercicio', d.exercise,
        'altura_cm', d.height_cm, 'signo', d.sign, 'filhos', d.has_children, 'planos_filhos', d.children_plans,
        'profissao', d.profession, 'escolaridade', d.education, 'campos_ocultos', d.hidden_fields,
        'profissao_oculta_pela_moderacao_em', d.profession_hidden_at)
      from public.profile_details d where d.profile_id = v_p.id),
    'prompts', coalesce((select jsonb_agg(jsonb_build_object('pergunta', c.label, 'tipo', a.kind,
        'resposta', a.answer_text, 'posicao', a.position, 'oculta_pela_moderacao_em', a.hidden_at) order by a.position)
      from public.profile_prompt_answers a join public.catalog_profile_prompts c on c.key = a.prompt_key
      where a.profile_id = v_p.id), '[]'::jsonb),
    'fotos', coalesce((select jsonb_agg(jsonb_build_object('arquivo', ph.path, 'posicao', ph.position,
        'enviada_em', ph.created_at) order by ph.position) from public.profile_photos ph where ph.profile_id = v_p.id),
      '[]'::jsonb),
    'filtro_de_intencao', (select to_jsonb(df.intents) from public.discovery_filters df where df.profile_id = v_p.id),
    'avisos', (select to_jsonb(n) - 'profile_id' from public.notification_prefs n where n.profile_id = v_p.id),
    'aparelhos_registrados', (select count(*) from public.push_tokens t where t.profile_id = v_p.id),
    'descobrir', jsonb_build_object(
      'curtidas', (select count(*) from public.interactions i where i.actor_id = v_p.id and i.type::text = 'like'),
      'passes', (select count(*) from public.interactions i where i.actor_id = v_p.id and i.type::text = 'pass'),
      'bloqueios_feitos', (select count(*) from public.blocks b where b.blocker_id = v_p.id),
      'curtidas_hoje', (select coalesce(max(c.used), 0) from public.daily_like_counters c
        where c.profile_id = v_p.id and c.day = private.recife_day(now()))),
    'comentarios_de_curtida', coalesce((select jsonb_agg(jsonb_build_object('comentario', lc.comment,
        'em', lc.created_at, 'oculto_pela_moderacao_em', lc.hidden_at) order by lc.created_at)
      from public.like_comments lc where lc.actor_id = v_p.id), '[]'::jsonb),
    -- GK67-1: só ativo/encerrado; não distingue bloqueio de desfazer match nem quem encerrou
    'matches', coalesce((select jsonb_agg(jsonb_build_object('match', m.id,
        'status', case when m.status = 'active' then 'ativo' else 'encerrado' end,
        'criado_em', m.created_at, 'encerrado_em', m.ended_at) order by m.created_at)
      from public.matches m where v_p.id in (m.user_a, m.user_b)), '[]'::jsonb),
    'mensagens_enviadas', coalesce((select jsonb_agg(jsonb_build_object('match', x.match_id, 'texto', x.body,
        'em', x.created_at) order by x.id) from public.messages x where x.sender_id = v_p.id), '[]'::jsonb),
    'respostas_quebra_gelo', coalesce((select jsonb_agg(jsonb_build_object('match', g.match_id, 'pergunta', q.label,
        'resposta', case when m.user_a = v_p.id then g.answer_a else g.answer_b end,
        'respondida_em', case when m.user_a = v_p.id then g.answered_a_at else g.answered_b_at end) order by g.created_at)
      from public.icebreaker_games g join public.matches m on m.id = g.match_id
      left join public.catalog_icebreaker_questions q on q.key = g.question_key
      where v_p.id in (m.user_a, m.user_b)
        and (case when m.user_a = v_p.id then g.answer_a else g.answer_b end) is not null), '[]'::jsonb),
    'convites_de_encontro', coalesce((select jsonb_agg(jsonb_build_object('match', dp.match_id, 'restaurante', r.name,
        'horario', dp.starts_at, 'status', dp.status, 'criado_em', dp.created_at) order by dp.created_at)
      from public.date_proposals dp join public.restaurants r on r.id = dp.restaurant_id
      where dp.proposer_id = v_p.id), '[]'::jsonb),
    'pedidos_de_reserva', coalesce((select jsonb_agg(jsonb_build_object('restaurante', r.name, 'horario', rr.starts_at,
        'pessoas', rr.party_size, 'primeiro_nome_informado', rr.contact_first_name, 'status', rr.status,
        'criado_em', rr.created_at) order by rr.created_at)
      from public.reservation_requests rr join public.restaurants r on r.id = rr.restaurant_id
      where rr.proposer_id = v_p.id), '[]'::jsonb),
    'surpresas_criadas', coalesce((select jsonb_agg(jsonb_build_object('restaurante', r.name, 'horario', s.starts_at,
        'tipo', s.surprise_type, 'observacao', s.creator_note, 'status', s.status, 'criada_em', s.created_at)
        order by s.created_at)
      from public.surprises s join public.restaurants r on r.id = s.restaurant_id where s.creator_id = v_p.id),
      '[]'::jsonb),
    -- D-20: como convidada, só o que ela mesma informou (limites, observação, aceite, revogação)
    'surpresas_como_convidada', coalesce((select jsonb_agg(jsonb_build_object('limites', s.invitee_limits,
        'observacao', s.invitee_note, 'aceita_em', s.invitee_accepted_at, 'revogada_em', s.invitee_revoked_at)
        order by s.created_at)
      from public.surprises s where s.invitee_id = v_p.id
        -- D-20 (d), QA67-4: só a tentativa mais nova da reserva, como em get_my_surprises (recusa e nova
        -- tentativa não aparecem para a convidada)
        and not exists (select 1 from public.surprises n where n.reservation_id = s.reservation_id
                        and n.attempt > s.attempt)), '[]'::jsonb),
    'denuncias_feitas', coalesce((select jsonb_agg(jsonb_build_object('categoria', rp.category, 'contexto', rp.context,
        'descricao', rp.description, 'status', rp.status, 'em', rp.created_at) order by rp.created_at)
      from public.reports rp where rp.reporter_id = v_p.id), '[]'::jsonb)
  );

  perform private.admin_audit('user_data_exported', 'profiles', v_p.id::text,
    jsonb_build_object('note', v_note, 'status', v_p.status));
  return v_out;
end;
$$;

revoke all on function public.admin_export_user_data(uuid, text) from public, anon;
grant execute on function public.admin_export_user_data(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. QA do PR #67: o que ainda aceitava 'suspended' e 'banned' fora da lista do QA65-1
-- ---------------------------------------------------------------------------
-- QA67-1 (P1) e QA67-2 (P1) são PROPOSTA que decorre da D39-01 ("Bloquear tudo"), pelo critério do QA65-1; a
-- pergunta da D39-01 não citou ações que afetam outras pessoas nem leituras de terceiros.
-- QA67-1: encerrar o match cancela reservas e convites (matches_cancel_plans_on_close); conta não ativa não
-- encerra pelo unmatch. Bloquear continua encerrando o match e cancelando os planos para a suspensa (block_user,
-- D39-02); a interação D39-01 × D39-02 é OPEN QUESTION ao dono (OQ-M13C1-05), sem mudança de código.
-- QA67-2: quem não está ativo não lê matches, card nem fotos de outra pessoa. report_user, block_user e
-- report_surprise não dependem dessas leituras (usam visible_candidate, interactions e matches direto).
-- QA67-3 (P2, PROPOSTA da D-39/D41-02): o próprio card (get_profile_card(self)) e as leituras diretas de tabela
-- abaixo seguem can_edit_own (pending_onboarding/active): o onboarding continua lendo, a suspensa/banida pede a
-- cópia ao suporte (D40-02). Ficam como estão, por necessidade: profiles (o app lê o próprio status para ir à
-- tela blocked), consents (a revogação é um UPDATE e precisa da leitura), e as demais leituras próprias
-- registradas no BACKLOG (QA67-3, resíduo).

create or replace function public.unmatch(p_match uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  perform private.require_active_user();
  update public.matches set status = 'unmatched', ended_at = now()
    where id = p_match and v_uid in (user_a, user_b) and status = 'active';
  if not found then raise exception 'match not found' using errcode = 'P0002'; end if;
end;
$$;

create or replace function public.get_my_matches()
returns table (match_id uuid, other_id uuid, display_name text, photo_path text, created_at timestamptz,
  last_message_at timestamptz, last_message_body text, last_message_mine boolean, unread_count int, has_unread boolean,
  game_pending_for_me boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select m.*, o.id as o_id, o.display_name as o_name,
      coalesce((select r.last_read_message_id from public.match_reads r
                where r.match_id = m.id and r.profile_id = (select auth.uid())), 0) as mark
    from public.matches m
    join public.profiles o on o.id = case when m.user_a = (select auth.uid()) then m.user_b else m.user_a end
    where (select auth.uid()) in (m.user_a, m.user_b)
      and m.status = 'active'
      and o.status = 'active'
      and (select private.is_active_user())
  ), counted as (
    select x.*,
      (select count(*)::int from (
         select 1 from public.messages msg
         where msg.match_id = x.id and msg.id > x.mark and msg.sender_id = x.o_id
         limit 99) u) as unread
    from mine x
  )
  select c.id,
    c.o_id,
    c.o_name,
    (select ph.path from public.profile_photos ph where ph.profile_id = c.o_id order by ph.position limit 1),
    c.created_at,
    lm.created_at,
    lm.body,
    lm.sender_id is not distinct from (select auth.uid()) and lm.id is not null,
    c.unread,
    c.unread > 0,
    exists (
      select 1 from public.icebreaker_games g
      where g.match_id = c.id and g.hidden_at is null
        and private.game_status(g) = 'aberta'
        and (case when (select auth.uid()) = c.user_a then g.answer_a else g.answer_b end) is null)
  from counted c
  left join lateral (
    select msg.id, msg.body, msg.sender_id, msg.created_at from public.messages msg
    where msg.match_id = c.id order by msg.id desc limit 1) lm on true
  order by c.created_at desc;
$$;

create or replace function public.get_profile_card(p_profile uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  -- M13-C1 (QA67-2, QA67-3): o card de outra pessoa exige conta ativa; o próprio, conta liberada para edição
  -- (pending_onboarding/active, como a pré-visualização do onboarding). Mesmo erro neutro.
  if p_profile is null or not (select private.is_regular_user()) or not (select private.can_view_profile(p_profile))
     or (p_profile = v_uid and not (select private.can_edit_own(v_uid)))
     or (p_profile <> v_uid and not (select private.is_active_user()))
     -- defesa em profundidade: bloquear já encerra o match (block_user), mas o card nunca sai com bloqueio
     or (p_profile <> v_uid and (select private.is_blocked_between(v_uid, p_profile))) then
    perform private.biz_error('profile_unavailable');
  end if;
  return private.profile_public_card(p_profile)
    || jsonb_build_object('profile_id', p_profile,
         'display_name', (select display_name from public.profiles where id = p_profile),
         -- mesmo filtro do feed: em análise ou oculta = null (indistinguível de "sem descrição")
         'bio', (select case when p.bio_hidden_at is null then p.bio end from public.profiles p where p.id = p_profile),
         'food', private.profile_food_block(p_profile, v_uid));
end;
$$;

create or replace function private.can_view_profile(owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- o visualizador é sempre quem está logado (GK-5); fora o dono, só usuário comum ATIVO vê fotos de outros (M13-C1)
  with v as (select (select auth.uid()) as viewer)
  select coalesce((select viewer from v) = owner, false)
    or ((select private.is_active_user()) and (
      coalesce((select private.visible_candidate((select viewer from v), owner)), false)
      or exists (
        select 1 from public.matches m
        join public.profiles o on o.id = owner and o.status = 'active'
        where m.status = 'active'
          and m.user_a = least((select viewer from v), owner) and m.user_b = greatest((select viewer from v), owner)
      )
    ));
$$;

drop policy food_profiles_select_own on public.food_profiles;
create policy food_profiles_select_own on public.food_profiles
  for select to authenticated
  using (profile_id = (select auth.uid()) and (select private.can_edit_own((select auth.uid()))));

drop policy profile_details_select_own on public.profile_details;
create policy profile_details_select_own on public.profile_details
  for select to authenticated
  using (profile_id = (select auth.uid()) and (select private.can_edit_own((select auth.uid()))));

drop policy profile_prompt_answers_select_own on public.profile_prompt_answers;
create policy profile_prompt_answers_select_own on public.profile_prompt_answers
  for select to authenticated
  using (profile_id = (select auth.uid()) and (select private.can_edit_own((select auth.uid()))));

drop policy discovery_filters_select_own on public.discovery_filters;
create policy discovery_filters_select_own on public.discovery_filters
  for select to authenticated
  using (profile_id = (select auth.uid()) and (select private.can_edit_own((select auth.uid()))));

drop policy daily_like_counters_select_own on public.daily_like_counters;
create policy daily_like_counters_select_own on public.daily_like_counters
  for select to authenticated
  using (profile_id = (select auth.uid()) and (select private.can_edit_own((select auth.uid()))));

-- interações: só as que a pessoa fez (não revela quem curtiu você) e só com a conta liberada
drop policy interactions_select_own on public.interactions;
create policy interactions_select_own on public.interactions
  for select to authenticated
  using (actor_id = (select auth.uid()) and (select private.can_edit_own((select auth.uid()))));

-- GK67-4 (QA67-5): set_birth_date só para pending_onboarding/active. Antes, a suspensa ou banida com data nula
-- virava 'underage' (saía de banned, voltava a revogar termos/privacidade e escapava das RPCs de admin).
create or replace function public.set_birth_date(p_birth_date date)
returns public.profile_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_status public.profile_status;
  v_existing date;
  v_age int;
  v_today date;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select p.status, pp.birth_date into v_status, v_existing
  from public.profiles p
  join public.profile_private pp on pp.profile_id = p.id
  where p.id = v_uid
  for update of p, pp;

  if not found then
    raise exception 'profile not found' using errcode = 'P0002';
  end if;
  if v_status = 'underage' then
    raise exception 'account blocked: underage' using errcode = '42501';
  end if;
  -- M13-C1 (GK67-4, QA67-5): lista positiva; a conta suspensa ou banida não informa a data nem vira 'underage'
  if v_status::text not in ('pending_onboarding', 'active') then
    raise exception 'profile not allowed' using errcode = '42501';
  end if;
  if v_existing is not null then
    raise exception 'birth date already set' using errcode = '42501';
  end if;
  -- Data local do piloto (Recife), não UTC do servidor (G-05).
  v_today := (now() at time zone 'America/Recife')::date;

  if p_birth_date is null or p_birth_date > v_today or p_birth_date <= date '1900-01-01' then
    raise exception 'invalid birth date' using errcode = '22023';
  end if;

  v_age := extract(year from age(v_today, p_birth_date))::int;

  update public.profile_private set birth_date = p_birth_date where profile_id = v_uid;

  if v_age < 18 then
    update public.profiles set status = 'underage' where id = v_uid;
    insert into public.audit_log (actor_id, action, entity, entity_id)
      values (v_uid, 'underage_attempt', 'profiles', v_uid::text);
    return 'underage';
  end if;

  return v_status;
end;
$$;
