-- Marco 8 — D-20 (decisões do usuário, 2026-12-22 16:55, CONFIRMADO) + P3 de backend dos PRs #34/#35/#36.
-- Sem tabela nova, sem grant novo, sem serviço externo. Dados sintéticos só nos testes
-- (supabase/tests/database/13_m8_d20_surprise_adjustments.test.sql).
--
-- D-20 (a): `pedido_de_namoro` × `nada_em_publico` é conflito (mesmo tratamento dos outros: ajuste_necessario).
-- D-20 (b): "Compatível comigo" sem inferência entre etiquetas — só documentação (o app já casa a etiqueta exata).
-- D-20 (c): na surpresa `comida_especifica` o criador PODE escolher um item disponível do cardápio do restaurante da
--           reserva (validação já existia em create/update_surprise). O convidado nunca vê o item (projeção
--           inalterada). O restaurante vê o nome e, se o item depois ficar indisponível ou oculto, a marca
--           `menu_item_unavailable`.
-- D-20 (d): o restaurante não pede ajuste (M8C-15 fechada). Quando a surpresa termina por RECUSA DO RESTAURANTE
--           (não recusa/revogação do convidado, não cancelamento do criador, do restaurante ou do admin), o mesmo
--           criador pode criar UMA nova surpresa na mesma reserva (tentativa 2; no máximo 2 por reserva).
--           D-20 (e) (usuário, QA PR #37 P2-1): a tentativa 2 HERDA o aceite, os limites e a observação do convidado
--           e vai direto ao restaurante; tipo em conflito com os limites herdados é recusado na criação. Para o
--           convidado nada muda: a linha dele mantém id, criação e prazo da tentativa 1; revogar/denunciar com esse
--           id age na tentativa atual.
-- QA PR #37 P3-2: `menu_item_chosen` guarda que houve item; se o item for excluído, o restaurante vê a marca.
-- P3: corrida de criação simultânea devolvia 23505 cru (GK PR #34 nit) → `surprise_exists`; o painel recebe o
--     prazo calculado (`decide_until`, QA PR #36 P3-2) e a tentativa (`attempt`, QA PR #36 P3-1).

-- ---------------------------------------------------------------------------
-- 1. Tentativa por reserva (D-20 d)
-- ---------------------------------------------------------------------------
alter table public.surprises
  add column attempt smallint not null default 1 constraint surprises_attempt_range check (attempt between 1 and 2);

-- houve item escolhido (o FK vira null se o item for excluído; QA PR #37 P3-2)
alter table public.surprises add column menu_item_chosen boolean not null default false;
alter table public.surprises disable trigger surprises_validate_change;
update public.surprises set menu_item_chosen = true where menu_item_id is not null;
alter table public.surprises enable trigger surprises_validate_change;

-- uma linha por (reserva, tentativa); o índice único também serve às buscas por reserva (coluna líder)
alter table public.surprises drop constraint surprises_reservation_id_key;
alter table public.surprises add constraint surprises_reservation_attempt_key unique (reservation_id, attempt);

-- Defesa em profundidade: a tentativa 2 só nasce depois de a 1 terminar por recusa do restaurante, do mesmo criador,
-- sem revogação do convidado. A RPC já confere; isto cobre escrita direta (service_role/SQL).
create function private.validate_surprise_attempt()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.attempt = 2 and not exists (
    select 1 from public.surprises p
    where p.reservation_id = new.reservation_id and p.attempt = 1 and p.status = 'recusada_restaurante'
      and p.invitee_revoked_at is null and p.creator_id = new.creator_id
  ) then
    raise exception 'surprise retry not allowed' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function private.validate_surprise_attempt() from public, anon, authenticated;

create trigger surprises_validate_attempt
  before insert on public.surprises
  for each row execute function private.validate_surprise_attempt();

-- `attempt` imutável (mesma lista do M8-C + attempt)
create or replace function private.validate_surprise_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.reservation_id is distinct from old.reservation_id or new.restaurant_id is distinct from old.restaurant_id
     or new.starts_at is distinct from old.starts_at or new.invitee_is_holder is distinct from old.invitee_is_holder
     or (new.creator_id is distinct from old.creator_id and new.creator_id is not null)
     or (new.invitee_id is distinct from old.invitee_id and new.invitee_id is not null)
     or new.invitee_deadline is distinct from old.invitee_deadline
     or new.attempt is distinct from old.attempt
     or new.created_at is distinct from old.created_at then
    raise exception 'immutable surprise field' using errcode = '23514';
  end if;
  if new.status is distinct from old.status and not (
    (old.status = 'aguardando_convidado' and new.status in
       ('recusada_convidado', 'ajuste_necessario', 'aguardando_restaurante', 'expirada', 'cancelada'))
    or (old.status = 'ajuste_necessario' and new.status in ('aguardando_restaurante', 'expirada', 'cancelada', 'revogada'))
    or (old.status = 'aguardando_restaurante' and new.status in
       ('confirmada', 'recusada_restaurante', 'expirada', 'cancelada', 'revogada'))
    or (old.status = 'confirmada' and new.status in ('realizada', 'cancelada', 'revogada'))
  ) then
    raise exception 'invalid surprise transition % -> %', old.status, new.status using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

-- (SECURITY INVOKER: só é chamada por funções definer — nit GK PR #37.)
-- A tentativa anterior pode receber outra tentativa? (mesmo criador, recusa do restaurante, sem revogação,
-- ainda não há tentativa 2). Os demais requisitos (reserva confirmada, match, prazo de 12 h, bloqueio do recurso,
-- limite de 30 dias) são conferidos em create_surprise.
create function private.surprise_can_retry(s public.surprises)
returns boolean
language sql
stable
set search_path = ''
as $$
  select s.attempt = 1 and s.status = 'recusada_restaurante' and s.invitee_revoked_at is null
    and not exists (select 1 from public.surprises n where n.reservation_id = s.reservation_id and n.attempt > s.attempt);
$$;

revoke all on function private.surprise_can_retry(public.surprises) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Conflito tipo × limite (D-20 a)
-- ---------------------------------------------------------------------------
create or replace function private.surprise_conflicts(p_type public.surprise_type, p_limits public.surprise_limit[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_type = 'musica' and 'sem_musica_ao_vivo' = any (p_limits))
      or (p_type = 'decoracao' and 'sem_decoracao_chamativa' = any (p_limits))
      or (p_type = 'pedido_de_namoro' and 'nada_em_publico' = any (p_limits));
$$;

-- ---------------------------------------------------------------------------
-- 3. create_surprise com a tentativa 2 (D-20 d) e corrida → surprise_exists
-- ---------------------------------------------------------------------------
create or replace function public.create_surprise(p_reservation_id uuid, p_type text, p_note text default null,
  p_menu_item_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_type public.surprise_type := private.parse_surprise_type(p_type);
  v_note text := private.surprise_clean_note(p_note, 200);
  v_r public.reservation_requests;
  v_prev public.surprises;
  v_attempt smallint := 1;
  v_invitee uuid;
  v_deadline timestamptz;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_menu_item_id is not null and v_type <> 'comida_especifica' then perform private.biz_error('invalid_item'); end if;

  select * into v_r from public.reservation_requests where id = p_reservation_id;
  -- mesmo erro para reserva inexistente, de outro casal ou de match inativo/bloqueado (não revela nada)
  if v_r.id is null or v_r.match_id is null or not (select private.can_plan_in_match(v_r.match_id)) then
    perform private.biz_error('reservation_unavailable');
  end if;
  -- mesma ordem de travas do M4 (match, depois pedido): serializa com desfazer match, bloqueio e cancelamento
  perform 1 from public.matches where id = v_r.match_id for update;
  select * into v_r from public.reservation_requests where id = p_reservation_id for update;
  if not (select private.can_plan_in_match(v_r.match_id)) or v_r.status <> 'confirmed'
     or not exists (select 1 from public.restaurants r where r.id = v_r.restaurant_id and r.status = 'active') then
    perform private.biz_error('reservation_unavailable');
  end if;
  if now() > v_r.starts_at - make_interval(hours => private.surprise_rule('create_min_hours')) then
    perform private.biz_error('too_late');
  end if;
  if exists (select 1 from public.surprise_feature_blocks b where b.user_id = v_uid) then
    perform private.biz_error('surprise_blocked');
  end if;
  -- D-20 (d): só uma nova tentativa, do mesmo criador, depois de recusa do restaurante; o resto continua proibido
  select * into v_prev from public.surprises s where s.reservation_id = v_r.id order by s.attempt desc limit 1 for update;
  if v_prev.id is not null then
    if v_prev.creator_id is distinct from v_uid or not private.surprise_can_retry(v_prev) then
      perform private.biz_error('surprise_exists');
    end if;
    v_attempt := v_prev.attempt + 1;
    -- D-20 (e): a nova ideia respeita os limites que o convidado já deu (o erro só chega ao criador)
    if private.surprise_conflicts(v_type, v_prev.invitee_limits) then perform private.biz_error('conflicts_with_limits'); end if;
  end if;
  if (select count(*) from public.surprises s where s.creator_id = v_uid and s.created_at > now() - interval '30 days')
     >= private.surprise_rule('per_user_30_days') then
    perform private.biz_error('rate_limited');
  end if;
  if p_menu_item_id is not null and not (select private.surprise_item_ok(p_menu_item_id, v_r.restaurant_id)) then
    perform private.biz_error('invalid_item');
  end if;

  select case when m.user_a = v_uid then m.user_b else m.user_a end into v_invitee
    from public.matches m where m.id = v_r.match_id;
  v_deadline := least(now() + make_interval(hours => private.surprise_rule('invitee_max_hours')),
                      v_r.starts_at - make_interval(hours => private.surprise_rule('invitee_min_hours_before')));

  begin
    if v_attempt = 1 then
      insert into public.surprises (reservation_id, attempt, restaurant_id, starts_at, creator_id, invitee_id,
          invitee_is_holder, surprise_type, menu_item_id, menu_item_chosen, creator_note, invitee_deadline)
        values (v_r.id, 1, v_r.restaurant_id, v_r.starts_at, v_uid, v_invitee, v_invitee = v_r.proposer_id,
          v_type, p_menu_item_id, p_menu_item_id is not null, v_note, v_deadline)
        returning id into v_id;
    else
      -- D-20 (e): continuação — mesmo prazo, mesmo aceite, mesmos limites/observação (e ocultação) do convidado
      insert into public.surprises (reservation_id, attempt, restaurant_id, starts_at, creator_id, invitee_id,
          invitee_is_holder, surprise_type, menu_item_id, menu_item_chosen, creator_note, invitee_deadline,
          invitee_limits, invitee_note, invitee_note_hidden, invitee_accepted_at, sent_to_restaurant_at, status)
        values (v_r.id, v_attempt, v_r.restaurant_id, v_r.starts_at, v_uid, v_prev.invitee_id, v_prev.invitee_is_holder,
          v_type, p_menu_item_id, p_menu_item_id is not null, v_note, v_prev.invitee_deadline,
          v_prev.invitee_limits, v_prev.invitee_note, v_prev.invitee_note_hidden, v_prev.invitee_accepted_at, now(),
          'aguardando_restaurante')
        returning id into v_id;
    end if;
  exception when unique_violation then
    -- os dois participantes criando ao mesmo tempo (GK PR #34 nit): mesmo erro de negócio
    perform private.biz_error('surprise_exists');
  end;
  insert into public.surprise_status_history (surprise_id, from_status, to_status, actor_kind, actor_id, reason)
    values (v_id, null, case when v_attempt = 1 then 'aguardando_convidado' else 'aguardando_restaurante' end::public.surprise_status,
      'criador', v_uid, case when v_attempt > 1 then 'nova_tentativa' end);
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (v_uid, 'surprise_created', 'surprises', v_id::text,
      jsonb_build_object('restaurant_id', v_r.restaurant_id, 'type', v_type, 'with_note', v_note is not null,
        'with_item', p_menu_item_id is not null, 'attempt', v_attempt));
  perform private.log_event(v_uid, 'surpresa_criada', '{}'::jsonb);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. get_my_surprises: o convidado não vê tentativa substituída; o criador recebe `can_create_again`
-- ---------------------------------------------------------------------------
drop function public.get_my_surprises(uuid);
create function public.get_my_surprises(p_reservation_id uuid default null)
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
      and (select private.is_regular_user())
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

revoke all on function public.get_my_surprises(uuid) from public, anon;
grant execute on function public.get_my_surprises(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. restaurant_list_surprises: + attempt, decide_until, menu_item_unavailable (colunas novas no fim)
-- ---------------------------------------------------------------------------
drop function public.restaurant_list_surprises(uuid);
create function public.restaurant_list_surprises(p_restaurant_id uuid)
returns table (
  surprise_id uuid,
  request_id uuid,
  recipient text,
  recipient_label text,
  status text,
  surprise_type text,
  menu_item_id uuid,
  menu_item_name text,
  creator_note text,
  invitee_limits text[],
  invitee_note text,
  starts_at timestamptz,
  decline_reason text,
  decline_text text,
  decided_at timestamptz,
  can_decide boolean,
  updated_at timestamptz,
  attempt smallint,
  decide_until timestamptz,
  menu_item_unavailable boolean
)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_decide boolean;
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_restaurant_id is null or not (select private.can_operate_restaurant(p_restaurant_id)) then
    perform private.biz_error('not_allowed');
  end if;
  v_decide := (select private.can_decide_surprise(p_restaurant_id));
  -- GK PR #34 P3-1: membro do restaurante lê o que precisa para executar; o admin lê para moderar, auditado.
  -- Admin com vínculo antigo no restaurante continua admin (restaurant_actor_role): não decide e é auditado.
  if (select private.is_admin()) then
    perform private.admin_audit('surprises_listed', 'restaurants', p_restaurant_id::text, '{}'::jsonb);
  end if;
  return query
  with v as (
    select s.*, private.surprise_effective_status(s.status, s.invitee_deadline, s.starts_at) as eff
    from public.surprises s
    where s.restaurant_id = p_restaurant_id and s.sent_to_restaurant_at is not null
  ), w as (
    select v.*, v.eff in ('aguardando_restaurante', 'confirmada', 'realizada') as shown from v
  )
  select w.id, w.reservation_id,
    case when w.invitee_is_holder then 'titular' else 'acompanhante' end,
    case when w.invitee_is_holder then 'Surpresa para o titular da reserva' else 'Surpresa para o acompanhante' end,
    w.eff::text,
    case when w.shown then w.surprise_type::text end,
    case when w.shown then w.menu_item_id end,
    case when w.shown then (select i.name from public.menu_items i where i.id = w.menu_item_id) end,
    case when w.shown and not w.creator_note_hidden then w.creator_note end,
    case when w.shown then w.invitee_limits::text[] end,
    case when w.shown and not w.invitee_note_hidden then w.invitee_note end,
    w.starts_at,
    w.decline_reason::text,
    case when not w.decline_text_hidden then w.decline_text end,
    w.decided_at,
    (v_decide and w.eff = 'aguardando_restaurante'),
    w.updated_at,
    w.attempt,
    w.starts_at - make_interval(hours => private.surprise_rule('restaurant_min_hours_before')),
    -- D-20 (c): o item escolhido ficou esgotado ou foi ocultado pela moderação depois da escolha
    -- excluído também conta (QA PR #37 P3-2); depois da retenção (notes_purged_at) não há marca
    case when w.shown and w.menu_item_chosen and w.notes_purged_at is null
      then w.menu_item_id is null or not private.surprise_item_ok(w.menu_item_id, w.restaurant_id) end
  from w
  order by (w.eff = 'aguardando_restaurante') desc, w.starts_at desc, w.attempt desc
  limit 200;
end;
$$;

revoke all on function public.restaurant_list_surprises(uuid) from public, anon;
grant execute on function public.restaurant_list_surprises(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. admin_get_surprise: + attempt e menu_item_unavailable (mesma assinatura)
-- ---------------------------------------------------------------------------
create or replace function public.admin_get_surprise(p_surprise_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.surprises;
  v_result jsonb;
begin
  perform private.require_admin();
  select * into v_s from public.surprises where id = p_surprise_id;
  if v_s.id is null then perform private.biz_error('surprise_unavailable'); end if;
  v_result := jsonb_build_object(
    'surprise_id', v_s.id, 'reservation_id', v_s.reservation_id, 'restaurant_id', v_s.restaurant_id,
    'attempt', v_s.attempt,
    'creator_id', v_s.creator_id, 'invitee_id', v_s.invitee_id,
    'status', private.surprise_effective_status(v_s.status, v_s.invitee_deadline, v_s.starts_at),
    'type', v_s.surprise_type, 'menu_item_id', v_s.menu_item_id,
    'menu_item_unavailable', case when v_s.menu_item_chosen and v_s.notes_purged_at is null
      then v_s.menu_item_id is null or not private.surprise_item_ok(v_s.menu_item_id, v_s.restaurant_id) end,
    'creator_note', v_s.creator_note, 'creator_note_hidden', v_s.creator_note_hidden,
    'invitee_limits', to_jsonb(v_s.invitee_limits),
    'invitee_note', v_s.invitee_note, 'invitee_note_hidden', v_s.invitee_note_hidden,
    'decline_reason', v_s.decline_reason, 'decline_text', v_s.decline_text,
    'decline_text_hidden', v_s.decline_text_hidden, 'starts_at', v_s.starts_at,
    'history', coalesce((select jsonb_agg(jsonb_build_object('from', h.from_status, 'to', h.to_status,
        'actor', h.actor_kind, 'reason', h.reason, 'at', h.at) order by h.at, h.id)
      from public.surprise_status_history h where h.surprise_id = v_s.id), '[]'::jsonb));
  perform private.admin_audit('surprise_viewed', 'surprises', v_s.id::text, '{}'::jsonb);
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. D-20 (e): ações do convidado vão para a tentativa atual; update_surprise grava menu_item_chosen
-- ---------------------------------------------------------------------------
-- Para o convidado da reserva: id da tentativa mais nova da mesma reserva (null se quem chama não é o convidado)
create function private.surprise_invitee_current(p_surprise uuid, p_uid uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select n.id from public.surprises s
  join public.surprises n on n.reservation_id = s.reservation_id and n.invitee_id = p_uid
  where s.id = p_surprise and s.invitee_id = p_uid
  order by n.attempt desc
  limit 1;
$$;

revoke all on function private.surprise_invitee_current(uuid, uuid) from public, anon, authenticated;

create or replace function public.update_surprise(p_surprise_id uuid, p_type text, p_note text default null,
  p_menu_item_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_type public.surprise_type := private.parse_surprise_type(p_type);
  v_note text := private.surprise_clean_note(p_note, 200);
  v_s public.surprises;
  v_match uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_menu_item_id is not null and v_type <> 'comida_especifica' then perform private.biz_error('invalid_item'); end if;
  select * into v_s from public.surprises where id = p_surprise_id and creator_id = v_uid;
  if v_s.id is null then perform private.biz_error('surprise_unavailable'); end if;
  select match_id into v_match from public.reservation_requests where id = v_s.reservation_id;
  if v_match is null or not (select private.can_plan_in_match(v_match)) then
    perform private.biz_error('surprise_unavailable');
  end if;
  select * into v_s from public.surprises where id = p_surprise_id for update;
  if private.surprise_effective_status(v_s.status, v_s.invitee_deadline, v_s.starts_at) <> 'ajuste_necessario'
     or now() >= v_s.starts_at - make_interval(hours => private.surprise_rule('restaurant_min_hours_before')) then
    perform private.biz_error('surprise_unavailable');
  end if;
  if private.surprise_conflicts(v_type, v_s.invitee_limits) then perform private.biz_error('conflicts_with_limits'); end if;
  if p_menu_item_id is not null and not (select private.surprise_item_ok(p_menu_item_id, v_s.restaurant_id)) then
    perform private.biz_error('invalid_item');
  end if;
  if exists (select 1 from public.surprise_feature_blocks b where b.user_id = v_uid) then
    perform private.biz_error('surprise_blocked');
  end if;

  update public.surprises
    set surprise_type = v_type, creator_note = v_note, creator_note_hidden = false, menu_item_id = p_menu_item_id,
        menu_item_chosen = p_menu_item_id is not null,
        sent_to_restaurant_at = now()
    where id = v_s.id;
  perform private.set_surprise_status(v_s.id, 'aguardando_restaurante', 'criador', v_uid, 'ajustada');
end;
$$;

revoke all on function public.update_surprise(uuid, text, text, uuid) from public, anon;
grant execute on function public.update_surprise(uuid, text, text, uuid) to authenticated;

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
  if not (select private.is_regular_user()) then perform private.biz_error('surprise_unavailable'); end if;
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

revoke all on function public.revoke_surprise(uuid) from public, anon;
grant execute on function public.revoke_surprise(uuid) to authenticated;

create or replace function public.report_surprise(p_surprise_id uuid, p_category public.report_category,
  p_description text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_s public.surprises;
  v_target uuid;
  v_match uuid;
  v_report uuid;
  v_snapshot jsonb;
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
  if not exists (select 1 from public.profiles where id = v_uid and status in ('active', 'suspended') and platform_role = 'user') then
    raise exception 'profile not allowed' using errcode = '42501';
  end if;
  if p_category is null then raise exception 'invalid input' using errcode = '22023'; end if;
  if p_description is not null and char_length(p_description) > 2000 then
    raise exception 'description too long' using errcode = '22023';
  end if;
  select * into v_s from public.surprises where id = p_surprise_id and v_uid in (creator_id, invitee_id);
  if v_s.id is null then perform private.biz_error('surprise_unavailable'); end if;
  v_target := case when v_s.creator_id = v_uid then v_s.invitee_id else v_s.creator_id end;
  if v_target is null then perform private.biz_error('surprise_unavailable'); end if;
  if (select count(*) from public.reports where reporter_id = v_uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'rate limit' using errcode = '53400';
  end if;

  select id into v_match from public.matches where user_a = least(v_uid, v_target) and user_b = greatest(v_uid, v_target);
  insert into public.reports (reporter_id, reported_id, match_id, context, category, description)
    values (v_uid, v_target, v_match, 'surpresa'::public.report_context, p_category, nullif(btrim(p_description), ''))
    returning id into v_report;

  if v_match is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', m.id,
             'de', case when m.sender_id = v_uid then 'denunciante' when m.sender_id = v_target then 'denunciado' else 'removido' end,
             'texto', m.body,
             'em', m.created_at) order by m.id), '[]'::jsonb)
      into v_snapshot
      from public.messages m where m.match_id = v_match;
    insert into public.report_evidence (report_id, snapshot) values (v_report, v_snapshot);
  end if;

  insert into public.surprise_report_snapshots (report_id, surprise_id, snapshot)
  values (v_report, v_s.id, jsonb_build_object(
    'reporter_role', case when v_s.creator_id = v_uid then 'criador' else 'convidado' end,
    'status', v_s.status,
    'type', v_s.surprise_type,
    'creator_note', v_s.creator_note,
    'invitee_limits', to_jsonb(v_s.invitee_limits),
    'invitee_note', v_s.invitee_note,
    'menu_item_name', (select i.name from public.menu_items i where i.id = v_s.menu_item_id),
    'decline_reason', v_s.decline_reason,
    'decline_text', v_s.decline_text,
    'starts_at', v_s.starts_at,
    'history', coalesce((select jsonb_agg(jsonb_build_object('from', h.from_status, 'to', h.to_status,
        'actor', h.actor_kind, 'reason', h.reason, 'at', h.at) order by h.at, h.id)
      from public.surprise_status_history h where h.surprise_id = v_s.id), '[]'::jsonb)));

  insert into public.interactions (actor_id, target_id, type) values (v_uid, v_target, 'pass')
  on conflict (actor_id, target_id) do nothing;

  -- sem actor_id: o audit_log é legível pelo admin e não pode revelar quem denunciou (GK PR #17)
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
  values (null, 'report_created', 'reports', v_report::text,
    jsonb_build_object('category', p_category, 'context', 'surpresa', 'actor', 'usuario'));
  return v_report;
end;
$$;

revoke all on function public.report_surprise(uuid, public.report_category, text) from public, anon;
grant execute on function public.report_surprise(uuid, public.report_category, text) to authenticated;

create or replace function public.respond_surprise(p_surprise_id uuid, p_accept boolean, p_limits text[] default null,
  p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_s public.surprises;
  v_limits public.surprise_limit[];
  v_note text;
  v_match uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_accept is null then raise exception 'invalid input' using errcode = '22023'; end if;
  if p_accept then
    v_limits := private.parse_surprise_limits(p_limits);
    v_note := private.surprise_clean_note(p_note, 140);
  end if;

  select * into v_s from public.surprises where id = p_surprise_id and invitee_id = v_uid;
  if v_s.id is null then perform private.biz_error('surprise_unavailable'); end if;
  select match_id into v_match from public.reservation_requests where id = v_s.reservation_id;
  if v_match is null or not (select private.can_plan_in_match(v_match)) then
    perform private.biz_error('surprise_unavailable');
  end if;
  -- mesma ordem de travas das outras ações (pedido da reserva → surpresa), GK PR #37 P2-1
  perform 1 from public.reservation_requests where id = v_s.reservation_id for update;
  select * into v_s from public.surprises where id = p_surprise_id for update;
  if private.surprise_effective_status(v_s.status, v_s.invitee_deadline, v_s.starts_at) <> 'aguardando_convidado' then
    perform private.biz_error('surprise_unavailable');
  end if;

  if not p_accept then
    perform private.set_surprise_status(v_s.id, 'recusada_convidado', 'convidado', v_uid);
    return;
  end if;

  update public.surprises
    set invitee_limits = v_limits, invitee_note = v_note, invitee_accepted_at = now(),
        sent_to_restaurant_at = case when private.surprise_conflicts(v_s.surprise_type, v_limits) then null else now() end
    where id = v_s.id;
  perform private.set_surprise_status(v_s.id,
    case when private.surprise_conflicts(v_s.surprise_type, v_limits) then 'ajuste_necessario'
         else 'aguardando_restaurante' end::public.surprise_status,
    'convidado', v_uid);
end;
$$;

revoke all on function public.respond_surprise(uuid, boolean, text[], text) from public, anon;
grant execute on function public.respond_surprise(uuid, boolean, text[], text) to authenticated;
