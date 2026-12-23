-- Marco 10 · M10-A (backend): conversas lidas/não lidas, sinal de "mudou" em tempo real (chat e jogo), foto de
-- capa do restaurante, "Confirme sua intenção" uma vez só e P3 seguros do M9.
-- D-24 (dono, 2026-12-23, CONFIRMADO): Marco 10 com 4 prioridades — preparar publicação (sem gastar), fotos dos
-- restaurantes, chat mais vivo (ponto de não lida + chat e jogo atualizando sozinhos), acabamento e pendências;
-- "Confirme sua intenção" aparece UMA vez (fechar no X conta como visto).
-- O resto é PROPOSTA (DECISION-LOG M10A-01..05).

-- ---------------------------------------------------------------------------
-- 1. Lidas / não lidas (M10A-01). Marca por participante e por match: id da última mensagem lida.
--    Sem confirmação de leitura (PROPOSTA): a marca de uma pessoa nunca sai para a outra — nem por RPC,
--    nem por leitura direta, nem por sinal em tempo real (marcar como lida não emite sinal).
-- ---------------------------------------------------------------------------
create table public.match_reads (
  match_id uuid not null references public.matches (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  last_read_message_id bigint not null default 0 check (last_read_message_id >= 0),
  updated_at timestamptz not null default now(),
  primary key (match_id, profile_id)
);

create index match_reads_profile_idx on public.match_reads (profile_id);
-- contagem de não lidas: mensagens do match depois da marca
create index messages_match_id_idx on public.messages (match_id, id);

alter table public.match_reads enable row level security;
revoke all on public.match_reads from anon, authenticated;
grant select on public.match_reads to authenticated;
-- cada um lê só a própria marca (a do outro nunca)
create policy match_reads_select_own on public.match_reads
  for select to authenticated
  using (profile_id = (select auth.uid()));

-- Marca como lida até p_up_to (id da última mensagem que o app mostrou; null = todas as de agora). Nunca volta
-- atrás nem passa da última mensagem do match. Devolve a marca. Erros: no active match.
create function public.mark_match_read(p_match uuid, p_up_to bigint default null)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_max bigint;
  v_mark bigint;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  perform private.require_regular_user();
  if not (select private.is_active_match_participant(p_match)) then
    raise exception 'no active match' using errcode = '42501';
  end if;
  select coalesce(max(id), 0) into v_max from public.messages where match_id = p_match;
  v_mark := greatest(0, least(coalesce(p_up_to, v_max), v_max));
  insert into public.match_reads as r (match_id, profile_id, last_read_message_id)
    values (p_match, v_uid, v_mark)
    on conflict (match_id, profile_id) do update
      set last_read_message_id = greatest(r.last_read_message_id, excluded.last_read_message_id), updated_at = now()
    returning last_read_message_id into v_mark;
  return v_mark;
end;
$$;

revoke all on function public.mark_match_read(uuid, bigint) from public, anon;
grant execute on function public.mark_match_read(uuid, bigint) to authenticated;

-- Lista de conversas + estado calculado no servidor (M10A-01):
--   last_message_at / last_message_body / last_message_mine: a última mensagem (mesma regra da leitura do chat;
--     fecha a UX4-OQ-02 — a lista não precisa mais de uma consulta por match); null sem mensagens
--   unread_count: mensagens do OUTRO depois da minha marca (teto 99); has_unread = unread_count > 0
--   game_pending_for_me: há pergunta do jogo aberta esperando a MINHA resposta (mesma regra do pending_for_me
--     de get_icebreaker_games; não depende da resposta nem da moderação do outro)
-- Ordem igual à anterior (match mais novo primeiro). Reescrita de 20261211040000_reservations.sql.
drop function public.get_my_matches();
create function public.get_my_matches()
returns table (match_id uuid, other_id uuid, display_name text, photo_path text, created_at timestamptz,
  last_message_at timestamptz, last_message_body text, last_message_mine boolean, unread_count int, has_unread boolean,
  game_pending_for_me boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select m.*, o.id as o_id, o.display_name as o_name,
      coalesce((select r.last_read_message_id from public.match_reads r
                where r.match_id = m.id and r.profile_id = (select auth.uid())), 0) as mark
    from public.matches m
    join public.profiles o on o.id = case when m.user_a = (select auth.uid()) then m.user_b else m.user_a end
    where (select auth.uid()) in (m.user_a, m.user_b)
      and m.status = 'active'
      and o.status = 'active'
      and (select private.is_regular_user())
  ), counted as (
    select x.*,
      (select count(*)::int from (
         select 1 from public.messages msg
         where msg.match_id = x.id and msg.id > x.mark and msg.sender_id = x.o_id
         limit 99) u) as unread
    from mine x
  )
  select c.id,
    c.o_id,
    c.o_name,
    (select ph.path from public.profile_photos ph where ph.profile_id = c.o_id order by ph.position limit 1),
    c.created_at,
    lm.created_at,
    lm.body,
    lm.sender_id is not distinct from (select auth.uid()) and lm.id is not null,
    c.unread,
    c.unread > 0,
    exists (
      select 1 from public.icebreaker_games g
      where g.match_id = c.id and g.hidden_at is null
        and private.game_status(g) = 'aberta'
        and (case when (select auth.uid()) = c.user_a then g.answer_a else g.answer_b end) is null)
  from counted c
  left join lateral (
    select msg.id, msg.body, msg.sender_id, msg.created_at from public.messages msg
    where msg.match_id = c.id order by msg.id desc limit 1) lm on true
  order by c.created_at desc;
$$;

revoke all on function public.get_my_matches() from public, anon;
grant execute on function public.get_my_matches() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Sinal de "mudou" por match para o tempo real (M10A-02). Sem conteúdo: só match_id, tipo, contador e hora.
--    O app escuta esta tabela (postgres_changes, a RLS vale) e recarrega pelas RPCs/leituras de sempre, que
--    aplicam moderação e visibilidade. As linhas do jogo NÃO vão para o Realtime.
--    Regra do jogo: só há sinal quando a visão do OUTRO participante muda pela RPC — pergunta nova, revelação,
--    revelação desfeita (resposta ocultada depois de revelada), jogo ocultado/reexibido. Responder sem revelar
--    NÃO emite sinal; por isso a resposta pendente de revisão (que não revela) é igual, também no tempo, à de
--    quem ainda não respondeu, e a primeira resposta normal (que também não revela) não avisa nada ao outro.
--    Uma linha por (match, tipo), atualizada a cada evento: tamanho limitado, sem rotina de limpeza.
--    Chave uuid aleatória (QA #47 P3-3): o payload do Realtime não revela volume da plataforma (um contador
--    global revelaria), e um DELETE em cascata — que o Realtime manda a todos, sem RLS — só leva esse uuid.
-- ---------------------------------------------------------------------------
create table public.match_signals (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches (id) on delete cascade,
  kind text not null check (kind in ('mensagem', 'jogo')),
  seq bigint not null default 1,
  at timestamptz not null default clock_timestamp(),
  unique (match_id, kind)
);

alter table public.match_signals enable row level security;
revoke all on public.match_signals from anon, authenticated;
grant select on public.match_signals to authenticated;
-- mesma regra de quem lê o chat: participante de match ativo, com as duas contas ativas
create policy match_signals_select_participant on public.match_signals
  for select to authenticated
  using ((select private.is_active_match_participant(match_id)));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.match_signals;
  end if;
end;
$$;

create function private.bump_match_signal(p_match uuid, p_kind text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.match_signals as s (match_id, kind) values (p_match, p_kind)
  on conflict (match_id, kind) do update set seq = s.seq + 1, at = clock_timestamp();
$$;

revoke all on function private.bump_match_signal(uuid, text) from public, anon, authenticated;

create function private.on_message_signal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.bump_match_signal(new.match_id, 'mensagem');
  return null;
end;
$$;

revoke all on function private.on_message_signal() from public, anon, authenticated;

create trigger messages_signal
  after insert on public.messages
  for each row execute function private.on_message_signal();

create function private.on_game_signal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.bump_match_signal(new.match_id, 'jogo');
  return null;
end;
$$;

revoke all on function private.on_game_signal() from public, anon, authenticated;

create trigger icebreaker_games_signal_insert
  after insert on public.icebreaker_games
  for each row execute function private.on_game_signal();

-- só o que o outro vê pela RPC: revelação (feita ou desfeita) e ocultação do jogo inteiro. Respostas, pendência
-- e ocultação de resposta ainda não revelada não entram (M10A-02).
create trigger icebreaker_games_signal_update
  after update of revealed_at, hidden_at on public.icebreaker_games
  for each row
  when (old.revealed_at is distinct from new.revealed_at or old.hidden_at is distinct from new.hidden_at)
  execute function private.on_game_signal();

-- ---------------------------------------------------------------------------
-- 3. Foto de capa do restaurante (M10A-03). Bucket próprio PRIVADO (QA #47 P3-2): leitura pela API autenticada
--    (RLS a cada pedido), e só do arquivo que é a capa atual de um restaurante ativo e não oculta. Capa trocada,
--    removida, oculta pelo admin ou arquivo enviado e nunca usado ficam inalcançáveis para quem não é do
--    restaurante na hora, sem depender de o painel apagar o arquivo. Caminho <restaurant_id>/<uuid>.<ext>.
--    Escrita: dono/gerente do restaurante ativo (ou admin), sempre pela RPC auditada. Admin oculta: a capa sai na
--    hora e o restaurante não põe outra até o admin reexibir. Tabela sem leitura direta: o caminho vem pelas RPCs.
-- ---------------------------------------------------------------------------
create table public.restaurant_covers (
  restaurant_id uuid primary key references public.restaurants (id) on delete cascade,
  path text unique,
  hidden_at timestamptz,
  hidden_reason text check (hidden_reason is null or char_length(hidden_reason) between 1 and 200),
  hidden_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  check ((hidden_at is null) = (hidden_reason is null)),
  check (hidden_at is null or path is null),
  check (path is null or path ~ (
    '^' || restaurant_id::text
    || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$'))
);

create index restaurant_covers_hidden_by_idx on public.restaurant_covers (hidden_by);
create index restaurant_covers_updated_by_idx on public.restaurant_covers (updated_by);

alter table public.restaurant_covers enable row level security;
revoke all on public.restaurant_covers from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('restaurant-covers', 'restaurant-covers', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Caminho válido, restaurante existe, capa não está oculta pelo admin, e quem chama edita o restaurante
create function private.can_write_restaurant_cover(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_name ~ ('^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
                   || '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$')
    then exists (select 1 from public.restaurants r where r.id = split_part(p_name, '/', 1)::uuid)
      and not exists (select 1 from public.restaurant_covers c
                      where c.restaurant_id = split_part(p_name, '/', 1)::uuid and c.hidden_at is not null)
      and (select private.can_edit_menu(split_part(p_name, '/', 1)::uuid))
    else false
  end;
$$;

revoke all on function private.can_write_restaurant_cover(text) from public, anon;
grant execute on function private.can_write_restaurant_cover(text) to authenticated;

create function private.restaurant_cover_in_use(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.restaurant_covers c where c.path = p_name);
$$;

revoke all on function private.restaurant_cover_in_use(text) from public, anon;
grant execute on function private.restaurant_cover_in_use(text) to authenticated;

-- Arquivo que é a capa atual (não oculta) de um restaurante ativo: qualquer pessoa logada pode baixar
create function private.can_read_restaurant_cover(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.restaurant_covers c
    join public.restaurants r on r.id = c.restaurant_id and r.status = 'active'
    where c.path = p_name and c.hidden_at is null
  );
$$;

revoke all on function private.can_read_restaurant_cover(text) from public, anon;
grant execute on function private.can_read_restaurant_cover(text) to authenticated;

create policy restaurant_covers_select_current on storage.objects
  for select to authenticated
  using (bucket_id = 'restaurant-covers' and private.can_read_restaurant_cover(name));

create policy restaurant_covers_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'restaurant-covers' and private.can_write_restaurant_cover(name));

-- membro (qualquer papel) ou admin lista os arquivos do próprio restaurante (mesma regra do cardápio)
create policy restaurant_covers_select_members on storage.objects
  for select to authenticated
  using (bucket_id = 'restaurant-covers' and private.can_read_menu_folder(name));

-- capa em uso não se apaga (troque/remova pela RPC antes); admin apaga qualquer arquivo fora de uso
create policy restaurant_covers_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'restaurant-covers'
    and (
      (select private.is_admin())
      or case when split_part(name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then private.can_edit_menu(split_part(name, '/', 1)::uuid) else false end
    )
    and not private.restaurant_cover_in_use(name)
  );

-- Painel (dono/gerente/admin): define (p_path) ou remove (null) a capa. Devolve o caminho anterior (o painel apaga
-- o arquivo velho). Erros: not_allowed (também para id inexistente), restaurant_not_found (só admin), cover_hidden, invalid_photo_path,
-- photo_not_uploaded, photo_too_small.
create function public.restaurant_set_cover(p_restaurant_id uuid, p_path text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
  c public.restaurant_covers;
  v_size bigint;
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  -- permissão antes da existência (GK #47 P3-2): quem não edita recebe not_allowed, exista o id ou não
  v_uid := (select private.menu_require_editor(p_restaurant_id));
  if not exists (select 1 from public.restaurants where id = p_restaurant_id) then
    perform private.biz_error('restaurant_not_found');
  end if;
  insert into public.restaurant_covers (restaurant_id, updated_by) values (p_restaurant_id, v_uid)
    on conflict (restaurant_id) do nothing;
  select * into c from public.restaurant_covers where restaurant_id = p_restaurant_id for update;
  if p_path is not null then
    if c.hidden_at is not null then perform private.biz_error('cover_hidden'); end if;
    if p_path !~ ('^' || p_restaurant_id::text
        || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$') then
      perform private.biz_error('invalid_photo_path');
    end if;
    select (o.metadata ->> 'size')::bigint into v_size
      from storage.objects o where o.bucket_id = 'restaurant-covers' and o.name = p_path;
    if not found then perform private.biz_error('photo_not_uploaded'); end if;
    if v_size is not null and v_size < 1024 then perform private.biz_error('photo_too_small'); end if;
  end if;
  if p_path is not distinct from c.path then return null; end if;
  update public.restaurant_covers set path = p_path, updated_by = v_uid, updated_at = now()
    where restaurant_id = p_restaurant_id;
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (v_uid, case when p_path is null then 'restaurant_cover_removed' else 'restaurant_cover_set' end,
      'restaurants', p_restaurant_id::text, jsonb_build_object('old_path', c.path, 'new_path', p_path));
  return c.path;
end;
$$;

revoke all on function public.restaurant_set_cover(uuid, text) from public, anon;
grant execute on function public.restaurant_set_cover(uuid, text) to authenticated;

-- Admin oculta (com motivo; tira a capa e bloqueia nova até reexibir) ou reexibe (libera nova capa; a antiga não
-- volta). Devolve o caminho retirado (o arquivo já fica inalcançável para o app; o painel pode apagá-lo pela API do Storage). Auditado.
create function public.admin_moderate_restaurant_cover(p_restaurant_id uuid, p_hidden boolean, p_reason text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select private.require_admin());
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_old text;
begin
  if p_hidden is null then perform private.biz_error('invalid_value'); end if;
  if p_hidden and (v_reason is null or char_length(v_reason) > 200) then perform private.biz_error('invalid_reason'); end if;
  if not exists (select 1 from public.restaurants where id = p_restaurant_id) then
    perform private.biz_error('restaurant_not_found');
  end if;
  insert into public.restaurant_covers (restaurant_id, updated_by) values (p_restaurant_id, v_uid)
    on conflict (restaurant_id) do nothing;
  select path into v_old from public.restaurant_covers where restaurant_id = p_restaurant_id for update;
  if p_hidden then
    update public.restaurant_covers
      set path = null, hidden_at = now(), hidden_reason = v_reason, hidden_by = v_uid, updated_by = v_uid, updated_at = now()
      where restaurant_id = p_restaurant_id;
  else
    update public.restaurant_covers
      set hidden_at = null, hidden_reason = null, hidden_by = null, updated_by = v_uid, updated_at = now()
      where restaurant_id = p_restaurant_id;
    v_old := null;
  end if;
  perform private.admin_audit(case when p_hidden then 'restaurant_cover_hidden' else 'restaurant_cover_unhidden' end,
    'restaurants', p_restaurant_id::text, jsonb_build_object('reason', v_reason, 'photo_removed', v_old is not null, 'path', v_old));
  return v_old;
end;
$$;

revoke all on function public.admin_moderate_restaurant_cover(uuid, boolean, text) from public, anon;
grant execute on function public.admin_moderate_restaurant_cover(uuid, boolean, text) to authenticated;

-- App: capas de restaurantes ativos (até 100 ids por chamada; restaurante sem capa ou inativo não aparece)
create function public.get_restaurant_covers(p_restaurant_ids uuid[])
returns table (restaurant_id uuid, cover_path text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if cardinality(p_restaurant_ids) > 100 then perform private.biz_error('invalid_value'); end if;
  return query
  select c.restaurant_id, c.path
  from public.restaurant_covers c
  join public.restaurants r on r.id = c.restaurant_id and r.status = 'active'
  where c.restaurant_id = any (coalesce(p_restaurant_ids, '{}')) and c.path is not null;
end;
$$;

revoke all on function public.get_restaurant_covers(uuid[]) from public, anon;
grant execute on function public.get_restaurant_covers(uuid[]) to authenticated;

-- App: restaurantes sugeridos no match + cover_path. Reescrita de 20261211040000_reservations.sql (mesma regra).
drop function public.get_match_restaurants(uuid);
create function public.get_match_restaurants(p_match uuid)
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
    end,
    (select c.path from public.restaurant_covers c where c.restaurant_id = r.id)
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

-- Painel: restaurantes do operador + capa e estado da moderação da capa (o membro vê o motivo, como no cardápio).
-- Reescrita de 20261222000000_m8a_roles_menu.sql.
drop function public.get_operator_restaurants();
create function public.get_operator_restaurants()
returns table (restaurant_id uuid, name text, member_role text, cover_path text, cover_hidden boolean,
  cover_hidden_reason text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.name,
    case when (select private.is_admin()) then 'admin' else rm.role::text end,
    c.path, coalesce(c.hidden_at is not null, false), c.hidden_reason
  from public.restaurants r
  left join public.restaurant_members rm
    on rm.restaurant_id = r.id and rm.user_id = (select auth.uid())
  left join public.restaurant_covers c on c.restaurant_id = r.id
  where ((select private.is_admin()) and r.status = 'active')
     or (rm.user_id is not null and exists (
       select 1 from public.profiles p
       where p.id = rm.user_id and p.platform_role = 'restaurant_operator' and p.status = 'active'
     ))
  order by r.name;
$$;

revoke all on function public.get_operator_restaurants() from public, anon;
grant execute on function public.get_operator_restaurants() to authenticated;

-- Admin: lista de restaurantes + capa. Reescrita de 20261212000000_admin_trust.sql.
drop function public.admin_list_restaurants();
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
  updated_at timestamptz,
  cover_path text,
  cover_hidden_reason text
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
    r.created_at, r.updated_at,
    c.path, c.hidden_reason
  from public.restaurants r
  left join public.restaurant_covers c on c.restaurant_id = r.id
  order by r.name, r.id;
end;
$$;

revoke all on function public.admin_list_restaurants() from public, anon;
grant execute on function public.admin_list_restaurants() to authenticated;

-- ---------------------------------------------------------------------------
-- 4. "Confirme sua intenção" uma vez só (D-24): fechar no X também apaga a marca no servidor.
-- ---------------------------------------------------------------------------
create function public.dismiss_intent_confirm()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile_editor();
begin
  -- idempotente; não mexe na intenção
  update public.food_profiles set intent_confirm_needed = false
    where profile_id = v_uid and intent_confirm_needed;
end;
$$;

revoke all on function public.dismiss_intent_confirm() from public, anon;
grant execute on function public.dismiss_intent_confirm() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. P3 do M9 (GK #41 P3-GK3, M10A-05): jogo ocultado inteiro pelo admin não conta mais como "aberta" para quem
--    enviou (antes travava novas perguntas até expirar). O limite de 3 por dia continua contando (PROPOSTA) e a
--    pergunta continua usada no match. Reescrita de 20261223010000_m9a2_icebreaker_game.sql.
-- ---------------------------------------------------------------------------
create or replace function public.send_icebreaker(p_match uuid, p_question_key text default null)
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
      where g.match_id = p_match and g.sender_id = v_uid and g.hidden_at is null and private.game_status(g) = 'aberta')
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
