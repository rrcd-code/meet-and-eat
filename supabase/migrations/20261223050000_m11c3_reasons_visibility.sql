-- M11-C3 — Os motivos do Descobrir respeitam o "Mostrar no perfil" (banco). Decisão D-30 (OQ-M11-13, 2026-12-23):
-- "Sim, esconder também". Plano: docs/PRODUCT/M11-PLANO.md §2; base: 20261223040000_m11c1_profile_food.sql.
--   * Cada motivo do score sai de um campo do bloco food e só chega a quem vê se o DONO do perfil exibido
--     (o candidato) deixou esse campo visível (M11C3-01, PROPOSTA). É a mesma regra do bloco food (vale o
--     controle de cada dono, não do par): o motivo só revela ao visualizador dados do candidato, porque a parte
--     do visualizador ele já conhece. Quem oculta continua protegido, porque, quando é ele o candidato no feed
--     do outro, os motivos sobre ele somem. Esconder também quando o visualizador ocultou (regra "qualquer
--     lado") tiraria o motivo, mas o bloco food do candidato continuaria mostrando a mesma interseção.
--       cuisines ........ "Vocês dois curtem ..."
--       outing_styles ... "Mesmo estilo de saída: ..."
--       common_slots .... "Ambos livres ..." e a coluna has_common_slot do feed
--       price_range ..... "Mesma faixa de preço"
--     Favoritos (D-33, substitui a D-31): o feed nunca usa favoritos, nem no motivo nem no score. O motivo
--     "Vocês têm restaurante favorito em comum" e o bônus de +0,2 no componente gastronômico saíram, porque
--     quem vê pode favoritar um restaurante por vez e reler o feed até descobrir quais são os do candidato
--     (GK56-1). O feed só mostra quem ainda não deu match; favoritos em comum ficam no bloco food, com match
--     ativo (D-26). Sem o bônus no score, o número e a ordem também deixam de revelar favoritos (M11C3-04).
--     Intenção e distância não mudam: já aparecem no card para todos.
--   * Sem linha em profile_food_visibility (contas anteriores ao M11-C1, D-26) = tudo oculto = sem esses motivos.
--   * Fora os favoritos, o score e a ordem do feed continuam usando cozinhas, estilos, preço e agenda, mesmo
--     ocultos (M11C3-02, PROPOSTA, risco registrado): quem vê pode trocar os próprios gostos e comparar o score
--     para inferir um campo oculto. OPEN QUESTION OQ-M11-15 para o dono.
--   * Revogar vale na próxima leitura (o score é calculado a cada chamada, sem cache).
--   * GK53-1: itens desativados no catálogo (catalog_cuisines/catalog_outing_styles.active = false) saem do bloco
--     food e dos rótulos dos motivos.
-- Migração nova (Z-10): nenhuma migração mergeada é editada. get_discovery_feed não muda (só lê compute_score).

-- ---------------------------------------------------------------------------
-- 1. Score: motivos condicionados ao "Mostrar no perfil" do candidato (D-30) e catálogo ativo (GK53-1).
--    Reescrita de 20261223000000_m9a1_profiles_likes.sql; pesos e componentes iguais, menos o bônus de favorito (D-33).
-- ---------------------------------------------------------------------------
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
  sh_cui boolean; sh_sty boolean; sh_slot boolean; sh_price boolean;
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
  sh_price := 'price_range' = any (v_vis);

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
  c_preco := case when fa.price_range is null or fb.price_range is null then 0
    else 1 - abs(fa.price_range - fb.price_range) / 3.0 end;
  c_dist := case when v_dist is null or v_limit <= 0 or v_dist > v_limit then 0 else 1 - (v_dist - 3) / greatest(v_limit, 3)::double precision end;

  total := (w->>'gastronomia')::double precision + (w->>'estilo_saida')::double precision
    + (w->>'intencao')::double precision + (w->>'disponibilidade')::double precision
    + (w->>'preco')::double precision + (w->>'distancia')::double precision;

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
    jsonb_build_object('k', 'preco', 'p', c_preco * (w->>'preco')::double precision * 100 / total,
      't', case when sh_price and fa.price_range = fb.price_range then 'Mesma faixa de preço' end),
    jsonb_build_object('k', 'distancia', 'p', c_dist * (w->>'distancia')::double precision * 100 / total,
      't', case when c_dist >= 0.5 then 'Vocês estão perto' end)
  );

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

revoke all on function private.compute_score(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Bloco food: só itens ativos do catálogo (GK53-1). Reescrita de 20261223040000_m11c1_profile_food.sql;
--    só os filtros `k.active` são novos.
-- ---------------------------------------------------------------------------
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
