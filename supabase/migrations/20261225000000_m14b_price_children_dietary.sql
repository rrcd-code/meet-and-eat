-- M14-B — Faixas de preço múltiplas, filhos em 6 opções, restrições novas e filtro de restaurantes de quem vê.
-- Especificação: docs/PRODUCT/M14-MELHORIAS.md (§3, §4, §5, §9) e DECISION-LOG D-42..D-49.
-- Nunca edite migrações já mergeadas: esta só acrescenta colunas, converte dados e redefine (create or replace).
--
-- 1. Faixa de preço (D-42, R-P1): food_profiles.price_ranges smallint[] (1 a 4 valores distintos de 1 a 4,
--    ordenada pelo gatilho) substitui price_range: backfill array[price_range] e DROP da coluna antiga.
--    set_my_price_ranges (troca rápida do Descobrir, só conta 'active').
-- 2. Score (R-P5, D-49 Q1 "Só se as duas mostrarem"): `preco` só entra quando as duas pessoas têm `price_range`
--    em visible_fields; senão sai do numerador e do denominador. Faixa em comum = 1; sem faixa em comum,
--    1 - (menor distância)/3. Motivo "Faixa de preço em comum" só com interseção.
-- 3. get_match_restaurants: faixa (D47-01) e restrições (D48-01) só de quem vê; a tolerância ±1 cai.
-- 4. Bloco food devolve `price_ranges` (lista); a chave de visibilidade continua `price_range` (D-26).
-- 5. Cadastro, reativação e assert_active_profile_complete exigem price_ranges; exportação leva `faixas_preco`.
-- 6. Catálogo: 5 restrições (D-43) e 5 tags do cardápio.
-- 7. Filhos (D-44, D-47 Q2): conversão das 15 combinações (§5.2) com children_review, oculto herdado (R-F5),
--    plano oculto para terceiros enquanto children_review = 'tinha_sim' (QA68-R4) ou 'sem_resposta_filhos' (D-50),
--    confirm_children_plans
--    (só 'active'), set_profile_details com as 6 opções e sem tocar children_review, DROP de has_children.
--
-- Build antigo (D-49 Q4; defesa extra, o dono confirmou que não gerou APK): as colunas antigas são REMOVIDAS, não
-- espelhadas. Um app antigo que grave food_profiles.price_range recebe erro do PostgREST (PGRST204, coluna
-- inexistente) e um que leia recebe 42703; um que mande `has_children` (ou `aberto`/`ainda_nao_sei`) a
-- set_profile_details recebe P0001 invalid_option. Nada é gravado pela metade: cada chamada é uma transação.

-- ---------------------------------------------------------------------------
-- 1. Faixas de preço
alter table public.food_profiles add column price_ranges smallint[];
alter table public.food_profiles add constraint food_profiles_price_ranges_check check (
  price_ranges is null or (
    array_ndims(price_ranges) = 1 and cardinality(price_ranges) between 1 and 4
    and array_position(price_ranges, null) is null and price_ranges <@ array[1, 2, 3, 4]::smallint[]));

create or replace function private.validate_food_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.cuisines := coalesce((select array_agg(distinct c order by c) from unnest(new.cuisines) as c), '{}');
  new.outing_styles := coalesce((select array_agg(distinct s order by s) from unnest(new.outing_styles) as s), '{}');
  -- M14-B (R-P1): faixas de preço = lista de 1 a 4 valores distintos, gravada ordenada; nula só antes do cadastro.
  -- Lista vazia, valor repetido, nulo dentro da lista ou matriz de 2 dimensões são recusados (não corrigidos).
  if new.price_ranges is not null then
    if array_ndims(new.price_ranges) is distinct from 1 or array_position(new.price_ranges, null) is not null
       or cardinality(new.price_ranges) <> (select count(distinct x) from unnest(new.price_ranges) x) then
      raise exception 'invalid price ranges' using errcode = '22023';
    end if;
    new.price_ranges := (select array_agg(x order by x) from unnest(new.price_ranges) x);
  end if;
  if exists (
    select 1 from unnest(new.cuisines) as c
    where not exists (select 1 from public.catalog_cuisines k where k.key = c and k.active)
  ) then
    raise exception 'unknown cuisine' using errcode = '22023';
  end if;
  if exists (
    select 1 from unnest(new.outing_styles) as s
    where not exists (select 1 from public.catalog_outing_styles k where k.key = s and k.active)
  ) then
    raise exception 'unknown outing style' using errcode = '22023';
  end if;
  if cardinality(new.cuisines) > 10 or cardinality(new.outing_styles) > 7 then
    raise exception 'too many items' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- backfill sem mexer em updated_at nem reabrir a checagem de perfil ativo (dado igual, só o tipo muda)
alter table public.food_profiles disable trigger food_profiles_set_updated_at;
alter table public.food_profiles disable trigger food_profiles_active_check;
update public.food_profiles set price_ranges = array[price_range] where price_range is not null;
alter table public.food_profiles enable trigger food_profiles_set_updated_at;
alter table public.food_profiles enable trigger food_profiles_active_check;

alter table public.food_profiles drop column price_range;
-- o app grava a faixa direto na tabela (saveFood), como antes; o RLS (can_edit_own) continua valendo
grant select (price_ranges), insert (price_ranges), update (price_ranges) on public.food_profiles to authenticated;

-- ---------------------------------------------------------------------------
-- 7a. Filhos: coluna de revisão antes das funções que a leem
alter table public.profile_details add column children_review text
  check (children_review in ('sem_resposta_filhos', 'tinha_sim', 'tinha_nao'));
comment on column public.profile_details.children_review is
  'M14-B: o que a conversão de has_children/children_plans não representou (§5.2). Só a própria pessoa lê '
  '(get_my_profile_extras); vira nula em confirm_children_plans.';

-- ---------------------------------------------------------------------------
-- 2–5. Funções redefinidas

create or replace function private.assert_active_profile_complete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pid uuid := coalesce(new.profile_id, old.profile_id);
  v_status public.profile_status;
  v_photo_removed timestamptz;
begin
  select status, photo_removed_at into v_status, v_photo_removed from public.profiles where id = v_pid for update;
  if v_status is distinct from 'active' then
    return null;
  end if;
  if not exists (select 1 from public.profile_photos where profile_id = v_pid) and v_photo_removed is null then
    raise exception 'active profile needs at least one photo' using errcode = '23514';
  end if;
  if not exists (select 1 from public.availability where profile_id = v_pid) then
    raise exception 'active profile needs availability' using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.food_profiles
    where profile_id = v_pid and cardinality(cuisines) >= 3 and cardinality(outing_styles) >= 1
      and price_ranges is not null and relationship_intent is not null
  ) then
    raise exception 'active profile needs a complete food profile' using errcode = '23514';
  end if;
  return null;
end;
$$;

create or replace function public.complete_onboarding()
returns public.profile_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_missing text[] := '{}';
  v_status public.profile_status;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select status into v_status from public.profiles where id = v_uid for update;
  if v_status is distinct from 'pending_onboarding' then
    raise exception 'onboarding not allowed in status %', v_status using errcode = '42501';
  end if;

  if not exists (select 1 from public.profiles where id = v_uid and display_name is not null) then
    v_missing := array_append(v_missing, 'nome');
  end if;
  if not exists (select 1 from public.profile_photos where profile_id = v_uid) then
    v_missing := array_append(v_missing, 'foto');
  end if;
  if not exists (
    select 1 from public.profile_private
    where profile_id = v_uid and birth_date is not null and gender is not null and cardinality(seeking) > 0
  ) then
    v_missing := array_append(v_missing, 'dados_basicos');
  end if;
  if not exists (
    select 1 from public.consents
    where profile_id = v_uid and type in ('termos', 'privacidade') and revoked_at is null
    group by profile_id having count(distinct type) = 2
  ) then
    v_missing := array_append(v_missing, 'termos');
  end if;
  if not exists (
    select 1 from public.food_profiles
    where profile_id = v_uid and cardinality(cuisines) >= 3 and cardinality(outing_styles) >= 1
      and price_ranges is not null and relationship_intent is not null
  ) then
    v_missing := array_append(v_missing, 'gastronomia');
  end if;
  if not exists (select 1 from public.availability where profile_id = v_uid) then
    v_missing := array_append(v_missing, 'disponibilidade');
  end if;
  if not exists (select 1 from public.profile_prompt_answers where profile_id = v_uid and kind = 'texto') then
    v_missing := array_append(v_missing, 'respostas');
  end if;

  if v_missing = array['respostas'] then
    perform private.biz_error('prompt_required');
  end if;
  if cardinality(v_missing) > 0 then
    raise exception 'onboarding incomplete: %', array_to_string(v_missing, ',') using errcode = '22023';
  end if;

  update public.profiles set status = 'active', last_active_at = now() where id = v_uid;
  perform private.log_event(v_uid, 'onboarding_concluido', jsonb_build_object(
    'segundos', extract(epoch from now() - (select created_at from public.profiles where id = v_uid))::int));
  return 'active';
end;
$$;

create or replace function public.admin_reinstate_account(p_user_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_admin();
  v_note text := private.admin_note(p_note);
  v_role public.platform_role;
  v_before public.profile_status;
  v_after public.profile_status;
begin
  select platform_role, status into v_role, v_before from public.profiles where id = p_user_id for update;
  if v_before is distinct from 'suspended' then perform private.biz_error('not_suspended'); end if;
  v_after := case
    when v_role <> 'user' then 'active'
    when exists (select 1 from public.profile_photos where profile_id = p_user_id)
      and exists (select 1 from public.availability where profile_id = p_user_id)
      and exists (
        select 1 from public.food_profiles
        where profile_id = p_user_id and cardinality(cuisines) >= 3 and cardinality(outing_styles) >= 1
          and price_ranges is not null and relationship_intent is not null)
      and exists (
        select 1 from public.profile_private
        where profile_id = p_user_id and birth_date is not null and gender is not null and cardinality(seeking) > 0)
      then 'active'
    else 'pending_onboarding'
  end::public.profile_status;
  update public.profiles set status = v_after where id = p_user_id;
  perform private.admin_audit('account_reinstated', 'profiles', p_user_id::text,
    jsonb_build_object('before', v_before, 'after', v_after, 'note', v_note));
end;
$$;

create or replace function private.compute_score(viewer uuid, candidate uuid)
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
  v_cuisines text[]; v_styles text[]; v_slots int; v_slots_a int; v_slots_b int;
  v_first_slot record; v_dist double precision; v_limit int;
  c_gas double precision; c_est double precision; c_int double precision; c_disp double precision;
  c_preco double precision; c_dist double precision; total double precision; score int;
  parts jsonb; reasons jsonb;
  -- M11-C3 (D-30): campos do bloco food que o candidato deixou visíveis (sem linha = nada visível)
  v_vis text[];
  sh_cui boolean; sh_sty boolean; sh_slot boolean;
  -- M14-B (R-P5, D-49): a faixa só entra no score quando as DUAS pessoas deixam a faixa visível
  sh_price boolean;
  v_price_common boolean;
begin
  if not (select private.valid_score_weights(w)) then
    w := '{"gastronomia":35,"estilo_saida":20,"intencao":15,"disponibilidade":15,"preco":10,"distancia":5}';
  end if;
  select * into fa from public.food_profiles where profile_id = viewer;
  select * into fb from public.food_profiles where profile_id = candidate;
  select * into pa from public.profile_private where profile_id = viewer;
  select * into pb from public.profile_private where profile_id = candidate;
  v_vis := coalesce((select visible_fields from public.profile_food_visibility where profile_id = candidate), '{}');
  sh_cui := 'cuisines' = any (v_vis);
  sh_sty := 'outing_styles' = any (v_vis);
  sh_slot := 'common_slots' = any (v_vis);
  sh_price := 'price_range' = any (v_vis)
    and 'price_range' = any (coalesce((select visible_fields from public.profile_food_visibility
                                       where profile_id = viewer), '{}'));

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

  v_dist := private.distance_bucket(private.distance_km(pa.lat_rounded, pa.lng_rounded, pb.lat_rounded, pb.lng_rounded));
  v_limit := least(pa.radius_km, pb.radius_km);

  -- D-33 / M11C3-04: sem o bônus de favorito em comum (Pitch v3 previa +0,2); favoritos só depois do match
  c_gas := least(1, private.overlap_ratio(fa.cuisines, fb.cuisines));
  c_est := private.overlap_ratio(fa.outing_styles, fb.outing_styles);
  c_int := case
    when fa.relationship_intent is null or fb.relationship_intent is null then 0
    when fa.relationship_intent = fb.relationship_intent then 1
    when 'amizade' in (fa.relationship_intent, fb.relationship_intent) then 0
    when 'ainda_descobrindo' in (fa.relationship_intent, fb.relationship_intent) then 0.5
    else 0 end;
  c_disp := case when v_slots = 0 then 0 else v_slots::double precision / least(v_slots_a, v_slots_b) end;
  -- M14-B: faixa em comum = componente cheio; sem faixa em comum, cai com a menor distância entre as faixas
  v_price_common := coalesce(fa.price_ranges && fb.price_ranges, false);
  c_preco := case when fa.price_ranges is null or fb.price_ranges is null then 0
    when v_price_common then 1
    else 1 - (select min(abs(x - y)) from unnest(fa.price_ranges) x, unnest(fb.price_ranges) y) / 3.0 end;
  c_dist := case when v_dist is null or v_limit <= 0 or v_dist > v_limit then 0 else 1 - (v_dist - 3) / greatest(v_limit, 3)::double precision end;

  total := (w->>'gastronomia')::double precision + (w->>'estilo_saida')::double precision
    + (w->>'intencao')::double precision + (w->>'disponibilidade')::double precision
    + case when sh_price then (w->>'preco')::double precision else 0 end + (w->>'distancia')::double precision;
  -- R-P5: com a faixa oculta por qualquer lado, `preco` sai do numerador e do denominador (renormalização).
  -- Pesos só de preço com a faixa fora do par: score 0 (sem divisão por zero).
  if total <= 0 then total := 1; end if;

  parts := jsonb_build_array(
    jsonb_build_object('k', 'gastronomia', 'p', c_gas * (w->>'gastronomia')::double precision * 100 / total,
      't', case when sh_cui and cardinality(v_cuisines) > 0 then 'Vocês dois curtem ' || (
          select string_agg(k.label, ' e ' order by k.position) from (
            select label, position from public.catalog_cuisines where key = any (v_cuisines) and active
            order by position limit 2
          ) k)
        end),
    jsonb_build_object('k', 'estilo_saida', 'p', c_est * (w->>'estilo_saida')::double precision * 100 / total,
      't', case when sh_sty and cardinality(v_styles) > 0 then 'Mesmo estilo de saída: ' || (
          select lower(label) from public.catalog_outing_styles where key = any (v_styles) and active
          order by key limit 1) end),
    jsonb_build_object('k', 'intencao', 'p', c_int * (w->>'intencao')::double precision * 100 / total,
      't', case when fa.relationship_intent = fb.relationship_intent then 'Buscam o mesmo tipo de relação' end),
    jsonb_build_object('k', 'disponibilidade', 'p', c_disp * (w->>'disponibilidade')::double precision * 100 / total,
      't', case when sh_slot and v_slots > 0 then 'Ambos livres ' ||
        (array['domingo','segunda','terça','quarta','quinta','sexta','sábado'])[v_first_slot.weekday + 1] || ' ' ||
        case v_first_slot.period when 'manha' then 'de manhã' when 'tarde' then 'à tarde' else 'à noite' end end),
    jsonb_build_object('k', 'distancia', 'p', c_dist * (w->>'distancia')::double precision * 100 / total,
      't', case when c_dist >= 0.5 then 'Vocês estão perto' end)
  );

  if sh_price then
    parts := parts || jsonb_build_array(
      jsonb_build_object('k', 'preco', 'p', c_preco * (w->>'preco')::double precision * 100 / total,
        't', case when v_price_common then 'Faixa de preço em comum' end));
  end if;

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
    -- D-30: o selo "horário em comum" também vem da agenda; some junto com o motivo
    'has_common_slot', sh_slot and v_slots > 0,
    'distance_km', v_dist::int,
    'within_radius', v_dist is not null and v_dist <= v_limit
  );
end;
$$;

create or replace function private.profile_food_block(p_owner uuid, p_viewer uuid)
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
      from public.catalog_cuisines k where k.key = any (coalesce(fo.cuisines, '{}')) and k.active), '[]'::jsonb));
  end if;
  if 'outing_styles' = any (v_vis) then
    v_out := v_out || jsonb_build_object('outing_styles', coalesce((
      select jsonb_agg(jsonb_build_object('key', k.key, 'label', k.label,
               'common', not v_self and k.key = any (coalesce(fv.outing_styles, '{}'))) order by k.position)
      from public.catalog_outing_styles k where k.key = any (coalesce(fo.outing_styles, '{}')) and k.active), '[]'::jsonb));
  end if;
  -- M14-B: a chave de visibilidade continua `price_range`; o bloco devolve a lista `price_ranges`
  if 'price_range' = any (v_vis) and fo.price_ranges is not null then
    v_out := v_out || jsonb_build_object('price_ranges', to_jsonb(fo.price_ranges));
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

create or replace function public.get_match_restaurants(p_match uuid)
returns table (restaurant_id uuid, name text, neighborhood text, address text, reason text, cover_path text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_a uuid; v_b uuid;
  fa public.food_profiles; fb public.food_profiles;
  fv public.food_profiles;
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
  -- M14-B: faixa de preço (D47-01) e restrições (D48-01) só de quem está vendo; as da outra pessoa não entram,
  -- para ninguém deduzir a faixa ou uma restrição do outro pela lista
  select * into fv from public.food_profiles where profile_id = v_uid;
  v_restrictions := coalesce((select d.restrictions from public.dietary_private d where d.profile_id = v_uid), '{}');

  return query
  select r.id, r.name, r.neighborhood, r.address,
    case
      when exists (select 1 from public.favorite_restaurants f where f.restaurant_id = r.id and f.profile_id = v_a)
       and exists (select 1 from public.favorite_restaurants f where f.restaurant_id = r.id and f.profile_id = v_b)
        then 'Favorito de vocês dois'
      when r.cuisines && fa.cuisines and r.cuisines && fb.cuisines then 'Combina com o gosto de vocês dois'
      else 'Combina com o perfil de vocês'
    end,
    (select c.path from public.restaurant_covers c where c.restaurant_id = r.id)
  from public.restaurants r
  where r.status = 'active'
    and r.dietary_options @> v_restrictions
    and (fv.price_ranges is null or r.price_range = any (fv.price_ranges))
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

create or replace function public.admin_export_user_data(p_user_id uuid, p_note text)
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
        'faixas_preco', f.price_ranges, 'intencao', f.relationship_intent)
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
        'altura_cm', d.height_cm, 'signo', d.sign, 'planos_filhos', d.children_plans,
        'profissao', d.profession, 'escolaridade', d.education, 'campos_ocultos', d.hidden_fields,
        'profissao_oculta_pela_moderacao_em', d.profession_hidden_at)
        -- M14-B (M14-24b): revisão de filhos só enquanto existir
        || case when d.children_review is not null then jsonb_build_object('revisao_filhos', d.children_review)
           else '{}'::jsonb end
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

-- Troca rápida da faixa (R-P2, R-P7): grava a mesma faixa do perfil. Só conta 'active' (M14-10; quem está no
-- cadastro usa o próprio cadastro). Sem limite de trocas: com a R-P5 e a D47-01 trocar não revela dado de ninguém.
create function public.set_my_price_ranges(p_ranges smallint[])
returns smallint[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_out smallint[];
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  perform private.require_active_user();
  if p_ranges is null or array_ndims(p_ranges) is distinct from 1 or cardinality(p_ranges) not between 1 and 4
     or array_position(p_ranges, null) is not null or not (p_ranges <@ array[1, 2, 3, 4]::smallint[])
     or cardinality(p_ranges) <> (select count(distinct x) from unnest(p_ranges) x) then
    perform private.biz_error('invalid_option');
  end if;
  update public.food_profiles set price_ranges = p_ranges where profile_id = v_uid
    returning price_ranges into v_out;
  if v_out is null then raise exception 'food profile not found' using errcode = 'P0002'; end if;
  return v_out;
end;
$$;
revoke all on function public.set_my_price_ranges(smallint[]) from public, anon;
grant execute on function public.set_my_price_ranges(smallint[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Catálogo (D-43; chaves e tags PROPOSTA): estilos depois de kosher, alergias junto das alergias
update public.catalog_dietary_restrictions c set position = v.p
from (values ('alergia_frutos_do_mar', 9), ('alergia_amendoim', 10)) as v (k, p) where c.key = v.k;
insert into public.catalog_dietary_restrictions (key, label, position) values
  ('pescetariano', 'Pescetariano', 7),
  ('sem_acucar', 'Sem açúcar', 8),
  ('alergia_peixe', 'Alergia a peixe', 11),
  ('alergia_soja', 'Alergia a soja', 12),
  ('alergia_castanhas', 'Alergia a castanhas e nozes', 13);

update public.catalog_menu_tags c set position = v.p
from (values ('apimentado', 14), ('para_compartilhar', 15)) as v (k, p) where c.key = v.k;
insert into public.catalog_menu_tags (key, label, dietary_restriction_key, position) values
  ('pescetariano', 'Pescetariano', 'pescetariano', 9),
  ('sem_acucar', 'Sem açúcar', 'sem_acucar', 10),
  ('sem_peixe', 'Sem peixe', 'alergia_peixe', 11),
  ('sem_soja', 'Sem soja', 'alergia_soja', 12),
  ('sem_castanhas', 'Sem castanhas e nozes', 'alergia_castanhas', 13);

-- ---------------------------------------------------------------------------
-- 7b. Filhos: conversão (§5.2), uma vez, sobre os valores originais, antes de trocar os checks
alter table public.profile_details drop constraint profile_details_children_plans_check;
alter table public.profile_details drop constraint hidden_fields_known;
alter table public.profile_details disable trigger profile_details_set_updated_at;
update public.profile_details set
  children_plans = case
    when has_children = 'sim' and children_plans = 'quero' then 'tenho_quero_mais'
    when has_children = 'sim' and children_plans = 'nao_quero' then 'tenho_nao_quero_mais'
    when children_plans in ('aberto', 'ainda_nao_sei') then 'talvez_futuro'
    else children_plans end,
  children_review = case
    when has_children = 'sim' and (children_plans is null or children_plans in ('aberto', 'ainda_nao_sei'))
      then 'tinha_sim'
    when has_children = 'nao' and children_plans is null then 'tinha_nao'
    when has_children is null and children_plans is not null then 'sem_resposta_filhos'
    end,
  -- R-F5: se has_children OU children_plans estava oculto, o valor novo fica oculto; has_children sai da lista
  hidden_fields = coalesce((select array_agg(distinct h order by h) from unnest(
      array_remove(hidden_fields, 'has_children')
      || case when hidden_fields && array['has_children', 'children_plans'] then array['children_plans']
         else '{}'::text[] end) h), '{}')
where has_children is not null or children_plans is not null or hidden_fields && array['has_children'];
alter table public.profile_details enable trigger profile_details_set_updated_at;

alter table public.profile_details drop column has_children;
alter table public.profile_details add constraint profile_details_children_plans_check check (children_plans in (
  'quero', 'nao_quero', 'tenho_quero_mais', 'tenho_nao_quero_mais', 'talvez_futuro', 'prefiro_nao_dizer'));
alter table public.profile_details add constraint hidden_fields_known check (hidden_fields <@ array['drinking',
  'smoking', 'exercise', 'height_cm', 'sign', 'children_plans', 'profession', 'education']::text[]);

create or replace function private.profile_public_card(p_owner uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'intent', (select f.relationship_intent from public.food_profiles f where f.profile_id = p_owner),
    'details', coalesce((
      select jsonb_strip_nulls(jsonb_build_object(
        'drinking', case when not 'drinking' = any (d.hidden_fields) then d.drinking end,
        'smoking', case when not 'smoking' = any (d.hidden_fields) then d.smoking end,
        'exercise', case when not 'exercise' = any (d.hidden_fields) then d.exercise end,
        'height_cm', case when not 'height_cm' = any (d.hidden_fields) then d.height_cm end,
        'sign', case when not 'sign' = any (d.hidden_fields) then d.sign end,
        -- M14-B: com children_review = 'tinha_sim' (QA68-R4) ou 'sem_resposta_filhos' (D-50, dono: "Esconder até a
        -- pessoa confirmar") o plano fica oculto para terceiros até confirm_children_plans
        'children_plans', case when not 'children_plans' = any (d.hidden_fields)
          and coalesce(d.children_review not in ('tinha_sim', 'sem_resposta_filhos'), true) then d.children_plans end,
        'profession', case when not 'profession' = any (d.hidden_fields) and d.profession_hidden_at is null
          then d.profession end,
        'education', case when not 'education' = any (d.hidden_fields) then d.education end))
      from public.profile_details d where d.profile_id = p_owner), '{}'::jsonb),
    'prompts', coalesce((
      select jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'id', a.id, 'prompt_key', a.prompt_key, 'prompt', c.label, 'position', a.position, 'kind', a.kind,
          'answer', a.answer_text)) order by a.position)
      from public.profile_prompt_answers a
      join public.catalog_profile_prompts c on c.key = a.prompt_key
      where a.profile_id = p_owner and a.hidden_at is null), '[]'::jsonb),
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object('id', ph.id, 'path', ph.path, 'position', ph.position) order by ph.position)
      from public.profile_photos ph where ph.profile_id = p_owner), '[]'::jsonb)
  );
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
        'sign', d.sign, 'children_plans', d.children_plans,
        'profession', d.profession, 'education', d.education)
      from public.profile_details d where d.profile_id = v_uid), '{}'::jsonb),
    -- M14-B: aviso de revisão de filhos (só a própria pessoa lê; nulo = sem aviso)
    'children_review', (select children_review from public.profile_details where profile_id = v_uid),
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

create or replace function public.set_profile_details(p_details jsonb, p_hidden text[] default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile_editor();
  d jsonb := coalesce(p_details, '{}'::jsonb);
  k text;
  v_height int;
  v_prof text;
  v_old public.profile_details;
  v_opts constant jsonb := jsonb_build_object(
    'drinking', jsonb_build_array('nunca', 'as_vezes', 'frequente'),
    'smoking', jsonb_build_array('nunca', 'as_vezes', 'frequente'),
    'exercise', jsonb_build_array('nunca', 'as_vezes', 'frequente'),
    'sign', jsonb_build_array('aries', 'touro', 'gemeos', 'cancer', 'leao', 'virgem', 'libra', 'escorpiao',
      'sagitario', 'capricornio', 'aquario', 'peixes'),
    -- M14-B (D44-01, D47-02): 6 opções; o campo "Tem filhos" e as opções antigas deixam de existir
    'children_plans', jsonb_build_array('quero', 'nao_quero', 'tenho_quero_mais', 'tenho_nao_quero_mais',
      'talvez_futuro', 'prefiro_nao_dizer'),
    'education', jsonb_build_array('medio', 'tecnico', 'superior_cursando', 'superior', 'pos_graduacao'));
begin
  if jsonb_typeof(d) <> 'object' then perform private.biz_error('invalid_option'); end if;
  for k in select jsonb_object_keys(d) loop
    if k not in ('drinking', 'smoking', 'exercise', 'height_cm', 'sign', 'children_plans',
                 'profession', 'education') then
      perform private.biz_error('invalid_option');
    end if;
    if v_opts ? k and jsonb_typeof(d -> k) <> 'null'
       and (jsonb_typeof(d -> k) <> 'string' or not (v_opts -> k) ? (d ->> k)) then
      perform private.biz_error('invalid_option');
    end if;
  end loop;
  if coalesce(jsonb_typeof(d -> 'height_cm'), 'null') <> 'null' then
    if jsonb_typeof(d -> 'height_cm') <> 'number' or (d ->> 'height_cm')::numeric <> trunc((d ->> 'height_cm')::numeric)
       or (d ->> 'height_cm')::numeric not between 120 and 230 then
      perform private.biz_error('height_invalid');
    end if;
    v_height := (d ->> 'height_cm')::int;
  end if;
  if coalesce(jsonb_typeof(d -> 'profession'), 'null') <> 'null' then
    if jsonb_typeof(d -> 'profession') <> 'string' then perform private.biz_error('profession_invalid'); end if;
    v_prof := private.clean_user_text(d ->> 'profession', 2, 40, 'profession_invalid');
  end if;
  if p_hidden is not null and not (p_hidden <@ array['drinking', 'smoking', 'exercise', 'height_cm', 'sign',
      'children_plans', 'profession', 'education']::text[]) then
    perform private.biz_error('invalid_option');
  end if;

  select * into v_old from public.profile_details where profile_id = v_uid for update;
  insert into public.profile_details as t (profile_id, drinking, smoking, exercise, height_cm, sign,
    children_plans, profession, education, hidden_fields)
  values (v_uid, d ->> 'drinking', d ->> 'smoking', d ->> 'exercise', v_height, d ->> 'sign',
    d ->> 'children_plans', v_prof, d ->> 'education',
    case when p_hidden is null then coalesce(v_old.hidden_fields, '{}')
      else coalesce((select array_agg(distinct h order by h) from unnest(p_hidden) h), '{}') end)
  on conflict (profile_id) do update set
    drinking = excluded.drinking, smoking = excluded.smoking, exercise = excluded.exercise,
    height_cm = excluded.height_cm, sign = excluded.sign,
    children_plans = excluded.children_plans, profession = excluded.profession, education = excluded.education,
    hidden_fields = excluded.hidden_fields;
  -- profissão nova/alterada de quem está em revisão (ou já ocultada antes): nasce oculta (M9A1-03)
  update public.profile_details
    set profession_hidden_at = now(), profession_hidden_note = 'pendente de revisão'
    where profile_id = v_uid and profession is not null and profession_hidden_at is null
      and profession is distinct from v_old.profession and private.needs_review(v_uid, profession);
  -- profissão oculta e alterada: continua oculta, agora pendente de revisão (fila do admin)
  update public.profile_details
    set profession_hidden_by = null, profession_hidden_note = 'pendente de revisão'
    where profile_id = v_uid and profession_hidden_at is not null and profession is not null
      and profession is distinct from v_old.profession;
    -- QA #40 P1: trocar a profissão NUNCA reexibe; a ocultação da moderação fica até o admin reexibir
end;
$$;

-- Confirmação do campo de filhos (GK68-9, QA68-S3): grava o valor (o atual ou um novo; nulo = em branco) e zera
-- children_review numa só transação. É a ÚNICA escrita dos botões "Está certo" e do salvar do fluxo "Revisar";
-- set_profile_details não zera a revisão (salvar outro detalhe não confirma o de filhos). Só conta 'active'.
create function public.confirm_children_plans(p_value text)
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
  if p_value is not null and p_value not in ('quero', 'nao_quero', 'tenho_quero_mais', 'tenho_nao_quero_mais',
      'talvez_futuro', 'prefiro_nao_dizer') then
    perform private.biz_error('invalid_option');
  end if;
  insert into public.profile_details as t (profile_id, children_plans) values (v_uid, p_value)
  on conflict (profile_id) do update set children_plans = excluded.children_plans, children_review = null;
end;
$$;
revoke all on function public.confirm_children_plans(text) from public, anon;
grant execute on function public.confirm_children_plans(text) to authenticated;

notify pgrst, 'reload schema';
