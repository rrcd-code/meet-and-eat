-- Meet & Eat — Marco 4: encontro a partir do match, pedido de reserva e painel do restaurante.
-- Backlog: US-19..US-24, US-29..US-32. Contrato da API: docs/ARCHITECTURE/DOMAIN-MODEL.md (seção M4).
-- Regras gerais:
--   * usuários e operadores NÃO leem as tabelas de encontro/reserva diretamente; tudo passa pelas RPCs abaixo
--     (mesmo padrão de public.matches);
--   * operador só enxerga os pedidos dos restaurantes aos quais está vinculado (restaurant_members) e só
--     as colunas mínimas (primeiro nome, pessoas, data/hora, status, motivo, histórico);
--   * erros de negócio usam errcode P0001 e a mensagem é o código (o app traduz).
-- Fuso para dias e horários: America/Recife.
-- PROPOSTA (a confirmar pelo PO): antecedência mínima de 1 h, horizonte de 30 dias, 2 pessoas fixas,
-- primeiro nome enviado ao restaurante = de quem propôs.

-- ---------------------------------------------------------------------------
-- Horário de funcionamento (gerenciado pelo admin; leitura para autenticados nos restaurantes ativos)
-- weekday: 0 = domingo … 6 = sábado (mesma convenção de availability), horário local de Recife.
-- Faixas na mesma data (sem virar a meia-noite — OPEN QUESTION), em múltiplos de 30 minutos.
-- ---------------------------------------------------------------------------
create table public.restaurant_hours (
  id bigint generated always as identity primary key,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  opens time not null,
  closes time not null,
  constraint hours_order check (opens < closes),
  constraint hours_half_hour check (
    extract(second from opens) = 0 and extract(minute from opens) in (0, 30)
    and extract(second from closes) = 0 and extract(minute from closes) in (0, 30)
  ),
  unique (restaurant_id, weekday, opens)
);

create index restaurant_hours_lookup_idx on public.restaurant_hours (restaurant_id, weekday);

-- Faixas do mesmo dia não se sobrepõem (trava por restaurante contra inserções paralelas)
create function private.validate_restaurant_hours()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.restaurant_id::text, 6));
  if exists (
    select 1 from public.restaurant_hours h
    where h.restaurant_id = new.restaurant_id and h.weekday = new.weekday and h.id <> new.id
      and h.opens < new.closes and new.opens < h.closes
  ) then
    raise exception 'overlapping hours' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function private.validate_restaurant_hours() from public, anon, authenticated;

create trigger restaurant_hours_validate
  before insert or update on public.restaurant_hours
  for each row execute function private.validate_restaurant_hours();

-- ---------------------------------------------------------------------------
-- Vínculo operador ↔ restaurante (só o admin cria/remove, via RPC auditada)
-- ---------------------------------------------------------------------------
create table public.restaurant_members (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'operator' check (role in ('operator')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (restaurant_id, user_id)
);

create index restaurant_members_user_idx on public.restaurant_members (user_id);

-- ---------------------------------------------------------------------------
-- Proposta de encontro (dentro do match) e pedido de reserva (visão do restaurante)
-- ---------------------------------------------------------------------------
create table public.date_proposals (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  proposer_id uuid not null references public.profiles (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete restrict,
  starts_at timestamptz not null,
  party_size smallint not null default 2 check (party_size = 2),
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined', 'withdrawn', 'expired', 'cancelled')),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

create index date_proposals_match_idx on public.date_proposals (match_id, created_at desc);
create index date_proposals_restaurant_idx on public.date_proposals (restaurant_id);
-- no máximo uma proposta pendente por match (a regra completa de "plano aberto" fica em propose_date)
create unique index date_proposals_one_pending_idx on public.date_proposals (match_id) where status = 'pending';

create table public.reservation_requests (
  id uuid primary key default gen_random_uuid(),
  -- se o match/proposta somem (exclusão da conta no Auth), o restaurante mantém o pedido já cancelado
  proposal_id uuid unique references public.date_proposals (id) on delete set null,
  match_id uuid references public.matches (id) on delete set null,
  -- dono do primeiro nome; nunca devolvido ao restaurante. Vira null quando a conta some do Auth, e o nome é apagado
  proposer_id uuid references public.profiles (id) on delete set null,
  restaurant_id uuid not null references public.restaurants (id) on delete restrict,
  starts_at timestamptz not null,
  party_size smallint not null default 2 check (party_size = 2),
  contact_first_name text not null check (char_length(contact_first_name) between 1 and 40),
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'declined', 'cancelled')),
  decline_reason text check (decline_reason is null or char_length(decline_reason) <= 200),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint reason_only_on_decline check (decline_reason is null or status = 'declined')
);

create index reservation_requests_restaurant_idx on public.reservation_requests (restaurant_id, status, starts_at);
create index reservation_requests_match_idx on public.reservation_requests (match_id, status);
create index reservation_requests_proposer_idx on public.reservation_requests (proposer_id);

create table public.reservation_status_history (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.reservation_requests (id) on delete cascade,
  from_status text,
  to_status text not null,
  actor_kind text not null check (actor_kind in ('cliente', 'restaurante', 'sistema')),
  actor_id uuid references public.profiles (id) on delete set null,
  at timestamptz not null default clock_timestamp()
);

create index reservation_status_history_request_idx on public.reservation_status_history (request_id, at);

-- Transições válidas: pending→confirmed|declined|cancelled ; confirmed→cancelled (defesa em profundidade)
create function private.validate_reservation_transition()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status and not (
    (old.status = 'pending' and new.status in ('confirmed', 'declined', 'cancelled'))
    or (old.status = 'confirmed' and new.status = 'cancelled')
  ) then
    raise exception 'invalid reservation transition % -> %', old.status, new.status using errcode = '23514';
  end if;
  -- conta de quem propôs removida (on delete set null): o nome sai no mesmo comando, qualquer que seja a ordem das cascatas
  if old.proposer_id is not null and new.proposer_id is null then
    new.contact_first_name := 'Cliente';
  end if;
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

create trigger reservation_requests_transition
  before update on public.reservation_requests
  for each row execute function private.validate_reservation_transition();

create function private.touch_proposal()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

create trigger date_proposals_touch
  before update on public.date_proposals
  for each row execute function private.touch_proposal();

-- ---------------------------------------------------------------------------
-- RLS + privilégios: nenhuma leitura direta das tabelas de encontro/reserva
-- ---------------------------------------------------------------------------
alter table public.restaurant_hours enable row level security;
alter table public.restaurant_members enable row level security;
alter table public.date_proposals enable row level security;
alter table public.reservation_requests enable row level security;
alter table public.reservation_status_history enable row level security;

revoke all on public.restaurant_hours, public.restaurant_members, public.date_proposals,
  public.reservation_requests, public.reservation_status_history
  from anon, authenticated;

grant select, insert (restaurant_id, weekday, opens, closes), update (weekday, opens, closes), delete
  on public.restaurant_hours to authenticated;
create policy restaurant_hours_read on public.restaurant_hours
  for select to authenticated
  using (
    (select private.is_admin())
    or exists (select 1 from public.restaurants r where r.id = restaurant_id and r.status = 'active')
  );
create policy restaurant_hours_admin_insert on public.restaurant_hours
  for insert to authenticated with check ((select private.is_admin()));
create policy restaurant_hours_admin_update on public.restaurant_hours
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy restaurant_hours_admin_delete on public.restaurant_hours
  for delete to authenticated using ((select private.is_admin()));

-- vínculos: a pessoa vê os próprios; admin vê todos; escrita só pelas RPCs de admin
grant select on public.restaurant_members to authenticated;
create policy restaurant_members_read on public.restaurant_members
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_admin()));

-- ---------------------------------------------------------------------------
-- Auxiliares
-- ---------------------------------------------------------------------------
create function private.biz_error(p_code text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception '%', p_code using errcode = 'P0001';
end;
$$;

revoke all on function private.biz_error(text) from public, anon, authenticated;

-- Quem está logado é conta de usuário comum (operador e admin não usam as funções de usuário — QA P2-2)
create function private.is_regular_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.platform_role = 'user');
$$;

revoke all on function private.is_regular_user() from public, anon;
grant execute on function private.is_regular_user() to authenticated;

-- Quem está logado é participante de um match ativo, os dois ativos, usuários comuns e sem bloqueio
create function private.can_plan_in_match(p_match uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.matches m
    join public.profiles pa on pa.id = m.user_a and pa.status = 'active' and pa.platform_role = 'user'
    join public.profiles pb on pb.id = m.user_b and pb.status = 'active' and pb.platform_role = 'user'
    where m.id = p_match and m.status = 'active' and (select auth.uid()) in (m.user_a, m.user_b)
      and not private.is_blocked_between(m.user_a, m.user_b)
  );
$$;

revoke all on function private.can_plan_in_match(uuid) from public, anon, authenticated;

-- Operador ativo vinculado ao restaurante, ou admin
create function private.can_operate_restaurant(p_restaurant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select private.is_admin()) or exists (
    select 1 from public.profiles p
    join public.restaurant_members rm on rm.user_id = p.id and rm.restaurant_id = p_restaurant
    where p.id = (select auth.uid()) and p.platform_role = 'restaurant_operator' and p.status = 'active'
  );
$$;

revoke all on function private.can_operate_restaurant(uuid) from public, anon, authenticated;

-- Horário de início válido: múltiplo de 30 min, dentro de uma faixa do dia (o encontro começa até 30 min antes de fechar)
create function private.is_valid_slot(p_restaurant uuid, p_starts_at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with l as (select (p_starts_at at time zone 'America/Recife') as ts)
  select extract(second from (select ts from l)) = 0
    and extract(minute from (select ts from l)) in (0, 30)
    and exists (
      select 1 from public.restaurant_hours h
      where h.restaurant_id = p_restaurant
        and h.weekday = extract(dow from (select ts from l))::smallint
        and (select ts from l)::time >= h.opens
        and (select ts from l)::time <= h.closes - interval '30 minutes'
    );
$$;

revoke all on function private.is_valid_slot(uuid, timestamptz) from public, anon, authenticated;

-- Registra mudança de status do pedido com o histórico (cliente, restaurante ou sistema)
create function private.set_reservation_status(
  p_request uuid, p_to text, p_actor_kind text, p_actor uuid, p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from text;
begin
  select status into v_from from public.reservation_requests where id = p_request for update;
  update public.reservation_requests
    set status = p_to,
        decline_reason = case when p_to = 'declined' then p_reason else null end,
        decided_by = case when p_actor_kind = 'restaurante' then p_actor else decided_by end,
        decided_at = case when p_actor_kind = 'restaurante' then now() else decided_at end
    where id = p_request;
  insert into public.reservation_status_history (request_id, from_status, to_status, actor_kind, actor_id)
    values (p_request, v_from, p_to, p_actor_kind, p_actor);
end;
$$;

revoke all on function private.set_reservation_status(uuid, text, text, uuid, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Cancelamento automático: desfazer match, bloqueio e exclusão de conta encerram o match
-- (unmatch, block_user e prepare_account_deletion mudam matches.status; a exclusão no Auth apaga o match).
-- ---------------------------------------------------------------------------
create function private.cancel_match_plans(p_match uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  update public.date_proposals
    set status = case when starts_at < now() + interval '1 hour' then 'expired' else 'cancelled' end
    where match_id = p_match and status = 'pending';
  for r in
    select rr.id from public.reservation_requests rr
    where rr.match_id = p_match and rr.status in ('pending', 'confirmed')
    for update
  loop
    perform private.set_reservation_status(r.id, 'cancelled', 'sistema', null);
  end loop;
  -- conta excluída: o restaurante deixa de ver o primeiro nome de quem propôs (minimização, LGPD)
  update public.reservation_requests rr set contact_first_name = 'Cliente'
    where rr.match_id = p_match and contact_first_name <> 'Cliente'
      and not exists (select 1 from public.profiles p where p.id = rr.proposer_id and p.status <> 'deleted');
end;
$$;

revoke all on function private.cancel_match_plans(uuid) from public, anon, authenticated;

create function private.on_match_closed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    perform private.cancel_match_plans(old.id);
    return old;
  end if;
  if old.status = 'active' and new.status <> 'active' then
    perform private.cancel_match_plans(new.id);
  end if;
  return new;
end;
$$;

revoke all on function private.on_match_closed() from public, anon, authenticated;

create trigger matches_cancel_plans_on_close
  after update of status on public.matches
  for each row execute function private.on_match_closed();

create trigger matches_cancel_plans_on_delete
  before delete on public.matches
  for each row execute function private.on_match_closed();

-- Remoção da conta (auth.users → profiles): age ANTES de qualquer cascata (os gatilhos RI são AFTER e a ordem
-- entre eles depende do nome/oid). Cancela os planos dos matches da pessoa e apaga o nome dela dos pedidos.
create function private.on_profile_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_match uuid;
begin
  for v_match in select m.id from public.matches m where old.id in (m.user_a, m.user_b) loop
    perform private.cancel_match_plans(v_match);
  end loop;
  update public.reservation_requests set contact_first_name = 'Cliente'
    where proposer_id = old.id and contact_first_name <> 'Cliente';
  return old;
end;
$$;

revoke all on function private.on_profile_deleted() from public, anon, authenticated;

create trigger profiles_cancel_plans_on_delete
  before delete on public.profiles
  for each row execute function private.on_profile_deleted();

-- Exclusão pedida no app (status 'deleted'), mesmo com o match já encerrado: o nome sai dos pedidos (QA P3-1)
create function private.on_profile_marked_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'deleted' and old.status <> 'deleted' then
    update public.reservation_requests set contact_first_name = 'Cliente'
      where proposer_id = new.id and contact_first_name <> 'Cliente';
  end if;
  return new;
end;
$$;

revoke all on function private.on_profile_marked_deleted() from public, anon, authenticated;

create trigger profiles_scrub_name_on_deleted
  after update of status on public.profiles
  for each row execute function private.on_profile_marked_deleted();

-- Restaurante desativado: propostas pendentes e pedidos futuros pendentes/confirmados são cancelados (sistema)
create function private.on_restaurant_deactivated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  if old.status = 'active' and new.status <> 'active' then
    update public.date_proposals
      set status = case when starts_at < now() + interval '1 hour' then 'expired' else 'cancelled' end
      where restaurant_id = new.id and status = 'pending';
    for r in
      select rr.id from public.reservation_requests rr
      where rr.restaurant_id = new.id and rr.status in ('pending', 'confirmed') and rr.starts_at > now()
      for update
    loop
      perform private.set_reservation_status(r.id, 'cancelled', 'sistema', null);
    end loop;
  end if;
  return new;
end;
$$;

revoke all on function private.on_restaurant_deactivated() from public, anon, authenticated;

create trigger restaurants_cancel_plans_on_deactivate
  after update of status on public.restaurants
  for each row execute function private.on_restaurant_deactivated();

-- ---------------------------------------------------------------------------
-- RPCs do usuário
-- ---------------------------------------------------------------------------
create function public.get_restaurant_slots(p_restaurant_id uuid, p_date date)
returns table (starts_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_restaurant_id is null or p_date is null
     or not exists (select 1 from public.restaurants r where r.id = p_restaurant_id and r.status = 'active') then
    return;
  end if;

  return query
  select distinct s.ts
  from public.restaurant_hours h
  cross join lateral (
    select (t at time zone 'America/Recife') as ts
    from generate_series(p_date + h.opens, p_date + (h.closes - interval '30 minutes'), interval '30 minutes') as t
  ) s
  where h.restaurant_id = p_restaurant_id
    and h.weekday = extract(dow from p_date)::smallint
    and s.ts >= now() + interval '1 hour'
    and s.ts <= now() + interval '30 days'
  order by s.ts;
end;
$$;

revoke all on function public.get_restaurant_slots(uuid, date) from public, anon;
grant execute on function public.get_restaurant_slots(uuid, date) to authenticated;

create function public.propose_date(p_match_id uuid, p_restaurant_id uuid, p_starts_at timestamptz)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not (select private.can_plan_in_match(p_match_id)) then
    perform private.biz_error('match_unavailable');
  end if;
  -- trava o match (só depois de saber que é participante) e confere de novo: serializa com outra proposta,
  -- aceite, desfazer match e bloqueio
  perform 1 from public.matches where id = p_match_id for update;
  if not (select private.can_plan_in_match(p_match_id)) then
    perform private.biz_error('match_unavailable');
  end if;
  if p_restaurant_id is null
     or not exists (select 1 from public.restaurants r where r.id = p_restaurant_id and r.status = 'active') then
    perform private.biz_error('restaurant_unavailable');
  end if;
  if p_starts_at is null or p_starts_at < now() + interval '1 hour' then
    perform private.biz_error('past_date');
  end if;
  if p_starts_at > now() + interval '30 days' then
    perform private.biz_error('too_far');
  end if;
  if not (select private.is_valid_slot(p_restaurant_id, p_starts_at)) then
    perform private.biz_error('outside_hours');
  end if;

  -- propostas pendentes que já passaram do prazo deixam de bloquear o match
  update public.date_proposals set status = 'expired'
    where match_id = p_match_id and status = 'pending' and starts_at < now() + interval '1 hour';

  if exists (select 1 from public.date_proposals where match_id = p_match_id and status = 'pending')
     or exists (
       select 1 from public.reservation_requests
       where match_id = p_match_id and status in ('pending', 'confirmed') and starts_at > now()
     ) then
    perform private.biz_error('open_plan_exists');
  end if;

  insert into public.date_proposals (match_id, proposer_id, restaurant_id, starts_at)
    values (p_match_id, v_uid, p_restaurant_id, p_starts_at)
    returning id into v_id;
  perform private.log_event(v_uid, 'encontro_proposto', '{}'::jsonb);
  return v_id;
end;
$$;

revoke all on function public.propose_date(uuid, uuid, timestamptz) from public, anon;
grant execute on function public.propose_date(uuid, uuid, timestamptz) to authenticated;

create function public.respond_date_proposal(p_proposal_id uuid, p_accept boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_p public.date_proposals;
  v_match uuid;
  v_name text;
  v_request uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_accept is null then raise exception 'invalid input' using errcode = '22023'; end if;

  select match_id into v_match from public.date_proposals where id = p_proposal_id;
  if v_match is null then perform private.biz_error('proposal_unavailable'); end if;
  if not (select private.can_plan_in_match(v_match)) then
    perform private.biz_error('match_unavailable');
  end if;
  -- mesma ordem de travas de propose_date (match, depois proposta): evita deadlock
  perform 1 from public.matches where id = v_match for update;
  select * into v_p from public.date_proposals where id = p_proposal_id for update;
  if not (select private.can_plan_in_match(v_match)) then
    perform private.biz_error('match_unavailable');
  end if;
  -- só quem NÃO propôs responde; proposta vencida aparece como 'expired' em get_match_plans
  if v_p.status <> 'pending' or v_p.proposer_id = v_uid or v_p.starts_at < now() + interval '1 hour' then
    perform private.biz_error('proposal_unavailable');
  end if;
  -- o restaurante pode ter sido desativado ou mudado o horário depois da proposta (QA P2-1)
  if p_accept then
    if not exists (select 1 from public.restaurants r where r.id = v_p.restaurant_id and r.status = 'active') then
      perform private.biz_error('restaurant_unavailable');
    end if;
    if not (select private.is_valid_slot(v_p.restaurant_id, v_p.starts_at)) then
      perform private.biz_error('proposal_unavailable');
    end if;
  end if;

  if not p_accept then
    update public.date_proposals set status = 'declined' where id = p_proposal_id;
    return null;
  end if;

  update public.date_proposals set status = 'accepted' where id = p_proposal_id;
  -- primeiro nome de quem propôs (PROPOSTA), capturado agora; o restaurante não recebe mais nada da pessoa
  select coalesce(nullif(left(split_part(btrim(display_name), ' ', 1), 40), ''), 'Cliente') into v_name
    from public.profiles where id = v_p.proposer_id;

  insert into public.reservation_requests (proposal_id, match_id, proposer_id, restaurant_id, starts_at, party_size, contact_first_name)
    values (p_proposal_id, v_p.match_id, v_p.proposer_id, v_p.restaurant_id, v_p.starts_at, v_p.party_size, coalesce(v_name, 'Cliente'))
    returning id into v_request;
  insert into public.reservation_status_history (request_id, from_status, to_status, actor_kind, actor_id)
    values (v_request, null, 'pending', 'cliente', v_uid);
  perform private.log_event(v_uid, 'pedido_reserva_criado', '{}'::jsonb);
  return v_request;
end;
$$;

revoke all on function public.respond_date_proposal(uuid, boolean) from public, anon;
grant execute on function public.respond_date_proposal(uuid, boolean) to authenticated;

create function public.withdraw_date_proposal(p_proposal_id uuid)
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
      and starts_at >= now() + interval '1 hour' and (select private.is_regular_user());
  if not found then perform private.biz_error('proposal_unavailable'); end if;
end;
$$;

revoke all on function public.withdraw_date_proposal(uuid) from public, anon;
grant execute on function public.withdraw_date_proposal(uuid) to authenticated;

create function public.cancel_reservation(p_request_id uuid)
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
  if v_r.id is null or not (select private.is_regular_user()) or v_r.status not in ('pending', 'confirmed') or v_r.starts_at <= now()
     or not exists (
       select 1 from public.matches m where m.id = v_r.match_id and v_uid in (m.user_a, m.user_b)
     ) then
    perform private.biz_error('reservation_unavailable');
  end if;
  perform private.set_reservation_status(p_request_id, 'cancelled', 'cliente', v_uid);
end;
$$;

revoke all on function public.cancel_reservation(uuid) from public, anon;
grant execute on function public.cancel_reservation(uuid) to authenticated;

create function public.get_match_plans(p_match_id uuid)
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
    and (select private.is_regular_user())
  order by dp.created_at desc
  limit 10;
$$;

revoke all on function public.get_match_plans(uuid) from public, anon;
grant execute on function public.get_match_plans(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RPCs do operador do restaurante (e admin)
-- ---------------------------------------------------------------------------
create function public.get_operator_restaurants()
returns table (restaurant_id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.name from public.restaurants r
  where (select private.is_admin())
     or exists (
       select 1 from public.restaurant_members rm
       join public.profiles p on p.id = rm.user_id
       where rm.restaurant_id = r.id and rm.user_id = (select auth.uid())
         and p.platform_role = 'restaurant_operator' and p.status = 'active'
     )
  order by r.name;
$$;

revoke all on function public.get_operator_restaurants() from public, anon;
grant execute on function public.get_operator_restaurants() to authenticated;

create function public.get_restaurant_requests(p_restaurant_id uuid, p_status text default null)
returns table (
  request_id uuid,
  contact_first_name text,
  party_size smallint,
  starts_at timestamptz,
  status text,
  decline_reason text,
  created_at timestamptz,
  decided_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_restaurant_id is null or not (select private.can_operate_restaurant(p_restaurant_id)) then
    perform private.biz_error('not_allowed');
  end if;
  -- só as colunas do US-23: nada de ids de usuários, chat, fotos, preferências, restrições, gênero ou localização
  return query
  select rr.id, rr.contact_first_name, rr.party_size, rr.starts_at, rr.status, rr.decline_reason,
    rr.created_at, rr.decided_at
  from public.reservation_requests rr
  where rr.restaurant_id = p_restaurant_id
    and (p_status is null or rr.status = p_status)
  -- pendentes ainda futuros primeiro (mais próximos antes); o resto, inclusive pendentes que já passaram
  -- do horário (não podem mais ser decididos), por data desc
  order by (rr.status = 'pending' and rr.starts_at > now()) desc,
    case when rr.status = 'pending' and rr.starts_at > now() then rr.starts_at end asc,
    rr.starts_at desc
  limit 200;
end;
$$;

revoke all on function public.get_restaurant_requests(uuid, text) from public, anon;
grant execute on function public.get_restaurant_requests(uuid, text) to authenticated;

create function public.decide_reservation(p_request_id uuid, p_confirm boolean, p_reason text default null)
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
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_confirm is null then raise exception 'invalid input' using errcode = '22023'; end if;
  select restaurant_id into v_restaurant from public.reservation_requests where id = p_request_id;
  if v_restaurant is null then perform private.biz_error('reservation_unavailable'); end if;
  if not (select private.can_operate_restaurant(v_restaurant)) then perform private.biz_error('not_allowed'); end if;
  if p_confirm then
    v_reason := null; -- na confirmação o motivo é ignorado
  elsif v_reason is not null and char_length(v_reason) > 200 then
    raise exception 'reason too long' using errcode = '22023';
  end if;

  -- trava a linha: entre duas decisões simultâneas, exatamente uma vence; a outra vê o status já mudado
  select status, starts_at into v_status, v_starts from public.reservation_requests where id = p_request_id for update;
  if v_status <> 'pending' or v_starts <= now() then perform private.biz_error('reservation_unavailable'); end if;

  perform private.set_reservation_status(
    p_request_id, case when p_confirm then 'confirmed' else 'declined' end, 'restaurante', v_uid,
    case when p_confirm then null else v_reason end
  );
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (v_uid, case when p_confirm then 'reservation_confirmed' else 'reservation_declined' end,
      'reservation_requests', p_request_id::text,
      jsonb_build_object('restaurant_id', v_restaurant, 'with_reason', (not p_confirm) and v_reason is not null));
end;
$$;

revoke all on function public.decide_reservation(uuid, boolean, text) from public, anon;
grant execute on function public.decide_reservation(uuid, boolean, text) to authenticated;

create function public.get_request_history(p_request_id uuid)
returns table (from_status text, to_status text, actor text, at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_restaurant uuid;
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select restaurant_id into v_restaurant from public.reservation_requests where id = p_request_id;
  if v_restaurant is null or not (select private.can_operate_restaurant(v_restaurant)) then
    perform private.biz_error('not_allowed');
  end if;
  return query
  select h.from_status, h.to_status,
    case h.actor_kind
      when 'restaurante' then coalesce((select p.display_name from public.profiles p where p.id = h.actor_id), 'restaurante')
      else h.actor_kind
    end,
    h.at
  from public.reservation_status_history h
  where h.request_id = p_request_id
  order by h.at, h.id;
end;
$$;

revoke all on function public.get_request_history(uuid) from public, anon;
grant execute on function public.get_request_history(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RPCs do admin: vincular/desvincular operador (auditado)
-- ---------------------------------------------------------------------------
create function public.admin_link_operator(p_email text, p_restaurant_id uuid)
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
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not (select private.is_admin()) then perform private.biz_error('not_allowed'); end if;
  if not exists (select 1 from public.restaurants where id = p_restaurant_id) then
    perform private.biz_error('restaurant_unavailable');
  end if;
  select u.id into v_target from auth.users u where lower(u.email) = lower(btrim(coalesce(p_email, ''))) limit 1;
  select platform_role, status into v_role, v_status from public.profiles where id = v_target for update;
  if v_target is null or v_role is null then perform private.biz_error('user_not_found'); end if;
  -- admin continua admin; conta bloqueada/excluída não vira operador
  if v_role = 'admin' or v_status in ('suspended', 'underage', 'deleted') then
    perform private.biz_error('not_allowed');
  end if;
  -- conta já usada como usuário comum (onboarding concluído, match ou curtida) não vira operador (QA P2-2):
  -- o operador precisa de uma conta dedicada
  if v_role = 'user' and (
    v_status <> 'pending_onboarding'
    or exists (select 1 from public.matches m where v_target in (m.user_a, m.user_b))
    or exists (select 1 from public.interactions i where v_target in (i.actor_id, i.target_id))
  ) then
    perform private.biz_error('account_in_use');
  end if;

  -- operador nunca aparece na descoberta (mutually_eligible exige platform_role = 'user')
  update public.profiles set platform_role = 'restaurant_operator',
    status = case when status = 'pending_onboarding' then 'active'::public.profile_status else status end
    where id = v_target;
  insert into public.restaurant_members (restaurant_id, user_id, role, created_by)
    values (p_restaurant_id, v_target, 'operator', v_uid)
    on conflict (restaurant_id, user_id) do nothing;
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (v_uid, 'operator_linked', 'restaurant_members', p_restaurant_id::text,
      jsonb_build_object('user_id', v_target, 'previous_role', v_role));
end;
$$;

revoke all on function public.admin_link_operator(text, uuid) from public, anon;
grant execute on function public.admin_link_operator(text, uuid) to authenticated;

create function public.admin_unlink_operator(p_user_id uuid, p_restaurant_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not (select private.is_admin()) then perform private.biz_error('not_allowed'); end if;
  -- o papel continua 'restaurant_operator' (não volta para a descoberta) — OPEN QUESTION no DECISION-LOG.
  -- Idempotente: sem vínculo, nada muda e nada é auditado.
  delete from public.restaurant_members where user_id = p_user_id and restaurant_id = p_restaurant_id;
  if not found then return; end if;
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (v_uid, 'operator_unlinked', 'restaurant_members', p_restaurant_id::text,
      jsonb_build_object('user_id', p_user_id));
end;
$$;

revoke all on function public.admin_unlink_operator(uuid, uuid) from public, anon;
grant execute on function public.admin_unlink_operator(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Defesa em profundidade (QA P2-2): funções de usuário recusam ou devolvem vazio quando
-- quem chama não é platform_role = 'user' (operador e admin). A descoberta (get_discovery_feed,
-- mutually_eligible → interact, visible_candidate) já exigia isso desde o M3.
-- ---------------------------------------------------------------------------
create or replace function private.is_active_match_participant(p_match uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- match ativo, os dois participantes com conta ativa e quem chama é usuário comum
  -- (cobre a RLS de messages, send_message e get_icebreakers)
  select (select private.is_regular_user()) and exists (
    select 1 from public.matches m
    join public.profiles pa on pa.id = m.user_a and pa.status = 'active'
    join public.profiles pb on pb.id = m.user_b and pb.status = 'active'
    where m.id = p_match and m.status = 'active' and (select auth.uid()) in (m.user_a, m.user_b)
  );
$$;

create or replace function private.can_view_profile(owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- o visualizador é sempre quem está logado (GK-5); fora o dono, só usuário comum vê fotos de outros
  with v as (select (select auth.uid()) as viewer)
  select coalesce((select viewer from v) = owner, false)
    or ((select private.is_regular_user()) and (
      coalesce((select private.visible_candidate((select viewer from v), owner)), false)
      or exists (
        select 1 from public.matches m
        join public.profiles o on o.id = owner and o.status = 'active'
        where m.status = 'active'
          and m.user_a = least((select viewer from v), owner) and m.user_b = greatest((select viewer from v), owner)
      )
    ));
$$;

create or replace function public.get_my_matches()
returns table (match_id uuid, other_id uuid, display_name text, photo_path text, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select m.id,
    o.id,
    o.display_name,
    (select ph.path from public.profile_photos ph where ph.profile_id = o.id order by ph.position limit 1),
    m.created_at
  from public.matches m
  join public.profiles o on o.id = case when m.user_a = (select auth.uid()) then m.user_b else m.user_a end
  where (select auth.uid()) in (m.user_a, m.user_b)
    and m.status = 'active'
    and o.status = 'active'
    and (select private.is_regular_user())
  order by m.created_at desc;
$$;

create function private.require_regular_user()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select private.is_regular_user()) then
    raise exception 'not allowed for this account' using errcode = '42501';
  end if;
end;
$$;

revoke all on function private.require_regular_user() from public, anon;
grant execute on function private.require_regular_user() to authenticated;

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
  perform private.require_regular_user();
  update public.matches set status = 'unmatched', ended_at = now()
    where id = p_match and v_uid in (user_a, user_b) and status = 'active';
  if not found then raise exception 'match not found' using errcode = 'P0002'; end if;
end;
$$;

create or replace function public.block_user(p_target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.profiles where id = v_uid and status in ('active', 'suspended') and platform_role = 'user') then
    raise exception 'profile not allowed' using errcode = '42501';
  end if;
  if p_target is null or p_target = v_uid or not exists (select 1 from public.profiles where id = p_target) then
    raise exception 'invalid target' using errcode = '22023';
  end if;
  insert into public.blocks (blocker_id, blocked_id) values (v_uid, p_target) on conflict do nothing;
  update public.matches set status = 'blocked', ended_at = now()
    where user_a = least(v_uid, p_target) and user_b = greatest(v_uid, p_target) and status = 'active';
end;
$$;

create or replace function public.report_user(
  p_target uuid,
  p_context public.report_context,
  p_category public.report_category,
  p_description text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_match uuid;
  v_report uuid;
  v_snapshot jsonb;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.profiles where id = v_uid and status in ('active', 'suspended') and platform_role = 'user') then
    raise exception 'profile not allowed' using errcode = '42501';
  end if;
  if p_target is null or p_target = v_uid or not exists (select 1 from public.profiles where id = p_target) then
    raise exception 'invalid target' using errcode = '22023';
  end if;
  if p_description is not null and char_length(p_description) > 2000 then
    raise exception 'description too long' using errcode = '22023';
  end if;
  if (select count(*) from public.reports where reporter_id = v_uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'rate limit' using errcode = '53400';
  end if;
  -- só denuncia quem a pessoa pôde ver: candidato visível, match (ativo ou encerrado) ou já interagido
  if not (
    (select private.visible_candidate(v_uid, p_target))
    or exists (select 1 from public.matches where user_a = least(v_uid, p_target) and user_b = greatest(v_uid, p_target))
    or exists (select 1 from public.interactions where actor_id = v_uid and target_id = p_target)
  ) then
    raise exception 'target not visible' using errcode = '42501';
  end if;

  select id into v_match from public.matches where user_a = least(v_uid, p_target) and user_b = greatest(v_uid, p_target);

  insert into public.reports (reporter_id, reported_id, match_id, context, category, description)
  values (v_uid, p_target, v_match, p_context, p_category, nullif(btrim(p_description), ''))
  returning id into v_report;

  -- evidência: cópia das mensagens do match (US-26, F-04)
  if v_match is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', m.id,
             'de', case when m.sender_id = v_uid then 'denunciante' when m.sender_id = p_target then 'denunciado' else 'removido' end,
             'texto', m.body,
             'em', m.created_at) order by m.id), '[]'::jsonb)
      into v_snapshot
      from public.messages m where m.match_id = v_match;
    insert into public.report_evidence (report_id, snapshot) values (v_report, v_snapshot);
  end if;

  -- quem denunciou deixa de ver o card na descoberta (GK-6)
  insert into public.interactions (actor_id, target_id, type) values (v_uid, p_target, 'pass')
  on conflict (actor_id, target_id) do nothing;

  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
  values (v_uid, 'report_created', 'reports', v_report::text, jsonb_build_object('category', p_category, 'context', p_context));
  return v_report;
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
  perform private.require_regular_user();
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

create or replace function public.get_match_restaurants(p_match uuid)
returns table (restaurant_id uuid, name text, neighborhood text, address text, reason text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_a uuid; v_b uuid;
  fa public.food_profiles; fb public.food_profiles;
  pa public.profile_private; pb public.profile_private;
  v_restrictions text[];
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  perform private.require_regular_user();
  select user_a, user_b into v_a, v_b from public.matches where id = p_match and status = 'active' and v_uid in (user_a, user_b);
  if v_a is null then raise exception 'match not found' using errcode = 'P0002'; end if;

  select * into fa from public.food_profiles where profile_id = v_a;
  select * into fb from public.food_profiles where profile_id = v_b;
  select * into pa from public.profile_private where profile_id = v_a;
  select * into pb from public.profile_private where profile_id = v_b;
  v_restrictions := coalesce((select array_agg(distinct r) from public.dietary_private d, unnest(d.restrictions) r
    where d.profile_id in (v_a, v_b)), '{}');

  return query
  select r.id, r.name, r.neighborhood, r.address,
    case
      when exists (select 1 from public.favorite_restaurants f where f.restaurant_id = r.id and f.profile_id = v_a)
       and exists (select 1 from public.favorite_restaurants f where f.restaurant_id = r.id and f.profile_id = v_b)
        then 'Favorito de vocês dois'
      when r.cuisines && fa.cuisines and r.cuisines && fb.cuisines then 'Combina com o gosto de vocês dois'
      else 'Combina com o perfil de vocês'
    end
  from public.restaurants r
  where r.status = 'active'
    and r.dietary_options @> v_restrictions
    and (fa.price_range is null or abs(r.price_range - fa.price_range) <= 1)
    and (fb.price_range is null or abs(r.price_range - fb.price_range) <= 1)
    and (r.lat is null or pa.lat_rounded is null
         or private.distance_km(r.lat, r.lng, pa.lat_rounded, pa.lng_rounded) <= pa.radius_km)
    and (r.lat is null or pb.lat_rounded is null
         or private.distance_km(r.lat, r.lng, pb.lat_rounded, pb.lng_rounded) <= pb.radius_km)
  order by
    (exists (select 1 from public.favorite_restaurants f where f.restaurant_id = r.id and f.profile_id = v_a)
      and exists (select 1 from public.favorite_restaurants f where f.restaurant_id = r.id and f.profile_id = v_b)) desc,
    (r.cuisines && fa.cuisines and r.cuisines && fb.cuisines) desc,
    cardinality(array(select unnest(r.cuisines) intersect select unnest(fa.cuisines || fb.cuisines))) desc,
    r.name
  limit 3;
end;
$$;
