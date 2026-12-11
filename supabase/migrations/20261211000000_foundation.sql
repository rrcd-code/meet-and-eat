-- Meet & Eat — Marco 2: fundação do banco
-- Escopo: identidade, dados privados, consentimentos, configuração, auditoria e regra 18+.
-- Referências: docs/ARCHITECTURE/DOMAIN-MODEL.md, RBAC-MATRIX.md, SECURITY/LGPD-DATA-INVENTORY.md,
-- PRODUCT/BACKLOG-MVP.md (US-01..US-03).
-- Regra geral: o Supabase concede privilégios amplos em "public" a anon/authenticated por padrão.
-- Cada tabela abaixo revoga tudo e concede só o necessário (por coluna quando preciso) + RLS.

-- ---------------------------------------------------------------------------
-- Esquema privado para funções auxiliares (não exposto pela API)
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
create type public.platform_role as enum ('user', 'restaurant_operator', 'admin');
create type public.profile_status as enum ('pending_onboarding', 'active', 'suspended', 'underage', 'deleted');
create type public.gender as enum ('mulher', 'homem', 'nao_binario');
create type public.consent_type as enum ('termos', 'privacidade', 'genero_preferencia', 'restricoes_alimentares');

-- ---------------------------------------------------------------------------
-- updated_at
-- ---------------------------------------------------------------------------
create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- profiles: dados públicos/operacionais (sem nenhum dado sensível)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (display_name is null or (char_length(display_name) between 1 and 40 and btrim(display_name) <> '')),
  bio text check (bio is null or char_length(bio) <= 500),
  platform_role public.platform_role not null default 'user',
  status public.profile_status not null default 'pending_onboarding',
  last_active_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index profiles_role_status_idx on public.profiles (platform_role, status);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- profile_private: dados sensíveis, só o dono lê (F-01). Admin não lê (RBAC).
-- ---------------------------------------------------------------------------
create table public.profile_private (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  birth_date date,
  gender public.gender,
  seeking public.gender[] not null default '{}',
  neighborhood text check (neighborhood is null or char_length(neighborhood) <= 80),
  radius_km smallint not null default 10 check (radius_km between 1 and 50),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint birth_date_plausible check (birth_date is null or birth_date > date '1900-01-01')
);

create trigger profile_private_set_updated_at
  before update on public.profile_private
  for each row execute function private.set_updated_at();

-- "quero conhecer" sem valores repetidos
create function private.normalize_seeking()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.seeking := coalesce(
    (select array_agg(distinct g order by g) from unnest(new.seeking) as g),
    '{}'::public.gender[]
  );
  return new;
end;
$$;

create trigger profile_private_normalize_seeking
  before insert or update of seeking on public.profile_private
  for each row execute function private.normalize_seeking();

-- ---------------------------------------------------------------------------
-- consents: registro de consentimentos com versão (US-03)
-- ---------------------------------------------------------------------------
create table public.consents (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  type public.consent_type not null,
  version text not null check (char_length(version) between 1 and 20),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint revoked_after_granted check (revoked_at is null or revoked_at >= granted_at)
);

create index consents_profile_idx on public.consents (profile_id, type);

-- Datas de consentimento são do servidor (evidência LGPD): o cliente não escolhe granted_at nem revoked_at.
create function private.consents_server_timestamps()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.granted_at := now();
    new.revoked_at := null;
  elsif old.revoked_at is null and new.revoked_at is not null then
    new.revoked_at := now();
  end if;
  return new;
end;
$$;

create trigger consents_server_timestamps
  before insert or update on public.consents
  for each row execute function private.consents_server_timestamps();

-- ---------------------------------------------------------------------------
-- app_config: pesos do score e limites (OQ-03, F-02)
-- ---------------------------------------------------------------------------
create table public.app_config (
  key text primary key check (key ~ '^[a-z][a-z0-9_]*$'),
  value jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

create trigger app_config_set_updated_at
  before update on public.app_config
  for each row execute function private.set_updated_at();

insert into public.app_config (key, value) values
  ('score_weights', '{"gastronomia":35,"estilo_saida":20,"intencao":15,"disponibilidade":15,"preco":10,"distancia":5}'),
  ('limits', '{"likes_per_minute":30,"messages_per_minute":20,"message_max_chars":1000,"photo_max_mb":5,"max_photos":6,"max_favorites":5,"inactive_days":30}');

-- ---------------------------------------------------------------------------
-- audit_log: ações críticas; escrito só por funções do servidor
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  action text not null,
  entity text not null,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index audit_log_entity_idx on public.audit_log (entity, entity_id);
create index audit_log_created_idx on public.audit_log (created_at desc);

-- ---------------------------------------------------------------------------
-- Funções auxiliares de autorização
-- ---------------------------------------------------------------------------
create function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and p.platform_role = 'admin'
      and p.status = 'active'
  );
$$;

revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- Criação automática do perfil ao cadastrar no Auth
-- ---------------------------------------------------------------------------
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id) values (new.id);
  insert into public.profile_private (profile_id) values (new.id);
  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- RPC: registrar data de nascimento (US-02, F-05)
-- Imutável pelo usuário; menor de 18 vira 'underage' e a tentativa é auditada.
-- ---------------------------------------------------------------------------
create function public.set_birth_date(p_birth_date date)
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

revoke all on function public.set_birth_date(date) from public, anon;
grant execute on function public.set_birth_date(date) to authenticated;

-- ---------------------------------------------------------------------------
-- Gênero e "quero conhecer" exigem consentimento específico ativo (LGPD art. 11; G-02)
-- ---------------------------------------------------------------------------
create function private.require_gender_consent()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.gender is distinct from old.gender or new.seeking is distinct from old.seeking)
     and (new.gender is not null or cardinality(new.seeking) > 0)
     and not exists (
       select 1 from public.consents c
       where c.profile_id = new.profile_id
         and c.type = 'genero_preferencia'
         and c.revoked_at is null
     ) then
    raise exception 'consent required: genero_preferencia' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profile_private_require_gender_consent
  before update of gender, seeking on public.profile_private
  for each row execute function private.require_gender_consent();

-- Revogar o consentimento interrompe o tratamento: gênero e "quero conhecer" são apagados.
-- (Restrições alimentares seguem a mesma regra quando a tabela existir, no M3.)
create function private.erase_on_gender_consent_revoke()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.type = 'genero_preferencia' and old.revoked_at is null and new.revoked_at is not null
     and not exists (
       select 1 from public.consents c
       where c.profile_id = new.profile_id and c.type = 'genero_preferencia'
         and c.revoked_at is null and c.id <> new.id
     ) then
    update public.profile_private
      set gender = null, seeking = '{}'
      where profile_id = new.profile_id;
  end if;
  return new;
end;
$$;

revoke all on function private.erase_on_gender_consent_revoke() from public, anon, authenticated;

create trigger consents_erase_on_gender_revoke
  after update of revoked_at on public.consents
  for each row execute function private.erase_on_gender_consent_revoke();

-- ---------------------------------------------------------------------------
-- Alterações de app_config são auditadas (G-03)
-- ---------------------------------------------------------------------------
create function private.audit_app_config()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_by := (select auth.uid());
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
  values (
    (select auth.uid()), 'app_config_update', 'app_config', new.key,
    jsonb_build_object('old', old.value, 'new', new.value)
  );
  return new;
end;
$$;

revoke all on function private.audit_app_config() from public, anon, authenticated;

create trigger app_config_audit
  before update on public.app_config
  for each row execute function private.audit_app_config();

-- ---------------------------------------------------------------------------
-- Privilégios (por coluna) + RLS
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.profile_private enable row level security;
alter table public.consents enable row level security;
alter table public.app_config enable row level security;
alter table public.audit_log enable row level security;

revoke all on public.profiles, public.profile_private, public.consents, public.app_config, public.audit_log
  from anon, authenticated;

-- profiles: lê a própria linha; admin lê todas (só campos operacionais, sem dado sensível — exceção registrada na RBAC, G-04); edita só nome e bio
grant select on public.profiles to authenticated;
grant update (display_name, bio) on public.profiles to authenticated;

create policy profiles_select_own_or_admin on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and status not in ('underage', 'suspended', 'deleted'))
  with check (id = (select auth.uid()));

-- profile_private: só o dono; data de nascimento só via set_birth_date
grant select on public.profile_private to authenticated;
grant update (gender, seeking, neighborhood, radius_km) on public.profile_private to authenticated;

create policy profile_private_select_own on public.profile_private
  for select to authenticated
  using (profile_id = (select auth.uid()));

create policy profile_private_update_own on public.profile_private
  for update to authenticated
  using (
    profile_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.status not in ('underage', 'suspended', 'deleted')
    )
  )
  with check (profile_id = (select auth.uid()));

-- consents: o dono registra e revoga os próprios
grant select, insert (profile_id, type, version) on public.consents to authenticated;
grant update (revoked_at) on public.consents to authenticated;

create policy consents_select_own on public.consents
  for select to authenticated
  using (profile_id = (select auth.uid()));

-- Conta bloqueada não registra novos consentimentos; revogar continua permitido (direito do titular).
create policy consents_insert_own on public.consents
  for insert to authenticated
  with check (
    profile_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.status not in ('underage', 'suspended', 'deleted')
    )
  );

create policy consents_revoke_own on public.consents
  for update to authenticated
  using (profile_id = (select auth.uid()) and revoked_at is null)
  with check (profile_id = (select auth.uid()) and revoked_at is not null);

-- app_config: leitura para autenticados; alteração só admin
grant select on public.app_config to authenticated;
grant update (value) on public.app_config to authenticated;

create policy app_config_select on public.app_config
  for select to authenticated
  using (true);

create policy app_config_update_admin on public.app_config
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- audit_log: leitura só admin; escrita só por funções security definer
grant select on public.audit_log to authenticated;

create policy audit_log_select_admin on public.audit_log
  for select to authenticated
  using ((select private.is_admin()));
