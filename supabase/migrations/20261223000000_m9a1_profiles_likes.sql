-- Marco 9 · M9-A1 (backend): perfis completos, respostas no perfil, intenção (4 valores) e regra da amizade,
-- filtro de intenção, limite diário de curtidas, curtida com comentário e Descobrir com os novos blocos.
-- Requisitos: docs/PRODUCT/D21-PERFIS-E-QUEBRA-GELO.md (US-52, US-55..US-65, US-70 parte texto; C-1..C-8).
-- Rótulos: CONFIRMADO = C-1..C-8 do doc; o resto é PROPOSTA do doc (valores em app_config.profile_rules).
-- Áudio, storage-janitor e jogo com revelação ficam no M9-A2 (migração seguinte).
-- Todas as regras valem no servidor; tabelas novas não têm escrita direta pelo cliente (só RPC security definer).

-- ---------------------------------------------------------------------------
-- 1. Intenção com 4 valores (US-55, C-3, C-7). Migração PROPOSTA (OQ-D21-01):
--    relacionamento_serio → namoro_serio; ainda_decidindo → ainda_descobrindo;
--    conhecer_pessoas → ainda_descobrindo + "Confirme sua intenção" uma vez (intent_confirm_needed).
--    Tipo novo + troca (em vez de ALTER TYPE ADD VALUE) para poder usar os valores na mesma transação.
-- ---------------------------------------------------------------------------
create type public.relationship_intent_v2 as enum ('namoro_serio', 'casual', 'amizade', 'ainda_descobrindo');

-- Sem UPDATE em food_profiles aqui (correção do upgrade, SQLSTATE 55006): um UPDATE enfileira eventos do gatilho
-- de restrição adiado food_profiles_active_check (deferrable initially deferred) e o ALTER TABLE seguinte falha
-- com "pending trigger events" em bancos com dados. A marca é calculada pela própria reescrita da tabela
-- (ALTER ... TYPE ... USING lê a intenção antiga da linha), que não dispara gatilhos de linha.
alter table public.food_profiles add column intent_confirm_needed boolean not null default false;
alter table public.food_profiles
  alter column intent_confirm_needed type boolean
  using (relationship_intent is not distinct from 'conhecer_pessoas'::public.relationship_intent);

alter table public.food_profiles
  alter column relationship_intent type public.relationship_intent_v2
  using (case relationship_intent::text
    when 'relacionamento_serio' then 'namoro_serio'
    when 'ainda_decidindo' then 'ainda_descobrindo'
    when 'conhecer_pessoas' then 'ainda_descobrindo'
  end)::public.relationship_intent_v2;

drop type public.relationship_intent;
alter type public.relationship_intent_v2 rename to relationship_intent;

comment on column public.food_profiles.intent_confirm_needed is
  'M9 (OQ-D21-01): migrado de conhecer_pessoas; o app mostra "Confirme sua intenção" uma vez. Limpo ao mudar/confirmar.';

-- Mudar a intenção (pelo app, coluna já liberada) também confirma
create function private.clear_intent_confirm()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.relationship_intent is distinct from old.relationship_intent then
    new.intent_confirm_needed := false;
  end if;
  return new;
end;
$$;

revoke all on function private.clear_intent_confirm() from public, anon, authenticated;

create trigger food_profiles_clear_intent_confirm
  before update of relationship_intent on public.food_profiles
  for each row execute function private.clear_intent_confirm();

-- ---------------------------------------------------------------------------
-- 2. Regras numéricas (PROPOSTA; 25/dia CONFIRMADO em C-6)
-- ---------------------------------------------------------------------------
insert into public.app_config (key, value) values
  ('profile_rules', '{"daily_like_limit":25,"prompt_answer_max_chars":200,"like_comment_max_chars":140}');

create function private.profile_rule(p_key text)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    ((select value from public.app_config where key = 'profile_rules') ->> p_key)::int,
    case p_key when 'daily_like_limit' then 25 when 'prompt_answer_max_chars' then 200
      when 'like_comment_max_chars' then 140 end);
$$;

revoke all on function private.profile_rule(text) from public, anon, authenticated;

-- Reescrita de 20261222020000_m8c_surprise.sql: + profile_rules (inteiros 1–1000, chaves conhecidas)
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
                   'game_open_per_match', 'game_per_day_per_match', 'game_expiry_days', 'audio_url_seconds')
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
-- 3. Auxiliares: dia de Recife, filtro de contatos, quem pode editar
-- ---------------------------------------------------------------------------
-- Dia local de America/Recife (US-63: zera à meia-noite de Recife)
create function private.recife_day(p_at timestamptz)
returns date
language sql
stable
set search_path = ''
as $$ select (p_at at time zone 'America/Recife')::date $$;

revoke all on function private.recife_day(timestamptz) from public, anon, authenticated;

-- Mesmo filtro de contatos do M8C-05/M8C-11 (private.surprise_clean_note): @, links, domínios, 8+ dígitos,
-- nomes de redes/e-mails. LIMITE conhecido (sem serviço pago, QA #40 P3): passam números por extenso
-- ("oito um nove…"), dígitos separados por letras/emoji ou em grupos < 8 em campos diferentes, letras trocadas
-- por dígitos ("1nsta", "g m a i l" com espaços), homóglifos de outros alfabetos, nomes de usuário sem @ e
-- domínios fora da lista. Mitigação: denúncia + ocultar pelo admin (US-70); ocultação não volta com edição.
create function private.has_contact(p text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p ~ '[[:cntrl:]]'
     or p ~ '[@＠]'
     or p ~* '(https?:|www\.|://)'
     or p ~* '[[:alnum:]-]+\.(com|net|org|br|io|me|app|ly|gl|link|site|info|biz|xyz|tv|co)([^[:alnum:]]|$)'
     or p ~* '\m(arroba|ponto ?(com|br|net|org)|dot ?com|insta|instagram|ig|whats|whatsapp|wpp|zap|zapzap|telegram|tiktok|twitter|facebook|fb|snap|snapchat|discord|gmail|hotmail|outlook|yahoo|icloud|pix)\M'
     or p ~ '([0-9][ .()-]*){8,}';
$$;

revoke all on function private.has_contact(text) from public, anon, authenticated;

-- Texto curto do usuário: espaços colapsados e aparados; vazio → null; tamanho [p_min, p_max] (p_len_code);
-- contato → answer_not_allowed
create function private.clean_user_text(p text, p_min int, p_max int, p_len_code text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := nullif(btrim(regexp_replace(coalesce(p, ''), '\s+', ' ', 'g')), '');
begin
  if v is null then return null; end if;
  if char_length(v) < p_min or char_length(v) > p_max then perform private.biz_error(p_len_code); end if;
  if private.has_contact(v) then perform private.biz_error('answer_not_allowed'); end if;
  return v;
end;
$$;

revoke all on function private.clean_user_text(text, int, int, text) from public, anon, authenticated;

-- Quem está logado pode editar o próprio perfil (usuário comum, pendente ou ativo); devolve o id
create function private.require_profile_editor()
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
  if not exists (
    select 1 from public.profiles
    where id = v_uid and platform_role = 'user' and status in ('pending_onboarding', 'active')
  ) then
    raise exception 'profile not allowed' using errcode = '42501';
  end if;
  return v_uid;
end;
$$;

revoke all on function private.require_profile_editor() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Catálogo de perguntas do perfil (§3, original) e respostas (US-52)
-- ---------------------------------------------------------------------------
create table public.catalog_profile_prompts (
  key text primary key check (key ~ '^[a-z0-9_]{2,40}$'),
  label text not null check (char_length(label) between 2 and 120),
  position smallint not null unique,
  active boolean not null default true
);

insert into public.catalog_profile_prompts (key, label, position) values
  ('prato_primeiro_encontro', 'O prato que eu pediria para você provar no nosso primeiro encontro:', 1),
  ('comida_conforto', 'Minha comida de conforto depois de um dia difícil:', 2),
  ('lugar_impressionar', 'O lugar no Recife que eu escolheria para impressionar alguém:', 3),
  ('comida_nao_entendo', 'Uma comida que todo mundo ama e eu não entendo:', 4),
  ('pedido_bar_esquina', 'Meu pedido certeiro no bar da esquina:', 5),
  ('papel_na_cozinha', 'Na cozinha, meu papel é:', 6),
  ('receita_familia', 'Uma receita de família que eu ainda quero aprender:', 7),
  ('doce_ou_salgado', 'Doce ou salgado? Minha defesa:', 8),
  ('mais_diferente_provei', 'A coisa mais diferente que eu já tive coragem de provar:', 9),
  ('encontro_bom', 'Um encontro bom, para mim, começa com… e termina com…', 10),
  ('prato_viagem', 'Um prato que me leva de volta a uma viagem:', 11),
  ('dividir_sobremesa', 'Se a gente dividisse uma sobremesa, eu escolheria:', 12),
  ('atravesso_cidade', 'Eu atravesso a cidade só para comer:', 13),
  ('cafe_domingo', 'Meu café da manhã de domingo ideal tem:', 14),
  ('regra_mesa', 'Uma regra minha à mesa:', 15),
  ('piquenique', 'O que não pode faltar num piquenique comigo:', 16),
  ('cozinho_bem', 'Um prato que eu cozinho bem de verdade:', 17),
  ('assunto_jantar', 'O assunto que mais rende num jantar comigo:', 18),
  ('diante_cardapio', 'Diante de um cardápio, eu sou de:', 19),
  ('comida_rua', 'Comida de rua que eu defendo:', 20),
  ('proximo_restaurante', 'O próximo restaurante da minha lista:', 21);

-- kind 'audio' só é gravado pela Edge Function finalize-profile-audio (M9-A2); aqui só a estrutura
create table public.profile_prompt_answers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  prompt_key text not null references public.catalog_profile_prompts (key),
  position smallint not null check (position between 1 and 3),
  kind text not null check (kind in ('texto', 'audio')),
  answer_text text,
  audio_path text,
  audio_duration_ms int,
  hidden_at timestamptz,
  hidden_by uuid references public.profiles (id) on delete set null,
  hidden_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint answer_shape check (
    (kind = 'texto' and answer_text is not null and char_length(answer_text) between 2 and 1000
       and audio_path is null and audio_duration_ms is null)
    or (kind = 'audio' and answer_text is null and audio_path is not null
       and audio_duration_ms between 2000 and 30500)),
  constraint answer_audio_path_owner check (
    audio_path is null or audio_path ~ ('^final/' || profile_id::text || '/[A-Za-z0-9_-]+\.m4a$')),
  unique (profile_id, prompt_key),
  unique (profile_id, position) deferrable initially immediate
);

-- no máximo 1 áudio por perfil (US-53, audio_limit)
create unique index profile_prompt_answers_one_audio on public.profile_prompt_answers (profile_id) where kind = 'audio';

create trigger profile_prompt_answers_set_updated_at
  before update on public.profile_prompt_answers
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. Detalhes do perfil (US-56..US-60) — listas fechadas; visibilidade por campo (hidden_fields)
-- ---------------------------------------------------------------------------
create table public.profile_details (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  drinking text check (drinking in ('nunca', 'as_vezes', 'frequente')),
  smoking text check (smoking in ('nunca', 'as_vezes', 'frequente')),
  exercise text check (exercise in ('nunca', 'as_vezes', 'frequente')),
  height_cm smallint check (height_cm between 120 and 230),
  sign text check (sign in ('aries', 'touro', 'gemeos', 'cancer', 'leao', 'virgem', 'libra', 'escorpiao',
    'sagitario', 'capricornio', 'aquario', 'peixes')),
  has_children text check (has_children in ('sim', 'nao')),
  children_plans text check (children_plans in ('quero', 'nao_quero', 'aberto', 'ainda_nao_sei')),
  profession text check (profession is null or char_length(profession) between 2 and 40),
  education text check (education in ('medio', 'tecnico', 'superior_cursando', 'superior', 'pos_graduacao')),
  -- "Mostrar no perfil" desligado (padrão: ligado ao preencher)
  hidden_fields text[] not null default '{}',
  profession_hidden_at timestamptz,
  profession_hidden_by uuid references public.profiles (id) on delete set null,
  profession_hidden_note text,
  updated_at timestamptz not null default now(),
  constraint hidden_fields_known check (hidden_fields <@ array['drinking', 'smoking', 'exercise', 'height_cm', 'sign',
    'has_children', 'children_plans', 'profession', 'education']::text[])
);

create trigger profile_details_set_updated_at
  before update on public.profile_details
  for each row execute function private.set_updated_at();

-- Filtro de intenção (US-62): vazio = desligado (padrão); só o dono vê
create table public.discovery_filters (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  intents public.relationship_intent[] not null default '{}',
  updated_at timestamptz not null default now(),
  constraint filter_no_amizade check (not ('amizade' = any (intents)))
);

create trigger discovery_filters_set_updated_at
  before update on public.discovery_filters
  for each row execute function private.set_updated_at();

-- Contador diário (US-63): incrementado na mesma transação da curtida, com trava por linha
create table public.daily_like_counters (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  used int not null default 0 check (used >= 0),
  primary key (profile_id, day)
);

-- Curtida com alvo/comentário (US-64): uma por par e direção (BR-02) — some com a interação
create table public.like_comments (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  target_id uuid not null,
  target_kind text not null check (target_kind in ('foto', 'resposta', 'audio')),
  target_ref uuid not null,
  comment text check (comment is null or char_length(comment) between 1 and 140),
  hidden_at timestamptz,
  hidden_by uuid references public.profiles (id) on delete set null,
  hidden_note text,
  created_at timestamptz not null default now(),
  unique (actor_id, target_id),
  foreign key (actor_id, target_id) references public.interactions (actor_id, target_id) on delete cascade
);

create index like_comments_target_idx on public.like_comments (target_id, created_at) where comment is not null;

-- ---------------------------------------------------------------------------
-- 6. Privilégios e RLS: leitura só do próprio dado (colunas sem metadados de moderação); escrita só por RPC
-- ---------------------------------------------------------------------------
alter table public.catalog_profile_prompts enable row level security;
alter table public.profile_prompt_answers enable row level security;
alter table public.profile_details enable row level security;
alter table public.discovery_filters enable row level security;
alter table public.daily_like_counters enable row level security;
alter table public.like_comments enable row level security;

revoke all on public.catalog_profile_prompts, public.profile_prompt_answers, public.profile_details,
  public.discovery_filters, public.daily_like_counters, public.like_comments from anon, authenticated;

grant select on public.catalog_profile_prompts to authenticated;
create policy catalog_profile_prompts_read on public.catalog_profile_prompts
  for select to authenticated using (active or (select private.is_admin()));

grant select (id, profile_id, prompt_key, position, kind, answer_text, audio_duration_ms, hidden_at, created_at, updated_at)
  on public.profile_prompt_answers to authenticated;
create policy profile_prompt_answers_select_own on public.profile_prompt_answers
  for select to authenticated using (profile_id = (select auth.uid()));

grant select (profile_id, drinking, smoking, exercise, height_cm, sign, has_children, children_plans, profession,
  education, hidden_fields, profession_hidden_at, updated_at) on public.profile_details to authenticated;
create policy profile_details_select_own on public.profile_details
  for select to authenticated using (profile_id = (select auth.uid()));

grant select on public.discovery_filters to authenticated;
create policy discovery_filters_select_own on public.discovery_filters
  for select to authenticated using (profile_id = (select auth.uid()));

grant select on public.daily_like_counters to authenticated;
create policy daily_like_counters_select_own on public.daily_like_counters
  for select to authenticated using (profile_id = (select auth.uid()));

-- like_comments: sem leitura direta (quem recebe lê pelo feed/chat; admin por RPC auditada)

-- ---------------------------------------------------------------------------
-- 6b. Revisão por pessoa (QA #40, PROPOSTA DECISION-LOG M9A1-03). Quando o admin oculta qualquer conteúdo livre
--     (resposta em texto ou áudio, profissão, comentário, resposta do jogo) de alguém, a pessoa entra em "revisão"
--     por 30 dias desde a última ocultação (ou até o admin encerrar): todo texto livre novo ou editado e todo
--     áudio novo nasce oculto, pendente de aprovação. Além disso, a impressão normalizada (minúsculas, sem acento,
--     sem espaço nem pontuação) de cada texto ocultado fica guardada: reusar o mesmo texto em qualquer lugar,
--     mesmo depois da revisão, nasce oculto. Quem nunca teve conteúdo oculto segue o fluxo normal.
--     Escolaridade é lista fechada (não é texto livre): não entra. Sem acesso de cliente.
-- ---------------------------------------------------------------------------
create table private.moderation_review (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  last_hide_at timestamptz not null default now(),
  review_until timestamptz not null,
  cleared_at timestamptz,
  cleared_by uuid references public.profiles (id) on delete set null
);

create table private.moderation_fingerprints (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  fp text not null check (char_length(fp) between 1 and 2000),
  created_at timestamptz not null default now(),
  primary key (profile_id, fp)
);

revoke all on private.moderation_review, private.moderation_fingerprints from public, anon, authenticated;

-- Impressão normalizada: minúsculas, sem acentos, só letras e dígitos
create function private.text_fp(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(regexp_replace(
    translate(lower(coalesce(p, '')), 'áàâãäåéèêëíìîïóòôõöúùûüçñýÿ', 'aaaaaaeeeeiiiiooooouuuucnyy'),
    '[^a-z0-9]', '', 'g'), '');
$$;

revoke all on function private.text_fp(text) from public, anon, authenticated;

create function private.in_review(p_profile uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.moderation_review
                 where profile_id = p_profile and cleared_at is null and review_until > now());
$$;

revoke all on function private.in_review(uuid) from public, anon, authenticated;

-- Conteúdo novo/editado desta pessoa nasce pendente? (revisão ativa ou texto igual a um já ocultado)
create function private.needs_review(p_profile uuid, p_text text default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select private.in_review(p_profile))
    or (p_text is not null and exists (select 1 from private.moderation_fingerprints
                                       where profile_id = p_profile and fp = private.text_fp(p_text)));
$$;

revoke all on function private.needs_review(uuid, text) from public, anon, authenticated;

-- Admin ocultou (p_hide) ou reexibiu/aprovou um conteúdo: revisão de 30 dias e impressão do texto; aprovar
-- explicitamente um texto tira a impressão dele (o admin decidiu que ele pode aparecer).
create function private.note_moderation(p_profile uuid, p_text text, p_hide boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_hide then
    insert into private.moderation_review (profile_id, last_hide_at, review_until)
    values (p_profile, now(), now() + interval '30 days')
    on conflict (profile_id) do update set last_hide_at = now(), review_until = now() + interval '30 days',
      cleared_at = null, cleared_by = null;
    if private.text_fp(p_text) is not null then
      insert into private.moderation_fingerprints (profile_id, fp) values (p_profile, private.text_fp(p_text))
      on conflict do nothing;
    end if;
  elsif private.text_fp(p_text) is not null then
    delete from private.moderation_fingerprints where profile_id = p_profile and fp = private.text_fp(p_text);
  end if;
end;
$$;

revoke all on function private.note_moderation(uuid, text, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6c. Bio sob as mesmas regras (QA #40 reteste 2): filtro de contatos, revisão por pessoa, impressão do texto,
--     ocultar/aprovar pelo admin. Bios existentes não mudam (o gatilho só age quando a bio é alterada).
-- ---------------------------------------------------------------------------
alter table public.profiles add column bio_hidden_at timestamptz;

-- quem ocultou e a nota ficam fora de profiles (que o dono lê inteira): sem acesso de cliente.
-- hidden_by null (ou sem linha) com bio_hidden_at = pendente de revisão
create table private.bio_moderation (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  hidden_by uuid references public.profiles (id) on delete set null,
  note text
);

revoke all on private.bio_moderation from public, anon, authenticated;

create function private.moderate_bio_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.bio is not distinct from old.bio then return new; end if;
  new.bio := nullif(btrim(regexp_replace(coalesce(new.bio, ''), '\s+', ' ', 'g')), '');
  if new.bio is null then return new; end if;
  if private.has_contact(new.bio) then perform private.biz_error('answer_not_allowed'); end if;
  if old.bio_hidden_at is not null or private.needs_review(new.id, new.bio) then
    -- oculta e alterada continua oculta; em revisão (ou texto já ocultado) nasce oculta — pendente de revisão
    new.bio_hidden_at := coalesce(old.bio_hidden_at, now());
    insert into private.bio_moderation (profile_id, hidden_by, note) values (new.id, null, 'pendente de revisão')
    on conflict (profile_id) do update set hidden_by = null, note = 'pendente de revisão';
  end if;
  return new;
end;
$$;

revoke all on function private.moderate_bio_change() from public, anon, authenticated;

create trigger profiles_moderate_bio
  before update of bio on public.profiles
  for each row execute function private.moderate_bio_change();

-- ---------------------------------------------------------------------------
-- 7. RPCs do dono: respostas (US-52)
-- ---------------------------------------------------------------------------
-- Cria (p_answer_id null) ou edita uma resposta em texto; troca de pergunta permitida.
-- Erros: prompt_limit, prompt_duplicate, question_unavailable, answer_invalid (2–200), answer_not_allowed.
create function public.save_profile_prompt(p_prompt_key text, p_answer text, p_answer_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile_editor();
  v_text text := private.clean_user_text(p_answer, 2, least(private.profile_rule('prompt_answer_max_chars'), 1000), 'answer_invalid');
  v_row public.profile_prompt_answers;
  v_id uuid;
  v_pos smallint;
begin
  if v_text is null then perform private.biz_error('answer_invalid'); end if;
  -- trava do perfil: contagem e posições consistentes com chamadas paralelas
  perform 1 from public.profiles where id = v_uid for update;

  if p_answer_id is not null then
    select * into v_row from public.profile_prompt_answers where id = p_answer_id and profile_id = v_uid;
    if v_row.id is null then perform private.biz_error('answer_unavailable'); end if;
    if v_row.kind <> 'texto' then perform private.biz_error('answer_unavailable'); end if;
  end if;

  -- pergunta inativa não pode ser escolhida; manter a mesma pergunta já respondida é permitido
  if p_prompt_key is distinct from v_row.prompt_key and not exists (
    select 1 from public.catalog_profile_prompts where key = p_prompt_key and active
  ) then
    perform private.biz_error('question_unavailable');
  end if;
  if exists (
    select 1 from public.profile_prompt_answers
    where profile_id = v_uid and prompt_key = p_prompt_key and id is distinct from p_answer_id
  ) then
    perform private.biz_error('prompt_duplicate');
  end if;

  if p_answer_id is null then
    if (select count(*) from public.profile_prompt_answers where profile_id = v_uid) >= 3 then
      perform private.biz_error('prompt_limit');
    end if;
    select min(g)::smallint into v_pos from generate_series(1, 3) g
      where not exists (select 1 from public.profile_prompt_answers where profile_id = v_uid and position = g);
    -- pessoa em revisão ou texto já ocultado antes: nasce oculta, pendente de aprovação (M9A1-03)
    insert into public.profile_prompt_answers (profile_id, prompt_key, position, kind, answer_text, hidden_at, hidden_note)
      values (v_uid, p_prompt_key, v_pos, 'texto', v_text,
        case when private.needs_review(v_uid, v_text) then now() end,
        case when private.needs_review(v_uid, v_text) then 'pendente de revisão' end)
      returning id into v_id;
  else
    -- QA #40 P1: editar NUNCA reexibe. Resposta oculta pela moderação continua oculta (o autor vê "oculto pela
    -- moderação") até o admin reexibir (admin_moderate_content … false), que revisa o texto atual.
    update public.profile_prompt_answers
      set prompt_key = p_prompt_key, answer_text = v_text,
          hidden_at = coalesce(hidden_at, case when private.needs_review(v_uid, v_text) then now() end),
          -- oculto e alterado: vira pendente de revisão (entra na fila do admin)
          hidden_by = case when hidden_at is not null and (v_text <> answer_text or p_prompt_key <> prompt_key) then null else hidden_by end,
          hidden_note = case
            when hidden_at is null and private.needs_review(v_uid, v_text) then 'pendente de revisão'
            when hidden_at is not null and (v_text <> answer_text or p_prompt_key <> prompt_key) then 'pendente de revisão'
            else hidden_note end
      where id = p_answer_id
      returning id into v_id;
  end if;
  return v_id;
end;
$$;

-- Exclui uma resposta; perfil já ativo precisa manter ≥ 1 resposta em texto (prompt_required). Reposiciona 1..n.
create function public.delete_profile_prompt(p_answer_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile_editor();
  v_status public.profile_status;
  v_row public.profile_prompt_answers;
begin
  select status into v_status from public.profiles where id = v_uid for update;
  select * into v_row from public.profile_prompt_answers where id = p_answer_id and profile_id = v_uid;
  if v_row.id is null then perform private.biz_error('answer_unavailable'); end if;
  if v_status = 'active' and v_row.kind = 'texto' and not exists (
    select 1 from public.profile_prompt_answers
    where profile_id = v_uid and kind = 'texto' and id <> v_row.id
  ) then
    perform private.biz_error('prompt_required');
  end if;
  delete from public.profile_prompt_answers where id = v_row.id;
  set constraints public.profile_prompt_answers_profile_id_position_key deferred;
  update public.profile_prompt_answers a set position = s.rn
    from (select id, row_number() over (order by position) as rn
          from public.profile_prompt_answers where profile_id = v_uid) s
    where a.id = s.id and a.position <> s.rn;
  set constraints public.profile_prompt_answers_profile_id_position_key immediate;
end;
$$;

-- Reordena: recebe todos os ids das respostas, na nova ordem (posições 1..n)
create function public.reorder_profile_prompts(p_answer_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile_editor();
begin
  perform 1 from public.profiles where id = v_uid for update;
  if p_answer_ids is null or cardinality(p_answer_ids) <> (select count(distinct x) from unnest(p_answer_ids) x)
     or array(select x from unnest(p_answer_ids) x order by x)
        is distinct from array(select id from public.profile_prompt_answers where profile_id = v_uid order by id) then
    raise exception 'invalid input' using errcode = '22023';
  end if;
  set constraints public.profile_prompt_answers_profile_id_position_key deferred;
  update public.profile_prompt_answers a set position = o.ord
    from unnest(p_answer_ids) with ordinality as o(id, ord)
    where a.id = o.id and a.profile_id = v_uid;
  set constraints public.profile_prompt_answers_profile_id_position_key immediate;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. RPCs do dono: detalhes, intenção e filtro (US-55..US-60, US-62)
-- ---------------------------------------------------------------------------
-- Substitui todos os detalhes (chave ausente/null = vazio, "prefiro não dizer"). p_hidden: campos com
-- "Mostrar no perfil" desligado; omitido (null) mantém a visibilidade atual (QA #40 P3); '{}' mostra todos. Erros: invalid_option, height_invalid, profession_invalid, answer_not_allowed.
create function public.set_profile_details(p_details jsonb, p_hidden text[] default null)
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
    'has_children', jsonb_build_array('sim', 'nao'),
    'children_plans', jsonb_build_array('quero', 'nao_quero', 'aberto', 'ainda_nao_sei'),
    'education', jsonb_build_array('medio', 'tecnico', 'superior_cursando', 'superior', 'pos_graduacao'));
begin
  if jsonb_typeof(d) <> 'object' then perform private.biz_error('invalid_option'); end if;
  for k in select jsonb_object_keys(d) loop
    if k not in ('drinking', 'smoking', 'exercise', 'height_cm', 'sign', 'has_children', 'children_plans',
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
      'has_children', 'children_plans', 'profession', 'education']::text[]) then
    perform private.biz_error('invalid_option');
  end if;

  select * into v_old from public.profile_details where profile_id = v_uid for update;
  insert into public.profile_details as t (profile_id, drinking, smoking, exercise, height_cm, sign, has_children,
    children_plans, profession, education, hidden_fields)
  values (v_uid, d ->> 'drinking', d ->> 'smoking', d ->> 'exercise', v_height, d ->> 'sign', d ->> 'has_children',
    d ->> 'children_plans', v_prof, d ->> 'education',
    case when p_hidden is null then coalesce(v_old.hidden_fields, '{}')
      else coalesce((select array_agg(distinct h order by h) from unnest(p_hidden) h), '{}') end)
  on conflict (profile_id) do update set
    drinking = excluded.drinking, smoking = excluded.smoking, exercise = excluded.exercise,
    height_cm = excluded.height_cm, sign = excluded.sign, has_children = excluded.has_children,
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

-- Define a intenção e confirma (US-55 "Confirme sua intenção"); serve também para confirmar o valor atual
create function public.confirm_relationship_intent(p_intent text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile_editor();
begin
  if p_intent is null or p_intent not in ('namoro_serio', 'casual', 'amizade', 'ainda_descobrindo') then
    perform private.biz_error('invalid_option');
  end if;
  update public.food_profiles
    set relationship_intent = p_intent::public.relationship_intent, intent_confirm_needed = false
    where profile_id = v_uid;
  if not found then perform private.biz_error('food_profile_missing'); end if;
end;
$$;

-- Filtro de intenção (US-62): só namoro_serio/casual/ainda_descobrindo; vazio desliga
create function public.set_discovery_intent_filter(p_intents text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile_editor();
begin
  if exists (select 1 from unnest(coalesce(p_intents, '{}')) i
             where i is null or i not in ('namoro_serio', 'casual', 'ainda_descobrindo')) then
    perform private.biz_error('invalid_option');
  end if;
  insert into public.discovery_filters (profile_id, intents)
  values (v_uid, coalesce((select array_agg(distinct i::public.relationship_intent) from unnest(p_intents) i), '{}'))
  on conflict (profile_id) do update set intents = excluded.intents;
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Regras de visibilidade: amizade isolada (C-7), recíproca, aplicada antes de tudo no servidor
-- ---------------------------------------------------------------------------
create function private.intent_group_ok(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select relationship_intent = 'amizade' from public.food_profiles where profile_id = a), false)
       = coalesce((select relationship_intent = 'amizade' from public.food_profiles where profile_id = b), false);
$$;

revoke all on function private.intent_group_ok(uuid, uuid) from public, anon, authenticated;

-- Elegibilidade sem a regra da amizade (corpo anterior de mutually_eligible, 20261212000000_admin_trust.sql)
create function private.eligible_base(viewer uuid, candidate uuid)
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
      and pv.photo_removed_at is null and pc.photo_removed_at is null
  ) and not (select private.is_blocked_between(viewer, candidate));
$$;

revoke all on function private.eligible_base(uuid, uuid) from public, anon, authenticated;

-- "Quero conhecer" recíproco continua valendo para amizade (OQ-D21-14, PROPOSTA): a amizade só restringe mais
create or replace function private.mutually_eligible(viewer uuid, candidate uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select private.eligible_base(viewer, candidate)) and (select private.intent_group_ok(viewer, candidate));
$$;

revoke all on function private.mutually_eligible(uuid, uuid) from public, anon, authenticated;

create function private.within_radius(viewer uuid, candidate uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profile_private v, public.profile_private c
    where v.profile_id = viewer and c.profile_id = candidate
      and v.lat_rounded is not null and c.lat_rounded is not null
      and private.distance_bucket(private.distance_km(v.lat_rounded, v.lng_rounded, c.lat_rounded, c.lng_rounded))
          <= least(v.radius_km, c.radius_km)
  );
$$;

revoke all on function private.within_radius(uuid, uuid) from public, anon, authenticated;

create or replace function private.visible_candidate(viewer uuid, candidate uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select private.mutually_eligible(viewer, candidate)) and (select private.within_radius(viewer, candidate));
$$;

revoke all on function private.visible_candidate(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 10. Score: intenção com os valores novos (D21-03, PROPOSTA). Igual = 1; ainda_descobrindo com
--     namoro_serio/casual = 0,5; resto = 0. Espelha packages/shared/src/score.ts (G-06).
--     Reescrita de 20261211020000_discovery_match.sql; só o bloco c_int muda.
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
  v_fav_common int; v_cuisines text[]; v_styles text[]; v_slots int; v_slots_a int; v_slots_b int;
  v_first_slot record; v_dist double precision; v_limit int;
  c_gas double precision; c_est double precision; c_int double precision; c_disp double precision;
  c_preco double precision; c_dist double precision; total double precision; score int;
  parts jsonb; reasons jsonb;
begin
  if not (select private.valid_score_weights(w)) then
    w := '{"gastronomia":35,"estilo_saida":20,"intencao":15,"disponibilidade":15,"preco":10,"distancia":5}';
  end if;
  select * into fa from public.food_profiles where profile_id = viewer;
  select * into fb from public.food_profiles where profile_id = candidate;
  select * into pa from public.profile_private where profile_id = viewer;
  select * into pb from public.profile_private where profile_id = candidate;

  select count(*) into v_fav_common from public.favorite_restaurants x
    join public.favorite_restaurants y on y.restaurant_id = x.restaurant_id and y.profile_id = candidate
    where x.profile_id = viewer;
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

  c_gas := least(1, private.overlap_ratio(fa.cuisines, fb.cuisines) + case when v_fav_common > 0 then 0.2 else 0 end);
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
      't', case when v_fav_common > 0 then 'Vocês têm restaurante favorito em comum'
        when cardinality(v_cuisines) > 0 then 'Vocês dois curtem ' || (
          select string_agg(k.label, ' e ' order by k.position) from (
            select label, position from public.catalog_cuisines where key = any (v_cuisines) order by position limit 2
          ) k)
        end),
    jsonb_build_object('k', 'estilo_saida', 'p', c_est * (w->>'estilo_saida')::double precision * 100 / total,
      't', case when cardinality(v_styles) > 0 then 'Mesmo estilo de saída: ' || (
          select lower(label) from public.catalog_outing_styles where key = v_styles[1]) end),
    jsonb_build_object('k', 'intencao', 'p', c_int * (w->>'intencao')::double precision * 100 / total,
      't', case when fa.relationship_intent = fb.relationship_intent then 'Buscam o mesmo tipo de relação' end),
    jsonb_build_object('k', 'disponibilidade', 'p', c_disp * (w->>'disponibilidade')::double precision * 100 / total,
      't', case when v_slots > 0 then 'Ambos livres ' ||
        (array['domingo','segunda','terça','quarta','quinta','sexta','sábado'])[v_first_slot.weekday + 1] || ' ' ||
        case v_first_slot.period when 'manha' then 'de manhã' when 'tarde' then 'à tarde' else 'à noite' end end),
    jsonb_build_object('k', 'preco', 'p', c_preco * (w->>'preco')::double precision * 100 / total,
      't', case when fa.price_range = fb.price_range then 'Mesma faixa de preço' end),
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
    'has_common_slot', v_slots > 0,
    'distance_km', v_dist::int,
    'within_radius', v_dist is not null and v_dist <= v_limit
  );
end;
$$;

revoke all on function private.compute_score(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 11. Card público (US-60, US-61): só o que outros podem ver — campos marcados como visíveis, sem conteúdo
--     oculto pela moderação, intenção sempre. Quem chama já conferiu que o visualizador pode ver o perfil.
--     Áudio: só disponibilidade, pergunta e duração (o link assinado sai pela RPC do M9-A2).
-- ---------------------------------------------------------------------------
create function private.profile_public_card(p_owner uuid)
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
          'answer', a.answer_text, 'duration_ms', a.audio_duration_ms)) order by a.position)
      from public.profile_prompt_answers a
      join public.catalog_profile_prompts c on c.key = a.prompt_key
      where a.profile_id = p_owner and a.hidden_at is null), '[]'::jsonb),
    'has_audio', exists (select 1 from public.profile_prompt_answers a
      where a.profile_id = p_owner and a.kind = 'audio' and a.hidden_at is null),
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object('id', ph.id, 'path', ph.path, 'position', ph.position) order by ph.position)
      from public.profile_photos ph where ph.profile_id = p_owner), '[]'::jsonb)
  );
$$;

revoke all on function private.profile_public_card(uuid) from public, anon, authenticated;

-- Alvo da curtida ainda existe e está visível (senão "conteúdo removido")
create function private.like_target_exists(p_owner uuid, p_kind text, p_ref uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case p_kind
    when 'foto' then exists (select 1 from public.profile_photos where id = p_ref and profile_id = p_owner)
    when 'resposta' then exists (select 1 from public.profile_prompt_answers
      where id = p_ref and profile_id = p_owner and kind = 'texto' and hidden_at is null)
    when 'audio' then exists (select 1 from public.profile_prompt_answers
      where id = p_ref and profile_id = p_owner and kind = 'audio' and hidden_at is null)
    else false end;
$$;

revoke all on function private.like_target_exists(uuid, text, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 12. Feed (US-61, US-62, US-65). Ordem: elegibilidade (inclui amizade) → filtro de intenção de quem vê
--     (ignorado para amizade) → curtidas com comentário primeiro (mais antiga primeiro) → score.
--     Colunas antigas preservadas; novas: intent, details, prompts, has_audio, photos, liked_me.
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
  has_audio boolean,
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
    (e.card->>'has_audio')::boolean,
    e.card->'photos',
    e.lm
  from carded e
  order by (e.lm is not null) desc, (e.lm->>'created_at')::timestamptz nulls last, (e.s->>'score')::int desc, e.id;
end;
$$;

revoke all on function public.get_discovery_feed(int) from public, anon;
grant execute on function public.get_discovery_feed(int) to authenticated;

-- Card de um perfil que eu posso ver (Descobrir, match ativo ou eu mesmo — can_view_profile). Erro: profile_unavailable
create function public.get_profile_card(p_profile uuid)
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
         'display_name', (select display_name from public.profiles where id = p_profile));
end;
$$;

-- ---------------------------------------------------------------------------
-- 13. Curtir/passar com limite diário e alvo/comentário (US-63, US-64; BR-01, BR-02, US-28)
--     Assinatura nova com parâmetros opcionais (chamadas antigas com p_target/p_type continuam valendo).
--     Erros novos: daily_like_limit, invalid_option, like_target_invalid,
--     comment_invalid (1–140), answer_not_allowed.
-- ---------------------------------------------------------------------------
drop function public.interact(uuid, public.interaction_type);

create function public.interact(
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
    if p_like_target_kind is null or p_like_target_kind not in ('foto', 'resposta', 'audio') then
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

revoke all on function public.interact(uuid, public.interaction_type, text, uuid, text) from public, anon;
grant execute on function public.interact(uuid, public.interaction_type, text, uuid, text) to authenticated;

-- Curtidas restantes hoje (US-63: o app mostra quantas restam)
create function public.get_like_quota()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_day date := private.recife_day(now());
  v_limit int := private.profile_rule('daily_like_limit');
  v_used int;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  perform private.require_regular_user();
  select used into v_used from public.daily_like_counters where profile_id = v_uid and day = v_day;
  return jsonb_build_object('limit', v_limit, 'used', coalesce(v_used, 0),
    'remaining', greatest(v_limit - coalesce(v_used, 0), 0),
    'resets_at', ((v_day + 1)::timestamp at time zone 'America/Recife'));
end;
$$;

-- Comentários das curtidas entre os dois do match (US-65: "Comentário da curtida" no topo do chat)
create function public.get_match_like_comments(p_match uuid)
returns table (from_me boolean, target_kind text, target_ref uuid, target_removed boolean, comment text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_other uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not (select private.is_active_match_participant(p_match)) then
    raise exception 'no active match' using errcode = '42501';
  end if;
  select case when m.user_a = v_uid then m.user_b else m.user_a end into v_other from public.matches m where m.id = p_match;
  return query
    select lc.actor_id = v_uid, lc.target_kind, lc.target_ref,
      not private.like_target_exists(lc.target_id, lc.target_kind, lc.target_ref),
      lc.comment, lc.created_at
    from public.like_comments lc
    where ((lc.actor_id = v_uid and lc.target_id = v_other) or (lc.actor_id = v_other and lc.target_id = v_uid))
      and lc.comment is not null and lc.hidden_at is null
    order by lc.created_at;
end;
$$;

-- ---------------------------------------------------------------------------
-- 14. Visão do dono (US-55..US-60, US-63; "oculto pela moderação" para o autor, sem nota/autor da moderação)
-- ---------------------------------------------------------------------------
create function public.get_my_profile_extras()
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
          'duration_ms', a.audio_duration_ms, 'hidden_by_moderation', a.hidden_at is not null) order by a.position)
      from public.profile_prompt_answers a join public.catalog_profile_prompts c on c.key = a.prompt_key
      where a.profile_id = v_uid), '[]'::jsonb),
    'intent_filter', coalesce((select to_jsonb(intents) from public.discovery_filters where profile_id = v_uid), '[]'::jsonb),
    'like_quota', public.get_like_quota()
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 15. Onboarding exige ≥ 1 resposta em texto (US-52). Só falta a resposta → prompt_required; senão a lista
--     de pendências (como antes) inclui "respostas". Reescrita de 20261211010000_onboarding.sql.
-- ---------------------------------------------------------------------------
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
      and price_range is not null and relationship_intent is not null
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

-- ---------------------------------------------------------------------------
-- 16. Bloqueio e exclusão (US-65, D-08): comentário some com bloqueio; exclusão apaga respostas, detalhes,
--     filtro, contador e comentários (o arquivo de áudio é tratado no M9-A2 pela fila de storage).
-- ---------------------------------------------------------------------------
create function private.on_block_remove_like_comments()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.like_comments
    where (actor_id = new.blocker_id and target_id = new.blocked_id)
       or (actor_id = new.blocked_id and target_id = new.blocker_id);
  return null;
end;
$$;

revoke all on function private.on_block_remove_like_comments() from public, anon, authenticated;

create trigger blocks_remove_like_comments
  after insert on public.blocks
  for each row execute function private.on_block_remove_like_comments();

create function private.on_profile_deleted_m9()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'deleted' and old.status <> 'deleted' then
    delete from public.profile_prompt_answers where profile_id = new.id;
    delete from public.profile_details where profile_id = new.id;
    delete from public.discovery_filters where profile_id = new.id;
    delete from public.daily_like_counters where profile_id = new.id;
    delete from public.like_comments where actor_id = new.id or target_id = new.id;
    delete from private.moderation_review where profile_id = new.id;
    delete from private.moderation_fingerprints where profile_id = new.id;
    delete from private.bio_moderation where profile_id = new.id;
    update public.profiles set bio_hidden_at = null where id = new.id and bio_hidden_at is not null;
  end if;
  return null;
end;
$$;

revoke all on function private.on_profile_deleted_m9() from public, anon, authenticated;

create trigger profiles_m9_scrub_on_deleted
  after update of status on public.profiles
  for each row execute function private.on_profile_deleted_m9();

-- ---------------------------------------------------------------------------
-- 17. Denúncia com contexto `card` copia o conteúdo do perfil denunciado (US-65, US-70): respostas, profissão
--     e o comentário que a pessoa denunciada mandou para quem denunciou. report_evidence.kind separa a cópia
--     de mensagens (formato antigo, lista) da cópia do perfil (objeto).
-- ---------------------------------------------------------------------------
alter table public.report_evidence add column kind text not null default 'mensagens';
alter table public.report_evidence add constraint report_evidence_kind check (kind in ('mensagens', 'perfil'));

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
    -- quem recebeu curtida com comentário pode denunciar o comentário mesmo fora do próprio feed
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
             'id', m.id,
             'de', case when m.sender_id = v_uid then 'denunciante' when m.sender_id = p_target then 'denunciado' else 'removido' end,
             'texto', m.body,
             'em', m.created_at) order by m.id), '[]'::jsonb)
      into v_snapshot
      from public.messages m where m.match_id = v_match;
    insert into public.report_evidence (report_id, snapshot, kind) values (v_report, v_snapshot, 'mensagens');
  end if;

  if p_context = 'card' then
    insert into public.report_evidence (report_id, snapshot, kind)
    values (v_report, jsonb_build_object(
      'respostas', coalesce((
        select jsonb_agg(jsonb_build_object('id', a.id, 'pergunta', c.label, 'tipo', a.kind, 'texto', a.answer_text,
                 'duracao_ms', a.audio_duration_ms, 'oculta', a.hidden_at is not null) order by a.position)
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

-- admin_get_report: mensagens só das cópias 'mensagens'; cópia do perfil em profile_evidence (US-70)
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
      where e.report_id = r.id and e.kind = 'perfil' order by e.id desc limit 1)
  ) into v_result
  from (select 1) one
  left join public.profiles p on p.id = r.reported_id;
  perform private.admin_audit('report_viewed', 'reports', r.id::text, '{}'::jsonb);
  return v_result;
end;
$$;

revoke all on function public.admin_get_report(uuid) from public, anon;
grant execute on function public.admin_get_report(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 18. Moderação do admin (US-70, parte texto): ver e ocultar/reexibir resposta, profissão e comentário.
--     Ocultar exige nota (invalid_note). Leitura e ações auditadas, sem copiar o conteúdo no audit_log.
-- ---------------------------------------------------------------------------
create function public.admin_get_profile_content(p_user_id uuid)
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
          'duration_ms', a.audio_duration_ms, 'hidden', a.hidden_at is not null, 'hidden_note', a.hidden_note)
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

-- p_kind: resposta (id da resposta, inclui áudio) | profissao (id do perfil) | comentario (id do comentário)
create function public.admin_moderate_content(p_kind text, p_id uuid, p_hide boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_admin();
  v_note text := private.admin_note(p_note);
  v_owner uuid;
begin
  if p_kind is null or p_kind not in ('resposta', 'profissao', 'comentario', 'bio') or p_hide is null or p_id is null then
    perform private.biz_error('invalid_action');
  end if;
  if p_hide and v_note is null then perform private.biz_error('invalid_note'); end if;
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
  else
    update public.like_comments
      set hidden_at = case when p_hide then now() end, hidden_by = case when p_hide then v_uid end,
          hidden_note = case when p_hide then v_note end
      where id = p_id and comment is not null returning actor_id into v_owner;
  end if;
  if v_owner is null then perform private.biz_error('content_unavailable'); end if;
  -- revisão por pessoa + impressão do texto (M9A1-03)
  perform private.note_moderation(v_owner, case p_kind
      when 'resposta' then (select answer_text from public.profile_prompt_answers where id = p_id)
      when 'profissao' then (select profession from public.profile_details where profile_id = p_id)
      when 'bio' then (select bio from public.profiles where id = p_id)
      else (select comment from public.like_comments where id = p_id) end, p_hide);
  perform private.admin_audit(case when p_hide then 'content_hidden' else 'content_unhidden' end,
    case p_kind when 'resposta' then 'profile_prompt_answers' when 'profissao' then 'profile_details'
      when 'bio' then 'profiles' else 'like_comments' end,
    p_id::text, jsonb_build_object('kind', p_kind, 'owner_id', v_owner, 'note', v_note));
end;
$$;

-- Fila de revisão (M9A1-03): conteúdo pendente (oculto automaticamente) e quem está em revisão. Auditado.
-- Aprovar um item = admin_moderate_content(kind, id, false); encerrar a revisão = admin_clear_review.
create function public.admin_list_review_queue()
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
        select jsonb_build_object('kind', 'resposta', 'id', a.id, 'user_id', a.profile_id, 'answer_kind', a.kind,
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
        from public.like_comments c where c.hidden_at is not null and c.hidden_by is null) q), '[]'::jsonb));
  perform private.admin_audit('review_queue_viewed', 'moderation', null, '{}'::jsonb);
  return v_result;
end;
$$;

-- Encerra a revisão da pessoa (conteúdo já pendente continua pendente; impressões dos textos ocultados ficam)
create function public.admin_clear_review(p_user_id uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_admin();
  v_note text := private.admin_note(p_note);
begin
  update private.moderation_review set cleared_at = now(), cleared_by = v_uid
    where profile_id = p_user_id and cleared_at is null;
  if not found then perform private.biz_error('review_unavailable'); end if;
  perform private.admin_audit('review_cleared', 'profiles', p_user_id::text, jsonb_build_object('note', v_note));
end;
$$;

revoke all on function public.admin_list_review_queue() from public, anon;
grant execute on function public.admin_list_review_queue() to authenticated;
revoke all on function public.admin_clear_review(uuid, text) from public, anon;
grant execute on function public.admin_clear_review(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 19. Grants das RPCs novas (usuário comum; admin nas admin_*)
-- ---------------------------------------------------------------------------
revoke all on function public.save_profile_prompt(text, text, uuid) from public, anon;
grant execute on function public.save_profile_prompt(text, text, uuid) to authenticated;
revoke all on function public.delete_profile_prompt(uuid) from public, anon;
grant execute on function public.delete_profile_prompt(uuid) to authenticated;
revoke all on function public.reorder_profile_prompts(uuid[]) from public, anon;
grant execute on function public.reorder_profile_prompts(uuid[]) to authenticated;
revoke all on function public.set_profile_details(jsonb, text[]) from public, anon;
grant execute on function public.set_profile_details(jsonb, text[]) to authenticated;
revoke all on function public.confirm_relationship_intent(text) from public, anon;
grant execute on function public.confirm_relationship_intent(text) to authenticated;
revoke all on function public.set_discovery_intent_filter(text[]) from public, anon;
grant execute on function public.set_discovery_intent_filter(text[]) to authenticated;
revoke all on function public.get_profile_card(uuid) from public, anon;
grant execute on function public.get_profile_card(uuid) to authenticated;
revoke all on function public.get_like_quota() from public, anon;
grant execute on function public.get_like_quota() to authenticated;
revoke all on function public.get_match_like_comments(uuid) from public, anon;
grant execute on function public.get_match_like_comments(uuid) to authenticated;
revoke all on function public.get_my_profile_extras() from public, anon;
grant execute on function public.get_my_profile_extras() to authenticated;
revoke all on function public.admin_get_profile_content(uuid) from public, anon;
grant execute on function public.admin_get_profile_content(uuid) to authenticated;
revoke all on function public.admin_moderate_content(text, uuid, boolean, text) from public, anon;
grant execute on function public.admin_moderate_content(text, uuid, boolean, text) to authenticated;
