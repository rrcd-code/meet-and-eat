-- Meet & Eat — Marco 3 (parte 3): chat de texto após o match, quebra-gelo, evidência de denúncia
-- e exclusão de conta. Backlog: US-16, US-17, US-18, US-26 (evidência), US-04. Regras: BR-08, F-04.

-- ---------------------------------------------------------------------------
-- Mensagens (texto 1:1, só com match ativo)
-- ---------------------------------------------------------------------------
create table public.messages (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.matches (id) on delete cascade,
  sender_id uuid references public.profiles (id) on delete set null,
  body text not null check (
    char_length(body) between 1 and 1000
    and btrim(body, E' \t\n\r\u00a0\u200b\u2028\u2029\ufeff') <> ''
  ),
  created_at timestamptz not null default clock_timestamp()
);

create index messages_match_created_idx on public.messages (match_id, created_at);
create index messages_sender_created_idx on public.messages (sender_id, created_at);

create function private.is_active_match_participant(p_match uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- match ativo e os dois participantes com conta ativa (suspenso não lê nem recebe)
  select exists (
    select 1 from public.matches m
    join public.profiles pa on pa.id = m.user_a and pa.status = 'active'
    join public.profiles pb on pb.id = m.user_b and pb.status = 'active'
    where m.id = p_match and m.status = 'active' and (select auth.uid()) in (m.user_a, m.user_b)
  );
$$;

revoke all on function private.is_active_match_participant(uuid) from public, anon;
grant execute on function private.is_active_match_participant(uuid) to authenticated;

alter table public.messages enable row level security;
revoke all on public.messages from anon, authenticated;
grant select on public.messages to authenticated;

-- Só participantes de match ATIVO leem (desfazer match ou bloquear fecha o chat para os dois — US-18, BR-03)
create policy messages_select_participant on public.messages
  for select to authenticated
  using ((select private.is_active_match_participant(match_id)));

-- Tempo real (Supabase Realtime respeita a RLS acima)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages;
  end if;
end;
$$;

create function public.send_message(p_match uuid, p_body text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_limits jsonb := coalesce((select value from public.app_config where key = 'limits'), '{}');
  v_max_chars int := coalesce((v_limits ->> 'message_max_chars')::int, 1000);
  v_per_minute int := coalesce((v_limits ->> 'messages_per_minute')::int, 20);
  v_body text := btrim(coalesce(p_body, ''), E' \t\n\r\u00a0\u200b\u2028\u2029\ufeff');
  v_id bigint;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.profiles where id = v_uid and status = 'active') then
    raise exception 'profile not active' using errcode = '42501';
  end if;
  if not (select private.is_active_match_participant(p_match)) then
    raise exception 'no active match' using errcode = '42501';
  end if;
  if v_body = '' or char_length(v_body) > v_max_chars then
    raise exception 'invalid message' using errcode = '22023';
  end if;
  -- trava por usuário antes de contar (paralelismo não fura o limite)
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text, 5));
  if (select count(*) from public.messages where sender_id = v_uid and created_at > now() - interval '1 minute') >= v_per_minute then
    raise exception 'rate limit' using errcode = '53400';
  end if;

  insert into public.messages (match_id, sender_id, body) values (p_match, v_uid, v_body) returning id into v_id;
  update public.profiles set last_active_at = now() where id = v_uid;
  if not exists (select 1 from public.messages where match_id = p_match and id <> v_id) then
    perform private.log_event(v_uid, 'primeira_mensagem', '{}'::jsonb);
  end if;
  return v_id;
end;
$$;

revoke all on function public.send_message(uuid, text) from public, anon;
grant execute on function public.send_message(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- Quebra-gelo por regra, a partir do que os dois têm em comum (US-17; sem IA)
-- ---------------------------------------------------------------------------
create function public.get_icebreakers(p_match uuid)
returns setof text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_a uuid; v_b uuid;
begin
  if not (select private.is_active_match_participant(p_match)) then
    raise exception 'no active match' using errcode = '42501';
  end if;
  select user_a, user_b into v_a, v_b from public.matches where id = p_match;

  return query
  select format('Vocês dois curtem %s. Qual o melhor lugar de %s que você já foi?', lower(k.label), lower(k.label))
  from public.food_profiles fa
  join public.food_profiles fb on fb.profile_id = v_b
  join public.catalog_cuisines k on k.key = any (fa.cuisines) and k.key = any (fb.cuisines)
  where fa.profile_id = v_a
  order by k.position
  limit 2;

  return query
  select format('O %s é favorito de vocês dois. O que você sempre pede lá?', r.name)
  from public.favorite_restaurants x
  join public.favorite_restaurants y on y.restaurant_id = x.restaurant_id and y.profile_id = v_b
  join public.restaurants r on r.id = x.restaurant_id and r.status = 'active'
  where x.profile_id = v_a
  limit 1;

  return query select 'Qual foi a melhor coisa que você comeu este mês?'::text;
end;
$$;

revoke all on function public.get_icebreakers(uuid) from public, anon;
grant execute on function public.get_icebreakers(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Denúncia guarda cópia das mensagens do match como evidência (US-26, F-04)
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
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.profiles where id = v_uid and status in ('active', 'suspended')) then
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

-- ---------------------------------------------------------------------------
-- Exclusão de conta (US-04)
-- 1) prepare_account_deletion(): apaga/anonimiza no banco e marca 'deleted' (some da descoberta na hora).
-- 2) A Edge Function delete-account remove os arquivos do storage e o usuário do Auth;
--    o "on delete cascade" apaga o restante — inclusive o match e a conversa para o outro lado (D-08).
--    Cópias em report_evidence e deleted_conversation_archive ficam (F-04, OQ-16).
-- ---------------------------------------------------------------------------
-- Arquivo de conversas de contas excluídas (P2-3 do QA): guarda a conversa (os dois lados, para dar contexto)
-- para apurar denúncias posteriores do outro participante. Minimização a revisar na OQ-16. Só admin lê. Retenção PROPOSTA de 90 dias,
-- PENDENTE da revisão jurídica (OQ-16).
create table public.deleted_conversation_archive (
  id bigint generated always as identity primary key,
  remaining_user_id uuid references public.profiles (id) on delete cascade,
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '90 days'
);

create index deleted_conversation_archive_user_idx on public.deleted_conversation_archive (remaining_user_id);

alter table public.deleted_conversation_archive enable row level security;
revoke all on public.deleted_conversation_archive from anon, authenticated;
grant select on public.deleted_conversation_archive to authenticated;
create policy deleted_archive_admin on public.deleted_conversation_archive
  for select to authenticated using ((select private.is_admin()));

create function public.prepare_account_deletion()
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_paths text[];
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  -- conta suspensa ou de menor não se autoexclui (evita refazer cadastro e fugir de suspensão — US-02, GK-9);
  -- o pedido é atendido pelo suporte (OQ-18, jurídico)
  if exists (select 1 from public.profiles where id = v_uid and status in ('underage', 'suspended')) then
    raise exception 'self deletion not allowed for this account; contact support' using errcode = '42501';
  end if;

  select coalesce(array_agg(path), '{}') into v_paths from public.profile_photos where profile_id = v_uid;

  -- idempotente: se já foi preparada, só devolve os arquivos restantes (retentativa da Edge Function)
  if exists (select 1 from public.profiles where id = v_uid and status = 'deleted') then
    return v_paths;
  end if;

  insert into public.deleted_conversation_archive (remaining_user_id, snapshot)
  select case when m.user_a = v_uid then m.user_b else m.user_a end,
    jsonb_agg(jsonb_build_object(
      'de', case when x.sender_id = v_uid then 'conta_excluida' else 'participante' end,
      'texto', x.body, 'em', x.created_at) order by x.id)
  from public.matches m
  join public.messages x on x.match_id = m.id
  where v_uid in (m.user_a, m.user_b)
  group by m.id, m.user_a, m.user_b;

  update public.profiles set status = 'deleted', display_name = null, bio = null where id = v_uid;
  update public.matches set status = 'unmatched', ended_at = now()
    where v_uid in (user_a, user_b) and status = 'active';
  delete from public.messages where sender_id = v_uid;
  delete from public.profile_photos where profile_id = v_uid;
  delete from public.availability where profile_id = v_uid;
  delete from public.favorite_restaurants where profile_id = v_uid;
  delete from public.dietary_private where profile_id = v_uid;
  delete from public.food_profiles where profile_id = v_uid;
  update public.profile_private
    set gender = null, seeking = '{}', neighborhood = null, lat_rounded = null, lng_rounded = null
    where profile_id = v_uid;
  update public.consents set revoked_at = now() where profile_id = v_uid and revoked_at is null;

  insert into public.audit_log (actor_id, action, entity, entity_id) values (v_uid, 'account_deletion_requested', 'profiles', v_uid::text);
  return v_paths;
end;
$$;

revoke all on function public.prepare_account_deletion() from public, anon;
grant execute on function public.prepare_account_deletion() to authenticated;

-- ---------------------------------------------------------------------------
-- Conta excluída/menor não bloqueia ninguém (QA P3)
-- ---------------------------------------------------------------------------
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
  if not exists (select 1 from public.profiles where id = v_uid and status in ('active', 'suspended')) then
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
