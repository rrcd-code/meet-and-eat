-- Meet & Eat — Marco 11, PR M11-P1: notificações push (parte do SERVIDOR). Plano: docs/PRODUCT/M11-PLANO.md §1.
-- Decisões: D-26 (todos os 6 eventos avisam por padrão; cada um pode ser desligado; tela bloqueada só com
-- "Novidade no Meet & Eat") e D-32 (envio DIRETO pelo FCM HTTP v1, sem o serviço da Expo; horário de silêncio
-- opcional 22h–8h America/Recife, DESLIGADO por padrão). Histórias US-78..US-82.
--
-- Desenho (alternativa B do §1.2, PROPOSTA nos detalhes; ver DECISION-LOG M11P1-01..08):
--   1. public.push_tokens        — token FCM do aparelho; RLS "só os próprios"; vários aparelhos (máx. 5);
--                                  apagado no logout (RPC), na exclusão da conta e quando o FCM diz que é inválido.
--   2. public.notification_prefs — liga/desliga por categoria, detalhe da tela bloqueada e horário de silêncio.
--                                  Sem linha = padrão (tudo ligado, 'nenhum', silêncio desligado).
--   3. private.push_outbox       — fila SEM CONTEÚDO (categoria + ids opacos que nunca saem do banco), escrita
--                                  por gatilhos nos 6 eventos. Coalescência por (destinatário, chave) e intervalo
--                                  mínimo de 5 min por conversa. Elegibilidade conferida ao enfileirar E ao enviar.
--   4. public.push_claim/push_report (só service_role) — usadas pela Edge Function push-dispatch.
--   5. private.push_metrics      — contagens por dia × categoria × resultado (sem pessoa, sem conteúdo).
--   6. pg_cron: private.push_kick() a cada minuto (só chama a função se houver fila vencida e os segredos do
--      Vault existirem) e private.push_housekeeping() diário. Sem pg_cron/pg_net/Vault a migração segue normal.
-- Nenhum texto de mensagem, nome, comentário, resposta ou dado da surpresa é lido para montar o aviso.

-- ---------------------------------------------------------------------------
-- 1. Tokens dos aparelhos
-- ---------------------------------------------------------------------------
create table public.push_tokens (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  -- token de registro do FCM (getDevicePushTokenAsync no app): só caracteres do formato do FCM
  token text not null unique check (char_length(token) between 32 and 4096 and token ~ '^[A-Za-z0-9_:.-]+$'),
  platform text not null default 'android' check (platform = 'android'),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create index push_tokens_profile_idx on public.push_tokens (profile_id, last_seen_at desc);
create index push_tokens_last_seen_idx on public.push_tokens (last_seen_at);

alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;
-- a pessoa vê só os próprios aparelhos e sem o token em si (o app já o tem); escrita só pelas RPCs
grant select (id, platform, created_at, last_seen_at) on public.push_tokens to authenticated;
create policy push_tokens_select_own on public.push_tokens
  for select to authenticated using (profile_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 2. Preferências (D-26: tudo ligado; tela bloqueada 'nenhum'. D-32: silêncio desligado)
-- ---------------------------------------------------------------------------
create table public.notification_prefs (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  match boolean not null default true,
  mensagem boolean not null default true,
  curtida boolean not null default true,
  jogo boolean not null default true,
  reserva boolean not null default true,
  surpresa boolean not null default true,
  -- 'nenhum' = só "Novidade no Meet & Eat" (D-26); 'tipo' = diz o tipo do evento, nunca nomes nem conteúdo
  lock_screen_detail text not null default 'nenhum' check (lock_screen_detail in ('nenhum', 'tipo')),
  -- D-32: janela fixa 22h–8h America/Recife; os avisos ficam ADIADOS até 8h (M11P1-04)
  quiet_hours boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.notification_prefs enable row level security;
revoke all on public.notification_prefs from anon, authenticated;
grant select on public.notification_prefs to authenticated;
create policy notification_prefs_select_own on public.notification_prefs
  for select to authenticated using (profile_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 3. Fila (outbox) — fora da API (schema private), sem conteúdo
-- ---------------------------------------------------------------------------
create table private.push_outbox (
  id bigint generated always as identity primary key,
  recipient uuid not null references public.profiles (id) on delete cascade,
  -- a outra pessoa do evento (para reconferir bloqueio/conta no envio); some com a conta
  counterpart uuid references public.profiles (id) on delete cascade,
  match_id uuid references public.matches (id) on delete cascade,
  category text not null check (category in ('match', 'mensagem', 'curtida', 'jogo', 'reserva', 'surpresa')),
  event text not null check (event ~ '^[a-z_]{1,40}$'),
  -- id opaco da entidade (curtida, jogo, surpresa, pedido): só para reconferir no envio; nunca sai do banco
  ref uuid,
  -- maior id de mensagem coberto por este aviso (para descartar se a pessoa já leu)
  ref_seq bigint,
  coalesce_key text not null check (coalesce_key ~ '^[a-z]+:[0-9a-f-]{1,36}$'),
  coalesced int not null default 1 check (coalesced >= 1),
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'dropped', 'failed')),
  attempts smallint not null default 0 check (attempts between 0 and 10),
  not_before timestamptz not null default now(),
  claim_id uuid,
  locked_until timestamptz,
  drop_reason text check (drop_reason is null or drop_reason ~ '^[a-z_]{1,40}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  constraint push_outbox_sending_locked check (status <> 'sending' or (claim_id is not null and locked_until is not null))
);

-- um aviso pendente por destinatário e chave (coalescência)
create unique index push_outbox_pending_key on private.push_outbox (recipient, coalesce_key) where status = 'pending';
create index push_outbox_due_idx on private.push_outbox (not_before, id) where status in ('pending', 'sending');
create index push_outbox_sent_key_idx on private.push_outbox (recipient, coalesce_key, sent_at desc) where status = 'sent';
create index push_outbox_recipient_sent_idx on private.push_outbox (recipient, sent_at desc) where status = 'sent';
create index push_outbox_counterpart_idx on private.push_outbox (counterpart) where counterpart is not null;
create index push_outbox_match_idx on private.push_outbox (match_id) where match_id is not null;
create index push_outbox_created_idx on private.push_outbox (created_at);

create table private.push_metrics (
  day date not null,
  category text not null check (category in ('match', 'mensagem', 'curtida', 'jogo', 'reserva', 'surpresa', '-')),
  outcome text not null check (outcome ~ '^[a-z_]{1,48}$'),
  n bigint not null default 0 check (n >= 0),
  primary key (day, category, outcome)
);

revoke all on private.push_outbox, private.push_metrics from public, anon, authenticated, service_role;

create function private.push_metric(p_category text, p_outcome text, p_n bigint default 1)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.push_metrics (day, category, outcome, n)
  select private.recife_day(now()), coalesce(p_category, '-'), p_outcome, p_n where p_n > 0
  on conflict (day, category, outcome) do update set n = private.push_metrics.n + excluded.n;
$$;

revoke all on function private.push_metric(text, text, bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Regras (constantes PROPOSTA, M11P1-05): intervalo por conversa, teto por hora, tentativas, silêncio
-- ---------------------------------------------------------------------------
-- Intervalo mínimo entre dois avisos com a mesma chave (mensagens e jogo do mesmo match: 5 min, §1.2 item 4)
create function private.push_min_gap(p_category text)
returns interval
language sql
immutable
set search_path = ''
as $$
  select case when p_category in ('mensagem', 'jogo') then interval '5 minutes' else interval '0' end;
$$;

revoke all on function private.push_min_gap(text) from public, anon, authenticated;

-- Fim do horário de silêncio (8h de Recife) se `p_at` cai em 22h–8h; senão null
create function private.push_quiet_until(p_at timestamptz)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select case
    when extract(hour from (p_at at time zone 'America/Recife')) >= 22
      then (((p_at at time zone 'America/Recife')::date + 1) + time '08:00') at time zone 'America/Recife'
    when extract(hour from (p_at at time zone 'America/Recife')) < 8
      then ((p_at at time zone 'America/Recife')::date + time '08:00') at time zone 'America/Recife'
  end;
$$;

revoke all on function private.push_quiet_until(timestamptz) from public, anon, authenticated;

create function private.push_category_on(p_profile uuid, p_category text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case p_category
      when 'match' then np.match when 'mensagem' then np.mensagem when 'curtida' then np.curtida
      when 'jogo' then np.jogo when 'reserva' then np.reserva when 'surpresa' then np.surpresa end
    from public.notification_prefs np where np.profile_id = p_profile), true);
$$;

revoke all on function private.push_category_on(uuid, text) from public, anon, authenticated;

-- Elegibilidade (US-80): null = pode avisar; senão o motivo (código, sem conteúdo). Usada ao enfileirar e no envio.
create function private.push_ineligible(p_recipient uuid, p_counterpart uuid, p_match uuid, p_category text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not exists (select 1 from public.profiles p
                     where p.id = p_recipient and p.status = 'active' and p.platform_role = 'user')
      then 'recipient_inactive'
    when not private.push_category_on(p_recipient, p_category) then 'category_off'
    when p_counterpart is not null and not exists (select 1 from public.profiles p
                                                   where p.id = p_counterpart and p.status = 'active')
      then 'counterpart_inactive'
    when p_counterpart is not null and private.is_blocked_between(p_recipient, p_counterpart) then 'blocked'
    when p_match is not null and not exists (
        select 1 from public.matches m
        where m.id = p_match and m.status = 'active' and p_recipient in (m.user_a, m.user_b)
          and (p_counterpart is null or p_counterpart in (m.user_a, m.user_b)))
      then 'match_inactive'
    -- amizade isolada (D-22/C-7): curtida só chega entre pessoas do mesmo grupo
    when p_category = 'curtida' and (p_counterpart is null or not private.intent_group_ok(p_recipient, p_counterpart))
      then 'intent_group'
    when not exists (select 1 from public.push_tokens t where t.profile_id = p_recipient) then 'no_device'
  end;
$$;

revoke all on function private.push_ineligible(uuid, uuid, uuid, text) from public, anon, authenticated;

-- Reconferência no envio, por evento (moderação, leitura, cobertura por match): null = ainda vale
create function private.push_stale_reason(o private.push_outbox)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when o.category = 'mensagem' and o.ref_seq is not null and exists (
        select 1 from public.match_reads r
        where r.match_id = o.match_id and r.profile_id = o.recipient and r.last_read_message_id >= o.ref_seq)
      then 'already_read'
    when o.category = 'curtida' and not exists (
        select 1 from public.like_comments lc
        where lc.id = o.ref and lc.comment is not null and lc.hidden_at is null)
      then 'content_hidden'
    -- a curtida virou match: o aviso de match já cobre
    when o.category = 'curtida' and exists (
        select 1 from public.matches m
        where m.user_a = least(o.recipient, o.counterpart) and m.user_b = greatest(o.recipient, o.counterpart))
      then 'covered_by_match'
    when o.category = 'jogo' and not exists (
        select 1 from public.icebreaker_games g where g.id = o.ref and g.hidden_at is null)
      then 'content_hidden'
    when o.created_at < now() - interval '24 hours' then 'stale'
  end;
$$;

revoke all on function private.push_stale_reason(private.push_outbox) from public, anon, authenticated;

-- Enfileira (ou junta a um aviso pendente). Nunca avisa quem causou o evento (auth.uid()).
create function private.push_enqueue(
  p_recipient uuid, p_counterpart uuid, p_match uuid, p_category text, p_event text, p_ref uuid,
  p_ref_seq bigint default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text;
  v_reason text;
  v_last timestamptz;
  v_inserted boolean;
begin
  if p_recipient is null or p_recipient = (select auth.uid()) then return; end if;
  v_reason := private.push_ineligible(p_recipient, p_counterpart, p_match, p_category);
  if v_reason is not null then
    perform private.push_metric(p_category, 'skipped_' || v_reason);
    return;
  end if;
  v_key := p_category || ':' || coalesce(p_match, p_ref)::text;
  if v_key is null then return; end if;
  select max(o.sent_at) into v_last from private.push_outbox o
    where o.recipient = p_recipient and o.coalesce_key = v_key and o.status = 'sent';
  insert into private.push_outbox as o (recipient, counterpart, match_id, category, event, ref, ref_seq,
      coalesce_key, not_before)
    values (p_recipient, p_counterpart, p_match, p_category, p_event, p_ref, p_ref_seq, v_key,
      greatest(now(), coalesce(v_last + private.push_min_gap(p_category), now())))
  on conflict (recipient, coalesce_key) where status = 'pending' do update
    set coalesced = o.coalesced + 1, event = excluded.event, ref = excluded.ref,
        ref_seq = greatest(o.ref_seq, excluded.ref_seq), updated_at = now()
  returning (xmax = 0) into v_inserted;
  perform private.push_metric(p_category, case when v_inserted then 'enqueued' else 'coalesced' end);
end;
$$;

revoke all on function private.push_enqueue(uuid, uuid, uuid, text, text, uuid, bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Gatilhos nos 6 eventos (D-26). Só inserem na fila; nenhum lê texto.
-- ---------------------------------------------------------------------------
create function private.push_on_match()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'active' then
    perform private.push_enqueue(new.user_a, new.user_b, new.id, 'match', 'novo_match', new.id);
    perform private.push_enqueue(new.user_b, new.user_a, new.id, 'match', 'novo_match', new.id);
  end if;
  return null;
end;
$$;

create function private.push_on_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
  v_other uuid;
begin
  select * into m from public.matches where id = new.match_id;
  if m.id is null or new.sender_id is null then return null; end if;
  v_other := case when new.sender_id = m.user_a then m.user_b when new.sender_id = m.user_b then m.user_a end;
  perform private.push_enqueue(v_other, new.sender_id, m.id, 'mensagem', 'nova_mensagem', m.id, new.id);
  return null;
end;
$$;

-- Curtida com comentário: só comentário visível (pendente de revisão não avisa; avisa quando o admin aprova)
create function private.push_on_like_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.comment is null or new.hidden_at is not null then return null; end if;
  if tg_op = 'UPDATE' then
    if old.hidden_at is null then return null; end if;
    -- já avisado por esta curtida (fila ainda guardada): não repete
    if exists (select 1 from private.push_outbox o
               where o.recipient = new.target_id and o.coalesce_key = 'curtida:' || new.id::text) then
      return null;
    end if;
  end if;
  perform private.push_enqueue(new.target_id, new.actor_id, null, 'curtida', 'curtida_comentario', new.id);
  return null;
end;
$$;

create function private.push_on_game()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
begin
  select * into m from public.matches where id = new.match_id;
  if m.id is null then return null; end if;
  if tg_op = 'INSERT' then
    perform private.push_enqueue(case when new.sender_id = m.user_a then m.user_b else m.user_a end,
      new.sender_id, m.id, 'jogo', 'jogo_pergunta', new.id);
  elsif new.revealed_at is not null and old.revealed_at is null then
    -- revelado: avisa os dois menos quem causou (a segunda resposta ou o admin que aprovou)
    perform private.push_enqueue(m.user_a, m.user_b, m.id, 'jogo', 'jogo_revelado', new.id);
    perform private.push_enqueue(m.user_b, m.user_a, m.id, 'jogo', 'jogo_revelado', new.id);
  end if;
  return null;
end;
$$;

-- Encontro: proposta nova (para o outro), aceita/recusada (para quem propôs), retirada (para o outro)
create function private.push_on_proposal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
  v_other uuid;
begin
  select * into m from public.matches where id = new.match_id;
  if m.id is null then return null; end if;
  v_other := case when new.proposer_id = m.user_a then m.user_b else m.user_a end;
  if tg_op = 'INSERT' then
    perform private.push_enqueue(v_other, new.proposer_id, m.id, 'reserva', 'encontro_proposto', new.id);
  elsif new.status is distinct from old.status then
    if new.status in ('accepted', 'declined') then
      perform private.push_enqueue(new.proposer_id, v_other, m.id, 'reserva', 'encontro_' || new.status, new.id);
    elsif new.status = 'withdrawn' then
      perform private.push_enqueue(v_other, new.proposer_id, m.id, 'reserva', 'encontro_withdrawn', new.id);
    end if;
  end if;
  return null;
end;
$$;

-- Reserva confirmada/recusada/cancelada: os dois do match, menos quem causou (o restaurante não é ninguém do par)
create function private.push_on_reservation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  m public.matches;
begin
  if new.status is not distinct from old.status or new.status not in ('confirmed', 'declined', 'cancelled')
     or new.match_id is null then
    return null;
  end if;
  select * into m from public.matches where id = new.match_id;
  if m.id is null then return null; end if;
  perform private.push_enqueue(m.user_a, m.user_b, m.id, 'reserva', 'reserva_' || new.status, new.id);
  perform private.push_enqueue(m.user_b, m.user_a, m.id, 'reserva', 'reserva_' || new.status, new.id);
  return null;
end;
$$;

-- Surpresa (D-20: nunca revelar ao convidado): o convidado só é avisado do CONVITE (tentativa 1, a responder);
-- quem criou é avisado de toda mudança que não foi dele. O texto é o mesmo de "encontro" (§1.2).
create function private.push_on_surprise_history()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.surprises;
  v_match uuid;
begin
  select * into s from public.surprises where id = new.surprise_id;
  if s.id is null then return null; end if;
  select rr.match_id into v_match from public.reservation_requests rr where rr.id = s.reservation_id;
  if v_match is null then return null; end if;
  if new.from_status is null and new.to_status = 'aguardando_convidado' then
    perform private.push_enqueue(s.invitee_id, s.creator_id, v_match, 'surpresa', 'surpresa_convite', s.id);
  elsif new.from_status is not null and new.actor_kind <> 'criador' then
    perform private.push_enqueue(s.creator_id, s.invitee_id, v_match, 'surpresa', 'surpresa_atualizacao', s.id);
  end if;
  return null;
end;
$$;

revoke all on function private.push_on_match(), private.push_on_message(), private.push_on_like_comment(),
  private.push_on_game(), private.push_on_proposal(), private.push_on_reservation(),
  private.push_on_surprise_history() from public, anon, authenticated;

create trigger matches_push after insert on public.matches
  for each row execute function private.push_on_match();
create trigger messages_push after insert on public.messages
  for each row execute function private.push_on_message();
create trigger like_comments_push after insert or update of hidden_at on public.like_comments
  for each row execute function private.push_on_like_comment();
create trigger icebreaker_games_push after insert or update of revealed_at on public.icebreaker_games
  for each row execute function private.push_on_game();
create trigger date_proposals_push after insert or update of status on public.date_proposals
  for each row execute function private.push_on_proposal();
create trigger reservation_requests_push after update of status on public.reservation_requests
  for each row execute function private.push_on_reservation();
create trigger surprise_status_history_push after insert on public.surprise_status_history
  for each row execute function private.push_on_surprise_history();

-- Conta excluída: apaga tokens (revoga os aparelhos) e a fila em que a pessoa aparece (US-80)
create function private.push_on_profile_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'deleted' and old.status <> 'deleted' then
    delete from public.push_tokens where profile_id = new.id;
    delete from private.push_outbox where recipient = new.id or counterpart = new.id;
    delete from public.notification_prefs where profile_id = new.id;
  end if;
  return null;
end;
$$;

revoke all on function private.push_on_profile_deleted() from public, anon, authenticated;

create trigger profiles_push_scrub_on_deleted
  after update of status on public.profiles
  for each row execute function private.push_on_profile_deleted();

-- ---------------------------------------------------------------------------
-- 6. RPCs do app (US-77/US-79): registrar/apagar token, ler/mudar preferências
-- ---------------------------------------------------------------------------
-- Registra o token deste aparelho para a conta logada (idempotente). Se o token era de outra conta (mesmo
-- aparelho, outra pessoa), ele só passa para esta se o registro anterior estiver parado há mais de 1 hora
-- (QA57 P3-1: quem descobrisse o token de alguém não o toma de quem usa o app agora); a troca fica no
-- audit_log, sem o token. O logout normal apaga o token antes (unregister_push_token), então a troca de conta
-- no mesmo aparelho não chega aqui. Máximo de 5 aparelhos: o mais antigo sai. Erros: invalid_token, token_in_use.
create function public.register_push_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile_editor();
  v_token text := btrim(coalesce(p_token, ''));
  v_devices int;
  v_prev_owner uuid;
  v_prev_seen timestamptz;
begin
  if char_length(v_token) not between 32 and 4096 or v_token !~ '^[A-Za-z0-9_:.-]+$' then
    perform private.biz_error('invalid_token');
  end if;
  -- serializa os registros da mesma conta (teto de aparelhos sob concorrência)
  perform pg_advisory_xact_lock(hashtextextended('push_tokens:' || v_uid::text, 0));
  select profile_id, last_seen_at into v_prev_owner, v_prev_seen from public.push_tokens
    where token = v_token and profile_id <> v_uid for update;
  if v_prev_owner is not null then
    if v_prev_seen > now() - interval '1 hour' then
      perform private.biz_error('token_in_use');
    end if;
    delete from public.push_tokens where token = v_token and profile_id = v_prev_owner;
    insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
      values (v_uid, 'push_token_transferred', 'push_tokens', null, jsonb_build_object('from_profile', v_prev_owner));
  end if;
  insert into public.push_tokens as t (profile_id, token) values (v_uid, v_token)
  on conflict (token) do update set last_seen_at = now();
  delete from public.push_tokens where id in (
    select id from public.push_tokens where profile_id = v_uid order by last_seen_at desc, created_at desc offset 5);
  select count(*)::int into v_devices from public.push_tokens where profile_id = v_uid;
  return jsonb_build_object('registered', true, 'devices', v_devices);
end;
$$;

revoke all on function public.register_push_token(text) from public, anon;
grant execute on function public.register_push_token(text) to authenticated;

-- Sair da conta: apaga o token deste aparelho (só se for da conta logada). Funciona em qualquer status da conta.
create function public.unregister_push_token(p_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  delete from public.push_tokens where token = btrim(coalesce(p_token, '')) and profile_id = v_uid;
  return found;
end;
$$;

revoke all on function public.unregister_push_token(text) from public, anon;
grant execute on function public.unregister_push_token(text) to authenticated;

create function private.notification_prefs_json(p_profile uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'categories', jsonb_build_object(
      'match', coalesce(np.match, true), 'mensagem', coalesce(np.mensagem, true),
      'curtida', coalesce(np.curtida, true), 'jogo', coalesce(np.jogo, true),
      'reserva', coalesce(np.reserva, true), 'surpresa', coalesce(np.surpresa, true)),
    'lock_screen_detail', coalesce(np.lock_screen_detail, 'nenhum'),
    'quiet_hours', coalesce(np.quiet_hours, false),
    'quiet_window', jsonb_build_object('start', '22:00', 'end', '08:00', 'tz', 'America/Recife'))
  from (select 1) d left join public.notification_prefs np on np.profile_id = p_profile;
$$;

revoke all on function private.notification_prefs_json(uuid) from public, anon, authenticated;

create function public.get_notification_prefs()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile_editor();
begin
  return private.notification_prefs_json(v_uid);
end;
$$;

revoke all on function public.get_notification_prefs() from public, anon;
grant execute on function public.get_notification_prefs() to authenticated;

-- Muda só o que vier (null = mantém). p_categories: objeto {categoria: boolean}. Erro: invalid_option.
-- Vale no próximo envio: o envio reconfere a categoria e o silêncio (US-79).
create function public.set_notification_prefs(
  p_categories jsonb default null, p_lock_screen_detail text default null, p_quiet_hours boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile_editor();
  k text;
begin
  if p_categories is not null then
    if jsonb_typeof(p_categories) <> 'object' then perform private.biz_error('invalid_option'); end if;
    for k in select jsonb_object_keys(p_categories) loop
      if k not in ('match', 'mensagem', 'curtida', 'jogo', 'reserva', 'surpresa')
         or jsonb_typeof(p_categories -> k) <> 'boolean' then
        perform private.biz_error('invalid_option');
      end if;
    end loop;
  end if;
  if p_lock_screen_detail is not null and p_lock_screen_detail not in ('nenhum', 'tipo') then
    perform private.biz_error('invalid_option');
  end if;
  insert into public.notification_prefs as np (profile_id) values (v_uid) on conflict (profile_id) do nothing;
  update public.notification_prefs np set
    match = coalesce((p_categories ->> 'match')::boolean, np.match),
    mensagem = coalesce((p_categories ->> 'mensagem')::boolean, np.mensagem),
    curtida = coalesce((p_categories ->> 'curtida')::boolean, np.curtida),
    jogo = coalesce((p_categories ->> 'jogo')::boolean, np.jogo),
    reserva = coalesce((p_categories ->> 'reserva')::boolean, np.reserva),
    surpresa = coalesce((p_categories ->> 'surpresa')::boolean, np.surpresa),
    lock_screen_detail = coalesce(p_lock_screen_detail, np.lock_screen_detail),
    quiet_hours = coalesce(p_quiet_hours, np.quiet_hours),
    updated_at = now()
  where np.profile_id = v_uid;
  return private.notification_prefs_json(v_uid);
end;
$$;

revoke all on function public.set_notification_prefs(jsonb, text, boolean) from public, anon;
grant execute on function public.set_notification_prefs(jsonb, text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Envio (só service_role, usado pela Edge Function push-dispatch)
-- ---------------------------------------------------------------------------
-- Pega até p_limit avisos vencidos, reconfere tudo e devolve "trabalhos" agrupados por pessoa × categoria:
-- { claim_id, jobs: [{ ids, category, lock_screen_detail, tokens: [{id, token}] }] }. Nada de nome, texto ou id
-- de outra pessoa. Avisos inelegíveis viram 'dropped' com o motivo; silêncio e teto por hora ADIAM.
create function public.push_claim(p_limit int default 100)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claim uuid := gen_random_uuid();
  v_limit int := least(greatest(coalesce(p_limit, 100), 1), 500);
  o private.push_outbox;
  v_reason text;
  v_quiet timestamptz;
  v_hour_count int;
  v_jobs jsonb;
begin
  for o in
    select * from private.push_outbox q
    where ((q.status = 'pending' and q.not_before <= now()) or (q.status = 'sending' and q.locked_until < now()))
    order by q.not_before, q.id
    limit v_limit
    for update skip locked
  loop
    v_reason := coalesce(private.push_ineligible(o.recipient, o.counterpart, o.match_id, o.category),
                         private.push_stale_reason(o));
    if v_reason is not null then
      update private.push_outbox set status = 'dropped', drop_reason = v_reason, claim_id = null,
        locked_until = null, updated_at = now() where id = o.id;
      perform private.push_metric(o.category, 'dropped_' || v_reason);
      continue;
    end if;
    -- D-32: horário de silêncio (se ligado) adia até as 8h de Recife
    v_quiet := case when exists (select 1 from public.notification_prefs np
                                 where np.profile_id = o.recipient and np.quiet_hours)
                    then private.push_quiet_until(now()) end;
    -- teto por pessoa: 10 avisos por hora (os demais esperam 15 min e são coalescidos)
    select count(*)::int into v_hour_count from private.push_outbox s
      where s.recipient = o.recipient and s.status = 'sent' and s.sent_at > now() - interval '1 hour';
    if v_quiet is not null or v_hour_count >= 10 then
      if o.status = 'sending' and exists (select 1 from private.push_outbox p where p.status = 'pending'
                                          and p.recipient = o.recipient and p.coalesce_key = o.coalesce_key) then
        update private.push_outbox set status = 'dropped', drop_reason = 'merged', claim_id = null,
          locked_until = null, updated_at = now() where id = o.id;
        perform private.push_metric(o.category, 'dropped_merged');
      else
        update private.push_outbox set status = 'pending', claim_id = null, locked_until = null,
          not_before = coalesce(v_quiet, now() + interval '15 minutes'), updated_at = now() where id = o.id;
        perform private.push_metric(o.category, case when v_quiet is not null then 'deferred_quiet' else 'deferred_rate' end);
      end if;
      continue;
    end if;
    update private.push_outbox set status = 'sending', claim_id = v_claim, locked_until = now() + interval '2 minutes',
      attempts = least(attempts + 1, 10), updated_at = now() where id = o.id;
  end loop;

  select coalesce(jsonb_agg(j order by j ->> 'category'), '[]'::jsonb) into v_jobs from (
    select jsonb_build_object(
      'ids', jsonb_agg(q.id order by q.id),
      'category', q.category,
      'lock_screen_detail', coalesce((select np.lock_screen_detail from public.notification_prefs np
                                      where np.profile_id = q.recipient), 'nenhum'),
      'tokens', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'token', t.token) order by t.last_seen_at desc)
                          from public.push_tokens t where t.profile_id = q.recipient), '[]'::jsonb)) as j
    from private.push_outbox q
    where q.claim_id = v_claim and q.status = 'sending'
    group by q.recipient, q.category
  ) x;
  return jsonb_build_object('claim_id', v_claim, 'jobs', v_jobs);
end;
$$;

revoke all on function public.push_claim(int) from public, anon, authenticated;
grant execute on function public.push_claim(int) to service_role;

-- Resultado do envio. p_results: [{ ids: [bigint], outcome: 'sent'|'retry'|'failed', retry_after_s?: int }].
-- p_invalid_tokens: ids de push_tokens que o FCM recusou (UNREGISTERED etc.) → apagados.
-- Nova tentativa: espera 30 s × 2^(tentativas−1) (máx. 1 h) ou o Retry-After; depois de 5 tentativas → 'failed'.
-- Só mexe em linhas desta reivindicação (claim) ainda em 'sending'. Devolve as contagens.
create function public.push_report(p_claim uuid, p_results jsonb, p_invalid_tokens uuid[] default '{}')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  v_outcome text;
  v_ids bigint[];
  v_retry_after int;
  o private.push_outbox;
  v_sent int := 0;
  v_retry int := 0;
  v_failed int := 0;
  v_invalid int := 0;
begin
  if p_claim is null or jsonb_typeof(coalesce(p_results, '[]'::jsonb)) <> 'array' then
    perform private.biz_error('invalid_option');
  end if;
  delete from public.push_tokens where id = any(coalesce(p_invalid_tokens, '{}'));
  get diagnostics v_invalid = row_count;
  perform private.push_metric('-', 'invalid_token', v_invalid);

  for r in select * from jsonb_array_elements(coalesce(p_results, '[]'::jsonb)) loop
    v_outcome := r ->> 'outcome';
    if v_outcome not in ('sent', 'retry', 'failed') or jsonb_typeof(r -> 'ids') <> 'array' then
      perform private.biz_error('invalid_option');
    end if;
    v_ids := array(select (e #>> '{}')::bigint from jsonb_array_elements(r -> 'ids') e);
    v_retry_after := least(greatest(coalesce((r ->> 'retry_after_s')::int, 0), 0), 3600);
    for o in select * from private.push_outbox q where q.id = any(v_ids) and q.claim_id = p_claim
               and q.status = 'sending' for update loop
      if v_outcome = 'sent' then
        update private.push_outbox set status = 'sent', sent_at = now(), claim_id = null, locked_until = null,
          updated_at = now() where id = o.id;
        v_sent := v_sent + 1;
        perform private.push_metric(o.category, 'sent');
      elsif v_outcome = 'failed' or o.attempts >= 5 then
        update private.push_outbox set status = 'failed', drop_reason = case when v_outcome = 'failed'
          then 'rejected' else 'max_attempts' end, claim_id = null, locked_until = null, updated_at = now()
          where id = o.id;
        v_failed := v_failed + 1;
        perform private.push_metric(o.category, 'failed');
      elsif exists (select 1 from private.push_outbox p where p.status = 'pending'
                    and p.recipient = o.recipient and p.coalesce_key = o.coalesce_key) then
        -- já há um aviso pendente igual: este se junta a ele
        update private.push_outbox set status = 'dropped', drop_reason = 'merged', claim_id = null,
          locked_until = null, updated_at = now() where id = o.id;
        perform private.push_metric(o.category, 'dropped_merged');
      else
        update private.push_outbox set status = 'pending', claim_id = null, locked_until = null, updated_at = now(),
          not_before = now() + greatest(make_interval(secs => v_retry_after),
                                        least(interval '30 seconds' * power(2, greatest(o.attempts - 1, 0)), interval '1 hour'))
          where id = o.id;
        v_retry := v_retry + 1;
        perform private.push_metric(o.category, 'retry');
      end if;
    end loop;
  end loop;
  return jsonb_build_object('sent', v_sent, 'retry', v_retry, 'failed', v_failed, 'invalid_tokens', v_invalid);
end;
$$;

revoke all on function public.push_report(uuid, jsonb, uuid[]) from public, anon, authenticated;
grant execute on function public.push_report(uuid, jsonb, uuid[]) to service_role;

-- Métricas para a administração (sem pessoa e sem conteúdo): últimos p_days dias
create function public.admin_push_metrics(p_days int default 7)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('day', m.day, 'category', m.category, 'outcome', m.outcome, 'n', m.n)
                     order by m.day desc, m.category, m.outcome)
    from private.push_metrics m
    where m.day > private.recife_day(now()) - least(greatest(coalesce(p_days, 7), 1), 90)), '[]'::jsonb);
end;
$$;

revoke all on function public.admin_push_metrics(int) from public, anon;
grant execute on function public.admin_push_metrics(int) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Limpeza e agendamento
-- ---------------------------------------------------------------------------
-- Fila enviada/descartada/falha: 7 dias. Pendente velha (> 24 h): descartada como 'stale' no envio e apagada
-- aqui depois de 7 dias. Token sem renovação há 60 dias: apagado. Métricas: 400 dias.
create function private.push_housekeeping()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_outbox int;
  v_tokens int;
  v_metrics int;
  v_result jsonb;
begin
  update private.push_outbox set status = 'dropped', drop_reason = 'stale', claim_id = null, locked_until = null,
    updated_at = now() where status in ('pending', 'sending') and created_at < now() - interval '24 hours';
  delete from private.push_outbox where status in ('sent', 'dropped', 'failed') and updated_at < now() - interval '7 days';
  get diagnostics v_outbox = row_count;
  delete from public.push_tokens where last_seen_at < now() - interval '60 days';
  get diagnostics v_tokens = row_count;
  delete from private.push_metrics where day < private.recife_day(now()) - 400;
  get diagnostics v_metrics = row_count;
  v_result := jsonb_build_object('push_outbox', v_outbox, 'push_tokens', v_tokens, 'push_metrics', v_metrics);
  insert into public.audit_log (actor_id, action, entity, entity_id, metadata)
  values ((select auth.uid()), 'push_housekeeping', 'push', null,
    jsonb_build_object('counts', v_result, 'periods', jsonb_build_object('outbox_days', 7, 'tokens_days', 60,
      'metrics_days', 400)));
  return v_result;
end;
$$;

revoke all on function private.push_housekeeping() from public, anon, authenticated;

-- Chama a Edge Function só quando há aviso vencido e os dois segredos existem no Vault
-- (`push_dispatch_url` e `push_dispatch_secret`, criados pelo dono — runbook). Sem pg_net/Vault: não faz nada.
create function private.push_kick()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from private.push_outbox q
                 where (q.status = 'pending' and q.not_before <= now())
                    or (q.status = 'sending' and q.locked_until < now())) then
    return false;
  end if;
  begin
    execute 'select (select decrypted_secret from vault.decrypted_secrets where name = ''push_dispatch_url''),
                    (select decrypted_secret from vault.decrypted_secrets where name = ''push_dispatch_secret'')'
      into v_url, v_secret;
    if v_url is null or v_secret is null then return false; end if;
    execute 'select net.http_post(url := $1, body := ''{}''::jsonb,
               headers := jsonb_build_object(''Content-Type'', ''application/json'', ''x-push-dispatch-secret'', $2),
               timeout_milliseconds := 5000)'
      using v_url, v_secret;
    return true;
  exception when others then
    raise notice 'push_kick indisponível: %', sqlstate;
    return false;
  end;
end;
$$;

revoke all on function private.push_kick() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    begin
      create extension if not exists pg_cron;
      perform cron.schedule('meet-and-eat-push-kick', '* * * * *', 'select private.push_kick()');
      perform cron.schedule('meet-and-eat-push-housekeeping', '37 6 * * *', 'select private.push_housekeeping()');
    exception when others then
      raise notice 'pg_cron indisponível (%): push não agendado', sqlerrm;
    end;
  end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    begin
      create extension if not exists pg_net;
    exception when others then
      raise notice 'pg_net indisponível (%): push_kick não chama a função', sqlerrm;
    end;
  end if;
end;
$$;
