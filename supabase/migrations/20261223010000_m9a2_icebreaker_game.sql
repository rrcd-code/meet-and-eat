-- Marco 9 · M9-A2 (backend): jogo de perguntas com revelação (US-66..US-69, C-4) e neutralização do áudio.
-- D-23 (dono, 2026-12-23, CONFIRMADO): a resposta em ÁUDIO sai por enquanto — lançamos só com respostas escritas;
-- volta apenas com conversão (transcodificação) no servidor, que é paga e precisa de aprovação. O trabalho de áudio
-- (finalize-profile-audio, audio-url, storage-janitor, buckets, fila) está preservado no branch
-- archive/m9-audio-d346e64. Esta migração tira do esquema do M9-A1 tudo o que dependia de áudio.
-- Requisitos: docs/PRODUCT/D21-PERFIS-E-QUEBRA-GELO.md. CONFIRMADO: C-4; resto PROPOSTA do doc.

-- ---------------------------------------------------------------------------
-- 1. Regras do jogo (PROPOSTA, OQ-D21-10): 1 aberta / 3 por dia / 7 dias
-- ---------------------------------------------------------------------------
update public.app_config
  set value = (value - 'audio_url_seconds') || '{"game_open_per_match":1,"game_per_day_per_match":3,"game_expiry_days":7}'
  where key = 'profile_rules';

create or replace function private.profile_rule(p_key text)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    ((select value from public.app_config where key = 'profile_rules') ->> p_key)::int,
    case p_key when 'daily_like_limit' then 25 when 'prompt_answer_max_chars' then 200
      when 'like_comment_max_chars' then 140 when 'game_open_per_match' then 1
      when 'game_per_day_per_match' then 3 when 'game_expiry_days' then 7 end);
$$;

-- D-23: profile_rules não aceita mais a chave do link de áudio (GK #41 P3-GK1). Reescrita do M9-A1.
create or replace function private.validate_app_config()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  k text;
begin
  if new.key = 'score_weights' and not private.valid_score_weights(new.value) then
    raise exception 'invalid score weights' using errcode = '22023';
  end if;
  if new.key in ('retention_events_months', 'retention_reservations_months') and not (
    jsonb_typeof(new.value) = 'number' and (new.value #>> '{}')::numeric = trunc((new.value #>> '{}')::numeric)
    and (new.value #>> '{}')::numeric between 1 and 120
  ) then
    raise exception 'invalid retention period' using errcode = '22023';
  end if;
  if new.key = 'retention_deleted_archive_days' and not (
    jsonb_typeof(new.value) = 'number' and (new.value #>> '{}')::numeric = trunc((new.value #>> '{}')::numeric)
    and (new.value #>> '{}')::numeric between 1 and 3650
  ) then
    raise exception 'invalid retention period' using errcode = '22023';
  end if;
  if new.key = 'surprise_rules' then
    if jsonb_typeof(new.value) <> 'object' then raise exception 'invalid surprise rules' using errcode = '22023'; end if;
    foreach k in array array['create_min_hours', 'invitee_max_hours', 'invitee_min_hours_before',
        'restaurant_min_hours_before', 'revoke_min_hours_before', 'per_user_30_days', 'notes_retention_days'] loop
      if jsonb_typeof(new.value -> k) is distinct from 'number'
         or (new.value ->> k)::numeric <> trunc((new.value ->> k)::numeric)
         or (new.value ->> k)::numeric not between 1 and 720 then
        raise exception 'invalid surprise rules' using errcode = '22023';
      end if;
    end loop;
    if (new.value ->> 'invitee_min_hours_before')::int < (new.value ->> 'restaurant_min_hours_before')::int
       or (new.value ->> 'restaurant_min_hours_before')::int < (new.value ->> 'revoke_min_hours_before')::int
       or (new.value ->> 'create_min_hours')::int <= (new.value ->> 'invitee_min_hours_before')::int then
      raise exception 'invalid surprise rules' using errcode = '22023';
    end if;
  end if;
  -- M9: regras do perfil/curtidas (e do jogo/áudio no M9-A2): objeto só com chaves conhecidas, inteiros 1–1000
  if new.key = 'profile_rules' then
    if jsonb_typeof(new.value) <> 'object' then raise exception 'invalid profile rules' using errcode = '22023'; end if;
    for k in select jsonb_object_keys(new.value) loop
      if k not in ('daily_like_limit', 'prompt_answer_max_chars', 'like_comment_max_chars',
                   'game_open_per_match', 'game_per_day_per_match', 'game_expiry_days')
         or jsonb_typeof(new.value -> k) <> 'number'
         or (new.value ->> k)::numeric <> trunc((new.value ->> k)::numeric)
         or (new.value ->> k)::numeric not between 1 and 1000
         -- nunca acima do CHECK da coluna (QA #40 P2): comentário ≤ 140 (like_comments.comment), resposta 2–1000
         or (k = 'like_comment_max_chars' and (new.value ->> k)::numeric > 140)
         or (k = 'prompt_answer_max_chars' and (new.value ->> k)::numeric < 2) then
        raise exception 'invalid profile rules' using errcode = '22023';
      end if;
    end loop;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. D-23: sem resposta em áudio. Só texto nas respostas; curtida não mira áudio; nenhuma RPC expõe áudio.
--    (Sem usuários reais: linhas de áudio de teste, se houver, são apagadas.)
-- ---------------------------------------------------------------------------
delete from public.like_comments where target_kind = 'audio';
alter table public.like_comments drop constraint like_comments_target_kind_check;
alter table public.like_comments add constraint like_comments_target_kind_check check (target_kind in ('foto', 'resposta'));

delete from public.profile_prompt_answers where kind <> 'texto';
drop index public.profile_prompt_answers_one_audio;
alter table public.profile_prompt_answers drop constraint answer_shape;
alter table public.profile_prompt_answers drop constraint answer_audio_path_owner;
alter table public.profile_prompt_answers drop column audio_path, drop column audio_duration_ms;
alter table public.profile_prompt_answers drop constraint profile_prompt_answers_kind_check;
alter table public.profile_prompt_answers add constraint profile_prompt_answers_kind_check check (kind = 'texto');
alter table public.profile_prompt_answers add constraint answer_shape check (
  answer_text is not null and char_length(answer_text) between 2 and 1000);

-- Reescritas de 20261223000000_m9a1_profiles_likes.sql sem áudio (D-23)
create or replace function private.like_target_exists(p_owner uuid, p_kind text, p_ref uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case p_kind
    when 'foto' then exists (select 1 from public.profile_photos where id = p_ref and profile_id = p_owner)
    when 'resposta' then exists (select 1 from public.profile_prompt_answers
      where id = p_ref and profile_id = p_owner and hidden_at is null)
    else false end;
$$;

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
        'has_children', case when not 'has_children' = any (d.hidden_fields) then d.has_children end,
        'children_plans', case when not 'children_plans' = any (d.hidden_fields) then d.children_plans end,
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
  liked_me jsonb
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
    select pg.*, private.profile_public_card(pg.id) as card from page pg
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
    e.lm
  from carded e
  order by (e.lm is not null) desc, (e.lm->>'created_at')::timestamptz nulls last, (e.s->>'score')::int desc, e.id;
end;
$$;

revoke all on function public.get_discovery_feed(int) from public, anon;
grant execute on function public.get_discovery_feed(int) to authenticated;

create or replace function public.interact(
  p_target uuid,
  p_type public.interaction_type,
  p_like_target_kind text default null,
  p_like_target_ref uuid default null,
  p_comment text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_limit int := coalesce(((select value from public.app_config where key = 'limits') ->> 'likes_per_minute')::int, 30);
  v_daily int := private.profile_rule('daily_like_limit');
  v_comment text;
  v_used int;
  v_match uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_target is null or p_type is null then raise exception 'invalid input' using errcode = '22023'; end if;
  if p_type = 'pass' and (p_like_target_kind is not null or p_like_target_ref is not null or p_comment is not null) then
    raise exception 'invalid input' using errcode = '22023';
  end if;
  -- QA #40 P2: erro único e neutro para qualquer recusa de elegibilidade (amizade, raio, gênero, bloqueio, conta),
  -- mesma checagem e mesmo caminho: não revela grupo de intenção nem proximidade (o "not_eligible" do US-55 é este)
  if not (select private.visible_candidate(v_uid, p_target)) then
    raise exception 'target not available' using errcode = '42501';
  end if;

  if p_like_target_kind is not null or p_like_target_ref is not null or p_comment is not null then
    if p_like_target_kind is null or p_like_target_kind not in ('foto', 'resposta') then
      perform private.biz_error('invalid_option');
    end if;
    if p_like_target_ref is null or not private.like_target_exists(p_target, p_like_target_kind, p_like_target_ref) then
      perform private.biz_error('like_target_invalid');
    end if;
    if p_comment is not null then
      v_comment := private.clean_user_text(p_comment, 1, least(private.profile_rule('like_comment_max_chars'), 140), 'comment_invalid');
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 4));
  if (select count(*) from public.interactions where actor_id = v_uid and created_at > now() - interval '1 minute') >= v_limit then
    raise exception 'rate limit' using errcode = '53400';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(least(v_uid, p_target)::text || greatest(v_uid, p_target)::text, 3));

  insert into public.interactions (actor_id, target_id, type) values (v_uid, p_target, p_type)
  on conflict (actor_id, target_id) do nothing;
  if not found then
    raise exception 'already interacted' using errcode = '23505';
  end if;

  if p_type = 'like' then
    -- contador do dia de Recife com trava de linha; acima do limite a transação inteira é desfeita
    insert into public.daily_like_counters as c (profile_id, day, used)
    values (v_uid, private.recife_day(now()), 1)
    on conflict (profile_id, day) do update set used = c.used + 1 where c.used < v_daily
    returning c.used into v_used;
    if v_used is null or v_used > v_daily then
      perform private.biz_error('daily_like_limit');
    end if;
    if p_like_target_kind is not null then
      -- comentário de quem está em revisão (ou já ocultado antes) nasce oculto, pendente (M9A1-03)
      insert into public.like_comments (actor_id, target_id, target_kind, target_ref, comment, hidden_at, hidden_note)
      values (v_uid, p_target, p_like_target_kind, p_like_target_ref, v_comment,
        case when v_comment is not null and private.needs_review(v_uid, v_comment) then now() end,
        case when v_comment is not null and private.needs_review(v_uid, v_comment) then 'pendente de revisão' end);
    end if;
  end if;

  if p_type = 'like' and exists (
    select 1 from public.interactions where actor_id = p_target and target_id = v_uid and type = 'like'
  ) then
    insert into public.matches (user_a, user_b) values (least(v_uid, p_target), greatest(v_uid, p_target))
    on conflict (user_a, user_b) do nothing
    returning id into v_match;
    if v_match is null then
      select id into v_match from public.matches where user_a = least(v_uid, p_target) and user_b = greatest(v_uid, p_target);
    else
      perform private.log_event(v_uid, 'match', '{}'::jsonb);
      perform private.log_event(p_target, 'match', '{}'::jsonb);
    end if;
  end if;

  update public.profiles set last_active_at = now() where id = v_uid;
  return v_match;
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
  perform private.require_regular_user();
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

create or replace function public.admin_get_profile_content(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  perform private.require_admin();
  if not exists (select 1 from public.profiles where id = p_user_id) then perform private.biz_error('user_unavailable'); end if;
  v_result := jsonb_build_object(
    'user_id', p_user_id,
    'prompts', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'prompt', c.label, 'kind', a.kind, 'answer', a.answer_text,
          'hidden', a.hidden_at is not null, 'hidden_note', a.hidden_note)
          order by a.position)
      from public.profile_prompt_answers a join public.catalog_profile_prompts c on c.key = a.prompt_key
      where a.profile_id = p_user_id), '[]'::jsonb),
    'bio', (select jsonb_build_object('text', pr.bio, 'hidden', pr.bio_hidden_at is not null, 'hidden_note', bm.note)
      from public.profiles pr left join private.bio_moderation bm on bm.profile_id = pr.id where pr.id = p_user_id),
    'profession', (select jsonb_build_object('text', d.profession, 'hidden', d.profession_hidden_at is not null,
        'hidden_note', d.profession_hidden_note) from public.profile_details d where d.profile_id = p_user_id),
    'comments_sent', coalesce((
      select jsonb_agg(jsonb_build_object('id', lc.id, 'comment', lc.comment, 'target_kind', lc.target_kind,
          'hidden', lc.hidden_at is not null, 'hidden_note', lc.hidden_note, 'created_at', lc.created_at)
          order by lc.created_at)
      from public.like_comments lc where lc.actor_id = p_user_id and lc.comment is not null), '[]'::jsonb));
  perform private.admin_audit('profile_content_viewed', 'profiles', p_user_id::text, '{}'::jsonb);
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Evidência do jogo (US-69)
-- ---------------------------------------------------------------------------
alter table public.report_evidence drop constraint report_evidence_kind;
alter table public.report_evidence add constraint report_evidence_kind check (kind in ('mensagens', 'perfil', 'jogo'));

-- ---------------------------------------------------------------------------
-- 4. Jogo de perguntas com revelação (US-66..US-69, C-4). Sem leitura direta: só a RPC, que esconde a
--    resposta do outro até as duas existirem.
-- ---------------------------------------------------------------------------
create table public.catalog_icebreaker_questions (
  key text primary key check (key ~ '^[a-z0-9_]{2,40}$'),
  label text not null check (char_length(label) between 2 and 120),
  position smallint not null unique,
  active boolean not null default true
);

insert into public.catalog_icebreaker_questions (key, label, position) values
  ('melhor_refeicao', 'Qual foi a melhor refeição da sua vida?', 1),
  ('um_prato_um_mes', 'Se só pudesse comer um prato por um mês, qual seria?', 2),
  ('bolo_rolo_cartola', 'Bolo de rolo ou cartola?', 3),
  ('provar_do_outro', 'Você é de provar do prato do outro ou cada um no seu?', 4),
  ('comida_infancia', 'Que comida te lembra a infância?', 5),
  ('novo_ou_sempre', 'Restaurante novo ou o de sempre?', 6),
  ('pimenta', 'Pimenta: até onde você vai?', 7),
  ('cozinha_impressionar', 'Você cozinha para impressionar ou para sobreviver?', 8),
  ('evitar_primeiro_encontro', 'Que prato você evitaria num primeiro encontro?', 9),
  ('como_cafe', 'Como você toma seu café?', 10),
  ('caldinho_fondue', 'Praia com caldinho ou serra com fondue?', 11),
  ('comida_rua_ama', 'Qual comida de rua você mais ama?', 12),
  ('se_fosse_prato', 'Se você fosse um prato, qual seria?', 13),
  ('conta_encontro', 'Conta no encontro: dividir, revezar ou depende?', 14),
  ('odiava_hoje_ama', 'Uma comida que você odiava e hoje ama?', 15),
  ('pais_pela_comida', 'Que país você visitaria só pela comida?', 16),
  ('sobremesa_antes', 'Sobremesa antes do prato principal: sim ou não?', 17),
  ('sua_refeicao', 'Café da manhã, almoço ou jantar: qual é a sua refeição?', 18),
  ('prato_domingo', 'Qual é o seu prato de domingo?', 19),
  ('brunch_ou_jantar', 'Brunch sem pressa ou jantar tarde da noite?', 20),
  ('fotografa_comida', 'Você fotografa a comida antes de comer?', 21),
  ('pediria_para_mim', 'Sem me conhecer direito, o que você pediria para mim?', 22),
  ('tempero', 'Qual tempero não pode faltar na sua cozinha?', 23),
  ('frutos_do_mar', 'Frutos do mar: ama ou dispensa?', 24),
  ('lanche_madrugada', 'Qual é o seu lanche da madrugada?', 25),
  ('calcada_ou_salao', 'Mesa na calçada ou salão tranquilo?', 26),
  ('escondido_ou_famoso', 'Lugar escondido ou o famoso que todo mundo indica?', 27),
  ('bebida_combina', 'Qual bebida combina com você?', 28),
  ('aprender_a_dois', 'Que prato você gostaria de aprender a fazer a dois?', 29),
  ('se_marcasse_amanha', 'Se a gente marcasse amanhã, onde seria?', 30);

create table public.icebreaker_games (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  question_key text not null references public.catalog_icebreaker_questions (key),
  sender_id uuid not null references public.profiles (id) on delete cascade,
  answer_a text check (answer_a is null or char_length(answer_a) between 1 and 200),
  answer_b text check (answer_b is null or char_length(answer_b) between 1 and 200),
  answered_a_at timestamptz,
  answered_b_at timestamptz,
  revealed_at timestamptz,
  -- resposta de quem está em revisão (M9A1-03): fica guardada, mas o outro não a vê até o admin aprovar
  answer_a_pending boolean not null default false,
  answer_b_pending boolean not null default false,
  -- resposta ocultada pelo admin (por resposta; QA #41 P2): o outro não a vê; só o autor entra em revisão
  answer_a_hidden_at timestamptz,
  answer_b_hidden_at timestamptz,
  expires_at timestamptz not null,
  hidden_at timestamptz,
  hidden_by uuid references public.profiles (id) on delete set null,
  hidden_note text,
  created_at timestamptz not null default now(),
  unique (match_id, question_key),
  constraint reveal_needs_both check (revealed_at is null or (answer_a is not null and answer_b is not null))
);

create index icebreaker_games_sender_idx on public.icebreaker_games (match_id, sender_id, created_at);

alter table public.catalog_icebreaker_questions enable row level security;
alter table public.icebreaker_games enable row level security;
revoke all on public.catalog_icebreaker_questions, public.icebreaker_games from anon, authenticated;
grant select on public.catalog_icebreaker_questions to authenticated;
create policy catalog_icebreaker_read on public.catalog_icebreaker_questions
  for select to authenticated using (active or (select private.is_admin()));

-- Status efetivo: revelada | expirada | aberta
create function private.game_status(g public.icebreaker_games)
returns text
language sql
stable
set search_path = ''
as $$
  select case when g.revealed_at is not null then 'revelada' when g.expires_at <= now() then 'expirada' else 'aberta' end;
$$;

revoke all on function private.game_status(public.icebreaker_games) from public, anon, authenticated;

-- Envia uma pergunta (p_question_key null = "surpreenda-me": sorteia uma ativa ainda não usada no match).
-- Erros: no active match, game_limit (1 aberta minha / 3 por dia no match), question_unavailable.
-- Limite de mensagens do US-28 não se aplica (limites separados).
create function public.send_icebreaker(p_match uuid, p_question_key text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_key text := p_question_key;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not (select private.is_active_match_participant(p_match)) then
    raise exception 'no active match' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_match::text || v_uid::text, 6));
  if (select count(*) from public.icebreaker_games g
      where g.match_id = p_match and g.sender_id = v_uid and private.game_status(g) = 'aberta')
     >= private.profile_rule('game_open_per_match')
     or (select count(*) from public.icebreaker_games g
         where g.match_id = p_match and g.sender_id = v_uid
           and private.recife_day(g.created_at) = private.recife_day(now()))
     >= private.profile_rule('game_per_day_per_match') then
    perform private.biz_error('game_limit');
  end if;
  if v_key is null then
    select q.key into v_key from public.catalog_icebreaker_questions q
      where q.active and not exists (select 1 from public.icebreaker_games g where g.match_id = p_match and g.question_key = q.key)
      order by random() limit 1;
  end if;
  if v_key is null
     or not exists (select 1 from public.catalog_icebreaker_questions where key = v_key and active)
     or exists (select 1 from public.icebreaker_games where match_id = p_match and question_key = v_key) then
    perform private.biz_error('question_unavailable');
  end if;
  insert into public.icebreaker_games (match_id, question_key, sender_id, expires_at)
    values (p_match, v_key, v_uid, now() + make_interval(days => private.profile_rule('game_expiry_days')))
    returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.send_icebreaker(uuid, text) from public, anon;
grant execute on function public.send_icebreaker(uuid, text) to authenticated;

-- Revela quando as duas respostas existem, nenhuma está pendente de revisão nem oculta, e o jogo não expirou.
create function private.game_try_reveal(p_game uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.icebreaker_games set revealed_at = now()
    where id = p_game and revealed_at is null and expires_at > now()
      and answer_a is not null and answer_b is not null
      and not answer_a_pending and not answer_b_pending
      and answer_a_hidden_at is null and answer_b_hidden_at is null;
  return found;
end;
$$;

revoke all on function private.game_try_reveal(uuid) from public, anon, authenticated;

-- Responde (1–200, filtro de contatos, sem edição). Quando a segunda chega, revela para os dois.
-- Erros: game_unavailable, game_expired, game_answered, answer_invalid, answer_not_allowed.
create function public.answer_icebreaker(p_game uuid, p_answer text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_text text;
  g public.icebreaker_games;
  m public.matches;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into g from public.icebreaker_games where id = p_game for update;
  if g.id is null or g.hidden_at is not null or not (select private.is_active_match_participant(g.match_id)) then
    perform private.biz_error('game_unavailable');
  end if;
  if private.game_status(g) = 'expirada' then perform private.biz_error('game_expired'); end if;
  select * into m from public.matches where id = g.match_id;
  if (v_uid = m.user_a and g.answer_a is not null) or (v_uid = m.user_b and g.answer_b is not null) then
    perform private.biz_error('game_answered');
  end if;
  v_text := private.clean_user_text(p_answer, 1, 200, 'answer_invalid');
  if v_text is null then perform private.biz_error('answer_invalid'); end if;
  if v_uid = m.user_a then
    update public.icebreaker_games set answer_a = v_text, answered_a_at = now(),
      answer_a_pending = private.needs_review(v_uid, v_text) where id = g.id returning * into g;
  else
    update public.icebreaker_games set answer_b = v_text, answered_b_at = now(),
      answer_b_pending = private.needs_review(v_uid, v_text) where id = g.id returning * into g;
  end if;
  -- revela só quando as duas respostas estão liberadas (GK #41 P2): resposta pendente/oculta conta como "não
  -- respondeu" para todos, então o retorno e a leitura são iguais aos de quem ainda espera o outro
  if private.game_try_reveal(g.id) then return 'revelada'; end if;
  return 'aberta';
end;
$$;

revoke all on function public.answer_icebreaker(uuid, text) from public, anon;
grant execute on function public.answer_icebreaker(uuid, text) to authenticated;

-- Leitura (US-67, US-68): resposta do outro só depois da revelação; status aguardando/revelada/expirada;
-- pending_for_me alimenta o indicador "1 pergunta para você" (não mexe nas não lidas). Moderação não aparece aqui
-- (GK #41 P2): resposta pendente ou oculta é, para os dois, igual a "ainda não respondeu" — sem campo, contagem
-- ou erro diferente; o autor vê a própria resposta como enviada (aguardando).
create function public.get_icebreaker_games(p_match uuid)
returns table (game_id uuid, question_key text, question text, sent_by_me boolean, status text, my_answer text,
  other_answer text, pending_for_me boolean, created_at timestamptz, expires_at timestamptz, revealed_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  m public.matches;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not (select private.is_active_match_participant(p_match)) then
    raise exception 'no active match' using errcode = '42501';
  end if;
  select * into m from public.matches where id = p_match;
  return query
    select g.id, g.question_key, q.label, g.sender_id = v_uid,
      case private.game_status(g) when 'aberta' then 'aguardando' else private.game_status(g) end,
      case when v_uid = m.user_a then g.answer_a else g.answer_b end,
      case when g.revealed_at is not null then (case when v_uid = m.user_a then g.answer_b else g.answer_a end) end,
      private.game_status(g) = 'aberta' and (case when v_uid = m.user_a then g.answer_a else g.answer_b end) is null,
      g.created_at, g.expires_at, g.revealed_at
    from public.icebreaker_games g
    join public.catalog_icebreaker_questions q on q.key = g.question_key
    where g.match_id = p_match and g.hidden_at is null
    order by g.created_at, g.id;
end;
$$;

revoke all on function public.get_icebreaker_games(uuid) from public, anon;
grant execute on function public.get_icebreaker_games(uuid) to authenticated;

-- Bloquear, desfazer match ou excluir conta (o match sai de 'active') apagam o jogo para os dois (US-69, D-08)
create function private.on_match_closed_games()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'active' and new.status <> 'active' then
    delete from public.icebreaker_games where match_id = new.id;
  end if;
  return null;
end;
$$;

revoke all on function private.on_match_closed_games() from public, anon, authenticated;

create trigger matches_delete_games_on_close
  after update of status on public.matches
  for each row execute function private.on_match_closed_games();


-- ---------------------------------------------------------------------------
-- 5. Denúncia: + cópia do jogo (quando há match: revelados + as respostas de quem denunciou; a resposta não
--    revelada do outro NÃO é copiada). Reescrita de 20261223000000_m9a1_profiles_likes.sql.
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

-- admin_get_report: + game_evidence (US-69)
create or replace function public.admin_get_report(p_report_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.reports;
  v_result jsonb;
begin
  perform private.require_admin();
  select * into r from public.reports where id = p_report_id;
  if r.id is null then perform private.biz_error('report_unavailable'); end if;

  select jsonb_build_object(
    'report_id', r.id,
    'created_at', r.created_at,
    'category', r.category,
    'context', r.context,
    'status', private.report_status_label(r.status),
    'reported_id', r.reported_id,
    'reported_display_name', p.display_name,
    'reported_status', p.status,
    'reports_against_count', (select count(*)::int from public.reports x where x.reported_id = r.reported_id),
    'warnings_count', (select count(*)::int from public.account_warnings w where w.user_id = r.reported_id),
    'has_evidence', exists (select 1 from public.report_evidence e where e.report_id = r.id),
    'description', r.description,
    'evidence', coalesce((
      select jsonb_agg(jsonb_build_object('sender', m ->> 'de', 'body', m ->> 'texto', 'sent_at', m ->> 'em')
                       order by e.id, (m ->> 'id')::bigint)
      from public.report_evidence e
      cross join lateral jsonb_array_elements(e.snapshot) m
      where e.report_id = r.id and e.kind = 'mensagens'
    ), '[]'::jsonb),
    'profile_evidence', (
      select e.snapshot from public.report_evidence e
      where e.report_id = r.id and e.kind = 'perfil' order by e.id desc limit 1),
    'game_evidence', (
      select e.snapshot from public.report_evidence e
      where e.report_id = r.id and e.kind = 'jogo' order by e.id desc limit 1)
  ) into v_result
  from (select 1) one
  left join public.profiles p on p.id = r.reported_id;
  perform private.admin_audit('report_viewed', 'reports', r.id::text, '{}'::jsonb);
  return v_result;
end;
$$;

revoke all on function public.admin_get_report(uuid) from public, anon;
grant execute on function public.admin_get_report(uuid) to authenticated;

-- Moderação do admin: + 'jogo' (oculta o jogo inteiro para os dois, sem pôr ninguém em revisão) e 'jogo_resposta'
-- (uma resposta, indicada por p_author: ocultar põe SÓ o autor em revisão; aprovar libera SÓ aquela resposta —
-- QA #41 P2). Reescrita de 20261223000000_m9a1_profiles_likes.sql com p_author (opcional nos outros tipos).
drop function public.admin_moderate_content(text, uuid, boolean, text);

create function public.admin_moderate_content(p_kind text, p_id uuid, p_hide boolean, p_note text default null,
  p_author uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_admin();
  v_note text := private.admin_note(p_note);
  v_owner uuid;
  v_text text;
  g public.icebreaker_games;
  m public.matches;
begin
  if p_kind is null or p_kind not in ('resposta', 'profissao', 'comentario', 'jogo', 'jogo_resposta', 'bio') or p_hide is null
     or p_id is null then
    perform private.biz_error('invalid_action');
  end if;
  if p_hide and v_note is null then perform private.biz_error('invalid_note'); end if;

  if p_kind = 'jogo_resposta' then
    select * into g from public.icebreaker_games where id = p_id for update;
    select * into m from public.matches where id = g.match_id;
    if g.id is null or p_author is null or p_author not in (m.user_a, m.user_b) then
      perform private.biz_error('content_unavailable');
    end if;
    v_text := case when p_author = m.user_a then g.answer_a else g.answer_b end;
    if v_text is null then perform private.biz_error('content_unavailable'); end if;
    -- aprovar o que não está pendente nem oculto não é ação (sem auditoria falsa — QA #41 P3)
    if not p_hide and not (case when p_author = m.user_a then g.answer_a_pending or g.answer_a_hidden_at is not null
                           else g.answer_b_pending or g.answer_b_hidden_at is not null end) then
      perform private.biz_error('content_unavailable');
    end if;
    -- ocultar desfaz a revelação (para o outro, é como se a pessoa nunca tivesse respondido; o jogo expira
    -- normalmente); aprovar revela se a outra resposta também estiver liberada e o jogo não tiver expirado
    if p_author = m.user_a then
      update public.icebreaker_games set answer_a_pending = false,
        answer_a_hidden_at = case when p_hide then now() end,
        revealed_at = case when p_hide then null else revealed_at end where id = g.id;
    else
      update public.icebreaker_games set answer_b_pending = false,
        answer_b_hidden_at = case when p_hide then now() end,
        revealed_at = case when p_hide then null else revealed_at end where id = g.id;
    end if;
    if not p_hide then perform private.game_try_reveal(g.id); end if;
    perform private.note_moderation(p_author, v_text, p_hide);
    perform private.admin_audit(case when p_hide then 'content_hidden' else 'content_unhidden' end, 'icebreaker_games',
      p_id::text, jsonb_build_object('kind', p_kind, 'owner_id', p_author, 'admin_id', v_uid, 'note', v_note));
    return;
  end if;

  if p_kind = 'resposta' then
    update public.profile_prompt_answers
      set hidden_at = case when p_hide then now() end, hidden_by = case when p_hide then v_uid end,
          hidden_note = case when p_hide then v_note end
      where id = p_id returning profile_id into v_owner;
  elsif p_kind = 'profissao' then
    update public.profile_details
      set profession_hidden_at = case when p_hide then now() end, profession_hidden_by = case when p_hide then v_uid end,
          profession_hidden_note = case when p_hide then v_note end
      where profile_id = p_id and profession is not null returning profile_id into v_owner;
  elsif p_kind = 'bio' then
    update public.profiles set bio_hidden_at = case when p_hide then now() end
      where id = p_id and bio is not null returning id into v_owner;
    if v_owner is not null then
      if p_hide then
        insert into private.bio_moderation (profile_id, hidden_by, note) values (p_id, v_uid, v_note)
        on conflict (profile_id) do update set hidden_by = excluded.hidden_by, note = excluded.note;
      else
        delete from private.bio_moderation where profile_id = p_id;
      end if;
    end if;
  elsif p_kind = 'comentario' then
    update public.like_comments
      set hidden_at = case when p_hide then now() end, hidden_by = case when p_hide then v_uid end,
          hidden_note = case when p_hide then v_note end
      where id = p_id and comment is not null returning actor_id into v_owner;
  else
    -- jogo inteiro: ninguém entra em revisão (para punir um autor, ocultar a resposta dele: 'jogo_resposta')
    update public.icebreaker_games
      set hidden_at = case when p_hide then now() end, hidden_by = case when p_hide then v_uid end,
          hidden_note = case when p_hide then v_note end
      where id = p_id returning sender_id into v_owner;
  end if;
  if v_owner is null then perform private.biz_error('content_unavailable'); end if;
  -- revisão por pessoa + impressão do texto (M9A1-03), só para o autor do conteúdo
  if p_kind <> 'jogo' then
    perform private.note_moderation(v_owner, case p_kind
        when 'resposta' then (select answer_text from public.profile_prompt_answers where id = p_id)
        when 'profissao' then (select profession from public.profile_details where profile_id = p_id)
        when 'bio' then (select bio from public.profiles where id = p_id)
        else (select comment from public.like_comments where id = p_id) end, p_hide);
  end if;
  perform private.admin_audit(case when p_hide then 'content_hidden' else 'content_unhidden' end,
    case p_kind when 'resposta' then 'profile_prompt_answers' when 'profissao' then 'profile_details'
      when 'comentario' then 'like_comments' when 'bio' then 'profiles' else 'icebreaker_games' end,
    p_id::text, jsonb_build_object('kind', p_kind, 'owner_id', v_owner, 'admin_id', v_uid, 'note', v_note));
end;
$$;

revoke all on function public.admin_moderate_content(text, uuid, boolean, text, uuid) from public, anon;
grant execute on function public.admin_moderate_content(text, uuid, boolean, text, uuid) to authenticated;

-- Fila de revisão: + respostas do jogo pendentes (M9A1-03). Reescrita de 20261223000000_m9a1_profiles_likes.sql.
create or replace function public.admin_list_review_queue()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  perform private.require_admin();
  v_result := jsonb_build_object(
    'users_in_review', coalesce((select jsonb_agg(jsonb_build_object('user_id', r.profile_id, 'last_hide_at', r.last_hide_at,
        'review_until', r.review_until) order by r.last_hide_at)
      from private.moderation_review r where r.cleared_at is null and r.review_until > now()), '[]'::jsonb),
    'pending', coalesce((select jsonb_agg(x order by x->>'created_at') from (
        select jsonb_build_object('kind', 'resposta', 'id', a.id, 'user_id', a.profile_id,
          'text', a.answer_text, 'created_at', a.hidden_at) x
        from public.profile_prompt_answers a where a.hidden_at is not null and a.hidden_by is null
        union all
        select jsonb_build_object('kind', 'profissao', 'id', d.profile_id, 'user_id', d.profile_id, 'text', d.profession,
          'created_at', d.profession_hidden_at)
        from public.profile_details d where d.profession_hidden_at is not null and d.profession_hidden_by is null
        union all
        select jsonb_build_object('kind', 'bio', 'id', pr.id, 'user_id', pr.id, 'text', pr.bio, 'created_at', pr.bio_hidden_at)
        from public.profiles pr left join private.bio_moderation bm on bm.profile_id = pr.id
        where pr.bio_hidden_at is not null and pr.bio is not null and bm.hidden_by is null
        union all
        select jsonb_build_object('kind', 'comentario', 'id', c.id, 'user_id', c.actor_id, 'text', c.comment,
          'created_at', c.hidden_at)
        from public.like_comments c where c.hidden_at is not null and c.hidden_by is null
        union all
        select jsonb_build_object('kind', 'jogo_resposta', 'id', g.id, 'user_id', x.uid, 'text', x.txt, 'created_at', x.at)
        from public.icebreaker_games g join public.matches m on m.id = g.match_id
        cross join lateral (values (m.user_a, g.answer_a, g.answered_a_at, g.answer_a_pending),
                                   (m.user_b, g.answer_b, g.answered_b_at, g.answer_b_pending)) x(uid, txt, at, pend)
        where x.pend) q), '[]'::jsonb));
  perform private.admin_audit('review_queue_viewed', 'moderation', null, '{}'::jsonb);
  return v_result;
end;
$$;

revoke all on function public.admin_list_review_queue() from public, anon;
grant execute on function public.admin_list_review_queue() to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Retenção: jogos expirados sem revelação apagados 30 dias depois do prazo (PROPOSTA).
--    Reescrita de 20261222020000_m8c_surprise.sql (contagens no mesmo audit_log).
-- ---------------------------------------------------------------------------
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


  v_result := jsonb_build_object(
    'events', v_events,
    'reservation_requests', v_requests,
    'reservation_status_history', v_history,
    'deleted_conversation_archive', v_archive,
    'surprises', v_surprises,
    'surprise_notes', v_surprise_notes,
    'icebreaker_games_expired', v_games);
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
  values ((select auth.uid()), 'retention_purge', 'retention', null,
    jsonb_build_object('counts', v_result,
      'origin', case when (select auth.uid()) is null then 'scheduled' else 'manual' end,
      'periods', jsonb_build_object('events_months', v_events_m, 'reservations_months', v_res_m,
        'deleted_archive_days', v_arch_d, 'surprise_notes_days', v_notes_d)));
  return v_result;
end;
$$;

revoke all on function private.purge_expired() from public, anon, authenticated;
