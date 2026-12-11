-- Meet & Eat — Marco 3 (parte 1): onboarding gastronômico
-- Backlog: US-03, US-05..US-10. Decisões: DECISIONS-M0 (OQ-05, OQ-06, OQ-06b), LGPD-DATA-INVENTORY.
-- Dados sensíveis (restrições alimentares) só para o dono e só com consentimento específico.

-- ---------------------------------------------------------------------------
-- Catálogos gastronômicos (gerenciados pelo admin)
-- ---------------------------------------------------------------------------
create table public.catalog_cuisines (
  key text primary key check (key ~ '^[a-z][a-z0-9_]*$'),
  label text not null check (char_length(label) between 1 and 40),
  active boolean not null default true,
  position smallint not null default 0
);

create table public.catalog_outing_styles (
  key text primary key check (key ~ '^[a-z][a-z0-9_]*$'),
  label text not null check (char_length(label) between 1 and 40),
  active boolean not null default true,
  position smallint not null default 0
);

create table public.catalog_dietary_restrictions (
  key text primary key check (key ~ '^[a-z][a-z0-9_]*$'),
  label text not null check (char_length(label) between 1 and 40),
  active boolean not null default true,
  position smallint not null default 0
);

insert into public.catalog_cuisines (key, label, position) values
  ('nordestina', 'Nordestina', 1), ('frutos_do_mar', 'Frutos do mar', 2), ('japonesa', 'Japonesa', 3),
  ('italiana', 'Italiana', 4), ('pizza', 'Pizza', 5), ('hamburguer', 'Hambúrguer', 6),
  ('churrasco', 'Churrasco', 7), ('arabe', 'Árabe', 8), ('mexicana', 'Mexicana', 9),
  ('vegetariana', 'Vegetariana', 10), ('vegana', 'Vegana', 11), ('chinesa', 'Chinesa', 12),
  ('portuguesa', 'Portuguesa', 13), ('peruana', 'Peruana', 14), ('cafe_doces', 'Café e doces', 15),
  ('petiscos', 'Petiscos', 16);

insert into public.catalog_outing_styles (key, label, position) values
  ('jantar_romantico', 'Jantar romântico', 1), ('boteco', 'Boteco descontraído', 2),
  ('brunch', 'Brunch', 3), ('almoco', 'Almoço', 4), ('cafe', 'Café', 5),
  ('happy_hour', 'Happy hour', 6), ('experiencia_gastronomica', 'Experiência gastronômica', 7);

insert into public.catalog_dietary_restrictions (key, label, position) values
  ('vegetariano', 'Vegetariano', 1), ('vegano', 'Vegano', 2), ('sem_gluten', 'Sem glúten', 3),
  ('sem_lactose', 'Sem lactose', 4), ('halal', 'Halal', 5), ('kosher', 'Kosher', 6),
  ('alergia_frutos_do_mar', 'Alergia a frutos do mar', 7), ('alergia_amendoim', 'Alergia a amendoim', 8);

-- ---------------------------------------------------------------------------
-- Restaurantes (curados pelo admin; OQ-01). Localização entra com a descoberta.
-- ---------------------------------------------------------------------------
create type public.restaurant_status as enum ('active', 'inactive');

create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  neighborhood text not null check (char_length(neighborhood) between 1 and 80),
  address text not null check (char_length(address) between 1 and 200),
  cuisines text[] not null default '{}',
  price_range smallint not null check (price_range between 1 and 4),
  dietary_options text[] not null default '{}',
  status public.restaurant_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index restaurants_status_idx on public.restaurants (status);

create function private.validate_restaurant()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.cuisines := coalesce((select array_agg(distinct c order by c) from unnest(new.cuisines) c), '{}');
  new.dietary_options := coalesce((select array_agg(distinct d order by d) from unnest(new.dietary_options) d), '{}');
  if exists (select 1 from unnest(new.cuisines) c where not exists (select 1 from public.catalog_cuisines k where k.key = c)) then
    raise exception 'unknown cuisine' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(new.dietary_options) d where not exists (select 1 from public.catalog_dietary_restrictions k where k.key = d)) then
    raise exception 'unknown dietary option' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger restaurants_validate
  before insert or update on public.restaurants
  for each row execute function private.validate_restaurant();

create trigger restaurants_set_updated_at
  before update on public.restaurants
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Perfil gastronômico (não sensível)
-- ---------------------------------------------------------------------------
create type public.relationship_intent as enum ('relacionamento_serio', 'conhecer_pessoas', 'ainda_decidindo');
create type public.day_period as enum ('manha', 'tarde', 'noite');

create table public.food_profiles (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  cuisines text[] not null default '{}',
  outing_styles text[] not null default '{}',
  price_range smallint check (price_range between 1 and 4),
  relationship_intent public.relationship_intent,
  updated_at timestamptz not null default now()
);

create trigger food_profiles_set_updated_at
  before update on public.food_profiles
  for each row execute function private.set_updated_at();

-- Restrições alimentares: sensível (religião/saúde) — só o dono, com consentimento (OQ-06b)
create table public.dietary_private (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  restrictions text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create trigger dietary_private_set_updated_at
  before update on public.dietary_private
  for each row execute function private.set_updated_at();

create table public.availability (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),
  period public.day_period not null,
  primary key (profile_id, weekday, period)
);

create table public.favorite_restaurants (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (profile_id, restaurant_id)
);

create index favorite_restaurants_restaurant_idx on public.favorite_restaurants (restaurant_id);

create table public.profile_photos (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  path text not null unique,
  position smallint not null check (position between 0 and 5),
  created_at timestamptz not null default now(),
  unique (profile_id, position),
  constraint photo_path_owner check (path ~ ('^' || profile_id::text || '/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$'))
);

-- ---------------------------------------------------------------------------
-- Validações no servidor
-- ---------------------------------------------------------------------------
create function private.validate_food_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.cuisines := coalesce((select array_agg(distinct c order by c) from unnest(new.cuisines) as c), '{}');
  new.outing_styles := coalesce((select array_agg(distinct s order by s) from unnest(new.outing_styles) as s), '{}');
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

create trigger food_profiles_validate
  before insert or update on public.food_profiles
  for each row execute function private.validate_food_profile();

create function private.validate_dietary()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.restrictions := coalesce((select array_agg(distinct r order by r) from unnest(new.restrictions) as r), '{}');
  if exists (
    select 1 from unnest(new.restrictions) as r
    where not exists (select 1 from public.catalog_dietary_restrictions k where k.key = r and k.active)
  ) then
    raise exception 'unknown restriction' using errcode = '22023';
  end if;
  if cardinality(new.restrictions) > 0 and not exists (
    select 1 from public.consents c
    where c.profile_id = new.profile_id and c.type = 'restricoes_alimentares' and c.revoked_at is null
  ) then
    raise exception 'consent required: restricoes_alimentares' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger dietary_private_validate
  before insert or update on public.dietary_private
  for each row execute function private.validate_dietary();

-- Revogar o consentimento de restrições apaga as restrições (mesma regra do gênero)
create function private.erase_on_dietary_consent_revoke()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.type = 'restricoes_alimentares' and old.revoked_at is null and new.revoked_at is not null
     and not exists (
       select 1 from public.consents c
       where c.profile_id = new.profile_id and c.type = 'restricoes_alimentares'
         and c.revoked_at is null and c.id <> new.id
     ) then
    delete from public.dietary_private where profile_id = new.profile_id;
  end if;
  return new;
end;
$$;

revoke all on function private.erase_on_dietary_consent_revoke() from public, anon, authenticated;

create trigger consents_erase_on_dietary_revoke
  after update of revoked_at on public.consents
  for each row execute function private.erase_on_dietary_consent_revoke();

create function private.validate_favorite()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_max int := coalesce(((select value from public.app_config where key = 'limits') ->> 'max_favorites')::int, 5);
begin
  if not exists (select 1 from public.restaurants r where r.id = new.restaurant_id and r.status = 'active') then
    raise exception 'restaurant not available' using errcode = '22023';
  end if;
  -- trava por usuário para evitar corrida entre inserções simultâneas
  perform pg_advisory_xact_lock(hashtextextended(new.profile_id::text, 1));
  if (select count(*) from public.favorite_restaurants f where f.profile_id = new.profile_id) >= v_max then
    raise exception 'too many favorites' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger favorite_restaurants_validate
  before insert on public.favorite_restaurants
  for each row execute function private.validate_favorite();

create function private.validate_photo_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max int := coalesce(((select value from public.app_config where key = 'limits') ->> 'max_photos')::int, 6);
begin
  if new.path !~ ('^' || new.profile_id::text || '/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$') then
    raise exception 'invalid photo path' using errcode = '23514';
  end if;
  -- o arquivo precisa existir no storage antes do registro (GK-01)
  if not exists (select 1 from storage.objects o where o.bucket_id = 'profile-photos' and o.name = new.path) then
    raise exception 'photo file not uploaded' using errcode = '23503';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.profile_id::text, 2));
  if (select count(*) from public.profile_photos p where p.profile_id = new.profile_id) >= v_max then
    raise exception 'too many photos' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function private.validate_photo_count() from public, anon, authenticated;

create trigger profile_photos_validate
  before insert on public.profile_photos
  for each row execute function private.validate_photo_count();

-- ---------------------------------------------------------------------------
-- Storage: fotos de perfil em bucket privado; cada usuário só mexe na própria pasta (ADR-008)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy profile_photos_select_own on storage.objects
  for select to authenticated
  using (bucket_id = 'profile-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);


-- ---------------------------------------------------------------------------
-- Eventos de métrica pseudonimizados (US-33; LGPD-DATA-INVENTORY: ID pseudônimo estável)
-- ---------------------------------------------------------------------------
create table private.settings (key text primary key, value text not null);
revoke all on private.settings from public, anon, authenticated;
insert into private.settings (key, value) values ('pseudo_salt', gen_random_uuid()::text || gen_random_uuid()::text);

create table public.events (
  id bigint generated always as identity primary key,
  name text not null check (name ~ '^[a-z][a-z0-9_]*$'),
  user_pseudo_id text not null,
  props jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index events_name_created_idx on public.events (name, created_at);

create function private.pseudo_id(p_uid uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select encode(sha256(convert_to(p_uid::text || (select value from private.settings where key = 'pseudo_salt'), 'UTF8')), 'hex');
$$;

revoke all on function private.pseudo_id(uuid) from public, anon, authenticated;

create function private.log_event(p_uid uuid, p_name text, p_props jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.events (name, user_pseudo_id, props) values (p_name, private.pseudo_id(p_uid), coalesce(p_props, '{}'));
$$;

revoke all on function private.log_event(uuid, text, jsonb) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- RPC: concluir onboarding (US-09) — valida tudo no servidor e ativa o perfil
-- ---------------------------------------------------------------------------
create function public.complete_onboarding()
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
      and price_range is not null and relationship_intent is not null
  ) then
    v_missing := array_append(v_missing, 'gastronomia');
  end if;
  if not exists (select 1 from public.availability where profile_id = v_uid) then
    v_missing := array_append(v_missing, 'disponibilidade');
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

revoke all on function public.complete_onboarding() from public, anon;
grant execute on function public.complete_onboarding() to authenticated;

-- ---------------------------------------------------------------------------
-- Privilégios + RLS
-- ---------------------------------------------------------------------------
alter table public.catalog_cuisines enable row level security;
alter table public.catalog_outing_styles enable row level security;
alter table public.catalog_dietary_restrictions enable row level security;
alter table public.restaurants enable row level security;
alter table public.food_profiles enable row level security;
alter table public.dietary_private enable row level security;
alter table public.availability enable row level security;
alter table public.favorite_restaurants enable row level security;
alter table public.profile_photos enable row level security;
alter table public.events enable row level security;

revoke all on public.catalog_cuisines, public.catalog_outing_styles, public.catalog_dietary_restrictions,
  public.restaurants, public.food_profiles, public.dietary_private, public.availability,
  public.favorite_restaurants, public.profile_photos, public.events
  from anon, authenticated;

-- events: leitura agregada só pelo admin; escrita só por funções do servidor
grant select on public.events to authenticated;
create policy events_admin_read on public.events for select to authenticated using ((select private.is_admin()));

-- Catálogos: leitura para autenticados; escrita só admin
grant select, insert, update on public.catalog_cuisines, public.catalog_outing_styles,
  public.catalog_dietary_restrictions to authenticated;

create policy catalog_cuisines_read on public.catalog_cuisines for select to authenticated using (true);
create policy catalog_cuisines_admin_insert on public.catalog_cuisines for insert to authenticated with check ((select private.is_admin()));
create policy catalog_cuisines_admin_update on public.catalog_cuisines for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy catalog_outing_read on public.catalog_outing_styles for select to authenticated using (true);
create policy catalog_outing_admin_insert on public.catalog_outing_styles for insert to authenticated with check ((select private.is_admin()));
create policy catalog_outing_admin_update on public.catalog_outing_styles for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy catalog_dietary_read on public.catalog_dietary_restrictions for select to authenticated using (true);
create policy catalog_dietary_admin_insert on public.catalog_dietary_restrictions for insert to authenticated with check ((select private.is_admin()));
create policy catalog_dietary_admin_update on public.catalog_dietary_restrictions for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- Restaurantes: usuário vê só ativos; admin gerencia (US-30)
grant select, insert, update on public.restaurants to authenticated;

create policy restaurants_read_active on public.restaurants
  for select to authenticated
  using (status = 'active' or (select private.is_admin()));
create policy restaurants_admin_insert on public.restaurants
  for insert to authenticated with check ((select private.is_admin()));
create policy restaurants_admin_update on public.restaurants
  for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

-- Dados de onboarding: só o dono, e só com a conta liberada para edição
create function private.can_edit_own(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_profile_id = (select auth.uid()) and exists (
    select 1 from public.profiles p
    where p.id = p_profile_id and p.status in ('pending_onboarding', 'active')
  );
$$;

revoke all on function private.can_edit_own(uuid) from public, anon;
grant execute on function private.can_edit_own(uuid) to authenticated;

-- Fotos no storage: só o dono e só com a conta liberada (QA: menor/suspenso não envia foto)
create policy profile_photos_insert_own on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select private.can_edit_own((select auth.uid())))
  );

-- arquivo ainda referenciado por profile_photos não pode ser apagado (GK-01): apague o registro primeiro
create policy profile_photos_delete_own on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (select 1 from public.profile_photos ph where ph.path = name)
  );

-- ---------------------------------------------------------------------------
-- Perfil ativo mantém os requisitos do onboarding (QA): verificação no fim da transação
-- ---------------------------------------------------------------------------
create function private.assert_active_profile_complete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pid uuid := coalesce(new.profile_id, old.profile_id);
  v_status public.profile_status;
begin
  -- trava a linha do perfil para não correr com complete_onboarding (GK-03)
  select status into v_status from public.profiles where id = v_pid for update;
  if v_status is distinct from 'active' then
    return null;
  end if;
  if not exists (select 1 from public.profile_photos where profile_id = v_pid) then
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

create constraint trigger profile_photos_active_check
  after delete on public.profile_photos deferrable initially deferred
  for each row execute function private.assert_active_profile_complete();
create constraint trigger availability_active_check
  after delete on public.availability deferrable initially deferred
  for each row execute function private.assert_active_profile_complete();
create constraint trigger food_profiles_active_check
  after update or delete on public.food_profiles deferrable initially deferred
  for each row execute function private.assert_active_profile_complete();

-- ---------------------------------------------------------------------------
-- RPCs atômicas para substituir listas (QA: apagar e inserir sem transação perdia dados)
-- ---------------------------------------------------------------------------
create function public.set_availability(p_slots jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if jsonb_typeof(p_slots) is distinct from 'array' or jsonb_array_length(p_slots) > 21 then
    raise exception 'invalid slots' using errcode = '22023';
  end if;
  delete from public.availability where profile_id = v_uid;
  insert into public.availability (profile_id, weekday, period)
  select distinct v_uid, (e->>'weekday')::smallint, (e->>'period')::public.day_period
  from jsonb_array_elements(p_slots) e;
end;
$$;

create function public.set_favorites(p_restaurant_ids uuid[])
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  delete from public.favorite_restaurants where profile_id = v_uid;
  insert into public.favorite_restaurants (profile_id, restaurant_id)
  select v_uid, r from (select distinct unnest(coalesce(p_restaurant_ids, '{}')) as r) s;
end;
$$;

revoke all on function public.set_availability(jsonb) from public, anon;
revoke all on function public.set_favorites(uuid[]) from public, anon;
grant execute on function public.set_availability(jsonb) to authenticated;
grant execute on function public.set_favorites(uuid[]) to authenticated;

grant select, insert (profile_id, cuisines, outing_styles, price_range, relationship_intent),
  update (cuisines, outing_styles, price_range, relationship_intent) on public.food_profiles to authenticated;
create policy food_profiles_select_own on public.food_profiles for select to authenticated using (profile_id = (select auth.uid()));
create policy food_profiles_insert_own on public.food_profiles for insert to authenticated with check ((select private.can_edit_own(profile_id)));
create policy food_profiles_update_own on public.food_profiles for update to authenticated using ((select private.can_edit_own(profile_id))) with check ((select private.can_edit_own(profile_id)));

grant select, insert (profile_id, restrictions), update (restrictions), delete on public.dietary_private to authenticated;
create policy dietary_select_own on public.dietary_private for select to authenticated using (profile_id = (select auth.uid()));
create policy dietary_insert_own on public.dietary_private for insert to authenticated with check ((select private.can_edit_own(profile_id)));
create policy dietary_update_own on public.dietary_private for update to authenticated using ((select private.can_edit_own(profile_id))) with check ((select private.can_edit_own(profile_id)));
create policy dietary_delete_own on public.dietary_private for delete to authenticated using (profile_id = (select auth.uid()));

grant select, insert, delete on public.availability to authenticated;
create policy availability_select_own on public.availability for select to authenticated using (profile_id = (select auth.uid()));
create policy availability_insert_own on public.availability for insert to authenticated with check ((select private.can_edit_own(profile_id)));
create policy availability_delete_own on public.availability for delete to authenticated using ((select private.can_edit_own(profile_id)));

grant select, insert (profile_id, restaurant_id), delete on public.favorite_restaurants to authenticated;
create policy favorites_select_own on public.favorite_restaurants for select to authenticated using (profile_id = (select auth.uid()));
create policy favorites_insert_own on public.favorite_restaurants for insert to authenticated with check ((select private.can_edit_own(profile_id)));
create policy favorites_delete_own on public.favorite_restaurants for delete to authenticated using ((select private.can_edit_own(profile_id)));

grant select, insert (profile_id, path, position), delete on public.profile_photos to authenticated;
create policy photos_select_own on public.profile_photos for select to authenticated using (profile_id = (select auth.uid()));
create policy photos_insert_own on public.profile_photos for insert to authenticated with check ((select private.can_edit_own(profile_id)));
create policy photos_delete_own on public.profile_photos for delete to authenticated using ((select private.can_edit_own(profile_id)));
