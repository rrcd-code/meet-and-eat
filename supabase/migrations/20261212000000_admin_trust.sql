-- Meet & Eat — Marco 5: administração e confiança (aprovado pelo usuário em 2026-12-11 22:51).
-- Backlog: US-27 (fila de denúncias), US-30 (restaurantes e horários), US-31 (operadores; convite pela Edge
-- Function invite-operator), moderação de fotos, US-33 (métricas agregadas), retenção LGPD (PROPOSTA) e
-- admin no painel do restaurante (M4-11). Contrato: docs/ARCHITECTURE/DOMAIN-MODEL.md (seção M5).
-- Convenções (iguais ao M4): security definer, search_path vazio, revoke public/anon, grant authenticated;
-- toda RPC de admin checa private.is_admin() (erro P0001 `not_allowed`); erros de negócio com errcode P0001 e
-- a mensagem é o código; toda ação de admin grava audit_log. Fuso: America/Recife.
-- Migrations já mergeadas não são editadas: funções existentes são redefinidas mantendo assinatura,
-- security definer, search_path vazio e privilégios.
--
-- ATENÇÃO (enum): o valor 'banned' é adicionado aqui e a CLI do Supabase aplica cada migration numa transação.
-- O Postgres não deixa USAR um valor novo de enum na mesma transação em que foi criado, então nada abaixo
-- compara com o literal 'banned' fora de corpo plpgsql (que só é avaliado na execução). Políticas e funções SQL
-- usam a lista positiva de status permitidos.

-- ---------------------------------------------------------------------------
-- Status 'banned' (US-27): se comporta como 'suspended' em todo lugar que exige conta ativa; não volta a
-- usar funções de usuário e não pode ser reativado por admin_reinstate_account.
-- ---------------------------------------------------------------------------
alter type public.profile_status add value if not exists 'banned';

-- Políticas que listavam status bloqueados passam a listar os liberados (banido fica de fora automaticamente)
drop policy profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and status in ('pending_onboarding', 'active'))
  with check (id = (select auth.uid()));

drop policy profile_private_update_own on public.profile_private;
create policy profile_private_update_own on public.profile_private
  for update to authenticated
  using (
    profile_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.status in ('pending_onboarding', 'active')
    )
  )
  with check (profile_id = (select auth.uid()));

drop policy consents_insert_own on public.consents;
create policy consents_insert_own on public.consents
  for insert to authenticated
  with check (
    profile_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.status in ('pending_onboarding', 'active')
    )
  );

-- Conta banida também não se autoexclui (mesma regra da suspensa; atendimento pelo suporte — OQ-18)
create or replace function public.prepare_account_deletion()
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
  if exists (select 1 from public.profiles where id = v_uid and status in ('underage', 'suspended', 'banned')) then
    raise exception 'self deletion not allowed for this account; contact support' using errcode = '42501';
  end if;

  select coalesce(array_agg(path), '{}') into v_paths from public.profile_photos where profile_id = v_uid;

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

-- Conta banida não vira operador (mesma regra da suspensa)
create or replace function public.admin_link_operator(p_email text, p_restaurant_id uuid)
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
  if v_role = 'admin' or v_status in ('suspended', 'banned', 'underage', 'deleted') then
    perform private.biz_error('not_allowed');
  end if;
  -- conta já usada como usuário comum não vira operador (QA P2-2): o operador precisa de conta dedicada.
  -- Operador não passa pela checagem de idade do onboarding (GK9-4, CONFIRMADO pelo usuário em 2026-12-11).
  if v_role = 'user' and (
    v_status <> 'pending_onboarding'
    or exists (select 1 from public.matches m where v_target in (m.user_a, m.user_b))
    or exists (select 1 from public.interactions i where v_target in (i.actor_id, i.target_id))
  ) then
    perform private.biz_error('account_in_use');
  end if;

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

-- ---------------------------------------------------------------------------
-- Auxiliares do admin
-- ---------------------------------------------------------------------------
-- Exige admin ativo (erro de negócio `not_allowed`; anon nem chega aqui: sem EXECUTE)
create function private.require_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not (select private.is_admin()) then perform private.biz_error('not_allowed'); end if;
  return v_uid;
end;
$$;

revoke all on function private.require_admin() from public, anon, authenticated;

create function private.admin_audit(p_action text, p_entity text, p_entity_id text, p_metadata jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
  values ((select auth.uid()), p_action, p_entity, p_entity_id, coalesce(p_metadata, '{}'::jsonb));
$$;

revoke all on function private.admin_audit(text, text, text, jsonb) from public, anon, authenticated;

-- Nota livre do admin: aparada, vazia vira null, até 500 caracteres (erro `invalid_note`)
create function private.admin_note(p_note text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if v is not null and char_length(v) > 500 then perform private.biz_error('invalid_note'); end if;
  return v;
end;
$$;

revoke all on function private.admin_note(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- US-27: advertências e fila de denúncias
-- Status no banco (M3) → status do contrato: aberta/em_analise → open; resolvida → actioned; arquivada → archived.
-- ---------------------------------------------------------------------------
create table public.account_warnings (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  report_id uuid references public.reports (id) on delete set null,
  reason text check (reason is null or char_length(reason) <= 500),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create index account_warnings_user_idx on public.account_warnings (user_id, created_at desc);

alter table public.account_warnings enable row level security;
revoke all on public.account_warnings from anon, authenticated;
grant select on public.account_warnings to authenticated;
-- só admin lê; o aviso ao usuário advertido é OPEN QUESTION (M5-07)
create policy account_warnings_admin_read on public.account_warnings
  for select to authenticated using ((select private.is_admin()));

create index reports_reported_idx on public.reports (reported_id);

create function private.report_status_label(p public.report_status)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p when 'resolvida' then 'actioned' when 'arquivada' then 'archived' else 'open' end;
$$;

revoke all on function private.report_status_label(public.report_status) from public, anon, authenticated;

create function public.admin_list_reports(p_status text default 'open', p_limit int default 100)
returns table (
  report_id uuid,
  created_at timestamptz,
  category text,
  context text,
  status text,
  reported_id uuid,
  reported_display_name text,
  reported_status text,
  reports_against_count int,
  has_evidence boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  if p_status is not null and p_status not in ('open', 'actioned', 'archived') then
    perform private.biz_error('invalid_status');
  end if;
  -- quem denunciou NUNCA é devolvido (protege o denunciante)
  return query
  select r.id, r.created_at, r.category::text, r.context::text, private.report_status_label(r.status),
    r.reported_id, p.display_name, p.status::text,
    (select count(*)::int from public.reports x where x.reported_id = r.reported_id),
    exists (select 1 from public.report_evidence e where e.report_id = r.id)
  from public.reports r
  left join public.profiles p on p.id = r.reported_id
  where p_status is null or private.report_status_label(r.status) = p_status
  order by r.created_at, r.id
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;

revoke all on function public.admin_list_reports(text, int) from public, anon;
grant execute on function public.admin_list_reports(text, int) to authenticated;

create function public.admin_get_report(p_report_id uuid)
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
    -- texto livre de quem denunciou (sem a identidade de quem denunciou)
    'description', r.description,
    -- mensagens copiadas no momento da denúncia (US-26): de quem (denunciante/denunciado/removido), texto, quando
    'evidence', coalesce((
      select jsonb_agg(jsonb_build_object('sender', m ->> 'de', 'body', m ->> 'texto', 'sent_at', m ->> 'em')
                       order by e.id, (m ->> 'id')::bigint)
      from public.report_evidence e
      cross join lateral jsonb_array_elements(e.snapshot) m
      where e.report_id = r.id
    ), '[]'::jsonb)
  ) into v_result
  from (select 1) one
  left join public.profiles p on p.id = r.reported_id;
  -- leitura de denúncia (texto livre e mensagens) é auditada (QA PR #17, P3-5)
  perform private.admin_audit('report_viewed', 'reports', r.id::text, '{}'::jsonb);
  return v_result;
end;
$$;

revoke all on function public.admin_get_report(uuid) from public, anon;
grant execute on function public.admin_get_report(uuid) to authenticated;

create function public.admin_resolve_report(p_report_id uuid, p_action text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_admin();
  v_note text := private.admin_note(p_note);
  r public.reports;
  v_role public.platform_role;
  v_before public.profile_status;
  v_after public.profile_status;
begin
  if p_action is null or p_action not in ('archive', 'warn', 'suspend', 'ban') then
    perform private.biz_error('invalid_action');
  end if;
  select * into r from public.reports where id = p_report_id for update;
  if r.id is null or r.status not in ('aberta', 'em_analise') then
    perform private.biz_error('report_unavailable');
  end if;

  if p_action <> 'archive' then
    select platform_role, status into v_role, v_before from public.profiles where id = r.reported_id for update;
    -- conta já removida, menor de idade (já bloqueada) ou outro admin: só dá para arquivar
    if v_role is null or v_role = 'admin' or v_before in ('deleted', 'underage') then
      perform private.biz_error('report_unavailable');
    end if;
    v_after := v_before;
    if p_action = 'warn' then
      insert into public.account_warnings (user_id, report_id, reason, created_by)
        values (r.reported_id, r.id, v_note, v_uid);
    elsif p_action = 'suspend' then
      -- banida continua banida (suspender não "rebaixa" um banimento)
      if v_before <> 'banned' then v_after := 'suspended'; end if;
    else
      v_after := 'banned';
    end if;
    if v_after is distinct from v_before then
      update public.profiles set status = v_after where id = r.reported_id;
    end if;
    perform private.admin_audit(
      case p_action when 'warn' then 'account_warned' when 'suspend' then 'account_suspended' else 'account_banned' end,
      'profiles', r.reported_id::text,
      jsonb_build_object('report_id', r.id, 'before', v_before, 'after', v_after, 'note', v_note));
  end if;

  -- só esta denúncia é tratada; outras abertas contra a mesma pessoa continuam abertas
  update public.reports
    set status = case when p_action = 'archive' then 'arquivada'::public.report_status else 'resolvida'::public.report_status end,
        handled_by = v_uid
    where id = r.id;
  perform private.admin_audit('report_resolved', 'reports', r.id::text,
    jsonb_build_object('action', p_action, 'before', private.report_status_label(r.status),
      'after', case when p_action = 'archive' then 'archived' else 'actioned' end,
      'reported_id', r.reported_id, 'note', v_note));
end;
$$;

revoke all on function public.admin_resolve_report(uuid, text, text) from public, anon;
grant execute on function public.admin_resolve_report(uuid, text, text) to authenticated;

-- Reativa conta SUSPENSA (banida não volta por aqui). Volta para 'active' se o perfil está completo
-- (ou é operador); senão para 'pending_onboarding' (não pula o onboarding).
create function public.admin_reinstate_account(p_user_id uuid, p_note text)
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
          and price_range is not null and relationship_intent is not null)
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

revoke all on function public.admin_reinstate_account(uuid, text) from public, anon;
grant execute on function public.admin_reinstate_account(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- US-30: restaurantes e horários
-- ---------------------------------------------------------------------------
create function private.restaurant_hours_json(p_restaurant uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'weekday', h.weekday, 'opens', to_char(h.opens, 'HH24:MI'), 'closes', to_char(h.closes, 'HH24:MI'))
    order by h.weekday, h.opens), '[]'::jsonb)
  from public.restaurant_hours h where h.restaurant_id = p_restaurant;
$$;

revoke all on function private.restaurant_hours_json(uuid) from public, anon, authenticated;

create function public.admin_list_restaurants()
returns table (
  restaurant_id uuid,
  name text,
  neighborhood text,
  address text,
  cuisines text[],
  price_range smallint,
  dietary_options text[],
  lat numeric,
  lng numeric,
  status text,
  operators_count int,
  hours jsonb,
  created_at timestamptz,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select r.id, r.name, r.neighborhood, r.address, r.cuisines, r.price_range, r.dietary_options, r.lat, r.lng,
    r.status::text,
    (select count(*)::int from public.restaurant_members m where m.restaurant_id = r.id),
    private.restaurant_hours_json(r.id),
    r.created_at, r.updated_at
  from public.restaurants r
  order by r.name, r.id;
end;
$$;

revoke all on function public.admin_list_restaurants() from public, anon;
grant execute on function public.admin_list_restaurants() to authenticated;

-- Cria (p_id null) ou edita. Campos aceitos: name, neighborhood, address, cuisines, price_range,
-- dietary_options, lat, lng. Na edição, campo ausente fica como está. Qualquer dado inválido → `invalid_restaurant`.
create function public.admin_upsert_restaurant(p_id uuid, p_data jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_allowed constant text[] := array['name', 'neighborhood', 'address', 'cuisines', 'price_range', 'dietary_options', 'lat', 'lng'];
  v_old public.restaurants;
  v_new public.restaurants;
  v_id uuid;
begin
  perform private.require_admin();
  if p_data is null or jsonb_typeof(p_data) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_data) k where k <> all (v_allowed)) then
    perform private.biz_error('invalid_restaurant');
  end if;
  -- tipos: textos são string; listas são arrays de string; preço inteiro; lat/lng número ou null
  if exists (select 1 from unnest(array['name', 'neighborhood', 'address']) k
             where p_data ? k and jsonb_typeof(p_data -> k) <> 'string')
     or exists (select 1 from unnest(array['cuisines', 'dietary_options']) k
                where p_data ? k and (jsonb_typeof(p_data -> k) <> 'array'
                  or exists (select 1 from jsonb_array_elements(p_data -> k) e where jsonb_typeof(e) <> 'string')))
     or (p_data ? 'price_range' and case when jsonb_typeof(p_data -> 'price_range') = 'number'
          then (p_data ->> 'price_range')::numeric <> trunc((p_data ->> 'price_range')::numeric) else true end)
     or exists (select 1 from unnest(array['lat', 'lng']) k
                where p_data ? k and jsonb_typeof(p_data -> k) not in ('number', 'null')) then
    perform private.biz_error('invalid_restaurant');
  end if;

  if p_id is not null then
    select * into v_old from public.restaurants where id = p_id for update;
    if v_old.id is null then perform private.biz_error('restaurant_unavailable'); end if;
    v_new := v_old;
  else
    if not (p_data ?& array['name', 'neighborhood', 'address', 'price_range']) then
      perform private.biz_error('invalid_restaurant');
    end if;
  end if;

  if p_data ? 'name' then v_new.name := btrim(p_data ->> 'name'); end if;
  if p_data ? 'neighborhood' then v_new.neighborhood := btrim(p_data ->> 'neighborhood'); end if;
  if p_data ? 'address' then v_new.address := btrim(p_data ->> 'address'); end if;
  if p_data ? 'cuisines' then
    v_new.cuisines := array(select jsonb_array_elements_text(p_data -> 'cuisines'));
  end if;
  if p_data ? 'dietary_options' then
    v_new.dietary_options := array(select jsonb_array_elements_text(p_data -> 'dietary_options'));
  end if;
  -- faixa conferida antes de atribuir (numeric(8,6)/(9,6) estouraria com 22003 — QA PR #17, P3-1)
  if p_data ? 'lat' then
    if (p_data ->> 'lat')::numeric not between -90 and 90 then perform private.biz_error('invalid_restaurant'); end if;
    v_new.lat := round((p_data ->> 'lat')::numeric, 6);
  end if;
  if p_data ? 'lng' then
    if (p_data ->> 'lng')::numeric not between -180 and 180 then perform private.biz_error('invalid_restaurant'); end if;
    v_new.lng := round((p_data ->> 'lng')::numeric, 6);
  end if;

  if p_data ? 'price_range' then
    if (p_data ->> 'price_range')::numeric not between 1 and 4 then perform private.biz_error('invalid_restaurant'); end if;
    v_new.price_range := (p_data ->> 'price_range')::smallint;
  end if;
  -- localização: as duas coordenadas ou nenhuma
  if (v_new.lat is null) <> (v_new.lng is null) then perform private.biz_error('invalid_restaurant'); end if;
  if coalesce(v_new.name, '') = '' or coalesce(v_new.neighborhood, '') = '' or coalesce(v_new.address, '') = '' then
    perform private.biz_error('invalid_restaurant');
  end if;

  begin
    if p_id is null then
      insert into public.restaurants (name, neighborhood, address, cuisines, price_range, dietary_options, lat, lng)
        values (v_new.name, v_new.neighborhood, v_new.address, coalesce(v_new.cuisines, '{}'), v_new.price_range,
          coalesce(v_new.dietary_options, '{}'), v_new.lat, v_new.lng)
        returning * into v_new;
    else
      update public.restaurants
        set name = v_new.name, neighborhood = v_new.neighborhood, address = v_new.address,
            cuisines = v_new.cuisines, price_range = v_new.price_range, dietary_options = v_new.dietary_options,
            lat = v_new.lat, lng = v_new.lng
        where id = p_id
        returning * into v_new;
    end if;
  exception
    -- mesmas regras das checagens da tabela (tamanhos, faixa de preço, coordenadas) e do gatilho validate_restaurant
    when check_violation or invalid_parameter_value or not_null_violation or numeric_value_out_of_range
      or invalid_text_representation then
      perform private.biz_error('invalid_restaurant');
  end;
  v_id := v_new.id;

  perform private.admin_audit(
    case when p_id is null then 'restaurant_created' else 'restaurant_updated' end, 'restaurants', v_id::text,
    jsonb_build_object(
      'before', case when p_id is null then null
        else to_jsonb(v_old) - array['created_at', 'updated_at', 'status'] end,
      'after', to_jsonb(v_new) - array['created_at', 'updated_at', 'status']));
  return v_id;
end;
$$;

revoke all on function public.admin_upsert_restaurant(uuid, jsonb) from public, anon;
grant execute on function public.admin_upsert_restaurant(uuid, jsonb) to authenticated;

-- Desativar reaproveita o gatilho do M4 (restaurants_cancel_plans_on_deactivate) que cancela propostas
-- pendentes e pedidos futuros pendentes/confirmados. Idempotente: sem mudança, nada é auditado.
create function public.admin_set_restaurant_status(p_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before public.restaurant_status;
  v_after public.restaurant_status;
begin
  perform private.require_admin();
  if p_active is null then perform private.biz_error('invalid_restaurant'); end if;
  select status into v_before from public.restaurants where id = p_id for update;
  if v_before is null then perform private.biz_error('restaurant_unavailable'); end if;
  v_after := case when p_active then 'active' else 'inactive' end::public.restaurant_status;
  if v_after = v_before then return; end if;
  update public.restaurants set status = v_after where id = p_id;
  perform private.admin_audit(case when p_active then 'restaurant_activated' else 'restaurant_deactivated' end,
    'restaurants', p_id::text, jsonb_build_object('before', v_before, 'after', v_after));
end;
$$;

revoke all on function public.admin_set_restaurant_status(uuid, boolean) from public, anon;
grant execute on function public.admin_set_restaurant_status(uuid, boolean) to authenticated;

-- Substitui todas as faixas: [{weekday 0-6, opens "HH:MM", closes "HH:MM"}], horário de Recife, múltiplos de
-- 30 min, opens < closes ("24:00" vale como fechamento), sem sobreposição no mesmo dia. Erro: `invalid_hours`.
create function public.admin_set_restaurant_hours(p_id uuid, p_hours jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before jsonb;
begin
  perform private.require_admin();
  if not exists (select 1 from public.restaurants where id = p_id) then
    perform private.biz_error('restaurant_unavailable');
  end if;
  if p_hours is null or jsonb_typeof(p_hours) <> 'array' or jsonb_array_length(p_hours) > 42
     or exists (
       select 1 from jsonb_array_elements(p_hours) e
       where case when jsonb_typeof(e) = 'object'
               then exists (select 1 from jsonb_object_keys(e) k where k not in ('weekday', 'opens', 'closes'))
               else true end
         or jsonb_typeof(e -> 'weekday') is distinct from 'number'
         or jsonb_typeof(e -> 'opens') is distinct from 'string'
         or jsonb_typeof(e -> 'closes') is distinct from 'string'
         or (e ->> 'weekday') !~ '^[0-6]$'
         -- CASE garante a ordem: só converte para time depois de validar o formato
         or case when (e ->> 'opens') ~ '^([01][0-9]|2[0-3]):(00|30)$'
                   and (e ->> 'closes') ~ '^(([01][0-9]|2[0-3]):(00|30)|24:00)$'
              then (e ->> 'opens')::time >= (e ->> 'closes')::time else true end
     ) then
    perform private.biz_error('invalid_hours');
  end if;
  -- sobreposição (ou faixa repetida) no mesmo dia
  if exists (
    select 1
    from jsonb_array_elements(p_hours) with ordinality a(e, i)
    join jsonb_array_elements(p_hours) with ordinality b(e, i) on b.i > a.i
    where (a.e ->> 'weekday') = (b.e ->> 'weekday')
      and (a.e ->> 'opens')::time < (b.e ->> 'closes')::time
      and (b.e ->> 'opens')::time < (a.e ->> 'closes')::time
  ) then
    perform private.biz_error('invalid_hours');
  end if;

  perform 1 from public.restaurants where id = p_id for update;
  v_before := private.restaurant_hours_json(p_id);
  delete from public.restaurant_hours where restaurant_id = p_id;
  insert into public.restaurant_hours (restaurant_id, weekday, opens, closes)
  select p_id, (e ->> 'weekday')::smallint, (e ->> 'opens')::time, (e ->> 'closes')::time
  from jsonb_array_elements(p_hours) e;
  perform private.admin_audit('restaurant_hours_set', 'restaurants', p_id::text,
    jsonb_build_object('before', v_before, 'after', private.restaurant_hours_json(p_id)));
end;
$$;

revoke all on function public.admin_set_restaurant_hours(uuid, jsonb) from public, anon;
grant execute on function public.admin_set_restaurant_hours(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- US-31: operadores (o convite por e-mail fica na Edge Function invite-operator)
-- ---------------------------------------------------------------------------
create function public.admin_list_operators(p_restaurant_id uuid default null)
returns table (
  user_id uuid,
  email text,
  display_name text,
  restaurant_id uuid,
  restaurant_name text,
  linked_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select m.user_id, u.email::text, p.display_name, m.restaurant_id, r.name, m.created_at
  from public.restaurant_members m
  join public.restaurants r on r.id = m.restaurant_id
  join public.profiles p on p.id = m.user_id
  left join auth.users u on u.id = m.user_id
  where p_restaurant_id is null or m.restaurant_id = p_restaurant_id
  order by r.name, u.email, m.user_id;
end;
$$;

revoke all on function public.admin_list_operators(uuid) from public, anon;
grant execute on function public.admin_list_operators(uuid) to authenticated;

-- Busca de conta por e-mail para a Edge Function invite-operator (QA PR #17, P2-3): a função só desfaz um convite
-- se a conta NÃO existia antes da chamada e, na hora de desfazer, continua sem vínculo e pendente.
create function public.admin_find_user_by_email(p_email text)
returns table (user_id uuid, created_at timestamptz, status text, platform_role text, links int)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select u.id, u.created_at::timestamptz, p.status::text, p.platform_role::text,
    (select count(*)::int from public.restaurant_members m where m.user_id = u.id)
  from auth.users u
  left join public.profiles p on p.id = u.id
  where lower(u.email) = lower(btrim(coalesce(p_email, '')))
  limit 1;
end;
$$;

revoke all on function public.admin_find_user_by_email(text) from public, anon;
grant execute on function public.admin_find_user_by_email(text) to authenticated;

-- ---------------------------------------------------------------------------
-- M4-11 (usuário: SIM em 2026-12-11): admin abre o painel do restaurante com TODOS os restaurantes ativos;
-- operador continua vendo só os vinculados.
-- ---------------------------------------------------------------------------
create or replace function public.get_operator_restaurants()
returns table (restaurant_id uuid, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.name from public.restaurants r
  where ((select private.is_admin()) and r.status = 'active')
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

-- ---------------------------------------------------------------------------
-- Moderação de fotos
-- Regra da última foto (PROPOSTA, M5-05): se o admin remove a última foto de um perfil, o perfil sai da
-- descoberta (não aparece nem navega) até a pessoa enviar uma nova foto. A exigência de
-- "perfil ativo tem ao menos uma foto" (M3) é relaxada só nesse caso, marcado em profiles.photo_removed_at.
-- O arquivo no storage é apagado pelo painel (política de admin abaixo) depois que o registro sai.
-- ---------------------------------------------------------------------------
alter table public.profiles add column photo_removed_at timestamptz;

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
      and price_range is not null and relationship_intent is not null
  ) then
    raise exception 'active profile needs a complete food profile' using errcode = '23514';
  end if;
  return null;
end;
$$;

revoke all on function private.assert_active_profile_complete() from public, anon, authenticated;

-- Nova foto encerra a marca de "foto removida pela moderação"
create function private.clear_photo_removed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set photo_removed_at = null where id = new.profile_id and photo_removed_at is not null;
  return null;
end;
$$;

revoke all on function private.clear_photo_removed() from public, anon, authenticated;

create trigger profile_photos_clear_removed
  after insert on public.profile_photos
  for each row execute function private.clear_photo_removed();

-- Perfil marcado por remoção da última foto não vê nem aparece na descoberta (resto igual ao M3)
create or replace function private.mutually_eligible(viewer uuid, candidate uuid)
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
      -- foto removida pela moderação (última foto): fora da descoberta até enviar outra
      and pv.photo_removed_at is null and pc.photo_removed_at is null
  ) and not (select private.is_blocked_between(viewer, candidate));
$$;

revoke all on function private.mutually_eligible(uuid, uuid) from public, anon, authenticated;

create function public.admin_list_profile_photos(p_user_id uuid)
returns table (photo_id uuid, storage_path text, "position" smallint, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
  select ph.id, ph.path, ph.position, ph.created_at
  from public.profile_photos ph where ph.profile_id = p_user_id
  order by ph.position;
end;
$$;

revoke all on function public.admin_list_profile_photos(uuid) from public, anon;
grant execute on function public.admin_list_profile_photos(uuid) to authenticated;

create function public.admin_remove_photo(p_photo_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := private.admin_note(p_reason);
  v_photo public.profile_photos;
  v_last boolean;
begin
  perform private.require_admin();
  select * into v_photo from public.profile_photos where id = p_photo_id;
  if v_photo.id is null then perform private.biz_error('photo_unavailable'); end if;
  -- trava o perfil (mesma ordem do gatilho de perfil completo) e confere de novo
  perform 1 from public.profiles where id = v_photo.profile_id for update;
  delete from public.profile_photos where id = p_photo_id;
  if not found then perform private.biz_error('photo_unavailable'); end if;
  v_last := not exists (select 1 from public.profile_photos where profile_id = v_photo.profile_id);
  if v_last then
    update public.profiles set photo_removed_at = now() where id = v_photo.profile_id;
  end if;
  perform private.admin_audit('photo_removed', 'profile_photos', p_photo_id::text,
    jsonb_build_object('user_id', v_photo.profile_id, 'storage_path', v_photo.path, 'position', v_photo.position,
      'last_photo', v_last, 'note', v_reason));
end;
$$;

revoke all on function public.admin_remove_photo(uuid, text) from public, anon;
grant execute on function public.admin_remove_photo(uuid, text) to authenticated;

-- Storage: admin gera URL assinada das fotos (moderação) e apaga arquivo já sem registro.
-- "Em uso" é checado sem RLS (o admin não lê profile_photos de outras pessoas diretamente). A política roda com
-- o papel de quem chama, então authenticated precisa de EXECUTE; para quem não é admin a resposta é sempre
-- false (não revela se um caminho existe — QA PR #17, P3-3).
create function private.photo_path_in_use(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select private.is_admin()) and exists (select 1 from public.profile_photos ph where ph.path = p_path);
$$;

revoke all on function private.photo_path_in_use(text) from public, anon;
grant execute on function private.photo_path_in_use(text) to authenticated;

create policy profile_photos_select_admin on storage.objects
  for select to authenticated
  using (bucket_id = 'profile-photos' and (select private.is_admin()));

create policy profile_photos_delete_admin on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'profile-photos'
    and (select private.is_admin())
    and not private.photo_path_in_use(name)
  );

-- ---------------------------------------------------------------------------
-- US-33: evento `match` (não existia). Gravado para as duas pessoas quando o match nasce.
-- Resto de interact() igual ao M3.
-- ---------------------------------------------------------------------------
create or replace function public.interact(p_target uuid, p_type public.interaction_type)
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

  if p_type = 'like' and exists (
    select 1 from public.interactions where actor_id = p_target and target_id = v_uid and type = 'like'
  ) then
    insert into public.matches (user_a, user_b) values (least(v_uid, p_target), greatest(v_uid, p_target))
    on conflict (user_a, user_b) do nothing
    returning id into v_match;
    if v_match is null then
      select id into v_match from public.matches where user_a = least(v_uid, p_target) and user_b = greatest(v_uid, p_target);
    else
      -- só no match novo; pseudo_id de cada pessoa, sem o id do match
      perform private.log_event(v_uid, 'match', '{}'::jsonb);
      perform private.log_event(p_target, 'match', '{}'::jsonb);
    end if;
  end if;

  update public.profiles set last_active_at = now() where id = v_uid;
  return v_match;
end;
$$;

revoke all on function public.interact(uuid, public.interaction_type) from public, anon;
grant execute on function public.interact(uuid, public.interaction_type) to authenticated;

-- ---------------------------------------------------------------------------
-- US-33: métricas agregadas (nunca por pessoa). Anti-reidentificação (PROPOSTA M5-04, corrigida após QA PR #17 P2-1):
--   * só baldes fixos e disjuntos: o período tem de ser meses inteiros de calendário (1º dia de um mês até o último
--     dia de um mês, até 12 meses; senão `invalid_range`) e o resultado vem uma linha por mês — não dá para
--     subtrair períodos sobrepostos;
--   * célula com 1 a 4 pessoas vira 0 com suppressed = true (k = 5);
--   * contagens exibidas são arredondadas para baixo ao múltiplo de 5;
--   * no D30, a coorte inteira é suprimida quando retidos < 5 ou não retidos < 5 (complemento).
-- Toda consulta grava audit_log (`metrics_viewed`).
-- Mapeamento etapa → evento: onboarding_concluido → onboarding_concluido; match → match (a partir do M5);
-- primeira_mensagem → primeira_mensagem (quem enviou a 1ª mensagem do match); proposta_encontro → proposta_encontro;
-- reserva_confirmada → reserva_confirmada (pseudo_id de quem propôs, uma vez por reserva — P3-03).
-- ---------------------------------------------------------------------------
create function private.metrics_k()
returns int
language sql
immutable
set search_path = ''
as $$ select 5 $$;

revoke all on function private.metrics_k() from public, anon, authenticated;

-- contagem exibida: abaixo de k vira 0; acima, arredonda para baixo ao múltiplo de 5
create function private.metrics_round(n int)
returns int
language sql
immutable
set search_path = ''
as $$ select case when n < private.metrics_k() then 0 else n - n % 5 end $$;

revoke all on function private.metrics_round(int) from public, anon, authenticated;

-- Período válido: meses inteiros (até 12) e só meses FECHADOS (Gatekeeper PR #17, P3-GK3): o mês corrente não
-- entra, para que consultas em dias diferentes não revelem mudanças dentro do mês. p_lag_days exige, além disso,
-- que o fim do período tenha passado há p_lag_days dias (D30: 38 dias, coorte completa e congelada).
create function private.metrics_check_range(p_from date, p_to date, p_lag_days int default 0)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Recife')::date;
begin
  if p_from is null or p_to is null or p_from > p_to
     or p_from <> date_trunc('month', p_from)::date
     or (p_to + 1) <> date_trunc('month', p_to + 1)::date
     or p_to >= (p_from + interval '12 months')::date
     or p_to >= date_trunc('month', v_today)::date
     or p_to + coalesce(p_lag_days, 0) >= v_today then
    perform private.biz_error('invalid_range');
  end if;
end;
$$;

revoke all on function private.metrics_check_range(date, date, int) from public, anon, authenticated;

create function public.admin_metrics_funnel(p_from date, p_to date)
returns table (month date, step text, people int, suppressed boolean)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  perform private.metrics_check_range(p_from, p_to);
  perform private.admin_audit('metrics_viewed', 'events', null,
    jsonb_build_object('report', 'funnel', 'from', p_from, 'to', p_to));
  return query
  with months as (
    select g::date as m from generate_series(p_from::timestamp, p_to::timestamp, interval '1 month') g
  ), steps(pos, name) as (
    values (1, 'onboarding_concluido'), (2, 'match'), (3, 'primeira_mensagem'),
           (4, 'proposta_encontro'), (5, 'reserva_confirmada')
  ), counts as (
    select mo.m, s.pos, s.name, (
      select count(distinct e.user_pseudo_id)::int from public.events e
      where e.name = s.name
        and e.created_at >= (mo.m::timestamp at time zone 'America/Recife')
        and e.created_at < ((mo.m + interval '1 month')::timestamp at time zone 'America/Recife')
    ) as n
    from months mo cross join steps s
  )
  select c.m, c.name, private.metrics_round(c.n), c.n > 0 and c.n < private.metrics_k()
  from counts c
  order by c.m, c.pos;
end;
$$;

revoke all on function public.admin_metrics_funnel(date, date) from public, anon;
grant execute on function public.admin_metrics_funnel(date, date) to authenticated;

-- D30 (PROPOSTA, M5-03): coorte = quem concluiu o onboarding (primeiro evento onboarding_concluido), agrupada pelo
-- mês de Recife; retido = qualquer evento do mesmo pseudo_id entre o dia 30 e o dia 37 (inclusive) depois do
-- onboarding. Coorte com menos de 37 dias ainda está incompleta. Taxa calculada sobre as contagens exibidas.
create function public.admin_metrics_d30(p_cohort_from date, p_cohort_to date)
returns table (cohort_month date, cohort_size int, retained_d30 int, rate numeric, suppressed boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_k int := private.metrics_k();
begin
  perform private.require_admin();
  perform private.metrics_check_range(p_cohort_from, p_cohort_to, 38);
  perform private.admin_audit('metrics_viewed', 'events', null,
    jsonb_build_object('report', 'd30', 'from', p_cohort_from, 'to', p_cohort_to));
  return query
  with months as (
    select g::date as m from generate_series(p_cohort_from::timestamp, p_cohort_to::timestamp, interval '1 month') g
  ), cohort as (
    select e.user_pseudo_id as pid, min(e.created_at) as t0
    from public.events e
    where e.name = 'onboarding_concluido'
    group by e.user_pseudo_id
  ), per_month as (
    select mo.m,
      count(c.pid)::int as c,
      (count(c.pid) filter (where exists (
        select 1 from public.events x
        where x.user_pseudo_id = c.pid
          and x.created_at >= c.t0 + interval '30 days'
          and x.created_at < c.t0 + interval '38 days'
      )))::int as r
    from months mo
    left join cohort c
      on c.t0 >= (mo.m::timestamp at time zone 'America/Recife')
     and c.t0 < ((mo.m + interval '1 month')::timestamp at time zone 'America/Recife')
    group by mo.m
  )
  select pm.m,
    case when hide then 0 else private.metrics_round(pm.c) end,
    case when hide then 0 else private.metrics_round(pm.r) end,
    case when hide or pm.c = 0 then null
      else round(private.metrics_round(pm.r)::numeric / private.metrics_round(pm.c), 2) end,
    hide
  from per_month pm
  cross join lateral (select pm.c > 0 and (pm.c < v_k or pm.r < v_k or pm.c - pm.r < v_k) as hide) h
  order by pm.m;
end;
$$;

revoke all on function public.admin_metrics_d30(date, date) from public, anon;
grant execute on function public.admin_metrics_d30(date, date) to authenticated;

-- ---------------------------------------------------------------------------
-- Retenção (LGPD) — prazos PROPOSTA (M5-02), revisão jurídica antes do beta.
-- ---------------------------------------------------------------------------
create or replace function private.validate_app_config()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.key = 'score_weights' and not private.valid_score_weights(new.value) then
    raise exception 'invalid score weights' using errcode = '22023';
  end if;
  -- prazos de retenção: inteiro entre 1 e 120 (meses) / 1 e 3650 (dias)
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
  return new;
end;
$$;

insert into public.app_config (key, value) values
  ('retention_events_months', '13'),
  ('retention_reservations_months', '12'),
  ('retention_deleted_archive_days', '90')
on conflict (key) do nothing;

-- Apaga o que passou do prazo e audita as contagens. Chamado pelo pg_cron (diário) ou por admin_run_purge().
create function private.purge_expired()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_events_m int := coalesce((select (value #>> '{}')::int from public.app_config where key = 'retention_events_months'), 13);
  v_res_m int := coalesce((select (value #>> '{}')::int from public.app_config where key = 'retention_reservations_months'), 12);
  v_arch_d int := coalesce((select (value #>> '{}')::int from public.app_config where key = 'retention_deleted_archive_days'), 90);
  v_events int;
  v_requests int;
  v_history int;
  v_archive int;
  v_result jsonb;
begin
  delete from public.events where created_at < now() - make_interval(months => v_events_m);
  get diagnostics v_events = row_count;

  -- histórico sai em cascata com o pedido; contado antes
  select count(*)::int into v_history
  from public.reservation_status_history h
  join public.reservation_requests rr on rr.id = h.request_id
  where rr.starts_at < now() - make_interval(months => v_res_m);
  delete from public.reservation_requests where starts_at < now() - make_interval(months => v_res_m);
  get diagnostics v_requests = row_count;

  delete from public.deleted_conversation_archive where created_at < now() - make_interval(days => v_arch_d);
  get diagnostics v_archive = row_count;

  v_result := jsonb_build_object(
    'events', v_events,
    'reservation_requests', v_requests,
    'reservation_status_history', v_history,
    'deleted_conversation_archive', v_archive);
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
  values ((select auth.uid()), 'retention_purge', 'retention', null,
    jsonb_build_object('counts', v_result,
      'origin', case when (select auth.uid()) is null then 'scheduled' else 'manual' end,
      'periods', jsonb_build_object('events_months', v_events_m, 'reservations_months', v_res_m,
        'deleted_archive_days', v_arch_d)));
  return v_result;
end;
$$;

revoke all on function private.purge_expired() from public, anon, authenticated;

create function public.admin_run_purge()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return private.purge_expired();
end;
$$;

revoke all on function public.admin_run_purge() from public, anon;
grant execute on function public.admin_run_purge() to authenticated;

-- ---------------------------------------------------------------------------
-- QA PR #17, P2-2: as tabelas geridas pelas RPCs do admin não aceitam escrita direta (que pularia validação e
-- audit_log), e quem denunciou nunca é legível direto por ninguém.
-- ---------------------------------------------------------------------------
-- reports: só leitura, por coluna, sem reporter_id (a RLS continua: quem denunciou vê as próprias; admin vê todas).
-- Criar denúncia é só por report_user(); tratar é só por admin_resolve_report().
revoke all on public.reports from authenticated;
grant select (id, reported_id, match_id, context, category, description, status, handled_by, created_at, updated_at)
  on public.reports to authenticated;
drop policy reports_admin_update on public.reports;

-- restaurants: leitura continua (app lista restaurantes); escrita só por admin_upsert_restaurant / admin_set_restaurant_status
revoke insert, update on public.restaurants from authenticated;
revoke update (lat, lng) on public.restaurants from authenticated;
drop policy restaurants_admin_insert on public.restaurants;
drop policy restaurants_admin_update on public.restaurants;

-- restaurant_hours: leitura continua; escrita só por admin_set_restaurant_hours
revoke insert, update, delete on public.restaurant_hours from authenticated;
revoke insert (restaurant_id, weekday, opens, closes), update (weekday, opens, closes) on public.restaurant_hours from authenticated;
drop policy restaurant_hours_admin_insert on public.restaurant_hours;
drop policy restaurant_hours_admin_update on public.restaurant_hours;
drop policy restaurant_hours_admin_delete on public.restaurant_hours;

-- events: ninguém lê direto (o admin usa as métricas agregadas; ler a tabela contornaria o k-anonimato)
revoke select on public.events from authenticated;
drop policy events_admin_read on public.events;

-- account_warnings: só leitura pelo admin (já sem escrita direta); profile_photos: o admin não tem caminho direto
-- (políticas só do dono), remove pela admin_remove_photo.

-- ---------------------------------------------------------------------------
-- Gatekeeper PR #17, P2-GK1 / P3-GK2: o admin não consegue ligar uma denúncia a quem denunciou.
-- * report_user() redefinida: a auditoria `report_created` não leva actor_id (antes era o id de quem denunciou,
--   legível pelo admin no audit_log); o resto é idêntico ao M4 (assinatura, checagens, limite diário, evidência).
-- * linhas antigas de `report_created` são anonimizadas do mesmo jeito.
-- * leitura direta de `reports` fica só para quem denunciou (as próprias); o admin lê só pelas RPCs
--   (admin_get_report audita `report_viewed`). `report_evidence` sem leitura direta.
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
  ) then
    raise exception 'target not visible' using errcode = '42501';
  end if;

  select id into v_match from public.matches where user_a = least(v_uid, p_target) and user_b = greatest(v_uid, p_target);

  insert into public.reports (reporter_id, reported_id, match_id, context, category, description)
  values (v_uid, p_target, v_match, p_context, p_category, nullif(btrim(p_description), ''))
  returning id into v_report;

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

  insert into public.interactions (actor_id, target_id, type) values (v_uid, p_target, 'pass')
  on conflict (actor_id, target_id) do nothing;

  -- sem actor_id: o audit_log é legível pelo admin e não pode revelar quem denunciou
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
  values (null, 'report_created', 'reports', v_report::text,
    jsonb_build_object('category', p_category, 'context', p_context, 'actor', 'usuario'));
  return v_report;
end;
$$;

revoke all on function public.report_user(uuid, public.report_context, public.report_category, text) from public, anon;
grant execute on function public.report_user(uuid, public.report_context, public.report_category, text) to authenticated;

update public.audit_log
  set actor_id = null, metadata = metadata || jsonb_build_object('actor', 'usuario')
  where action = 'report_created';

drop policy reports_select_own_or_admin on public.reports;
create policy reports_select_own on public.reports
  for select to authenticated using (reporter_id = (select auth.uid()));

revoke select on public.report_evidence from authenticated;
drop policy report_evidence_admin on public.report_evidence;

-- Agendamento diário (06:17 UTC = 03:17 em Recife) quando o pg_cron existe (Supabase local e hospedado).
-- Sem pg_cron a migration segue normalmente; veja docs/DEVELOPMENT.md (rodar admin_run_purge manualmente).
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      perform cron.schedule('meet-and-eat-purge-expired', '17 6 * * *', 'select private.purge_expired()');
    exception when others then
      raise notice 'pg_cron indisponível (%): purge não agendado', sqlerrm;
    end;
  end if;
end;
$$;
