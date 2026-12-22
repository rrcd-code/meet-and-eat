-- Marco 8, fatia C (backend) — Surpresa com consentimento (US-42..US-50; D-18 §5, D-19, D19-03).
-- Dados 100% por RPC: nenhuma leitura ou escrita direta das tabelas novas (RLS ligada, sem políticas, sem grants).
--
-- CONFIRMADO (usuário): só depois de reserva confirmada; o convidado sabe só que existe uma surpresa (não o tipo
-- nem o conteúdo), aceita ou recusa e escolhe limites numa lista fechada; depois o restaurante (dono/gerente)
-- aceita ou recusa; o funcionário lê o necessário e não decide; o restaurante não recebe nome novo (rótulo
-- "para o titular da reserva" / "para o acompanhante", calculado aqui); tipos em lista fechada + observação curta
-- moderada; sem pagamento no app.
-- PROPOSTA (D-18, revisável): slugs dos tipos/limites/motivos, prazos (criar ≥ 12 h antes; convidado responde em
-- 24 h ou até 6 h antes; restaurante decide até 3 h antes; convidado revoga até 2 h antes), uma surpresa por
-- reserva (para sempre: recusa, cancelamento ou expiração não liberam outra), 3 surpresas por pessoa a cada 30 dias,
-- conflitos tipo × limite, retenção das observações (30 dias após o horário), bloqueio do recurso pelo admin.
--
-- ATENÇÃO (enum): o valor 'surpresa' de report_context é adicionado aqui e a CLI aplica cada migration numa
-- transação; por isso ele só aparece dentro de corpos plpgsql (avaliados na execução), como no 'banned' do M5.

alter type public.report_context add value if not exists 'surpresa';

-- ---------------------------------------------------------------------------
-- 1. Listas fechadas e estados
-- ---------------------------------------------------------------------------
create type public.surprise_status as enum (
  'aguardando_convidado', 'ajuste_necessario', 'aguardando_restaurante', 'confirmada',
  'recusada_convidado', 'recusada_restaurante', 'expirada', 'cancelada', 'revogada', 'realizada'
);
create type public.surprise_type as enum (
  'comida_especifica', 'aniversario', 'pedido_de_namoro', 'musica', 'decoracao', 'outro'
);
create type public.surprise_limit as enum (
  'sem_musica_ao_vivo', 'nada_em_publico', 'sem_fotos_ou_video', 'sem_alcool', 'sem_decoracao_chamativa'
);
create type public.surprise_decline_reason as enum (
  'nao_oferecemos', 'sem_estrutura_no_horario', 'item_indisponivel', 'outro'
);

-- Regras PROPOSTA em app_config (horas). Validadas em private.validate_app_config.
insert into public.app_config (key, value) values
  ('surprise_rules', '{"create_min_hours":12,"invitee_max_hours":24,"invitee_min_hours_before":6,"restaurant_min_hours_before":3,"revoke_min_hours_before":2,"per_user_30_days":3,"notes_retention_days":30}')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Tabelas
-- ---------------------------------------------------------------------------
create table public.surprises (
  id uuid primary key default gen_random_uuid(),
  -- uma surpresa por reserva, em qualquer estado (PROPOSTA, OQ-D18-06); sai junto com o pedido na retenção (12 meses)
  reservation_id uuid not null unique references public.reservation_requests (id) on delete cascade,
  restaurant_id uuid not null references public.restaurants (id) on delete restrict,
  -- cópia do horário do pedido (imutável), base de todos os prazos
  starts_at timestamptz not null,
  creator_id uuid references public.profiles (id) on delete set null,
  invitee_id uuid references public.profiles (id) on delete set null,
  -- convidado = quem propôs o encontro (titular do pedido)? Calculado na criação; o restaurante só vê este rótulo
  invitee_is_holder boolean not null,
  surprise_type public.surprise_type not null,
  menu_item_id uuid references public.menu_items (id) on delete set null,
  creator_note text check (creator_note is null or char_length(creator_note) between 1 and 200),
  creator_note_hidden boolean not null default false,
  invitee_limits public.surprise_limit[] not null default '{}',
  invitee_note text check (invitee_note is null or char_length(invitee_note) between 1 and 140),
  invitee_note_hidden boolean not null default false,
  -- o convidado retirou o consentimento (pode ser depois de um fim interno que ele ainda não via — QA PR #34 P1)
  invitee_revoked_at timestamptz,
  status public.surprise_status not null default 'aguardando_convidado',
  invitee_deadline timestamptz not null,
  invitee_accepted_at timestamptz,
  sent_to_restaurant_at timestamptz,
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  decline_reason public.surprise_decline_reason,
  decline_text text check (decline_text is null or char_length(decline_text) between 1 and 200),
  decline_text_hidden boolean not null default false,
  notes_purged_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint surprises_item_only_food check (menu_item_id is null or surprise_type = 'comida_especifica'),
  constraint surprises_reason_only_on_decline check (
    (decline_reason is null and decline_text is null) or status in ('recusada_restaurante', 'cancelada')),
  constraint surprises_limits_after_accept check (
    (invitee_limits = '{}' and invitee_note is null) or invitee_accepted_at is not null),
  constraint surprises_distinct_people check (creator_id is null or invitee_id is null or creator_id <> invitee_id)
);

create index surprises_restaurant_idx on public.surprises (restaurant_id, status, starts_at)
  where sent_to_restaurant_at is not null;
create index surprises_creator_idx on public.surprises (creator_id, created_at desc);
create index surprises_invitee_idx on public.surprises (invitee_id);
create index surprises_menu_item_idx on public.surprises (menu_item_id) where menu_item_id is not null;
create index surprises_decided_by_idx on public.surprises (decided_by) where decided_by is not null;
create index surprises_open_idx on public.surprises (status, starts_at)
  where status in ('aguardando_convidado', 'ajuste_necessario', 'aguardando_restaurante', 'confirmada');
create index surprises_notes_purge_idx on public.surprises (starts_at) where notes_purged_at is null;

create table public.surprise_status_history (
  id bigint generated always as identity primary key,
  surprise_id uuid not null references public.surprises (id) on delete cascade,
  from_status public.surprise_status,
  to_status public.surprise_status not null,
  actor_kind text not null check (actor_kind in ('criador', 'convidado', 'restaurante', 'sistema', 'admin')),
  actor_id uuid references public.profiles (id) on delete set null,
  reason text check (reason is null or reason ~ '^[a-z][a-z0-9_]*$'),
  at timestamptz not null default clock_timestamp()
);

create index surprise_status_history_surprise_idx on public.surprise_status_history (surprise_id, at);
create index surprise_status_history_actor_idx on public.surprise_status_history (actor_id) where actor_id is not null;

-- Bloqueio do recurso de surpresa por conta (admin, após denúncia procedente — US-50)
create table public.surprise_feature_blocks (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  note text check (note is null or char_length(note) <= 500),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Cópia da surpresa no momento da denúncia (US-50); as mensagens vão para report_evidence (formato do M3)
create table public.surprise_report_snapshots (
  report_id uuid primary key references public.reports (id) on delete cascade,
  surprise_id uuid references public.surprises (id) on delete set null,
  snapshot jsonb not null,
  created_at timestamptz not null default now()
);

create index surprise_report_snapshots_surprise_idx on public.surprise_report_snapshots (surprise_id);

alter table public.surprises enable row level security;
alter table public.surprise_status_history enable row level security;
alter table public.surprise_feature_blocks enable row level security;
alter table public.surprise_report_snapshots enable row level security;

-- Sem políticas e sem grants: criador, convidado, restaurante e admin leem só pelas RPCs abaixo, cada uma com o
-- recorte do seu papel (o convidado nunca vê tipo/observação/item por nenhum caminho).
revoke all on public.surprises, public.surprise_status_history, public.surprise_feature_blocks,
  public.surprise_report_snapshots from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Máquina de estados e imutabilidade (defesa em profundidade; as RPCs já checam)
-- ---------------------------------------------------------------------------
create function private.validate_surprise_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.reservation_id is distinct from old.reservation_id or new.restaurant_id is distinct from old.restaurant_id
     or new.starts_at is distinct from old.starts_at or new.invitee_is_holder is distinct from old.invitee_is_holder
     or (new.creator_id is distinct from old.creator_id and new.creator_id is not null)
     or (new.invitee_id is distinct from old.invitee_id and new.invitee_id is not null)
     or new.invitee_deadline is distinct from old.invitee_deadline
     or new.created_at is distinct from old.created_at then
    raise exception 'immutable surprise field' using errcode = '23514';
  end if;
  if new.status is distinct from old.status and not (
    (old.status = 'aguardando_convidado' and new.status in
       ('recusada_convidado', 'ajuste_necessario', 'aguardando_restaurante', 'expirada', 'cancelada'))
    or (old.status = 'ajuste_necessario' and new.status in ('aguardando_restaurante', 'expirada', 'cancelada', 'revogada'))
    or (old.status = 'aguardando_restaurante' and new.status in
       ('confirmada', 'recusada_restaurante', 'expirada', 'cancelada', 'revogada'))
    or (old.status = 'confirmada' and new.status in ('realizada', 'cancelada', 'revogada'))
  ) then
    raise exception 'invalid surprise transition % -> %', old.status, new.status using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.validate_surprise_change() from public, anon, authenticated;

create trigger surprises_validate_change
  before update on public.surprises
  for each row execute function private.validate_surprise_change();

create function private.surprise_history_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- só a cascata do FK (actor_id → null) altera uma linha
  if new.surprise_id is distinct from old.surprise_id or new.from_status is distinct from old.from_status
     or new.to_status is distinct from old.to_status or new.actor_kind is distinct from old.actor_kind
     or new.reason is distinct from old.reason or new.at is distinct from old.at
     or (new.actor_id is not null and new.actor_id is distinct from old.actor_id) then
    raise exception 'surprise history is append-only' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function private.surprise_history_append_only() from public, anon, authenticated;

create trigger surprise_status_history_append_only
  before update on public.surprise_status_history
  for each row execute function private.surprise_history_append_only();

-- ---------------------------------------------------------------------------
-- 4. Auxiliares
-- ---------------------------------------------------------------------------
-- Regra numérica de surprise_rules (com o padrão PROPOSTA se a chave faltar)
create function private.surprise_rule(p_key text)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    ((select value from public.app_config where key = 'surprise_rules') ->> p_key)::int,
    case p_key
      when 'create_min_hours' then 12
      when 'invitee_max_hours' then 24
      when 'invitee_min_hours_before' then 6
      when 'restaurant_min_hours_before' then 3
      when 'revoke_min_hours_before' then 2
      when 'per_user_30_days' then 3
      when 'notes_retention_days' then 30
    end);
$$;

revoke all on function private.surprise_rule(text) from public, anon, authenticated;

-- Status efetivo pelo relógio do servidor: a leitura e as ações não dependem do atraso do job (US-49).
-- No prazo exato já vale o estado vencido (bordas: 1 min antes ainda vale; no instante e depois, não).
create function private.surprise_effective_status(p_status public.surprise_status, p_invitee_deadline timestamptz,
  p_starts_at timestamptz)
returns public.surprise_status
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_status in ('aguardando_convidado', 'ajuste_necessario') and now() >= p_invitee_deadline
      then 'expirada'::public.surprise_status
    when p_status = 'aguardando_restaurante'
      and now() >= p_starts_at - make_interval(hours => private.surprise_rule('restaurant_min_hours_before'))
      then 'expirada'::public.surprise_status
    when p_status = 'confirmada' and now() >= p_starts_at then 'realizada'::public.surprise_status
    else p_status
  end;
$$;

revoke all on function private.surprise_effective_status(public.surprise_status, timestamptz, timestamptz)
  from public, anon, authenticated;

create function private.surprise_is_open(p_status public.surprise_status)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_status in ('aguardando_convidado', 'ajuste_necessario', 'aguardando_restaurante', 'confirmada');
$$;

revoke all on function private.surprise_is_open(public.surprise_status) from public, anon, authenticated;

-- Observação curta moderada (C-7): aparada, vazia vira null; tamanho; sem contato. Erros: note_too_long,
-- note_not_allowed. Recusa: @ e "arroba"; links, "www", "://" e domínios comuns, inclusive escritos ("ponto com");
-- 8 ou mais dígitos, mesmo separados por espaço/ponto/traço/parênteses (barra não, para datas como 25/12/1998); nomes de redes e e-mails comuns
-- (insta, whats, zap, telegram, gmail…). LIMITE conhecido (sem serviço pago): números por extenso, letras trocadas
-- por dígitos e outras ofuscações passam; o admin oculta depois (admin_moderate_surprise_note, denúncia).
create function private.surprise_clean_note(p_note text, p_max int)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := nullif(btrim(regexp_replace(coalesce(p_note, ''), '\s+', ' ', 'g')), '');
begin
  if v is null then return null; end if;
  if char_length(v) > p_max then perform private.biz_error('note_too_long'); end if;
  if v ~ '[[:cntrl:]]'
     or v ~ '[@＠]'
     or v ~* '(https?:|www\.|://)'
     or v ~* '[[:alnum:]-]+\.(com|net|org|br|io|me|app|ly|gl|link|site|info|biz|xyz|tv|co)([^[:alnum:]]|$)'
     or v ~* '\m(arroba|ponto ?(com|br|net|org)|dot ?com|insta|instagram|ig|whats|whatsapp|wpp|zap|zapzap|telegram|tiktok|twitter|facebook|fb|snap|snapchat|discord|gmail|hotmail|outlook|yahoo|icloud|pix)\M'
     or v ~ '([0-9][ .()-]*){8,}' then
    perform private.biz_error('note_not_allowed');
  end if;
  return v;
end;
$$;

revoke all on function private.surprise_clean_note(text, int) from public, anon, authenticated;

-- Tipo × limite incompatíveis (PROPOSTA): música ao vivo × sem música; decoração × sem decoração chamativa
create function private.surprise_conflicts(p_type public.surprise_type, p_limits public.surprise_limit[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_type = 'musica' and 'sem_musica_ao_vivo' = any (p_limits))
      or (p_type = 'decoracao' and 'sem_decoracao_chamativa' = any (p_limits));
$$;

revoke all on function private.surprise_conflicts(public.surprise_type, public.surprise_limit[]) from public, anon, authenticated;

-- Histórico + audit_log (sem conteúdo) de uma transição já gravada
create function private.log_surprise_transition(
  p_surprise uuid, p_from public.surprise_status, p_to public.surprise_status, p_actor_kind text, p_actor uuid,
  p_reason text, p_restaurant uuid
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.surprise_status_history (surprise_id, from_status, to_status, actor_kind, actor_id, reason)
    values (p_surprise, p_from, p_to, p_actor_kind, p_actor, p_reason);
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (p_actor, 'surprise_status_changed', 'surprises', p_surprise::text,
      jsonb_build_object('from', p_from, 'to', p_to, 'actor', p_actor_kind, 'reason', p_reason,
        'restaurant_id', p_restaurant));
$$;

revoke all on function private.log_surprise_transition(uuid, public.surprise_status, public.surprise_status, text, uuid, text, uuid)
  from public, anon, authenticated;

-- Muda o status e registra a transição
create function private.set_surprise_status(
  p_surprise uuid, p_to public.surprise_status, p_actor_kind text, p_actor uuid, p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from public.surprise_status;
  v_restaurant uuid;
begin
  select status, restaurant_id into v_from, v_restaurant from public.surprises where id = p_surprise for update;
  if v_from is null or v_from = p_to then return; end if;
  update public.surprises set status = p_to where id = p_surprise;
  perform private.log_surprise_transition(p_surprise, v_from, p_to, p_actor_kind, p_actor, p_reason, v_restaurant);
end;
$$;

revoke all on function private.set_surprise_status(uuid, public.surprise_status, text, uuid, text)
  from public, anon, authenticated;

-- Cancela (sistema/admin) as surpresas abertas que casam com o filtro
create function private.cancel_open_surprises(p_reservation uuid, p_user uuid, p_actor_kind text, p_actor uuid,
  p_reason text, p_only_as_creator boolean default false)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n int := 0;
begin
  for r in
    select s.id from public.surprises s
    where private.surprise_is_open(s.status)
      and (p_reservation is null or s.reservation_id = p_reservation)
      and (p_user is null or s.creator_id = p_user or (not p_only_as_creator and s.invitee_id = p_user))
    order by s.id
    for update
  loop
    perform private.set_surprise_status(r.id, 'cancelada', p_actor_kind, p_actor, p_reason);
    n := n + 1;
  end loop;
  return n;
end;
$$;

revoke all on function private.cancel_open_surprises(uuid, uuid, text, uuid, text, boolean) from public, anon, authenticated;

-- Valida e converte listas fechadas vindas da API (erros neutros de negócio, não 22P02)
create function private.parse_surprise_type(p text)
returns public.surprise_type
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p is null or not (p = any (enum_range(null::public.surprise_type)::text[])) then
    perform private.biz_error('invalid_type');
  end if;
  return p::public.surprise_type;
end;
$$;

revoke all on function private.parse_surprise_type(text) from public, anon, authenticated;

create function private.parse_surprise_limits(p text[])
returns public.surprise_limit[]
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p is null then return '{}'; end if;
  if exists (select 1 from unnest(p) x where x is null or not (x = any (enum_range(null::public.surprise_limit)::text[]))) then
    perform private.biz_error('invalid_limit');
  end if;
  return coalesce((select array_agg(distinct x::public.surprise_limit order by x::public.surprise_limit) from unnest(p) x), '{}');
end;
$$;

revoke all on function private.parse_surprise_limits(text[]) from public, anon, authenticated;

-- Item do cardápio que pode entrar numa surpresa: do restaurante da reserva, disponível e não oculto (US-40)
create function private.surprise_item_ok(p_item uuid, p_restaurant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.menu_items i
    where i.id = p_item and i.restaurant_id = p_restaurant and i.is_available and not i.hidden_by_admin);
$$;

revoke all on function private.surprise_item_ok(uuid, uuid) from public, anon, authenticated;

-- Decide/cancela pelo restaurante: só dono ou gerente com o restaurante ativo (D19-03). O admin NÃO decide em nome
-- do restaurante (QA PR #34 P3); ele só modera e cancela (admin_cancel_surprise), auditado.
create function private.can_decide_surprise(p_restaurant uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.restaurant_actor_role(p_restaurant)) in ('dono', 'gerente'), false)
    and exists (select 1 from public.restaurants r where r.id = p_restaurant and r.status = 'active');
$$;

revoke all on function private.can_decide_surprise(uuid) from public, anon, authenticated;

-- Status que o CONVIDADO vê (QA PR #34 P1): função só de fatos que ele já conhece — a própria resposta, a própria
-- revogação, o pedido de reserva (cancelado ou não), os prazos fixados na criação (independentes do tipo) e o
-- relógio. Depois do aceite, qualquer estado interno (ajuste, espera do restaurante, recusa do restaurante,
-- cancelamento do criador, expiração interna) aparece igual — `aguardando_confirmacao` — até o instante comum
-- T = horário − restaurant_min_hours_before; só em T o resultado aparece (`confirmada` ou `nao_vai_acontecer`).
create function private.surprise_invitee_status(s public.surprises, p_reservation_cancelled boolean)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when s.invitee_revoked_at is not null then 'revogada'
    when s.status = 'recusada_convidado' then 'recusada'
    when p_reservation_cancelled then 'nao_vai_acontecer'
    when s.invitee_accepted_at is null then
      case private.surprise_effective_status(s.status, s.invitee_deadline, s.starts_at)
        when 'aguardando_convidado' then 'aguardando_resposta'
        when 'expirada' then 'expirada'
        else 'nao_vai_acontecer'
      end
    when now() < s.starts_at - make_interval(hours => private.surprise_rule('restaurant_min_hours_before'))
      then 'aguardando_confirmacao'
    else
      case private.surprise_effective_status(s.status, s.invitee_deadline, s.starts_at)
        when 'confirmada' then 'confirmada'
        when 'realizada' then 'realizada'
        else 'nao_vai_acontecer'
      end
  end;
$$;

revoke all on function private.surprise_invitee_status(public.surprises, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Cascatas (US-48): reserva cancelada (inclui desfazer match, bloqueio, exclusão de conta e restaurante
-- desativado, que já cancelam a reserva — M4-04) e conta que deixa de estar ativa (suspensão, banimento,
-- exclusão pedida, menor de idade).
-- ---------------------------------------------------------------------------
create function private.on_reservation_cancelled_surprise()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    perform private.cancel_open_surprises(new.id, null, 'sistema', null, 'reserva_cancelada');
  end if;
  return new;
end;
$$;

revoke all on function private.on_reservation_cancelled_surprise() from public, anon, authenticated;

create trigger reservation_requests_cancel_surprise
  after update of status on public.reservation_requests
  for each row execute function private.on_reservation_cancelled_surprise();

create function private.on_profile_inactive_surprise()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'active' and new.status <> 'active' then
    perform private.cancel_open_surprises(null, new.id, 'sistema', null, 'conta_indisponivel');
  end if;
  return new;
end;
$$;

revoke all on function private.on_profile_inactive_surprise() from public, anon, authenticated;

create trigger profiles_cancel_surprises_on_inactive
  after update of status on public.profiles
  for each row execute function private.on_profile_inactive_surprise();

-- ---------------------------------------------------------------------------
-- 6. RPCs do app (criador e convidado)
-- ---------------------------------------------------------------------------
-- US-42: cria a surpresa (qualquer um dos dois participantes de uma reserva confirmada)
create function public.create_surprise(p_reservation_id uuid, p_type text, p_note text default null,
  p_menu_item_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_type public.surprise_type := private.parse_surprise_type(p_type);
  v_note text := private.surprise_clean_note(p_note, 200);
  v_r public.reservation_requests;
  v_invitee uuid;
  v_deadline timestamptz;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_menu_item_id is not null and v_type <> 'comida_especifica' then perform private.biz_error('invalid_item'); end if;

  select * into v_r from public.reservation_requests where id = p_reservation_id;
  -- mesmo erro para reserva inexistente, de outro casal ou de match inativo/bloqueado (não revela nada)
  if v_r.id is null or v_r.match_id is null or not (select private.can_plan_in_match(v_r.match_id)) then
    perform private.biz_error('reservation_unavailable');
  end if;
  -- mesma ordem de travas do M4 (match, depois pedido): serializa com desfazer match, bloqueio e cancelamento
  perform 1 from public.matches where id = v_r.match_id for update;
  select * into v_r from public.reservation_requests where id = p_reservation_id for update;
  if not (select private.can_plan_in_match(v_r.match_id)) or v_r.status <> 'confirmed'
     or not exists (select 1 from public.restaurants r where r.id = v_r.restaurant_id and r.status = 'active') then
    perform private.biz_error('reservation_unavailable');
  end if;
  if now() > v_r.starts_at - make_interval(hours => private.surprise_rule('create_min_hours')) then
    perform private.biz_error('too_late');
  end if;
  if exists (select 1 from public.surprise_feature_blocks b where b.user_id = v_uid) then
    perform private.biz_error('surprise_blocked');
  end if;
  if exists (select 1 from public.surprises s where s.reservation_id = v_r.id) then
    perform private.biz_error('surprise_exists');
  end if;
  if (select count(*) from public.surprises s where s.creator_id = v_uid and s.created_at > now() - interval '30 days')
     >= private.surprise_rule('per_user_30_days') then
    perform private.biz_error('rate_limited');
  end if;
  if p_menu_item_id is not null and not (select private.surprise_item_ok(p_menu_item_id, v_r.restaurant_id)) then
    perform private.biz_error('invalid_item');
  end if;

  select case when m.user_a = v_uid then m.user_b else m.user_a end into v_invitee
    from public.matches m where m.id = v_r.match_id;
  v_deadline := least(now() + make_interval(hours => private.surprise_rule('invitee_max_hours')),
                      v_r.starts_at - make_interval(hours => private.surprise_rule('invitee_min_hours_before')));

  insert into public.surprises (reservation_id, restaurant_id, starts_at, creator_id, invitee_id, invitee_is_holder,
      surprise_type, menu_item_id, creator_note, invitee_deadline)
    values (v_r.id, v_r.restaurant_id, v_r.starts_at, v_uid, v_invitee, v_invitee = v_r.proposer_id,
      v_type, p_menu_item_id, v_note, v_deadline)
    returning id into v_id;
  insert into public.surprise_status_history (surprise_id, from_status, to_status, actor_kind, actor_id)
    values (v_id, null, 'aguardando_convidado', 'criador', v_uid);
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
    values (v_uid, 'surprise_created', 'surprises', v_id::text,
      jsonb_build_object('restaurant_id', v_r.restaurant_id, 'type', v_type, 'with_note', v_note is not null,
        'with_item', p_menu_item_id is not null));
  perform private.log_event(v_uid, 'surpresa_criada', '{}'::jsonb);
  return v_id;
end;
$$;

revoke all on function public.create_surprise(uuid, text, text, uuid) from public, anon;
grant execute on function public.create_surprise(uuid, text, text, uuid) to authenticated;

-- US-43: o convidado aceita (com limites e observação opcionais) ou recusa. Sem retorno: o resultado
-- (ajuste necessário ou enviada ao restaurante) não pode revelar o tipo ao convidado.
create function public.respond_surprise(p_surprise_id uuid, p_accept boolean, p_limits text[] default null,
  p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_s public.surprises;
  v_limits public.surprise_limit[];
  v_note text;
  v_match uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_accept is null then raise exception 'invalid input' using errcode = '22023'; end if;
  if p_accept then
    v_limits := private.parse_surprise_limits(p_limits);
    v_note := private.surprise_clean_note(p_note, 140);
  end if;

  select * into v_s from public.surprises where id = p_surprise_id and invitee_id = v_uid;
  if v_s.id is null then perform private.biz_error('surprise_unavailable'); end if;
  select match_id into v_match from public.reservation_requests where id = v_s.reservation_id;
  if v_match is null or not (select private.can_plan_in_match(v_match)) then
    perform private.biz_error('surprise_unavailable');
  end if;
  select * into v_s from public.surprises where id = p_surprise_id for update;
  if private.surprise_effective_status(v_s.status, v_s.invitee_deadline, v_s.starts_at) <> 'aguardando_convidado' then
    perform private.biz_error('surprise_unavailable');
  end if;

  if not p_accept then
    perform private.set_surprise_status(v_s.id, 'recusada_convidado', 'convidado', v_uid);
    return;
  end if;

  update public.surprises
    set invitee_limits = v_limits, invitee_note = v_note, invitee_accepted_at = now(),
        sent_to_restaurant_at = case when private.surprise_conflicts(v_s.surprise_type, v_limits) then null else now() end
    where id = v_s.id;
  perform private.set_surprise_status(v_s.id,
    case when private.surprise_conflicts(v_s.surprise_type, v_limits) then 'ajuste_necessario'
         else 'aguardando_restaurante' end::public.surprise_status,
    'convidado', v_uid);
end;
$$;

revoke all on function public.respond_surprise(uuid, boolean, text[], text) from public, anon;
grant execute on function public.respond_surprise(uuid, boolean, text[], text) to authenticated;

-- US-44: em ajuste_necessario, o criador troca tipo/observação/item; o servidor valida de novo contra os limites
create function public.update_surprise(p_surprise_id uuid, p_type text, p_note text default null,
  p_menu_item_id uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_type public.surprise_type := private.parse_surprise_type(p_type);
  v_note text := private.surprise_clean_note(p_note, 200);
  v_s public.surprises;
  v_match uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_menu_item_id is not null and v_type <> 'comida_especifica' then perform private.biz_error('invalid_item'); end if;
  select * into v_s from public.surprises where id = p_surprise_id and creator_id = v_uid;
  if v_s.id is null then perform private.biz_error('surprise_unavailable'); end if;
  select match_id into v_match from public.reservation_requests where id = v_s.reservation_id;
  if v_match is null or not (select private.can_plan_in_match(v_match)) then
    perform private.biz_error('surprise_unavailable');
  end if;
  select * into v_s from public.surprises where id = p_surprise_id for update;
  if private.surprise_effective_status(v_s.status, v_s.invitee_deadline, v_s.starts_at) <> 'ajuste_necessario'
     or now() >= v_s.starts_at - make_interval(hours => private.surprise_rule('restaurant_min_hours_before')) then
    perform private.biz_error('surprise_unavailable');
  end if;
  if private.surprise_conflicts(v_type, v_s.invitee_limits) then perform private.biz_error('conflicts_with_limits'); end if;
  if p_menu_item_id is not null and not (select private.surprise_item_ok(p_menu_item_id, v_s.restaurant_id)) then
    perform private.biz_error('invalid_item');
  end if;
  if exists (select 1 from public.surprise_feature_blocks b where b.user_id = v_uid) then
    perform private.biz_error('surprise_blocked');
  end if;

  update public.surprises
    set surprise_type = v_type, creator_note = v_note, creator_note_hidden = false, menu_item_id = p_menu_item_id,
        sent_to_restaurant_at = now()
    where id = v_s.id;
  perform private.set_surprise_status(v_s.id, 'aguardando_restaurante', 'criador', v_uid, 'ajustada');
end;
$$;

revoke all on function public.update_surprise(uuid, text, text, uuid) from public, anon;
grant execute on function public.update_surprise(uuid, text, text, uuid) to authenticated;

-- US-47: o convidado revoga o consentimento (aceita antes) até 2 h antes do horário. Aceito e recusado conforme o
-- que o convidado vê (surprise_invitee_status), nunca conforme o estado interno: se a surpresa já tinha acabado por
-- dentro (ajuste vencido, recusa do restaurante, cancelamento do criador) sem ele saber, a revogação só fica
-- registrada (invitee_revoked_at) e auditada, sem transição (QA PR #34 P1).
create function public.revoke_surprise(p_surprise_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_s public.surprises;
  v_cancelled boolean;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not (select private.is_regular_user()) then perform private.biz_error('surprise_unavailable'); end if;
  select * into v_s from public.surprises where id = p_surprise_id and invitee_id = v_uid for update;
  if v_s.id is null then perform private.biz_error('surprise_unavailable'); end if;
  select rr.status = 'cancelled' into v_cancelled from public.reservation_requests rr where rr.id = v_s.reservation_id;
  if private.surprise_invitee_status(v_s, coalesce(v_cancelled, true)) not in ('aguardando_confirmacao', 'confirmada') then
    perform private.biz_error('surprise_unavailable');
  end if;
  if now() >= v_s.starts_at - make_interval(hours => private.surprise_rule('revoke_min_hours_before')) then
    perform private.biz_error('too_late');
  end if;
  update public.surprises set invitee_revoked_at = now() where id = v_s.id;
  if private.surprise_is_open(private.surprise_effective_status(v_s.status, v_s.invitee_deadline, v_s.starts_at)) then
    perform private.set_surprise_status(v_s.id, 'revogada', 'convidado', v_uid);
  else
    insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
      values (v_uid, 'surprise_revoked_after_end', 'surprises', v_s.id::text,
        jsonb_build_object('status', v_s.status, 'restaurant_id', v_s.restaurant_id));
  end if;
end;
$$;

revoke all on function public.revoke_surprise(uuid) from public, anon;
grant execute on function public.revoke_surprise(uuid) to authenticated;

-- US-48: o criador cancela em qualquer estado aberto antes do horário
create function public.cancel_surprise(p_surprise_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_s public.surprises;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not (select private.is_regular_user()) then perform private.biz_error('surprise_unavailable'); end if;
  select * into v_s from public.surprises where id = p_surprise_id and creator_id = v_uid for update;
  if v_s.id is null
     or not private.surprise_is_open(private.surprise_effective_status(v_s.status, v_s.invitee_deadline, v_s.starts_at))
     or now() >= v_s.starts_at then
    perform private.biz_error('surprise_unavailable');
  end if;
  perform private.set_surprise_status(v_s.id, 'cancelada', 'criador', v_uid);
end;
$$;

revoke all on function public.cancel_surprise(uuid) from public, anon;
grant execute on function public.cancel_surprise(uuid) to authenticated;

-- Lista do app: surpresas em que participo. Para o CONVIDADO a linha é função só de fatos que ele conhece
-- (private.surprise_invitee_status): status neutro, horário, prazo de resposta e criação (fixos desde a criação), os
-- próprios limites/observação e as ações possíveis. Tipo, observação do criador, item, motivo do restaurante e
-- updated_at (muda com ações do criador, do restaurante e do admin) vêm nulos (US-43, R-07, QA PR #34 P1).
-- Status do convidado: aguardando_resposta | recusada | expirada | aguardando_confirmacao | confirmada |
-- nao_vai_acontecer | revogada | realizada.
create function public.get_my_surprises(p_reservation_id uuid default null)
returns table (
  surprise_id uuid,
  reservation_id uuid,
  my_role text,
  status text,
  surprise_type text,
  creator_note text,
  creator_note_hidden boolean,
  menu_item_id uuid,
  menu_item_name text,
  invitee_limits text[],
  invitee_note text,
  decline_reason text,
  decline_text text,
  starts_at timestamptz,
  invitee_deadline timestamptz,
  can_respond boolean,
  can_edit boolean,
  can_revoke boolean,
  can_cancel boolean,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with mine as (
    select s.*, (s.creator_id = (select auth.uid())) as is_creator,
      private.surprise_effective_status(s.status, s.invitee_deadline, s.starts_at) as eff,
      private.surprise_invitee_status(s, coalesce((select rr.status = 'cancelled' from public.reservation_requests rr
        where rr.id = s.reservation_id), true)) as inv
    from public.surprises s
    where (select auth.uid()) in (s.creator_id, s.invitee_id)
      and (p_reservation_id is null or s.reservation_id = p_reservation_id)
      and (select private.is_regular_user())
  )
  select m.id, m.reservation_id,
    case when m.is_creator then 'criador' else 'convidado' end,
    case when m.is_creator then m.eff::text else m.inv end,
    case when m.is_creator then m.surprise_type::text end,
    case when m.is_creator and not m.creator_note_hidden then m.creator_note end,
    case when m.is_creator then m.creator_note_hidden end,
    case when m.is_creator then m.menu_item_id end,
    case when m.is_creator then (select i.name from public.menu_items i where i.id = m.menu_item_id) end,
    m.invitee_limits::text[],
    case when not m.invitee_note_hidden then m.invitee_note end,
    case when m.is_creator then m.decline_reason::text end,
    case when m.is_creator and not m.decline_text_hidden then m.decline_text end,
    m.starts_at, m.invitee_deadline,
    (not m.is_creator and m.inv = 'aguardando_resposta'),
    (m.is_creator and m.eff = 'ajuste_necessario'
      and now() < m.starts_at - make_interval(hours => private.surprise_rule('restaurant_min_hours_before'))),
    (not m.is_creator and m.inv in ('aguardando_confirmacao', 'confirmada')
      and now() < m.starts_at - make_interval(hours => private.surprise_rule('revoke_min_hours_before'))),
    (m.is_creator and private.surprise_is_open(m.eff) and now() < m.starts_at),
    m.created_at,
    case when m.is_creator then m.updated_at end
  from mine m
  order by m.starts_at desc
  limit 50;
$$;

revoke all on function public.get_my_surprises(uuid) from public, anon;
grant execute on function public.get_my_surprises(uuid) to authenticated;

-- US-50: denúncia a partir da surpresa. Alvo = o outro participante. Mensagens do match vão para report_evidence
-- (formato do M3) e a surpresa (tipo, observações, limites, histórico) para surprise_report_snapshots.
create function public.report_surprise(p_surprise_id uuid, p_category public.report_category,
  p_description text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_s public.surprises;
  v_target uuid;
  v_match uuid;
  v_report uuid;
  v_snapshot jsonb;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not exists (select 1 from public.profiles where id = v_uid and status in ('active', 'suspended') and platform_role = 'user') then
    raise exception 'profile not allowed' using errcode = '42501';
  end if;
  if p_category is null then raise exception 'invalid input' using errcode = '22023'; end if;
  if p_description is not null and char_length(p_description) > 2000 then
    raise exception 'description too long' using errcode = '22023';
  end if;
  select * into v_s from public.surprises where id = p_surprise_id and v_uid in (creator_id, invitee_id);
  if v_s.id is null then perform private.biz_error('surprise_unavailable'); end if;
  v_target := case when v_s.creator_id = v_uid then v_s.invitee_id else v_s.creator_id end;
  if v_target is null then perform private.biz_error('surprise_unavailable'); end if;
  if (select count(*) from public.reports where reporter_id = v_uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'rate limit' using errcode = '53400';
  end if;

  select id into v_match from public.matches where user_a = least(v_uid, v_target) and user_b = greatest(v_uid, v_target);
  insert into public.reports (reporter_id, reported_id, match_id, context, category, description)
    values (v_uid, v_target, v_match, 'surpresa'::public.report_context, p_category, nullif(btrim(p_description), ''))
    returning id into v_report;

  if v_match is not null then
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', m.id,
             'de', case when m.sender_id = v_uid then 'denunciante' when m.sender_id = v_target then 'denunciado' else 'removido' end,
             'texto', m.body,
             'em', m.created_at) order by m.id), '[]'::jsonb)
      into v_snapshot
      from public.messages m where m.match_id = v_match;
    insert into public.report_evidence (report_id, snapshot) values (v_report, v_snapshot);
  end if;

  insert into public.surprise_report_snapshots (report_id, surprise_id, snapshot)
  values (v_report, v_s.id, jsonb_build_object(
    'reporter_role', case when v_s.creator_id = v_uid then 'criador' else 'convidado' end,
    'status', v_s.status,
    'type', v_s.surprise_type,
    'creator_note', v_s.creator_note,
    'invitee_limits', to_jsonb(v_s.invitee_limits),
    'invitee_note', v_s.invitee_note,
    'menu_item_name', (select i.name from public.menu_items i where i.id = v_s.menu_item_id),
    'decline_reason', v_s.decline_reason,
    'decline_text', v_s.decline_text,
    'starts_at', v_s.starts_at,
    'history', coalesce((select jsonb_agg(jsonb_build_object('from', h.from_status, 'to', h.to_status,
        'actor', h.actor_kind, 'reason', h.reason, 'at', h.at) order by h.at, h.id)
      from public.surprise_status_history h where h.surprise_id = v_s.id), '[]'::jsonb)));

  insert into public.interactions (actor_id, target_id, type) values (v_uid, v_target, 'pass')
  on conflict (actor_id, target_id) do nothing;

  -- sem actor_id: o audit_log é legível pelo admin e não pode revelar quem denunciou (GK PR #17)
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
  values (null, 'report_created', 'reports', v_report::text,
    jsonb_build_object('category', p_category, 'context', 'surpresa', 'actor', 'usuario'));
  return v_report;
end;
$$;

revoke all on function public.report_surprise(uuid, public.report_category, text) from public, anon;
grant execute on function public.report_surprise(uuid, public.report_category, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. RPCs do restaurante (painel)
-- ---------------------------------------------------------------------------
-- US-46: dono, gerente, funcionário (ou admin) veem só surpresas já aceitas pelo convidado e sem conflito.
-- Nenhum nome nem id de usuário; o destinatário é "titular da reserva" ou "acompanhante".
-- Tipo, item, observações e limites só enquanto a surpresa está para acontecer (aguardando/confirmada/realizada).
create function public.restaurant_list_surprises(p_restaurant_id uuid)
returns table (
  surprise_id uuid,
  request_id uuid,
  recipient text,
  recipient_label text,
  status text,
  surprise_type text,
  menu_item_id uuid,
  menu_item_name text,
  creator_note text,
  invitee_limits text[],
  invitee_note text,
  starts_at timestamptz,
  decline_reason text,
  decline_text text,
  decided_at timestamptz,
  can_decide boolean,
  updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_decide boolean;
begin
  if (select auth.uid()) is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_restaurant_id is null or not (select private.can_operate_restaurant(p_restaurant_id)) then
    perform private.biz_error('not_allowed');
  end if;
  v_decide := (select private.can_decide_surprise(p_restaurant_id));
  return query
  with v as (
    select s.*, private.surprise_effective_status(s.status, s.invitee_deadline, s.starts_at) as eff
    from public.surprises s
    where s.restaurant_id = p_restaurant_id and s.sent_to_restaurant_at is not null
  )
  select v.id, v.reservation_id,
    case when v.invitee_is_holder then 'titular' else 'acompanhante' end,
    case when v.invitee_is_holder then 'Surpresa para o titular da reserva' else 'Surpresa para o acompanhante' end,
    v.eff::text,
    case when v.eff in ('aguardando_restaurante', 'confirmada', 'realizada') then v.surprise_type::text end,
    case when v.eff in ('aguardando_restaurante', 'confirmada', 'realizada') then v.menu_item_id end,
    case when v.eff in ('aguardando_restaurante', 'confirmada', 'realizada')
      then (select i.name from public.menu_items i where i.id = v.menu_item_id) end,
    case when v.eff in ('aguardando_restaurante', 'confirmada', 'realizada') and not v.creator_note_hidden
      then v.creator_note end,
    case when v.eff in ('aguardando_restaurante', 'confirmada', 'realizada') then v.invitee_limits::text[] end,
    case when v.eff in ('aguardando_restaurante', 'confirmada', 'realizada') and not v.invitee_note_hidden
      then v.invitee_note end,
    v.starts_at,
    v.decline_reason::text,
    case when not v.decline_text_hidden then v.decline_text end,
    v.decided_at,
    (v_decide and v.eff = 'aguardando_restaurante'),
    v.updated_at
  from v
  order by (v.eff = 'aguardando_restaurante') desc, v.starts_at desc
  limit 200;
end;
$$;

revoke all on function public.restaurant_list_surprises(uuid) from public, anon;
grant execute on function public.restaurant_list_surprises(uuid) to authenticated;

-- US-45: dono ou gerente (restaurante ativo; o admin não) aceita ou recusa (motivo obrigatório na recusa) até 3 h antes
create function public.restaurant_decide_surprise(p_surprise_id uuid, p_accept boolean, p_reason text default null,
  p_text text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_s public.surprises;
  v_reason public.surprise_decline_reason;
  v_text text;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_accept is null then raise exception 'invalid input' using errcode = '22023'; end if;
  select * into v_s from public.surprises where id = p_surprise_id;
  -- surpresa que o restaurante ainda não vê (convidado não aceitou) responde igual a inexistente
  if v_s.id is null or v_s.sent_to_restaurant_at is null
     or not (select private.can_operate_restaurant(v_s.restaurant_id)) then
    perform private.biz_error('surprise_unavailable');
  end if;
  if not (select private.can_decide_surprise(v_s.restaurant_id)) then perform private.biz_error('not_allowed'); end if;
  if not p_accept then
    if p_reason is null or not (p_reason = any (enum_range(null::public.surprise_decline_reason)::text[])) then
      perform private.biz_error('invalid_reason');
    end if;
    v_reason := p_reason::public.surprise_decline_reason;
    v_text := private.surprise_clean_note(p_text, 200);
  end if;

  select * into v_s from public.surprises where id = p_surprise_id for update;
  if private.surprise_effective_status(v_s.status, v_s.invitee_deadline, v_s.starts_at) <> 'aguardando_restaurante'
     or not exists (select 1 from public.reservation_requests rr where rr.id = v_s.reservation_id and rr.status = 'confirmed')
     or not exists (select 1 from public.restaurants r where r.id = v_s.restaurant_id and r.status = 'active') then
    perform private.biz_error('surprise_unavailable');
  end if;

  -- campos e status no mesmo comando (a constraint de motivo exige recusada_restaurante)
  update public.surprises
    set status = case when p_accept then 'confirmada' else 'recusada_restaurante' end::public.surprise_status,
        decided_by = v_uid, decided_at = now(),
        decline_reason = case when p_accept then null else v_reason end,
        decline_text = case when p_accept then null else v_text end
    where id = v_s.id;
  perform private.log_surprise_transition(v_s.id, 'aguardando_restaurante',
    case when p_accept then 'confirmada' else 'recusada_restaurante' end::public.surprise_status,
    'restaurante', v_uid, case when p_accept then null else v_reason::text end, v_s.restaurant_id);
  if p_accept and v_s.creator_id is not null then
    perform private.log_event(v_s.creator_id, 'surpresa_confirmada', '{}'::jsonb);
  end if;
end;
$$;

revoke all on function public.restaurant_decide_surprise(uuid, boolean, text, text) from public, anon;
grant execute on function public.restaurant_decide_surprise(uuid, boolean, text, text) to authenticated;

-- D-18 §5.2: o restaurante (dono/gerente; o admin usa admin_cancel_surprise) cancela uma surpresa confirmada, com motivo, antes do horário
create function public.restaurant_cancel_surprise(p_surprise_id uuid, p_reason text, p_text text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_s public.surprises;
  v_text text;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into v_s from public.surprises where id = p_surprise_id;
  if v_s.id is null or v_s.sent_to_restaurant_at is null
     or not (select private.can_operate_restaurant(v_s.restaurant_id)) then
    perform private.biz_error('surprise_unavailable');
  end if;
  if not (select private.can_decide_surprise(v_s.restaurant_id)) then perform private.biz_error('not_allowed'); end if;
  if p_reason is null or not (p_reason = any (enum_range(null::public.surprise_decline_reason)::text[])) then
    perform private.biz_error('invalid_reason');
  end if;
  v_text := private.surprise_clean_note(p_text, 200);
  select * into v_s from public.surprises where id = p_surprise_id for update;
  if private.surprise_effective_status(v_s.status, v_s.invitee_deadline, v_s.starts_at) <> 'confirmada'
     or now() >= v_s.starts_at then
    perform private.biz_error('surprise_unavailable');
  end if;
  -- motivo e status no mesmo comando (constraint de motivo)
  update public.surprises
    set status = 'cancelada', decline_reason = p_reason::public.surprise_decline_reason, decline_text = v_text,
        decided_by = v_uid, decided_at = now()
    where id = v_s.id;
  perform private.log_surprise_transition(v_s.id, 'confirmada', 'cancelada', 'restaurante', v_uid, p_reason,
    v_s.restaurant_id);
end;
$$;

revoke all on function public.restaurant_cancel_surprise(uuid, text, text) from public, anon;
grant execute on function public.restaurant_cancel_surprise(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Admin: leitura auditada, moderação das observações e bloqueio do recurso
-- ---------------------------------------------------------------------------
create function public.admin_get_surprise(p_surprise_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.surprises;
  v_result jsonb;
begin
  perform private.require_admin();
  select * into v_s from public.surprises where id = p_surprise_id;
  if v_s.id is null then perform private.biz_error('surprise_unavailable'); end if;
  v_result := jsonb_build_object(
    'surprise_id', v_s.id, 'reservation_id', v_s.reservation_id, 'restaurant_id', v_s.restaurant_id,
    'creator_id', v_s.creator_id, 'invitee_id', v_s.invitee_id,
    'status', private.surprise_effective_status(v_s.status, v_s.invitee_deadline, v_s.starts_at),
    'type', v_s.surprise_type, 'menu_item_id', v_s.menu_item_id,
    'creator_note', v_s.creator_note, 'creator_note_hidden', v_s.creator_note_hidden,
    'invitee_limits', to_jsonb(v_s.invitee_limits),
    'invitee_note', v_s.invitee_note, 'invitee_note_hidden', v_s.invitee_note_hidden,
    'decline_reason', v_s.decline_reason, 'decline_text', v_s.decline_text,
    'decline_text_hidden', v_s.decline_text_hidden, 'starts_at', v_s.starts_at,
    'history', coalesce((select jsonb_agg(jsonb_build_object('from', h.from_status, 'to', h.to_status,
        'actor', h.actor_kind, 'reason', h.reason, 'at', h.at) order by h.at, h.id)
      from public.surprise_status_history h where h.surprise_id = v_s.id), '[]'::jsonb));
  perform private.admin_audit('surprise_viewed', 'surprises', v_s.id::text, '{}'::jsonb);
  return v_result;
end;
$$;

revoke all on function public.admin_get_surprise(uuid) from public, anon;
grant execute on function public.admin_get_surprise(uuid) to authenticated;

-- Cópia da surpresa guardada na denúncia (complementa admin_get_report, que segue igual)
create function public.admin_get_report_surprise(p_report_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_snap public.surprise_report_snapshots;
begin
  perform private.require_admin();
  select * into v_snap from public.surprise_report_snapshots where report_id = p_report_id;
  if v_snap.report_id is null then perform private.biz_error('report_unavailable'); end if;
  perform private.admin_audit('report_surprise_viewed', 'reports', p_report_id::text,
    jsonb_build_object('surprise_id', v_snap.surprise_id));
  return v_snap.snapshot || jsonb_build_object('surprise_id', v_snap.surprise_id, 'captured_at', v_snap.created_at);
end;
$$;

revoke all on function public.admin_get_report_surprise(uuid) from public, anon;
grant execute on function public.admin_get_report_surprise(uuid) to authenticated;

-- Oculta (ou reexibe) uma observação: do criador, do convidado ou o texto de recusa do restaurante
create function public.admin_moderate_surprise_note(p_surprise_id uuid, p_field text, p_hidden boolean,
  p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := private.admin_note(p_reason);
begin
  perform private.require_admin();
  if p_field is null or p_field not in ('criador', 'convidado', 'restaurante') or p_hidden is null then
    perform private.biz_error('invalid_value');
  end if;
  if p_hidden and v_reason is null then perform private.biz_error('invalid_note'); end if;
  update public.surprises
    set creator_note_hidden = case when p_field = 'criador' then p_hidden else creator_note_hidden end,
        invitee_note_hidden = case when p_field = 'convidado' then p_hidden else invitee_note_hidden end,
        decline_text_hidden = case when p_field = 'restaurante' then p_hidden else decline_text_hidden end
    where id = p_surprise_id;
  if not found then perform private.biz_error('surprise_unavailable'); end if;
  perform private.admin_audit(case when p_hidden then 'surprise_note_hidden' else 'surprise_note_shown' end,
    'surprises', p_surprise_id::text, jsonb_build_object('field', p_field, 'note', v_reason));
end;
$$;

revoke all on function public.admin_moderate_surprise_note(uuid, text, boolean, text) from public, anon;
grant execute on function public.admin_moderate_surprise_note(uuid, text, boolean, text) to authenticated;

-- Bloqueia (ou libera) o recurso de surpresa para uma conta. Bloquear cancela as surpresas abertas que ela criou.
create function public.admin_set_surprise_block(p_user_id uuid, p_blocked boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_admin();
  v_note text := private.admin_note(p_note);
  v_cancelled int := 0;
begin
  if p_blocked is null then perform private.biz_error('invalid_value'); end if;
  if p_user_id is null or not exists (select 1 from public.profiles where id = p_user_id and platform_role = 'user') then
    perform private.biz_error('user_not_found');
  end if;
  if p_blocked then
    insert into public.surprise_feature_blocks (user_id, note, created_by) values (p_user_id, v_note, v_uid)
      on conflict (user_id) do update set note = excluded.note, created_by = excluded.created_by, created_at = now();
    v_cancelled := private.cancel_open_surprises(null, p_user_id, 'admin', v_uid, 'recurso_bloqueado', true);
  else
    delete from public.surprise_feature_blocks where user_id = p_user_id;
  end if;
  perform private.admin_audit(case when p_blocked then 'surprise_feature_blocked' else 'surprise_feature_unblocked' end,
    'profiles', p_user_id::text, jsonb_build_object('note', v_note, 'cancelled', v_cancelled));
end;
$$;

revoke all on function public.admin_set_surprise_block(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_surprise_block(uuid, boolean, text) to authenticated;

-- O admin cancela (moderação) uma surpresa aberta, com nota obrigatória; não decide pelo restaurante (QA PR #34 P3)
create function public.admin_cancel_surprise(p_surprise_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_admin();
  v_note text := private.admin_note(p_note);
  v_s public.surprises;
begin
  if v_note is null then perform private.biz_error('invalid_note'); end if;
  select * into v_s from public.surprises where id = p_surprise_id for update;
  if v_s.id is null
     or not private.surprise_is_open(private.surprise_effective_status(v_s.status, v_s.invitee_deadline, v_s.starts_at)) then
    perform private.biz_error('surprise_unavailable');
  end if;
  perform private.set_surprise_status(v_s.id, 'cancelada', 'admin', v_uid, 'moderacao');
  perform private.admin_audit('surprise_cancelled_by_admin', 'surprises', v_s.id::text, jsonb_build_object('note', v_note));
end;
$$;

revoke all on function public.admin_cancel_surprise(uuid, text) from public, anon;
grant execute on function public.admin_cancel_surprise(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. Job de prazos (US-49) — idempotente; a leitura já aplica o mesmo cálculo
-- ---------------------------------------------------------------------------
create function private.surprise_tick()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_expired int := 0;
  v_done int := 0;
begin
  for r in
    select s.id, private.surprise_effective_status(s.status, s.invitee_deadline, s.starts_at) as eff
    from public.surprises s
    where s.status in ('aguardando_convidado', 'ajuste_necessario', 'aguardando_restaurante', 'confirmada')
    order by s.id
    for update skip locked
  loop
    if r.eff = 'expirada' then
      perform private.set_surprise_status(r.id, 'expirada', 'sistema', null, 'prazo');
      v_expired := v_expired + 1;
    elsif r.eff = 'realizada' then
      perform private.set_surprise_status(r.id, 'realizada', 'sistema', null);
      v_done := v_done + 1;
    end if;
  end loop;
  return jsonb_build_object('expired', v_expired, 'done', v_done);
end;
$$;

revoke all on function private.surprise_tick() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 10. Retenção (LGPD, PROPOSTA; D19-06 pendente jurídico): observações, limites, texto de recusa e item somem
-- N dias (padrão 30) após o horário; status e histórico seguem o pedido (12 meses, cascata).
-- ---------------------------------------------------------------------------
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
  -- regras da surpresa: todas as chaves, inteiros entre 1 e 720 (horas/dias/contagem)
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
    -- coerência dos prazos: o convidado responde antes do restaurante, que decide antes do fim da revogação
    if (new.value ->> 'invitee_min_hours_before')::int < (new.value ->> 'restaurant_min_hours_before')::int
       or (new.value ->> 'restaurant_min_hours_before')::int < (new.value ->> 'revoke_min_hours_before')::int
       or (new.value ->> 'create_min_hours')::int <= (new.value ->> 'invitee_min_hours_before')::int then
      raise exception 'invalid surprise rules' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

-- Reescrita de 20261212000000_admin_trust.sql com as surpresas (contagens no mesmo audit_log)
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
  v_result jsonb;
begin
  delete from public.events where created_at < now() - make_interval(months => v_events_m);
  get diagnostics v_events = row_count;

  -- observações da surpresa: apagadas N dias após o horário (antes do job, para não reabrir nada)
  perform private.surprise_tick();
  update public.surprises
    set creator_note = null, invitee_note = null, decline_text = null, menu_item_id = null,
        invitee_limits = '{}', notes_purged_at = now()
    where notes_purged_at is null and starts_at < now() - make_interval(days => v_notes_d)
      and not private.surprise_is_open(status);
  get diagnostics v_surprise_notes = row_count;

  -- histórico e surpresas saem em cascata com o pedido; contados antes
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

  v_result := jsonb_build_object(
    'events', v_events,
    'reservation_requests', v_requests,
    'reservation_status_history', v_history,
    'deleted_conversation_archive', v_archive,
    'surprises', v_surprises,
    'surprise_notes', v_surprise_notes);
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

-- A cada 15 min (US-49) quando o pg_cron existe; sem pg_cron a leitura já mostra o estado certo.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.schedule('meet-and-eat-surprise-tick', '*/15 * * * *', 'select private.surprise_tick()');
    exception when others then
      raise notice 'pg_cron indisponível (%): surprise_tick não agendado', sqlerrm;
    end;
  end if;
end;
$$;
