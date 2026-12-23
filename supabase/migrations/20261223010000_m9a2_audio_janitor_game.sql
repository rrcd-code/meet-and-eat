-- Marco 9 · M9-A2 (backend): resposta em áudio no perfil, fila de arquivos + storage-janitor, cópia de áudio
-- denunciado com prazos 85/88/90, e jogo de perguntas com revelação.
-- Requisitos: docs/PRODUCT/D21-PERFIS-E-QUEBRA-GELO.md (US-53, US-54, US-66..US-71, §5, §5.1, §10; C-4, C-5, C-9).
-- CONFIRMADO: C-4 (jogo com revelação), C-5 (áudio), C-9 (cópia até resolver, máx. 90 dias). Resto PROPOSTA do doc.
-- SQL não copia, não apaga nem assina arquivos do Storage: o banco decide e enfileira; as Edge Functions
-- (finalize-profile-audio, storage-janitor, audio-url, delete-account) executam pela API do Storage.

-- ---------------------------------------------------------------------------
-- 1. Regras (PROPOSTA, OQ-D21-10): jogo 1 aberto / 3 por dia / 7 dias; link de áudio 10 min
-- ---------------------------------------------------------------------------
update public.app_config
  set value = value || '{"game_open_per_match":1,"game_per_day_per_match":3,"game_expiry_days":7,"audio_url_seconds":600}'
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
      when 'game_per_day_per_match' then 3 when 'game_expiry_days' then 7 when 'audio_url_seconds' then 600 end);
$$;

-- ---------------------------------------------------------------------------
-- 2. Buckets privados. Nenhuma política para usuários: staging só por link de upload assinado emitido pela
--    finalize-profile-audio; final/ só escrito pela função (service role); leitura só por link assinado
--    emitido depois da autorização por RPC (authorize_profile_audio / admin_authorize_report_audio).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-audio', 'profile-audio', false, 614400, array['audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac']),
       ('report-evidence', 'report-evidence', false, 614400, array['audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/aac'])
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Fila de operações de arquivo (§5.1) — sem acesso de cliente
-- ---------------------------------------------------------------------------
create table private.storage_jobs (
  id bigint generated always as identity primary key,
  op text not null check (op in ('copy_to_evidence', 'delete')),
  bucket text not null check (bucket in ('profile-audio', 'report-evidence')),
  path text not null check (char_length(path) between 3 and 300),
  dest_bucket text check (dest_bucket is null or dest_bucket = 'report-evidence'),
  dest_path text check (dest_path is null or char_length(dest_path) between 3 and 300),
  ref_kind text not null check (ref_kind in ('evidence', 'answer', 'staging', 'account')),
  ref_id text,
  deadline timestamptz,
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error text,
  status text not null default 'pendente' check (status in ('pendente', 'feito', 'falhou')),
  done_at timestamptz,
  alerted_at timestamptz,
  deadline_alerted_at timestamptz,
  created_at timestamptz not null default now(),
  constraint copy_has_dest check ((op = 'copy_to_evidence') = (dest_path is not null and dest_bucket is not null))
);

create index storage_jobs_due_idx on private.storage_jobs (next_attempt_at) where status = 'pendente';
create index storage_jobs_path_idx on private.storage_jobs (bucket, path) where status = 'pendente';
revoke all on private.storage_jobs from public, anon, authenticated;

-- Uploads de áudio iniciados (staging/<perfil>/<id>.m4a): quem, qual pergunta, quando (expira em 1 h)
create table private.audio_uploads (
  staging_path text primary key check (staging_path ~ '^staging/[0-9a-f-]{36}/[0-9a-f-]{36}\.m4a$'),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  prompt_key text not null references public.catalog_profile_prompts (key),
  created_at timestamptz not null default now(),
  finalized_at timestamptz
);

create index audio_uploads_profile_idx on private.audio_uploads (profile_id, created_at desc);
revoke all on private.audio_uploads from public, anon, authenticated;

-- Espera entre tentativas: 1, 5, 30 min, depois a cada 2 h (teto de 2 h, §5.1)
create function private.janitor_delay(p_attempts int)
returns interval
language sql
immutable
set search_path = ''
as $$
  select case when p_attempts <= 1 then interval '1 minute' when p_attempts = 2 then interval '5 minutes'
    when p_attempts = 3 then interval '30 minutes' else interval '2 hours' end;
$$;

revoke all on function private.janitor_delay(int) from public, anon, authenticated;

create function private.enqueue_storage_delete(p_bucket text, p_path text, p_ref_kind text, p_ref_id text,
  p_at timestamptz default now(), p_deadline timestamptz default null)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.storage_jobs (op, bucket, path, ref_kind, ref_id, next_attempt_at, deadline)
  select 'delete', p_bucket, p_path, p_ref_kind, p_ref_id, p_at, p_deadline
  where not exists (select 1 from private.storage_jobs
                    where op = 'delete' and bucket = p_bucket and path = p_path and status = 'pendente');
$$;

revoke all on function private.enqueue_storage_delete(text, text, text, text, timestamptz, timestamptz) from public, anon, authenticated;

-- Chama a storage-janitor logo (pg_net + segredos no Vault). Sem pg_net/Vault/segredo: não faz nada (o
-- pg_cron chama a cada 5 min). Nunca derruba a transação de quem chamou.
create function private.kick_janitor()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (select 1 from pg_catalog.pg_extension where extname = 'pg_net')
     or to_regclass('vault.decrypted_secrets') is null then
    return false;
  end if;
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_url using 'storage_janitor_url';
  execute 'select decrypted_secret from vault.decrypted_secrets where name = $1' into v_secret using 'storage_janitor_secret';
  if v_url is null or v_secret is null then return false; end if;
  execute 'select net.http_post(url := $1, body := $2, headers := $3)'
    using v_url, '{}'::jsonb, jsonb_build_object('Content-Type', 'application/json', 'x-janitor-secret', v_secret);
  return true;
exception when others then
  return false;
end;
$$;

revoke all on function private.kick_janitor() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Evidência de áudio e do jogo (US-69, US-71): report_evidence ganha status e prazos
-- ---------------------------------------------------------------------------
alter table public.report_evidence drop constraint report_evidence_kind;
alter table public.report_evidence add constraint report_evidence_kind check (kind in ('mensagens', 'perfil', 'audio', 'jogo'));
alter table public.report_evidence
  add column evidence_status text check (evidence_status in ('pendente', 'copiada', 'indisponivel', 'expirada')),
  add column source_path text,
  add column audio_path text,
  add column copied_at timestamptz,
  add column purge_after timestamptz,
  add column expired_at timestamptz;
alter table public.report_evidence add constraint report_evidence_audio_shape check (
  (kind = 'audio') = (evidence_status is not null and audio_path is not null));

comment on column public.report_evidence.purge_after is
  'Cópia + 85 dias: acesso negado e exclusão começa; alerta crítico no dia 88; prazo duro no dia 90 (C-9).';

-- ---------------------------------------------------------------------------
-- 5. Áudio do perfil (US-53, US-54)
-- ---------------------------------------------------------------------------
-- Troca/exclusão da resposta em áudio (inclui exclusão de conta e cascata) → apagar o arquivo anterior
create function private.on_answer_audio_removed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.audio_path is not null and (tg_op = 'DELETE' or new.audio_path is distinct from old.audio_path) then
    perform private.enqueue_storage_delete('profile-audio', old.audio_path, 'answer', old.id::text);
  end if;
  return null;
end;
$$;

revoke all on function private.on_answer_audio_removed() from public, anon, authenticated;

create trigger profile_prompt_answers_audio_removed
  after delete or update of audio_path on public.profile_prompt_answers
  for each row execute function private.on_answer_audio_removed();

-- Regras comuns para gravar o áudio (início e finalização): pergunta ativa, sem duplicar pergunta em texto,
-- 3 respostas no total (o áudio substitui o anterior, então quem já tem áudio não esbarra no limite)
create function private.audio_answer_check(p_profile uuid, p_prompt_key text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.catalog_profile_prompts where key = p_prompt_key and active) then
    perform private.biz_error('question_unavailable');
  end if;
  if exists (select 1 from public.profile_prompt_answers
             where profile_id = p_profile and prompt_key = p_prompt_key and kind = 'texto') then
    perform private.biz_error('prompt_duplicate');
  end if;
  if not exists (select 1 from public.profile_prompt_answers where profile_id = p_profile and kind = 'audio')
     and (select count(*) from public.profile_prompt_answers where profile_id = p_profile) >= 3 then
    perform private.biz_error('prompt_limit');
  end if;
end;
$$;

revoke all on function private.audio_answer_check(uuid, text) from public, anon, authenticated;

-- Início (como o usuário, chamado pela finalize-profile-audio): reserva o caminho de staging e agenda a
-- limpeza em 1 h. Até 10 inícios por hora (PROPOSTA). A função emite o link de upload assinado (1 uso).
create function public.audio_begin_upload(p_prompt_key text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_profile_editor();
  v_path text;
begin
  perform 1 from public.profiles where id = v_uid for update;
  perform private.audio_answer_check(v_uid, p_prompt_key);
  if (select count(*) from private.audio_uploads where profile_id = v_uid and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'rate limit' using errcode = '53400';
  end if;
  v_path := 'staging/' || v_uid::text || '/' || gen_random_uuid()::text || '.m4a';
  insert into private.audio_uploads (staging_path, profile_id, prompt_key) values (v_path, v_uid, p_prompt_key);
  -- limpeza em 1 h 10 min: folga para quem finaliza perto de 1 h (QA #41 P3); finalizar só vale até 1 h
  perform private.enqueue_storage_delete('profile-audio', v_path, 'staging', v_uid::text, now() + interval '70 minutes');
  return v_path;
end;
$$;

revoke all on function public.audio_begin_upload(text) from public, anon;
grant execute on function public.audio_begin_upload(text) to authenticated;

-- Finalização (só service role, depois de a função validar o MP4 e copiar para final/). Grava ou substitui a
-- resposta em áudio. Erros: audio_upload_expired, audio_invalid, + os de audio_answer_check.
create function public.audio_finalize(p_profile uuid, p_staging_path text, p_final_path text, p_duration_ms int)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  u private.audio_uploads;
  v_old public.profile_prompt_answers;
  v_id uuid;
  v_pos smallint;
begin
  if not exists (select 1 from public.profiles where id = p_profile and platform_role = 'user'
                 and status in ('pending_onboarding', 'active')) then
    raise exception 'profile not allowed' using errcode = '42501';
  end if;
  perform 1 from public.profiles where id = p_profile for update;
  select * into u from private.audio_uploads where staging_path = p_staging_path and profile_id = p_profile for update;
  if u.staging_path is null or u.finalized_at is not null or u.created_at <= now() - interval '1 hour' then
    perform private.biz_error('audio_upload_expired');
  end if;
  if p_final_path is null or p_final_path !~ ('^final/' || p_profile::text || '/[A-Za-z0-9_-]+\.m4a$')
     or p_duration_ms is null or p_duration_ms not between 2000 and 30500 then
    perform private.biz_error('audio_invalid');
  end if;
  perform private.audio_answer_check(p_profile, u.prompt_key);

  select * into v_old from public.profile_prompt_answers where profile_id = p_profile and kind = 'audio';
  if v_old.id is not null then
    -- substitui: o gatilho enfileira a exclusão do arquivo anterior. Regravar NUNCA tira a ocultação (oculto vira
    -- pendente de revisão); pessoa em revisão (M9A1-03): o áudio novo nasce oculto
    update public.profile_prompt_answers
      set prompt_key = u.prompt_key, audio_path = p_final_path, audio_duration_ms = p_duration_ms,
          hidden_at = coalesce(hidden_at, case when private.needs_review(p_profile) then now() end),
          hidden_by = null,
          hidden_note = case when hidden_at is not null or private.needs_review(p_profile) then 'pendente de revisão' end
      where id = v_old.id returning id into v_id;
  else
    select min(g)::smallint into v_pos from generate_series(1, 3) g
      where not exists (select 1 from public.profile_prompt_answers where profile_id = p_profile and position = g);
    -- pessoa em revisão (M9A1-03): o áudio novo nasce oculto, pendente de aprovação
    insert into public.profile_prompt_answers (profile_id, prompt_key, position, kind, audio_path, audio_duration_ms,
      hidden_at, hidden_note)
      values (p_profile, u.prompt_key, v_pos, 'audio', p_final_path, p_duration_ms,
        case when private.needs_review(p_profile) then now() end,
        case when private.needs_review(p_profile) then 'pendente de revisão' end)
      returning id into v_id;
  end if;
  update private.audio_uploads set finalized_at = now() where staging_path = p_staging_path;
  return v_id;
end;
$$;

revoke all on function public.audio_finalize(uuid, text, text, int) from public, anon, authenticated;
grant execute on function public.audio_finalize(uuid, text, text, int) to service_role;

-- Quem pode ouvir (US-54): o dono; e quem pode ver o perfil (Descobrir, match ativo — can_view_profile, que
-- já inclui bloqueio, conta ativa, amizade e raio) se o áudio não estiver oculto pela moderação.
-- Devolve o caminho para a audio-url assinar por N segundos. Erro: audio_unavailable.
create function public.authorize_profile_audio(p_answer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  a public.profile_prompt_answers;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into a from public.profile_prompt_answers where id = p_answer_id and kind = 'audio';
  if a.id is null or not (select private.is_regular_user())
     or not (a.profile_id = v_uid or (a.hidden_at is null and (select private.can_view_profile(a.profile_id)))) then
    perform private.biz_error('audio_unavailable');
  end if;
  return jsonb_build_object('bucket', 'profile-audio', 'path', a.audio_path,
    'expires_in', private.profile_rule('audio_url_seconds'), 'duration_ms', a.audio_duration_ms);
end;
$$;

revoke all on function public.authorize_profile_audio(uuid) from public, anon;
grant execute on function public.authorize_profile_audio(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Janitor (só service role): reserva, conclusão e batimento
-- ---------------------------------------------------------------------------
-- Reserva jobs vencidos (cópias antes das exclusões), já agenda a próxima tentativa (lease) e informa, para
-- cada exclusão, as cópias de denúncia pendentes do mesmo arquivo (o janitor tenta 1 vez antes de apagar).
create function public.storage_janitor_claim(p_limit int default 50)
returns table (job_id bigint, op text, bucket text, path text, dest_bucket text, dest_path text, attempts int,
  pending_copies jsonb)
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  with due as (
    select j.id from private.storage_jobs j
    where j.status = 'pendente' and j.next_attempt_at <= now()
      and (j.op <> 'copy_to_evidence' or j.deadline is null or j.deadline > now())
    order by (j.op = 'delete'), j.next_attempt_at, j.id
    limit least(greatest(coalesce(p_limit, 50), 1), 200)
    for update skip locked
  ), upd as (
    update private.storage_jobs j
      set attempts = j.attempts + 1,
          next_attempt_at = case when j.op = 'copy_to_evidence' and j.deadline is not null
            then least(now() + private.janitor_delay(j.attempts + 1), j.deadline)
            else now() + private.janitor_delay(j.attempts + 1) end
      from due where j.id = due.id
      returning j.*
  )
  select u.id, u.op, u.bucket, u.path, u.dest_bucket, u.dest_path, u.attempts,
    case when u.op = 'delete' then coalesce((
      select jsonb_agg(jsonb_build_object('job_id', c.id, 'dest_bucket', c.dest_bucket, 'dest_path', c.dest_path) order by c.id)
      from private.storage_jobs c
      where c.op = 'copy_to_evidence' and c.status = 'pendente' and c.bucket = u.bucket and c.path = u.path), '[]'::jsonb)
    else '[]'::jsonb end
  from upd u
  order by (u.op = 'delete'), u.id;
end;
$$;

revoke all on function public.storage_janitor_claim(int) from public, anon, authenticated;
grant execute on function public.storage_janitor_claim(int) to service_role;

-- Marca uma evidência de áudio como indisponível (só metadados) e audita
create function private.evidence_unavailable(p_evidence_id bigint, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.report_evidence set evidence_status = 'indisponivel'
    where id = p_evidence_id and evidence_status = 'pendente';
  if found then
    perform private.admin_audit('report_evidence_unavailable', 'report_evidence', p_evidence_id::text,
      jsonb_build_object('reason', p_reason));
  end if;
end;
$$;

revoke all on function private.evidence_unavailable(bigint, text) from public, anon, authenticated;

-- Resultado de um job (o janitor já conferiu: cópia → download do destino OK; exclusão → 404 + listagem vazia).
-- p_final: falha definitiva (cópia tentada uma vez antes de apagar o original). Idempotente.
create function public.storage_janitor_complete(p_job_id bigint, p_ok boolean, p_error text default null,
  p_final boolean default false)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  j private.storage_jobs;
  c private.storage_jobs;
begin
  select * into j from private.storage_jobs where id = p_job_id for update;
  if j.id is null then perform private.biz_error('job_unavailable'); end if;
  if j.status <> 'pendente' then return j.status; end if;

  if coalesce(p_ok, false) then
    update private.storage_jobs set status = 'feito', done_at = now(), last_error = null where id = j.id;
    if j.op = 'copy_to_evidence' then
      update public.report_evidence
        set evidence_status = 'copiada', copied_at = now(), purge_after = now() + interval '85 days'
        where id = j.ref_id::bigint and evidence_status = 'pendente';
      perform private.admin_audit('report_evidence_copied', 'report_evidence', j.ref_id, '{}'::jsonb);
    else
      if j.ref_kind = 'evidence' then
        update public.report_evidence set evidence_status = 'expirada', expired_at = now()
          where id = j.ref_id::bigint and evidence_status in ('copiada', 'pendente');
        perform private.admin_audit('report_evidence_purged', 'report_evidence', j.ref_id, '{}'::jsonb);
      end if;
      -- original apagado: cópia ainda pendente não terá outra chance (US-71)
      for c in select * from private.storage_jobs
               where op = 'copy_to_evidence' and status = 'pendente' and bucket = j.bucket and path = j.path for update loop
        update private.storage_jobs set status = 'falhou', done_at = now(), last_error = 'source_deleted' where id = c.id;
        perform private.evidence_unavailable(c.ref_id::bigint, 'source_deleted');
      end loop;
    end if;
    return 'feito';
  end if;

  update private.storage_jobs set last_error = left(coalesce(p_error, 'erro'), 500) where id = j.id;
  if j.op = 'copy_to_evidence' and (coalesce(p_final, false) or (j.deadline is not null and j.deadline <= now())) then
    update private.storage_jobs set status = 'falhou', done_at = now() where id = j.id;
    perform private.evidence_unavailable(j.ref_id::bigint, case when p_final then 'one_attempt_before_delete' else 'deadline' end);
    return 'falhou';
  end if;
  return 'pendente';
end;
$$;

revoke all on function public.storage_janitor_complete(bigint, boolean, text, boolean) from public, anon, authenticated;
grant execute on function public.storage_janitor_complete(bigint, boolean, text, boolean) to service_role;

create function public.storage_janitor_heartbeat()
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.settings (key, value) values ('storage_janitor_last_run', now()::text)
  on conflict (key) do update set value = excluded.value;
$$;

revoke all on function public.storage_janitor_heartbeat() from public, anon, authenticated;
grant execute on function public.storage_janitor_heartbeat() to service_role;

-- Cópias pendentes de arquivos de um perfil (delete-account tenta cada uma 1 vez antes de apagar a pasta)
create function public.storage_pending_copies_for_profile(p_profile uuid)
returns table (job_id bigint, bucket text, path text, dest_bucket text, dest_path text)
language sql
stable
security definer
set search_path = ''
as $$
  select j.id, j.bucket, j.path, j.dest_bucket, j.dest_path from private.storage_jobs j
  where j.op = 'copy_to_evidence' and j.status = 'pendente' and j.bucket = 'profile-audio'
    and j.path like 'final/' || p_profile::text || '/%'
  order by j.id;
$$;

revoke all on function public.storage_pending_copies_for_profile(uuid) from public, anon, authenticated;
grant execute on function public.storage_pending_copies_for_profile(uuid) to service_role;

-- Manutenção (pg_cron a cada 15 min e dentro do purge_expired): prazos 24 h/85/88/90 e staging > 1 h
create function private.storage_maintenance()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  j private.storage_jobs;
  e record;
  v_failed int := 0;
  v_enqueued int := 0;
  v_alerts int := 0;
begin
  -- cópia sem sucesso em 24 h → indisponível (só metadados)
  for j in select * from private.storage_jobs
           where op = 'copy_to_evidence' and status = 'pendente' and deadline <= now() for update skip locked loop
    update private.storage_jobs set status = 'falhou', done_at = now(), last_error = coalesce(last_error, 'deadline')
      where id = j.id;
    perform private.evidence_unavailable(j.ref_id::bigint, 'deadline');
    v_failed := v_failed + 1;
  end loop;

  -- cópia a apagar: denúncia resolvida/arquivada ou 85 dias da cópia (prazo duro: 90)
  for e in
    select ev.id, ev.audio_path, ev.copied_at from public.report_evidence ev
    join public.reports r on r.id = ev.report_id
    where ev.kind = 'audio' and ev.evidence_status = 'copiada'
      and (r.status in ('resolvida', 'arquivada') or ev.purge_after <= now())
      and not exists (select 1 from private.storage_jobs s
                      where s.op = 'delete' and s.bucket = 'report-evidence' and s.path = ev.audio_path and s.status = 'pendente')
  loop
    perform private.enqueue_storage_delete('report-evidence', e.audio_path, 'evidence', e.id::text, now(),
      e.copied_at + interval '90 days');
    v_enqueued := v_enqueued + 1;
  end loop;

  -- dia 88 com o arquivo ainda presente: alerta crítico (uma vez) com o procedimento manual
  for j in
    select s.* from private.storage_jobs s
    join public.report_evidence ev on ev.id = s.ref_id::bigint
    where s.op = 'delete' and s.ref_kind = 'evidence' and s.status = 'pendente' and s.alerted_at is null
      and ev.copied_at + interval '88 days' <= now()
    for update of s skip locked
  loop
    update private.storage_jobs set alerted_at = now() where id = j.id;
    perform private.admin_audit('storage_alert_critical', 'storage_jobs', j.id::text, jsonb_build_object(
      'bucket', j.bucket, 'path', j.path, 'deadline', j.deadline, 'last_error', j.last_error,
      'procedure', 'Apagar o arquivo pelo Supabase Studio ou CLI (storage rm) antes do prazo; o próximo ciclo do storage-janitor confere o 404 e marca a evidência expirada.'));
    v_alerts := v_alerts + 1;
  end loop;

  -- prazo duro (dia 90) vencido com o arquivo ainda presente: segundo alerta crítico (uma vez) — QA #41 P3
  for j in
    select s.* from private.storage_jobs s
    where s.op = 'delete' and s.ref_kind = 'evidence' and s.status = 'pendente' and s.deadline_alerted_at is null
      and s.deadline <= now()
    for update skip locked
  loop
    update private.storage_jobs set deadline_alerted_at = now() where id = j.id;
    perform private.admin_audit('storage_alert_deadline_missed', 'storage_jobs', j.id::text, jsonb_build_object(
      'bucket', j.bucket, 'path', j.path, 'deadline', j.deadline, 'last_error', j.last_error,
      'procedure', 'Prazo de 90 dias vencido: apagar o arquivo pelo Supabase Studio ou CLI (storage rm) imediatamente e registrar o incidente.'));
    v_alerts := v_alerts + 1;
  end loop;

  -- staging > 1 h sem finalização e sem job pendente (o início já agenda; aqui é rede de segurança)
  insert into private.storage_jobs (op, bucket, path, ref_kind, ref_id)
  select 'delete', 'profile-audio', u.staging_path, 'staging', u.profile_id::text
  from private.audio_uploads u
  where u.created_at <= now() - interval '70 minutes'
    and not exists (select 1 from private.storage_jobs s where s.op = 'delete' and s.path = u.staging_path);

  return jsonb_build_object('copies_failed', v_failed, 'evidence_deletes_enqueued', v_enqueued, 'critical_alerts', v_alerts);
end;
$$;

revoke all on function private.storage_maintenance() from public, anon, authenticated;

-- Painel admin (§5.1 Monitoramento): jobs atrasados (> 2 h), alertas críticos e última execução do janitor
create function public.admin_storage_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_last timestamptz := (select value::timestamptz from private.settings where key = 'storage_janitor_last_run');
begin
  perform private.require_admin();
  return jsonb_build_object(
    'janitor_last_run', v_last,
    'janitor_stale', v_last is null or v_last < now() - interval '30 minutes',
    'delayed_jobs', (select count(*)::int from private.storage_jobs
      where status = 'pendente' and next_attempt_at <= now() - interval '2 hours'),
    'pending_jobs', (select count(*)::int from private.storage_jobs where status = 'pendente'),
    'critical_alerts', coalesce((select jsonb_agg(jsonb_build_object('job_id', s.id, 'bucket', s.bucket, 'path', s.path,
        'deadline', s.deadline, 'alerted_at', s.alerted_at, 'last_error', s.last_error) order by s.alerted_at)
      from private.storage_jobs s where s.status = 'pendente' and s.alerted_at is not null), '[]'::jsonb));
end;
$$;

revoke all on function public.admin_storage_status() from public, anon;
grant execute on function public.admin_storage_status() to authenticated;

-- Admin ouve a CÓPIA do áudio denunciado (US-70): só cópia copiada e antes do dia 85; auditado.
-- Erros: evidence_pending, evidence_unavailable, evidence_expired, report_unavailable.
create function public.admin_authorize_report_audio(p_report_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  ev public.report_evidence;
begin
  perform private.require_admin();
  select * into ev from public.report_evidence where report_id = p_report_id and kind = 'audio' order by id desc limit 1;
  if ev.id is null then perform private.biz_error('report_unavailable'); end if;
  if ev.evidence_status = 'pendente' then perform private.biz_error('evidence_pending'); end if;
  if ev.evidence_status = 'indisponivel' then perform private.biz_error('evidence_unavailable'); end if;
  if ev.evidence_status = 'expirada' or ev.purge_after <= now() then perform private.biz_error('evidence_expired'); end if;
  perform private.admin_audit('report_audio_played', 'reports', p_report_id::text, jsonb_build_object('evidence_id', ev.id));
  return jsonb_build_object('bucket', 'report-evidence', 'path', ev.audio_path, 'expires_in', 120);
end;
$$;

revoke all on function public.admin_authorize_report_audio(uuid) from public, anon;
grant execute on function public.admin_authorize_report_audio(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Jogo de perguntas com revelação (US-66..US-69, C-4). Sem leitura direta: só a RPC, que esconde a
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
  if g.answer_a is not null and g.answer_b is not null then
    update public.icebreaker_games set revealed_at = now() where id = g.id;
    return 'revelada';
  end if;
  return 'aberta';
end;
$$;

revoke all on function public.answer_icebreaker(uuid, text) from public, anon;
grant execute on function public.answer_icebreaker(uuid, text) to authenticated;

-- Leitura (US-67, US-68): resposta do outro só depois da revelação; status aguardando/revelada/expirada;
-- pending_for_me alimenta o indicador "1 pergunta para você" (não mexe nas não lidas).
create function public.get_icebreaker_games(p_match uuid)
returns table (game_id uuid, question_key text, question text, sent_by_me boolean, status text, my_answer text,
  other_answer text, other_in_review boolean, pending_for_me boolean, created_at timestamptz, expires_at timestamptz,
  revealed_at timestamptz)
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
      case when g.revealed_at is not null
          and not (case when v_uid = m.user_a then g.answer_b_pending or g.answer_b_hidden_at is not null
                   else g.answer_a_pending or g.answer_a_hidden_at is not null end)
        then (case when v_uid = m.user_a then g.answer_b else g.answer_a end) end,
      g.revealed_at is not null and (case when v_uid = m.user_a then g.answer_b_pending or g.answer_b_hidden_at is not null
                                     else g.answer_a_pending or g.answer_a_hidden_at is not null end),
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
-- 8. Denúncia: + cópia do áudio (contexto card; job copy_to_evidence, prazo 24 h) e do jogo (quando há
--    match: revelados + as respostas de quem denunciou; a resposta não revelada do outro NÃO é copiada).
--    Reescrita de 20261223000000_m9a1_profiles_likes.sql. A denúncia nunca depende da cópia.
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
  v_audio public.profile_prompt_answers;
  v_ev bigint;
  v_dest text;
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
        select jsonb_agg(jsonb_build_object('id', a.id, 'pergunta', c.label, 'tipo', a.kind, 'texto', a.answer_text,
                 'duracao_ms', a.audio_duration_ms, 'oculta', a.hidden_at is not null) order by a.position)
        from public.profile_prompt_answers a join public.catalog_profile_prompts c on c.key = a.prompt_key
        where a.profile_id = p_target), '[]'::jsonb),
      'profissao', (select profession from public.profile_details where profile_id = p_target),
      'bio', (select bio from public.profiles where id = p_target),
      'comentario', (select jsonb_build_object('id', lc.id, 'texto', lc.comment, 'alvo', lc.target_kind, 'em', lc.created_at)
        from public.like_comments lc where lc.actor_id = p_target and lc.target_id = v_uid)
    ), 'perfil');

    -- áudio: evidência nasce pendente; o janitor copia pela API do Storage e confere
    select * into v_audio from public.profile_prompt_answers where profile_id = p_target and kind = 'audio';
    if v_audio.id is not null then
      v_dest := 'audio/' || v_report::text || '/' || gen_random_uuid()::text || '.m4a';
      insert into public.report_evidence (report_id, snapshot, kind, evidence_status, source_path, audio_path)
      values (v_report, jsonb_build_object('pergunta', (select label from public.catalog_profile_prompts where key = v_audio.prompt_key),
          'duracao_ms', v_audio.audio_duration_ms, 'gravado_em', v_audio.updated_at), 'audio', 'pendente',
        v_audio.audio_path, v_dest)
      returning id into v_ev;
      insert into private.storage_jobs (op, bucket, path, dest_bucket, dest_path, ref_kind, ref_id, deadline)
      values ('copy_to_evidence', 'profile-audio', v_audio.audio_path, 'report-evidence', v_dest, 'evidence', v_ev::text,
        now() + interval '24 hours');
      perform private.kick_janitor();
    end if;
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

-- admin_get_report: + audio_evidence (só metadados e estado; o áudio sai por admin_authorize_report_audio)
-- e game_evidence. Painel: pendente → "Cópia do áudio pendente"; indisponivel → "Cópia do áudio indisponível".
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
      where e.report_id = r.id and e.kind = 'jogo' order by e.id desc limit 1),
    'audio_evidence', (
      select jsonb_build_object('status', case when e.evidence_status = 'copiada' and e.purge_after <= now()
            then 'expirada' else e.evidence_status end,
          'question', e.snapshot ->> 'pergunta', 'duration_ms', (e.snapshot ->> 'duracao_ms')::int,
          'copied_at', e.copied_at, 'purge_after', e.purge_after,
          'playable', e.evidence_status = 'copiada' and e.purge_after > now())
      from public.report_evidence e where e.report_id = r.id and e.kind = 'audio' order by e.id desc limit 1)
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
    if p_author = m.user_a then
      update public.icebreaker_games set answer_a_pending = false,
        answer_a_hidden_at = case when p_hide then now() end where id = g.id;
    else
      update public.icebreaker_games set answer_b_pending = false,
        answer_b_hidden_at = case when p_hide then now() end where id = g.id;
    end if;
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
-- 9. Retenção: purge_expired chama a manutenção do Storage e apaga jogos expirados há mais de 30 dias
--    (PROPOSTA). Reescrita de 20261222020000_m8c_surprise.sql (contagens no mesmo audit_log).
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
  v_storage jsonb;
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

  v_storage := private.storage_maintenance();

  v_result := jsonb_build_object(
    'events', v_events,
    'reservation_requests', v_requests,
    'reservation_status_history', v_history,
    'deleted_conversation_archive', v_archive,
    'surprises', v_surprises,
    'surprise_notes', v_surprise_notes,
    'icebreaker_games_expired', v_games,
    'storage', v_storage);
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

-- ---------------------------------------------------------------------------
-- 10. Agendamento (D22-03): pg_net (chamar a storage-janitor) + pg_cron. Sem as extensões a migração segue;
--     segredos no Vault: storage_janitor_url e storage_janitor_secret (nunca no repositório).
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then
    begin
      create extension if not exists pg_net;
    exception when others then
      raise notice 'pg_net indisponível (%): storage-janitor só pelo agendamento externo', sqlerrm;
    end;
  end if;
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin
      perform cron.schedule('meet-and-eat-storage-janitor', '*/5 * * * *', 'select private.kick_janitor()');
      perform cron.schedule('meet-and-eat-storage-maintenance', '*/15 * * * *', 'select private.storage_maintenance()');
    exception when others then
      raise notice 'pg_cron indisponível (%): janitor não agendado', sqlerrm;
    end;
  end if;
end;
$$;
