-- Meet & Eat — Marco 3 (parte 2): localização aproximada, descoberta com score, curtidas, match,
-- bloqueio e denúncia. Backlog: US-11..US-15, US-25, US-26, US-28. Regras: BR-01..BR-08, OQ-03, OQ-04, ADR-007.

-- ---------------------------------------------------------------------------
-- Localização aproximada (ADR-007): ~1 km, sem histórico, nunca devolvida a outros usuários
-- ---------------------------------------------------------------------------
alter table public.profile_private
  add column lat_rounded numeric(5, 2) check (lat_rounded between -90 and 90),
  add column lng_rounded numeric(5, 2) check (lng_rounded between -180 and 180),
  add column location_updated_at timestamptz;

-- Raio só nas faixas oferecidas pelo app; as mesmas faixas são usadas na distância (contra trilateração)
update public.profile_private set radius_km = 10 where radius_km not in (3, 5, 10, 20, 30);
alter table public.profile_private
  add constraint radius_options check (radius_km in (3, 5, 10, 20, 30));

create function private.distance_bucket(d double precision)
returns int
language sql
immutable
set search_path = ''
as $$
  select case when d is null then null
    else coalesce((select min(b) from unnest(array[3, 5, 10, 20, 30]) b where b >= d), 9999) end;
$$;

alter table public.restaurants
  add column lat numeric(8, 6) check (lat between -90 and 90),
  add column lng numeric(9, 6) check (lng between -180 and 180);

grant update (lat, lng) on public.restaurants to authenticated; -- RLS: só admin

create function private.distance_km(lat1 numeric, lng1 numeric, lat2 numeric, lng2 numeric)
returns double precision
language sql
immutable
set search_path = ''
as $$
  select case when lat1 is null or lng1 is null or lat2 is null or lng2 is null then null else
    2 * 6371 * asin(sqrt(
      power(sin(radians((lat2 - lat1)::double precision) / 2), 2)
      + cos(radians(lat1::double precision)) * cos(radians(lat2::double precision))
        * power(sin(radians((lng2 - lng1)::double precision) / 2), 2)
    ))
  end;
$$;

create function public.set_approx_location(p_lat double precision, p_lng double precision)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'invalid coordinates' using errcode = '22023';
  end if;
  if not (select private.can_edit_own(v_uid)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.profiles set last_active_at = now() where id = v_uid;
  -- Contra trilateração (QA): a posição só muda a cada 15 minutos; chamadas antes disso são ignoradas.
  update public.profile_private
    set lat_rounded = round(p_lat::numeric, 2), lng_rounded = round(p_lng::numeric, 2), location_updated_at = now()
    where profile_id = v_uid
      and (location_updated_at is null or location_updated_at < now() - interval '15 minutes');
end;
$$;

-- Abrir o app conta como atividade (BR-05: perfil inativo volta ao abrir o app — GK-3)
create function public.touch_activity()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set last_active_at = now()
  where id = (select auth.uid()) and status = 'active';
$$;

revoke all on function public.touch_activity() from public, anon;
grant execute on function public.touch_activity() to authenticated;

revoke all on function public.set_approx_location(double precision, double precision) from public, anon;
grant execute on function public.set_approx_location(double precision, double precision) to authenticated;

-- ---------------------------------------------------------------------------
-- Interações, matches, bloqueios e denúncias
-- ---------------------------------------------------------------------------
create type public.interaction_type as enum ('like', 'pass');
create type public.match_status as enum ('active', 'unmatched', 'blocked');
create type public.report_context as enum ('card', 'chat', 'encontro');
create type public.report_category as enum (
  'perfil_falso', 'assedio', 'conteudo_improprio', 'parece_menor', 'aconteceu_no_encontro', 'golpe', 'outro'
);
create type public.report_status as enum ('aberta', 'em_analise', 'resolvida', 'arquivada');

create table public.interactions (
  actor_id uuid not null references public.profiles (id) on delete cascade,
  target_id uuid not null references public.profiles (id) on delete cascade,
  type public.interaction_type not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (actor_id, target_id),
  constraint no_self_interaction check (actor_id <> target_id)
);

create index interactions_target_idx on public.interactions (target_id, type);
create index interactions_actor_created_idx on public.interactions (actor_id, created_at desc);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  status public.match_status not null default 'active',
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  constraint ordered_pair check (user_a < user_b),
  unique (user_a, user_b)
);

create index matches_user_b_idx on public.matches (user_b);

create table public.blocks (
  blocker_id uuid not null references public.profiles (id) on delete cascade,
  blocked_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint no_self_block check (blocker_id <> blocked_id)
);

create index blocks_blocked_idx on public.blocks (blocked_id);

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles (id) on delete set null,
  reported_id uuid references public.profiles (id) on delete set null,
  match_id uuid references public.matches (id) on delete set null,
  context public.report_context not null,
  category public.report_category not null,
  description text check (description is null or char_length(description) <= 2000),
  status public.report_status not null default 'aberta',
  handled_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index reports_status_idx on public.reports (status, created_at);

create trigger reports_set_updated_at
  before update on public.reports
  for each row execute function private.set_updated_at();

create table public.report_evidence (
  id bigint generated always as identity primary key,
  report_id uuid not null references public.reports (id) on delete cascade,
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Regras de visibilidade
-- ---------------------------------------------------------------------------
create function private.is_blocked_between(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a)
  );
$$;

-- Elegibilidade recíproca para a descoberta (US-11)
create function private.mutually_eligible(viewer uuid, candidate uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select viewer <> candidate and exists (
    select 1
    from public.profiles pv
    join public.profile_private v on v.profile_id = pv.id
    join public.profiles pc on pc.id = candidate
    join public.profile_private c on c.profile_id = pc.id
    where pv.id = viewer
      and pv.status = 'active' and pc.status = 'active'
      and pv.platform_role = 'user' and pc.platform_role = 'user'
      and pc.last_active_at > now() - make_interval(days =>
            coalesce(((select value from public.app_config where key = 'limits') ->> 'inactive_days')::int, 30))
      and v.gender is not null and c.gender is not null
      and c.gender = any (v.seeking) and v.gender = any (c.seeking)
      and v.birth_date <= (now() at time zone 'America/Recife')::date - interval '18 years'
      and c.birth_date <= (now() at time zone 'America/Recife')::date - interval '18 years'
  ) and not (select private.is_blocked_between(viewer, candidate));
$$;

-- Candidato visível = elegível + dentro do raio dos dois (feed, curtida, denúncia e fotos usam a mesma regra)
create function private.visible_candidate(viewer uuid, candidate uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select private.mutually_eligible(viewer, candidate)) and exists (
    select 1 from public.profile_private v, public.profile_private c
    where v.profile_id = viewer and c.profile_id = candidate
      and v.lat_rounded is not null and c.lat_rounded is not null
      and private.distance_bucket(private.distance_km(v.lat_rounded, v.lng_rounded, c.lat_rounded, c.lng_rounded))
          <= least(v.radius_km, c.radius_km)
  );
$$;

revoke all on function private.visible_candidate(uuid, uuid) from public, anon, authenticated;

-- Quem pode ver as fotos de quem: o dono, candidatos visíveis e matches ativos (com o outro ativo)
create function private.can_view_profile(owner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- o visualizador é sempre quem está logado (GK-5): não aceita id de terceiros
  with v as (select (select auth.uid()) as viewer)
  select coalesce((select viewer from v) = owner, false)
    or coalesce((select private.visible_candidate((select viewer from v), owner)), false)
    or exists (
      select 1 from public.matches m
      join public.profiles o on o.id = owner and o.status = 'active'
      where m.status = 'active'
        and m.user_a = least((select viewer from v), owner) and m.user_b = greatest((select viewer from v), owner)
    );
$$;

revoke all on function private.is_blocked_between(uuid, uuid) from public, anon, authenticated;
revoke all on function private.mutually_eligible(uuid, uuid) from public, anon, authenticated;
revoke all on function private.can_view_profile(uuid) from public, anon;
grant execute on function private.can_view_profile(uuid) to authenticated;

create policy profile_photos_select_visible on storage.objects
  for select to authenticated
  using (
    bucket_id = 'profile-photos'
    and case when (storage.foldername(name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then (select private.can_view_profile(((storage.foldername(name))[1])::uuid))
      else false end
  );

-- ---------------------------------------------------------------------------
-- Score de compatibilidade (fonte da verdade; espelha packages/shared/src/score.ts — G-06)
-- ---------------------------------------------------------------------------
create function private.overlap_ratio(a text[], b text[])
returns double precision
language sql
immutable
set search_path = ''
as $$
  select case
    when coalesce(cardinality(a), 0) = 0 or coalesce(cardinality(b), 0) = 0 then 0
    else (
      select count(*)::double precision from (select distinct x from unnest(a) as x) s where s.x = any (b)
    ) / least(
      (select count(distinct x) from unnest(a) as x),
      (select count(distinct x) from unnest(b) as x)
    )
  end;
$$;

create function private.valid_score_weights(w jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select w is not null and jsonb_typeof(w) = 'object'
    and (select bool_and(jsonb_typeof(w -> k) = 'number' and (w ->> k)::numeric >= 0)
         from unnest(array['gastronomia','estilo_saida','intencao','disponibilidade','preco','distancia']) k)
    and (select sum((w ->> k)::numeric)
         from unnest(array['gastronomia','estilo_saida','intencao','disponibilidade','preco','distancia']) k) > 0;
$$;

create function private.validate_app_config()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.key = 'score_weights' and not private.valid_score_weights(new.value) then
    raise exception 'invalid score weights' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger app_config_validate
  before insert or update on public.app_config
  for each row execute function private.validate_app_config();

create function private.compute_score(viewer uuid, candidate uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  w jsonb := (select value from public.app_config where key = 'score_weights');
  fa public.food_profiles; fb public.food_profiles;
  pa public.profile_private; pb public.profile_private;
  v_fav_common int; v_cuisines text[]; v_styles text[]; v_slots int; v_slots_a int; v_slots_b int;
  v_first_slot record; v_dist double precision; v_limit int;
  c_gas double precision; c_est double precision; c_int double precision; c_disp double precision;
  c_preco double precision; c_dist double precision; total double precision; score int;
  parts jsonb; reasons jsonb;
begin
  -- pesos inválidos nunca derrubam o feed: volta aos pesos iniciais (paridade com validateWeights)
  if not (select private.valid_score_weights(w)) then
    w := '{"gastronomia":35,"estilo_saida":20,"intencao":15,"disponibilidade":15,"preco":10,"distancia":5}';
  end if;
  select * into fa from public.food_profiles where profile_id = viewer;
  select * into fb from public.food_profiles where profile_id = candidate;
  select * into pa from public.profile_private where profile_id = viewer;
  select * into pb from public.profile_private where profile_id = candidate;

  select count(*) into v_fav_common from public.favorite_restaurants x
    join public.favorite_restaurants y on y.restaurant_id = x.restaurant_id and y.profile_id = candidate
    where x.profile_id = viewer;
  v_cuisines := array(select c from unnest(fa.cuisines) c where c = any (fb.cuisines) order by c);
  v_styles := array(select s from unnest(fa.outing_styles) s where s = any (fb.outing_styles) order by s);
  select count(*) into v_slots_a from public.availability where profile_id = viewer;
  select count(*) into v_slots_b from public.availability where profile_id = candidate;
  select count(*) into v_slots from public.availability x
    join public.availability y on y.profile_id = candidate and y.weekday = x.weekday and y.period = x.period
    where x.profile_id = viewer;
  select x.weekday, x.period into v_first_slot from public.availability x
    join public.availability y on y.profile_id = candidate and y.weekday = x.weekday and y.period = x.period
    where x.profile_id = viewer order by x.weekday, x.period limit 1;

  -- só a faixa entra no cálculo: nem o score nem o raio revelam a distância exata
  v_dist := private.distance_bucket(private.distance_km(pa.lat_rounded, pa.lng_rounded, pb.lat_rounded, pb.lng_rounded));
  v_limit := least(pa.radius_km, pb.radius_km);

  c_gas := least(1, private.overlap_ratio(fa.cuisines, fb.cuisines) + case when v_fav_common > 0 then 0.2 else 0 end);
  c_est := private.overlap_ratio(fa.outing_styles, fb.outing_styles);
  c_int := case
    when fa.relationship_intent is null or fb.relationship_intent is null then 0
    when fa.relationship_intent = fb.relationship_intent then 1
    when 'ainda_decidindo' in (fa.relationship_intent, fb.relationship_intent) then 0.5
    else 0 end;
  c_disp := case when v_slots = 0 then 0 else v_slots::double precision / least(v_slots_a, v_slots_b) end;
  c_preco := case when fa.price_range is null or fb.price_range is null then 0
    else 1 - abs(fa.price_range - fb.price_range) / 3.0 end;
  c_dist := case when v_dist is null or v_limit <= 0 or v_dist > v_limit then 0 else 1 - (v_dist - 3) / greatest(v_limit, 3)::double precision end;

  total := (w->>'gastronomia')::double precision + (w->>'estilo_saida')::double precision
    + (w->>'intencao')::double precision + (w->>'disponibilidade')::double precision
    + (w->>'preco')::double precision + (w->>'distancia')::double precision;

  parts := jsonb_build_array(
    jsonb_build_object('k', 'gastronomia', 'p', c_gas * (w->>'gastronomia')::double precision * 100 / total,
      't', case when v_fav_common > 0 then 'Vocês têm restaurante favorito em comum'
        when cardinality(v_cuisines) > 0 then 'Vocês dois curtem ' || (
          select string_agg(k.label, ' e ' order by k.position) from (
            select label, position from public.catalog_cuisines where key = any (v_cuisines) order by position limit 2
          ) k)
        end),
    jsonb_build_object('k', 'estilo_saida', 'p', c_est * (w->>'estilo_saida')::double precision * 100 / total,
      't', case when cardinality(v_styles) > 0 then 'Mesmo estilo de saída: ' || (
          select lower(label) from public.catalog_outing_styles where key = v_styles[1]) end),
    jsonb_build_object('k', 'intencao', 'p', c_int * (w->>'intencao')::double precision * 100 / total,
      't', case when fa.relationship_intent = fb.relationship_intent then 'Buscam o mesmo tipo de relação' end),
    jsonb_build_object('k', 'disponibilidade', 'p', c_disp * (w->>'disponibilidade')::double precision * 100 / total,
      't', case when v_slots > 0 then 'Ambos livres ' ||
        (array['domingo','segunda','terça','quarta','quinta','sexta','sábado'])[v_first_slot.weekday + 1] || ' ' ||
        case v_first_slot.period when 'manha' then 'de manhã' when 'tarde' then 'à tarde' else 'à noite' end end),
    jsonb_build_object('k', 'preco', 'p', c_preco * (w->>'preco')::double precision * 100 / total,
      't', case when fa.price_range = fb.price_range then 'Mesma faixa de preço' end),
    jsonb_build_object('k', 'distancia', 'p', c_dist * (w->>'distancia')::double precision * 100 / total,
      't', case when c_dist >= 0.5 then 'Vocês estão perto' end)
  );

  -- round(numeric) arredonda ,5 para cima, como Math.round no packages/shared (GK-1)
  score := greatest(0, least(100, round((select sum((e->>'p')::double precision) from jsonb_array_elements(parts) e)::numeric)));
  reasons := coalesce((
    select jsonb_agg(e->>'t' order by (e->>'p')::double precision desc, e->>'k')
    from (select e from jsonb_array_elements(parts) e
          where (e->>'p')::double precision > 0 and e->>'t' is not null
          order by (e->>'p')::double precision desc, e->>'k' limit 3) s(e)
  ), '[]'::jsonb);

  return jsonb_build_object(
    'score', score,
    'reasons', reasons,
    'has_common_slot', v_slots > 0,
    -- distância em faixas (até 3, 5, 10, 20, 30 km) para dificultar trilateração (ADR-007, QA)
    'distance_km', v_dist::int,
    'within_radius', v_dist is not null and v_dist <= v_limit
  );
end;
$$;

revoke all on function private.compute_score(uuid, uuid) from public, anon, authenticated;
revoke all on function private.overlap_ratio(text[], text[]) from public, anon;
revoke all on function private.distance_km(numeric, numeric, numeric, numeric) from public, anon;

-- ---------------------------------------------------------------------------
-- RPC: feed de descoberta (US-11) — só colunas mínimas, nunca dados sensíveis (F-01)
-- ---------------------------------------------------------------------------
create function public.get_discovery_feed(p_limit int default 20)
returns table (
  profile_id uuid,
  display_name text,
  age int,
  bio text,
  distance_km int,
  score int,
  reasons jsonb,
  has_common_slot boolean,
  photo_paths text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.profiles where id = v_uid and status = 'active' and platform_role = 'user') then
    raise exception 'profile not active' using errcode = '42501';
  end if;

  return query
  with candidates as (
    select p.id, p.display_name, p.bio, pp.birth_date, private.compute_score(v_uid, p.id) as s
    from public.profiles p
    join public.profile_private pp on pp.profile_id = p.id
    where p.id <> v_uid
      and private.visible_candidate(v_uid, p.id)
      and not exists (select 1 from public.interactions i where i.actor_id = v_uid and i.target_id = p.id)
      and not exists (
        select 1 from public.matches m where m.user_a = least(v_uid, p.id) and m.user_b = greatest(v_uid, p.id)
      )
  )
  select c.id, c.display_name,
    extract(year from age((now() at time zone 'America/Recife')::date, c.birth_date))::int,
    c.bio,
    (c.s->>'distance_km')::int,
    (c.s->>'score')::int,
    c.s->'reasons',
    (c.s->>'has_common_slot')::boolean,
    array(select ph.path from public.profile_photos ph where ph.profile_id = c.id order by ph.position)
  from candidates c
  where (c.s->>'within_radius')::boolean
  order by (c.s->>'score')::int desc, c.id
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
end;
$$;

revoke all on function public.get_discovery_feed(int) from public, anon;
grant execute on function public.get_discovery_feed(int) to authenticated;

-- ---------------------------------------------------------------------------
-- RPC: curtir/passar (US-12, US-14, BR-01, BR-02, US-28)
-- ---------------------------------------------------------------------------
create function public.interact(p_target uuid, p_type public.interaction_type)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_limit int := coalesce(((select value from public.app_config where key = 'limits') ->> 'likes_per_minute')::int, 30);
  v_match uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_target is null or p_type is null then raise exception 'invalid input' using errcode = '22023'; end if;
  if not (select private.visible_candidate(v_uid, p_target)) then
    raise exception 'target not available' using errcode = '42501';
  end if;
  -- trava por usuário antes de contar: requisições paralelas não furam o limite (US-28, QA)
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 4));
  if (select count(*) from public.interactions where actor_id = v_uid and created_at > now() - interval '1 minute') >= v_limit then
    raise exception 'rate limit' using errcode = '53400';
  end if;

  -- trava do par: dois likes simultâneos geram um único match (US-14)
  perform pg_advisory_xact_lock(hashtextextended(least(v_uid, p_target)::text || greatest(v_uid, p_target)::text, 3));

  insert into public.interactions (actor_id, target_id, type) values (v_uid, p_target, p_type)
  on conflict (actor_id, target_id) do nothing;
  if not found then
    raise exception 'already interacted' using errcode = '23505';
  end if;

  if p_type = 'like' and exists (
    select 1 from public.interactions where actor_id = p_target and target_id = v_uid and type = 'like'
  ) then
    insert into public.matches (user_a, user_b) values (least(v_uid, p_target), greatest(v_uid, p_target))
    on conflict (user_a, user_b) do nothing
    returning id into v_match;
    if v_match is null then
      select id into v_match from public.matches where user_a = least(v_uid, p_target) and user_b = greatest(v_uid, p_target);
    end if;
  end if;

  update public.profiles set last_active_at = now() where id = v_uid;
  return v_match;
end;
$$;

revoke all on function public.interact(uuid, public.interaction_type) from public, anon;
grant execute on function public.interact(uuid, public.interaction_type) to authenticated;

-- Desfazer o último "passar" (US-13, BR-06): só se for a interação mais recente e nos últimos 10 minutos
create table public.pass_undos (
  actor_id uuid not null references public.profiles (id) on delete cascade,
  target_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (actor_id, target_id)
);

alter table public.pass_undos enable row level security;
revoke all on public.pass_undos from anon, authenticated;

create function public.undo_last_pass()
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

revoke all on function public.undo_last_pass() from public, anon;
grant execute on function public.undo_last_pass() to authenticated;

-- ---------------------------------------------------------------------------
-- RPC: matches do usuário (lista) e desfazer match (US-18)
-- ---------------------------------------------------------------------------
create function public.get_my_matches()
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
  order by m.created_at desc;
$$;

revoke all on function public.get_my_matches() from public, anon;
grant execute on function public.get_my_matches() to authenticated;

create function public.unmatch(p_match uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  update public.matches set status = 'unmatched', ended_at = now()
    where id = p_match and v_uid in (user_a, user_b) and status = 'active';
  if not found then raise exception 'match not found' using errcode = 'P0002'; end if;
end;
$$;

revoke all on function public.unmatch(uuid) from public, anon;
grant execute on function public.unmatch(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RPC: bloquear (US-25, BR-03) e denunciar (US-26, BR-04)
-- ---------------------------------------------------------------------------
create function public.block_user(p_target uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_target is null or p_target = v_uid or not exists (select 1 from public.profiles where id = p_target) then
    raise exception 'invalid target' using errcode = '22023';
  end if;
  insert into public.blocks (blocker_id, blocked_id) values (v_uid, p_target) on conflict do nothing;
  update public.matches set status = 'blocked', ended_at = now()
    where user_a = least(v_uid, p_target) and user_b = greatest(v_uid, p_target) and status = 'active';
end;
$$;

revoke all on function public.block_user(uuid) from public, anon;
grant execute on function public.block_user(uuid) to authenticated;

create function public.report_user(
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
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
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

  -- quem denunciou deixa de ver o card na descoberta (GK-6)
  insert into public.interactions (actor_id, target_id, type) values (v_uid, p_target, 'pass')
  on conflict (actor_id, target_id) do nothing;

  -- Evidência (US-26): cópia das mensagens do match é anexada aqui quando o chat existir (próximo PR).
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
  values (v_uid, 'report_created', 'reports', v_report::text, jsonb_build_object('category', p_category, 'context', p_context));
  return v_report;
end;
$$;

revoke all on function public.report_user(uuid, public.report_context, public.report_category, text) from public, anon;
grant execute on function public.report_user(uuid, public.report_context, public.report_category, text) to authenticated;

-- ---------------------------------------------------------------------------
-- RPC: restaurantes sugeridos para um match (US-15) — respeita preço, distância e restrições de ambos
-- sem revelar a um o que é privado do outro
-- ---------------------------------------------------------------------------
create function public.get_match_restaurants(p_match uuid)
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

revoke all on function public.get_match_restaurants(uuid) from public, anon;
grant execute on function public.get_match_restaurants(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS das novas tabelas: leitura direta mínima; escrita só pelas RPCs acima
-- ---------------------------------------------------------------------------
alter table public.interactions enable row level security;
alter table public.matches enable row level security;
alter table public.blocks enable row level security;
alter table public.reports enable row level security;
alter table public.report_evidence enable row level security;

revoke all on public.interactions, public.matches, public.blocks, public.reports, public.report_evidence
  from anon, authenticated;

-- matches não é legível direto: o status 'blocked' revelaria o bloqueio (BR-03). Use get_my_matches().
grant select on public.interactions, public.blocks, public.reports to authenticated;
grant update (status, handled_by) on public.reports to authenticated;
grant select on public.report_evidence to authenticated;

-- interações: só as que a pessoa fez (não revela quem curtiu você)
create policy interactions_select_own on public.interactions
  for select to authenticated using (actor_id = (select auth.uid()));


-- bloqueios: o bloqueado não sabe que foi bloqueado (BR-03)
create policy blocks_select_own on public.blocks
  for select to authenticated using (blocker_id = (select auth.uid()));

-- denúncias: quem denunciou vê a própria; admin vê e trata todas (US-27); denunciado nunca vê
create policy reports_select_own_or_admin on public.reports
  for select to authenticated using (reporter_id = (select auth.uid()) or (select private.is_admin()));
create policy reports_admin_update on public.reports
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy report_evidence_admin on public.report_evidence
  for select to authenticated using ((select private.is_admin()));
