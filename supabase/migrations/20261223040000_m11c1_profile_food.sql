-- M11-C1 — Perfil completo do candidato (banco). Plano: docs/PRODUCT/M11-PLANO.md §2; decisões D-26, D-28 e D-29.
--   * Visibilidade por campo do bloco "food" em profile_food_visibility (lista do que APARECE, opt-in):
--     cuisines, outing_styles, price_range, common_slots, common_favorites.
--   * Contas que já existem: nenhuma linha = tudo oculto (D-26 item 5). Sem preenchimento retroativo.
--   * Contas novas: cozinhas e estilos (D-28 item 1), agenda em comum e favoritos em comum (D-29; favoritos
--     continuam só com match) começam visíveis, com o mesmo aviso no cadastro (sai no M11-C2); preço desligado (D-26 item 4).
--   * Bloco "food" dentro do get_profile_card e do get_discovery_feed, com o mesmo can_view_profile e o mesmo
--     erro neutro profile_unavailable. Só a interseção é calculada no servidor; o app nunca recebe a agenda
--     bruta nem os favoritos do outro. Favoritos em comum só com match ativo (D-26 item 6), só restaurantes
--     ativos, no máximo 3. Restrições alimentares e gênero nunca entram.
--   * Denúncia com contexto `card`: a cópia do perfil passa a levar o bloco food visível na hora (§2.4 item 5).
-- Migração nova (Z-10): nenhuma migração mergeada é editada.

-- ---------------------------------------------------------------------------
-- 1. Visibilidade por campo (só o dono lê; escrita só pela RPC)
-- ---------------------------------------------------------------------------
create table public.profile_food_visibility (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  visible_fields text[] not null default '{}',
  updated_at timestamptz not null default now(),
  constraint food_visible_fields_known check (visible_fields <@ array['cuisines', 'outing_styles', 'price_range',
    'common_slots', 'common_favorites']::text[])
);

comment on table public.profile_food_visibility is
  'M11-C1: campos do bloco food com "Mostrar no perfil" ligado. Sem linha = nada aparece (contas anteriores ao M11, D-26).';

create trigger profile_food_visibility_set_updated_at
  before update on public.profile_food_visibility
  for each row execute function private.set_updated_at();

alter table public.profile_food_visibility enable row level security;
revoke all on public.profile_food_visibility from anon, authenticated;
grant select (profile_id, visible_fields, updated_at) on public.profile_food_visibility to authenticated;
create policy profile_food_visibility_select_own on public.profile_food_visibility
  for select to authenticated using (profile_id = (select auth.uid()));

-- Conta nova (D-28, D-29): cozinhas, estilos, agenda em comum e favoritos em comum visíveis; preço desligado (D-26). Só roda em INSERT: as contas que já
-- existiam quando esta migração foi aplicada ficam sem linha (tudo oculto).
create function private.on_profile_created_food_visibility()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profile_food_visibility (profile_id, visible_fields)
    values (new.id, array['common_favorites', 'common_slots', 'cuisines', 'outing_styles']::text[])
    on conflict (profile_id) do nothing;
  return null;
end;
$$;

revoke all on function private.on_profile_created_food_visibility() from public, anon, authenticated;

create trigger profiles_food_visibility_default
  after insert on public.profiles
  for each row execute function private.on_profile_created_food_visibility();

-- Exclusão pedida no app (status 'deleted'): a preferência some junto com o resto do perfil
create function private.on_profile_deleted_m11()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'deleted' and old.status <> 'deleted' then
    delete from public.profile_food_visibility where profile_id = new.id;
  end if;
  return null;
end;
$$;

revoke all on function private.on_profile_deleted_m11() from public, anon, authenticated;

create trigger profiles_m11_scrub_on_deleted
  after update of status on public.profiles
  for each row execute function private.on_profile_deleted_m11();

-- Substitui a lista de campos visíveis (US-86). '{}' oculta tudo. Revogar vale na próxima leitura do outro
-- (o card é montado na hora, sem cache). Erro: invalid_option. Devolve a lista gravada (ordenada).
create function public.set_food_visibility(p_visible text[])
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile_editor();
  v_list text[];
begin
  if p_visible is null or array_position(p_visible, null) is not null
     or not (p_visible <@ array['cuisines', 'outing_styles', 'price_range', 'common_slots', 'common_favorites']::text[]) then
    perform private.biz_error('invalid_option');
  end if;
  v_list := coalesce((select array_agg(distinct f order by f) from unnest(p_visible) f), '{}');
  insert into public.profile_food_visibility as t (profile_id, visible_fields) values (v_uid, v_list)
  on conflict (profile_id) do update set visible_fields = excluded.visible_fields;
  return v_list;
end;
$$;

revoke all on function public.set_food_visibility(text[]) from public, anon;
grant execute on function public.set_food_visibility(text[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Bloco food (US-83..US-87). Quem chama já conferiu can_view_profile do visualizador (o logado).
--    Defesa em profundidade: com bloqueio entre os dois, ou visualizador que não é usuário comum ativo,
--    devolve {}. Campo oculto = chave ausente. Na pré-visualização do próprio perfil não há "em comum".
--    Formato:
--      cuisines / outing_styles: [{key, label, common}] na ordem do catálogo (lista do dono, completa)
--      price_range: 1..4 (só se ligado)
--      common_slots: [{weekday, period}] — só a interseção, no máximo 3 (nunca a agenda inteira)
--      common_favorites: [{restaurant_id, name, neighborhood}] — só com match ativo, só ativos, no máximo 3
-- ---------------------------------------------------------------------------
create function private.profile_food_block(p_owner uuid, p_viewer uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_vis text[];
  v_self boolean := p_owner = p_viewer;
  v_matched boolean := false;
  fo public.food_profiles;
  fv public.food_profiles;
  v_out jsonb := '{}'::jsonb;
begin
  if p_owner is null or p_viewer is null then return '{}'::jsonb; end if;
  if not v_self and (
    (select private.is_blocked_between(p_owner, p_viewer))
    or not exists (select 1 from public.profiles p where p.id = p_viewer and p.platform_role = 'user' and p.status = 'active')
    or not exists (select 1 from public.profiles p where p.id = p_owner and p.platform_role = 'user' and p.status = 'active')
  ) then
    return '{}'::jsonb;
  end if;

  select visible_fields into v_vis from public.profile_food_visibility where profile_id = p_owner;
  if coalesce(cardinality(v_vis), 0) = 0 then return '{}'::jsonb; end if;
  select * into fo from public.food_profiles where profile_id = p_owner;
  if not v_self then
    select * into fv from public.food_profiles where profile_id = p_viewer;
    v_matched := exists (select 1 from public.matches m
      where m.user_a = least(p_owner, p_viewer) and m.user_b = greatest(p_owner, p_viewer) and m.status = 'active');
  end if;

  if 'cuisines' = any (v_vis) then
    v_out := v_out || jsonb_build_object('cuisines', coalesce((
      select jsonb_agg(jsonb_build_object('key', k.key, 'label', k.label,
               'common', not v_self and k.key = any (coalesce(fv.cuisines, '{}'))) order by k.position)
      from public.catalog_cuisines k where k.key = any (coalesce(fo.cuisines, '{}'))), '[]'::jsonb));
  end if;
  if 'outing_styles' = any (v_vis) then
    v_out := v_out || jsonb_build_object('outing_styles', coalesce((
      select jsonb_agg(jsonb_build_object('key', k.key, 'label', k.label,
               'common', not v_self and k.key = any (coalesce(fv.outing_styles, '{}'))) order by k.position)
      from public.catalog_outing_styles k where k.key = any (coalesce(fo.outing_styles, '{}'))), '[]'::jsonb));
  end if;
  if 'price_range' = any (v_vis) and fo.price_range is not null then
    v_out := v_out || jsonb_build_object('price_range', fo.price_range);
  end if;
  if 'common_slots' = any (v_vis) and not v_self then
    v_out := v_out || jsonb_build_object('common_slots', coalesce((
      select jsonb_agg(jsonb_build_object('weekday', s.weekday, 'period', s.period) order by s.weekday, s.period)
      from (select x.weekday, x.period from public.availability x
            join public.availability y on y.profile_id = p_viewer and y.weekday = x.weekday and y.period = x.period
            where x.profile_id = p_owner
            order by x.weekday, x.period limit 3) s), '[]'::jsonb));
  end if;
  if 'common_favorites' = any (v_vis) and v_matched then
    v_out := v_out || jsonb_build_object('common_favorites', coalesce((
      select jsonb_agg(jsonb_build_object('restaurant_id', r.id, 'name', r.name, 'neighborhood', r.neighborhood)
               order by r.name, r.id)
      from (select r.id, r.name, r.neighborhood from public.favorite_restaurants x
            join public.favorite_restaurants y on y.profile_id = p_viewer and y.restaurant_id = x.restaurant_id
            join public.restaurants r on r.id = x.restaurant_id and r.status = 'active'
            where x.profile_id = p_owner
            order by r.name, r.id limit 3) r), '[]'::jsonb));
  end if;
  return v_out;
end;
$$;

revoke all on function private.profile_food_block(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Card de um perfil (Descobrir, match ativo ou eu mesmo): + food. Mesmo portão e mesmo erro neutro.
--    Reescrita de 20261223000000_m9a1_profiles_likes.sql.
-- ---------------------------------------------------------------------------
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
  if p_profile is null or not (select private.is_regular_user()) or not (select private.can_view_profile(p_profile)) then
    perform private.biz_error('profile_unavailable');
  end if;
  return private.profile_public_card(p_profile)
    || jsonb_build_object('profile_id', p_profile,
         'display_name', (select display_name from public.profiles where id = p_profile),
         'food', private.profile_food_block(p_profile, v_uid));
end;
$$;

revoke all on function public.get_profile_card(uuid) from public, anon;
grant execute on function public.get_profile_card(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Feed: + coluna food (mesmo bloco do card, só para as linhas que saem). Colunas antigas preservadas.
--    Reescrita de 20261223010000_m9a2_icebreaker_game.sql; só a coluna food é nova.
-- ---------------------------------------------------------------------------
drop function public.get_discovery_feed(int);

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
  photo_paths text[],
  intent text,
  details jsonb,
  prompts jsonb,
  photos jsonb,
  liked_me jsonb,
  food jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_filter public.relationship_intent[];
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.profiles where id = v_uid and status = 'active' and platform_role = 'user') then
    raise exception 'profile not active' using errcode = '42501';
  end if;
  -- quem é amizade já só vê amizade: o filtro não se aplica
  select f.intents into v_filter from public.discovery_filters f
    where f.profile_id = v_uid
      and not exists (select 1 from public.food_profiles fp where fp.profile_id = v_uid and fp.relationship_intent = 'amizade');

  return query
  with candidates as (
    select p.id, p.display_name, case when p.bio_hidden_at is null then p.bio end as bio, pp.birth_date,
      private.compute_score(v_uid, p.id) as s
    from public.profiles p
    join public.profile_private pp on pp.profile_id = p.id
    join public.food_profiles fp on fp.profile_id = p.id
    where p.id <> v_uid
      and private.visible_candidate(v_uid, p.id)
      and (coalesce(cardinality(v_filter), 0) = 0 or fp.relationship_intent = any (v_filter))
      and not exists (select 1 from public.interactions i where i.actor_id = v_uid and i.target_id = p.id)
      and not exists (
        select 1 from public.matches m where m.user_a = least(v_uid, p.id) and m.user_b = greatest(v_uid, p.id)
      )
  ), enriched as (
    -- QA #40 P3: o card (respostas, detalhes, fotos) só é montado para as linhas que saem (depois do limit)
    select c.*,
      (select jsonb_build_object('comment', lc.comment, 'target_kind', lc.target_kind, 'target_ref', lc.target_ref,
                'target_removed', not private.like_target_exists(v_uid, lc.target_kind, lc.target_ref),
                'created_at', lc.created_at)
         from public.like_comments lc
         where lc.actor_id = c.id and lc.target_id = v_uid and lc.comment is not null and lc.hidden_at is null) as lm
    from candidates c
    where (c.s->>'within_radius')::boolean
  ), page as (
    select e.* from enriched e
    order by (e.lm is not null) desc, (e.lm->>'created_at')::timestamptz nulls last, (e.s->>'score')::int desc, e.id
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
  ), carded as (
    select pg.*, private.profile_public_card(pg.id) as card, private.profile_food_block(pg.id, v_uid) as food
    from page pg
  )
  select e.id, e.display_name,
    extract(year from age((now() at time zone 'America/Recife')::date, e.birth_date))::int,
    e.bio,
    (e.s->>'distance_km')::int,
    (e.s->>'score')::int,
    e.s->'reasons',
    (e.s->>'has_common_slot')::boolean,
    array(select ph.path from public.profile_photos ph where ph.profile_id = e.id order by ph.position),
    e.card->>'intent',
    e.card->'details',
    e.card->'prompts',
    e.card->'photos',
    e.lm,
    e.food
  from carded e
  order by (e.lm is not null) desc, (e.lm->>'created_at')::timestamptz nulls last, (e.s->>'score')::int desc, e.id;
end;
$$;

revoke all on function public.get_discovery_feed(int) from public, anon;
grant execute on function public.get_discovery_feed(int) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Denúncia: a cópia do perfil (contexto `card`) leva o bloco food visível na hora (§2.4 item 5).
--    Reescrita de 20261223010000_m9a2_icebreaker_game.sql; só a chave 'gastronomia' é nova.
-- ---------------------------------------------------------------------------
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
  m public.matches;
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
  if not (
    (select private.visible_candidate(v_uid, p_target))
    or exists (select 1 from public.matches where user_a = least(v_uid, p_target) and user_b = greatest(v_uid, p_target))
    or exists (select 1 from public.interactions where actor_id = v_uid and target_id = p_target)
    or exists (select 1 from public.like_comments where actor_id = p_target and target_id = v_uid)
  ) then
    raise exception 'target not visible' using errcode = '42501';
  end if;

  select id into v_match from public.matches where user_a = least(v_uid, p_target) and user_b = greatest(v_uid, p_target);

  insert into public.reports (reporter_id, reported_id, match_id, context, category, description)
  values (v_uid, p_target, v_match, p_context, p_category, nullif(btrim(p_description), ''))
  returning id into v_report;

  if v_match is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', x.id,
             'de', case when x.sender_id = v_uid then 'denunciante' when x.sender_id = p_target then 'denunciado' else 'removido' end,
             'texto', x.body,
             'em', x.created_at) order by x.id), '[]'::jsonb)
      into v_snapshot
      from public.messages x where x.match_id = v_match;
    insert into public.report_evidence (report_id, snapshot, kind) values (v_report, v_snapshot, 'mensagens');

    select * into m from public.matches where id = v_match;
    if exists (select 1 from public.icebreaker_games where match_id = v_match) then
      insert into public.report_evidence (report_id, snapshot, kind)
      select v_report, coalesce(jsonb_agg(jsonb_build_object(
          'pergunta', q.label,
          'enviada_por', case when g.sender_id = v_uid then 'denunciante' else 'denunciado' end,
          'revelada', g.revealed_at is not null,
          'resposta_denunciante', case when v_uid = m.user_a then g.answer_a else g.answer_b end,
          'resposta_denunciado', case when g.revealed_at is not null
            then (case when v_uid = m.user_a then g.answer_b else g.answer_a end) end,
          'em', g.created_at) order by g.created_at), '[]'::jsonb), 'jogo'
      from public.icebreaker_games g join public.catalog_icebreaker_questions q on q.key = g.question_key
      where g.match_id = v_match;
    end if;
  end if;

  if p_context = 'card' then
    insert into public.report_evidence (report_id, snapshot, kind)
    values (v_report, jsonb_build_object(
      'respostas', coalesce((
        select jsonb_agg(jsonb_build_object('id', a.id, 'pergunta', c.label, 'texto', a.answer_text,
                 'oculta', a.hidden_at is not null) order by a.position)
        from public.profile_prompt_answers a join public.catalog_profile_prompts c on c.key = a.prompt_key
        where a.profile_id = p_target), '[]'::jsonb),
      'profissao', (select profession from public.profile_details where profile_id = p_target),
      'bio', (select bio from public.profiles where id = p_target),
      -- M11-C1 (§2.4 item 5): o bloco food que quem denunciou via na hora (campos visíveis, interseções)
      'gastronomia', private.profile_food_block(p_target, v_uid),
      'comentario', (select jsonb_build_object('id', lc.id, 'texto', lc.comment, 'alvo', lc.target_kind, 'em', lc.created_at)
        from public.like_comments lc where lc.actor_id = p_target and lc.target_id = v_uid)
    ), 'perfil');

  end if;

  insert into public.interactions (actor_id, target_id, type) values (v_uid, p_target, 'pass')
  on conflict (actor_id, target_id) do nothing;

  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
  values (null, 'report_created', 'reports', v_report::text,
    jsonb_build_object('category', p_category, 'context', p_context, 'actor', 'usuario'));
  return v_report;
end;
$$;

revoke all on function public.report_user(uuid, public.report_context, public.report_category, text) from public, anon;
grant execute on function public.report_user(uuid, public.report_context, public.report_category, text) to authenticated;
