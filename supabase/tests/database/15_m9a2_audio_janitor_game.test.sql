-- Testes do M9-A2 (pgTAP): áudio do perfil (início/finalização, substituição, exclusão), quem pode ouvir,
-- políticas dos buckets profile-audio e report-evidence, fila storage_jobs + janitor (máquina de estados,
-- espera crescente, prazos 24 h/85/88/90), evidência de áudio na denúncia e jogo com revelação (sem vazamento).
-- US-53, US-54, US-66..US-71. Dados 100% sintéticos; tempos relativos ao now() da transação.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(203);

-- ---------------------------------------------------------------- fixtures (como postgres)
-- A mulher (vê B) · B homem com áudio · B2 homem com áudio (exclusão de conta) · C, D homens com match com A
-- F mulher amizade · H mulher bloqueada por B · K mulher longe · M mulher longe com match com B · R mulher perto
-- Q homem com 3 respostas · O operador · Z admin
insert into auth.users (id, email) values
  ('b1000000-0000-4000-8000-00000000000a', 'm9a2-0@example.test'),
  ('b1000000-0000-4000-8000-00000000000b', 'm9a2-1@example.test'),
  ('b1000000-0000-4000-8000-0000000000b2', 'm9a2-2@example.test'),
  ('b1000000-0000-4000-8000-00000000000c', 'm9a2-3@example.test'),
  ('b1000000-0000-4000-8000-00000000000d', 'm9a2-4@example.test'),
  ('b1000000-0000-4000-8000-00000000000f', 'm9a2-5@example.test'),
  ('b1000000-0000-4000-8000-000000000008', 'm9a2-6@example.test'),
  ('b1000000-0000-4000-8000-000000000006', 'm9a2-7@example.test'),
  ('b1000000-0000-4000-8000-000000000005', 'm9a2-8@example.test'),
  ('b1000000-0000-4000-8000-000000000004', 'm9a2-9@example.test'),
  ('b1000000-0000-4000-8000-000000000003', 'm9a2-10@example.test'),
  ('b1000000-0000-4000-8000-000000000001', 'm9a2-11@example.test'),
  ('b1000000-0000-4000-8000-000000000009', 'm9a2-12@example.test');
update public.profiles set status = 'active', display_name = 'Pessoa M9' where id::text like 'b1000000%';
update public.profiles set platform_role = 'restaurant_operator' where id = 'b1000000-0000-4000-8000-000000000001';
update public.profiles set platform_role = 'admin' where id = 'b1000000-0000-4000-8000-000000000009';
insert into public.consents (profile_id, type, version) select id, 'genero_preferencia', 'v1' from public.profiles where id::text like 'b1000000%';
update public.profile_private set birth_date = '1995-01-01', radius_km = 10, lat_rounded = -8.05, lng_rounded = -34.88,
  gender = 'mulher', seeking = '{homem}' where profile_id::text like 'b1000000%';
update public.profile_private set gender = 'homem', seeking = '{mulher}' where profile_id in ('b1000000-0000-4000-8000-00000000000b', 'b1000000-0000-4000-8000-0000000000b2', 'b1000000-0000-4000-8000-00000000000c', 'b1000000-0000-4000-8000-00000000000d', 'b1000000-0000-4000-8000-000000000003');
update public.profile_private set lat_rounded = -7.10, lng_rounded = -34.84 where profile_id in ('b1000000-0000-4000-8000-000000000006', 'b1000000-0000-4000-8000-000000000005');
insert into public.food_profiles (profile_id, cuisines, outing_styles, price_range, relationship_intent)
select id, '{frutos_do_mar,japonesa,nordestina}', '{jantar_romantico}', 2, 'namoro_serio' from public.profiles where id::text like 'b1000000%';
update public.food_profiles set relationship_intent = 'amizade' where profile_id = 'b1000000-0000-4000-8000-00000000000f';
insert into public.availability (profile_id, weekday, period) select id, 5, 'noite' from public.profiles where id::text like 'b1000000%';
insert into public.blocks (blocker_id, blocked_id) values ('b1000000-0000-4000-8000-00000000000b', 'b1000000-0000-4000-8000-000000000008');
insert into public.matches (user_a, user_b) values (least('b1000000-0000-4000-8000-000000000005'::uuid, 'b1000000-0000-4000-8000-00000000000b'::uuid), greatest('b1000000-0000-4000-8000-000000000005'::uuid, 'b1000000-0000-4000-8000-00000000000b'::uuid)),
  (least('b1000000-0000-4000-8000-00000000000a'::uuid, 'b1000000-0000-4000-8000-00000000000c'::uuid), greatest('b1000000-0000-4000-8000-00000000000a'::uuid, 'b1000000-0000-4000-8000-00000000000c'::uuid)), (least('b1000000-0000-4000-8000-00000000000a'::uuid, 'b1000000-0000-4000-8000-00000000000d'::uuid), greatest('b1000000-0000-4000-8000-00000000000a'::uuid, 'b1000000-0000-4000-8000-00000000000d'::uuid));
insert into public.profile_prompt_answers (profile_id, prompt_key, position, kind, answer_text) values
  ('b1000000-0000-4000-8000-00000000000b', 'comida_conforto', 1, 'texto', 'Cuscuz com ovo'), ('b1000000-0000-4000-8000-0000000000b2', 'comida_conforto', 1, 'texto', 'Tapioca'),
  ('b1000000-0000-4000-8000-000000000003', 'comida_conforto', 1, 'texto', 'Um'), ('b1000000-0000-4000-8000-000000000003', 'regra_mesa', 2, 'texto', 'Dois'), ('b1000000-0000-4000-8000-000000000003', 'piquenique', 3, 'texto', 'Tres');
create temp table ref (k text primary key, id uuid, t text);
grant select, insert on ref to authenticated, service_role;
select set_config('storage.allow_delete_query', 'true', true);
-- ---------------------------------------------------------------- buckets e políticas (US-71, §10)
select results_eq($$ select id, public, file_size_limit::int from storage.buckets where id in ('profile-audio', 'report-evidence') order by id $$,
  $$ values ('profile-audio'::text, false, 614400), ('report-evidence'::text, false, 614400) $$, 'buckets privados de até 600 KB');
insert into storage.objects (bucket_id, name) values ('profile-audio', 'final/b1000000-0000-4000-8000-00000000000b/existente.m4a'),
  ('profile-audio', 'staging/b1000000-0000-4000-8000-00000000000a/rascunho.m4a'), ('report-evidence', 'audio/x/copia.m4a');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('profile-audio', 'staging/b1000000-0000-4000-8000-00000000000a/meu.m4a') $$,
  '42501', null, 'usuário não grava no staging diretamente (só link assinado)');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('profile-audio', 'final/b1000000-0000-4000-8000-00000000000a/meu.m4a') $$,
  '42501', null, 'usuário não grava em final/');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('report-evidence', 'audio/x/meu.m4a') $$,
  '42501', null, 'usuário não grava em report-evidence');
select is((select count(*)::int from storage.objects where bucket_id in ('profile-audio', 'report-evidence')), 0,
  'usuário não lista nem lê áudio (nem o próprio rascunho) pelo banco');
select results_eq($$ with d as (delete from storage.objects where bucket_id in ('profile-audio', 'report-evidence') returning 1) select count(*)::int from d $$,
  $$ values (0) $$, 'usuário não apaga áudio pelo banco');
select results_eq($$ with u as (update storage.objects set name = 'x' where bucket_id = 'report-evidence' returning 1) select count(*)::int from u $$,
  $$ values (0) $$, 'usuário não altera report-evidence');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select is((select count(*)::int from storage.objects where bucket_id in ('profile-audio', 'report-evidence')), 0,
  'admin também não lê os buckets diretamente (só link por RPC auditada)');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('report-evidence', 'audio/x/admin.m4a') $$,
  '42501', null, 'admin não grava em report-evidence');
-- ---------------------------------------------------------------- início e finalização do áudio (US-53)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select ok(public.audio_begin_upload('prato_viagem') ~ '^staging/b1000000-0000-4000-8000-00000000000b/[0-9a-f-]{36}\.m4a$', 'início devolve caminho de staging na pasta do dono');
select throws_ok($$ select public.audio_begin_upload('comida_conforto') $$, 'P0001', 'prompt_duplicate', 'pergunta já respondida em texto');
select throws_ok($$ select public.audio_begin_upload('nao_existe') $$, 'P0001', 'question_unavailable', 'pergunta fora do catálogo');
select throws_ok($$ select public.audio_finalize('b1000000-0000-4000-8000-00000000000b', 'x', 'y', 3000) $$, '42501', null, 'usuário não finaliza (só service role)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok($$ select public.audio_begin_upload('prato_viagem') $$, 'P0001', 'prompt_limit', '3 respostas e nenhum áudio: prompt_limit');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select public.audio_begin_upload('prato_viagem') $$, '42501', null, 'operador não grava áudio');
reset role;
insert into ref (k, t) select 'b_staging', staging_path from private.audio_uploads where profile_id = 'b1000000-0000-4000-8000-00000000000b';
select results_eq($$ select op, ref_kind, next_attempt_at = now() + interval '70 minutes' from private.storage_jobs where path = (select t from ref where k = 'b_staging') $$,
  $$ values ('delete'::text, 'staging'::text, true) $$, 'staging agenda a própria exclusão em 1 h 10 min (folga após o limite de 1 h)');
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select throws_ok($$ select public.audio_finalize('b1000000-0000-4000-8000-00000000000a', (select t from ref where k = 'b_staging'), 'final/b1000000-0000-4000-8000-00000000000a/a.m4a', 3000) $$, 'P0001', 'audio_upload_expired', 'staging de outra pessoa');
select throws_ok($$ select public.audio_finalize('b1000000-0000-4000-8000-00000000000b', (select t from ref where k = 'b_staging'), 'final/b1000000-0000-4000-8000-00000000000a/a.m4a', 3000) $$, 'P0001', 'audio_invalid', 'final fora da pasta do dono');
select throws_ok($$ select public.audio_finalize('b1000000-0000-4000-8000-00000000000b', (select t from ref where k = 'b_staging'), 'final/b1000000-0000-4000-8000-00000000000b/a.m4a', 1999) $$, 'P0001', 'audio_invalid', 'duração < 2 s');
select throws_ok($$ select public.audio_finalize('b1000000-0000-4000-8000-00000000000b', (select t from ref where k = 'b_staging'), 'final/b1000000-0000-4000-8000-00000000000b/a.m4a', 30501) $$, 'P0001', 'audio_invalid', 'duração > 30,5 s');
select lives_ok($$ insert into ref (k, id) values ('b_audio', public.audio_finalize('b1000000-0000-4000-8000-00000000000b', (select t from ref where k = 'b_staging'), 'final/b1000000-0000-4000-8000-00000000000b/a1.m4a', 12000)) $$,
  'finalização grava a resposta em áudio');
select throws_ok($$ select public.audio_finalize('b1000000-0000-4000-8000-00000000000b', (select t from ref where k = 'b_staging'), 'final/b1000000-0000-4000-8000-00000000000b/a2.m4a', 12000) $$, 'P0001', 'audio_upload_expired', 'staging não finaliza duas vezes');
reset role;
select results_eq($$ select kind, position::int, audio_path, audio_duration_ms from public.profile_prompt_answers where id = (select id from ref where k = 'b_audio') $$,
  $$ values ('audio'::text, 2, 'final/b1000000-0000-4000-8000-00000000000b/a1.m4a'::text, 12000) $$, 'áudio na próxima posição, com duração');
-- ---------------------------------------------------------------- quem pode ouvir (US-54)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select results_eq($$ select public.authorize_profile_audio((select id from ref where k = 'b_audio')) ->> 'path', (public.authorize_profile_audio((select id from ref where k = 'b_audio')) ->> 'expires_in')::int $$,
  $$ values ('final/b1000000-0000-4000-8000-00000000000b/a1.m4a'::text, 600) $$, 'o dono ouve: link de 10 min');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select public.authorize_profile_audio((select id from ref where k = 'b_audio')) ->> 'path', (public.authorize_profile_audio((select id from ref where k = 'b_audio')) ->> 'expires_in')::int $$,
  $$ values ('final/b1000000-0000-4000-8000-00000000000b/a1.m4a'::text, 600) $$, 'quem vê o perfil no Descobrir ouve: link de 10 min');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select results_eq($$ select public.authorize_profile_audio((select id from ref where k = 'b_audio')) ->> 'path', (public.authorize_profile_audio((select id from ref where k = 'b_audio')) ->> 'expires_in')::int $$,
  $$ values ('final/b1000000-0000-4000-8000-00000000000b/a1.m4a'::text, 600) $$, 'match ativo ouve (mesmo fora do raio): link de 10 min');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000006","role":"authenticated"}', true);
select throws_ok($$ select public.authorize_profile_audio((select id from ref where k = 'b_audio')) $$, 'P0001', 'audio_unavailable', 'link negado: fora do raio e sem match');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000f","role":"authenticated"}', true);
select throws_ok($$ select public.authorize_profile_audio((select id from ref where k = 'b_audio')) $$, 'P0001', 'audio_unavailable', 'link negado: amizade × namoro');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000008","role":"authenticated"}', true);
select throws_ok($$ select public.authorize_profile_audio((select id from ref where k = 'b_audio')) $$, 'P0001', 'audio_unavailable', 'link negado: bloqueado');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select public.authorize_profile_audio((select id from ref where k = 'b_audio')) $$, 'P0001', 'audio_unavailable', 'link negado: operador de restaurante');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select throws_ok($$ select public.authorize_profile_audio((select id from ref where k = 'b_audio')) $$, 'P0001', 'audio_unavailable', 'link negado: admin (só ouve a cópia da denúncia)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select throws_ok($$ select public.authorize_profile_audio((select id from ref where k = 'b_audio')) $$, 'P0001', 'audio_unavailable', 'link negado: outro homem (não busca homens)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.authorize_profile_audio(gen_random_uuid()) $$, 'P0001', 'audio_unavailable', 'id inexistente');
select ok((select has_audio from public.get_discovery_feed() where profile_id = 'b1000000-0000-4000-8000-00000000000b'), 'feed indica o áudio sem expor o caminho');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('resposta', (select id from ref where k = 'b_audio'), true, 'áudio impróprio') $$, 'admin oculta o áudio');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.authorize_profile_audio((select id from ref where k = 'b_audio')) $$, 'P0001', 'audio_unavailable', 'áudio oculto pela moderação: negado');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select lives_ok($$ select public.authorize_profile_audio((select id from ref where k = 'b_audio')) $$, 'dono ainda ouve o próprio áudio oculto');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('resposta', (select id from ref where k = 'b_audio'), false) $$, 'admin reexibe');
select lives_ok($$ select public.admin_clear_review('b1000000-0000-4000-8000-00000000000b', 'revisado') $$, 'admin encerra a revisão de B');
reset role;
update public.profiles set status = 'suspended' where id = 'b1000000-0000-4000-8000-00000000000b';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.authorize_profile_audio((select id from ref where k = 'b_audio')) $$, 'P0001', 'audio_unavailable', 'dono suspenso: negado');
reset role;
update public.profiles set status = 'active' where id = 'b1000000-0000-4000-8000-00000000000b';
select ok(not has_function_privilege('anon', 'public.authorize_profile_audio(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.storage_janitor_claim(int)', 'execute')
  and not has_function_privilege('authenticated', 'public.storage_janitor_complete(bigint, boolean, text, boolean)', 'execute')
  and not has_function_privilege('authenticated', 'public.audio_finalize(uuid, text, text, int)', 'execute')
  and not has_function_privilege('authenticated', 'public.storage_pending_copies_for_profile(uuid)', 'execute')
  and has_function_privilege('service_role', 'public.storage_janitor_claim(int)', 'execute'), 'RPCs do janitor/finalização só para service role');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.proname in ('audio_begin_upload', 'audio_finalize', 'authorize_profile_audio',
    'storage_janitor_claim', 'storage_janitor_complete', 'storage_janitor_heartbeat', 'storage_pending_copies_for_profile',
    'storage_maintenance', 'admin_storage_status', 'admin_authorize_report_audio', 'send_icebreaker', 'answer_icebreaker',
    'get_icebreaker_games', 'kick_janitor', 'evidence_unavailable', 'enqueue_storage_delete', 'on_answer_audio_removed',
    'on_match_closed_games', 'audio_answer_check')
  and not (p.prosecdef and array_to_string(p.proconfig, ';') = 'search_path=""')), 0, 'funções novas: security definer e search_path vazio');
-- ---------------------------------------------------------------- denúncia com áudio e janitor (US-70, US-71)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select lives_ok($$ insert into ref (k, id) values ('rep1', public.report_user('b1000000-0000-4000-8000-00000000000b', 'card', 'conteudo_improprio', 'áudio')) $$,
  'denúncia é criada (independe da cópia)');
reset role;
insert into ref (k, id, t) select 'ev1', null, id::text from public.report_evidence where report_id = (select id from ref where k = 'rep1') and kind = 'audio';
select results_eq($$ select evidence_status, source_path, audio_path ~ ('^audio/' || (select id from ref where k = 'rep1')::text || '/') from public.report_evidence
  where id = (select t from ref where k = 'ev1')::bigint $$, $$ values ('pendente'::text, 'final/b1000000-0000-4000-8000-00000000000b/a1.m4a'::text, true) $$, 'evidência nasce pendente com o destino em report-evidence');
select results_eq($$ select op, deadline = now() + interval '24 hours', status from private.storage_jobs where ref_id = (select t from ref where k = 'ev1') $$,
  $$ values ('copy_to_evidence'::text, true, 'pendente'::text) $$, 'job de cópia com prazo de 24 h');
select is(private.kick_janitor(), false, 'sem pg_net/segredo no Vault: chamada imediata não faz nada (sem erro)');
insert into ref (k, t) select 'job1', id::text from private.storage_jobs where ref_id = (select t from ref where k = 'ev1');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select results_eq($$ select (public.admin_get_report((select id from ref where k = 'rep1')))->'audio_evidence'->>'status', ((public.admin_get_report((select id from ref where k = 'rep1')))->'audio_evidence'->>'playable')::boolean $$,
  $$ values ('pendente'::text, false) $$, 'painel: "Cópia do áudio pendente"');
select throws_ok($$ select public.admin_authorize_report_audio((select id from ref where k = 'rep1')) $$, 'P0001', 'evidence_pending', 'cópia pendente não toca');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select count(*) from private.storage_jobs $$, '42501', null, 'cliente não lê a fila');
select throws_ok($$ select * from public.storage_janitor_claim(10) $$, '42501', null, 'cliente não reserva jobs');
reset role;
update private.storage_jobs set next_attempt_at = now() + interval '1 day' where status = 'pendente' and op = 'delete';
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select results_eq($$ select op, attempts from public.storage_janitor_claim(50) where job_id = (select t from ref where k = 'job1')::bigint $$,
  $$ values ('copy_to_evidence'::text, 1) $$, 'janitor reserva a cópia (1ª tentativa)');
select is((select count(*)::int from public.storage_janitor_claim(50) where job_id = (select t from ref where k = 'job1')::bigint), 0, 'reservado não volta antes da espera');
select is(public.storage_janitor_complete((select t from ref where k = 'job1')::bigint, false, 'storage 503'), 'pendente', 'falha mantém pendente');
reset role;
select results_eq($$ select next_attempt_at - now(), last_error from private.storage_jobs where id = (select t from ref where k = 'job1')::bigint $$,
  $$ values (interval '1 minute', 'storage 503'::text) $$, 'espera de 1 min após a 1ª tentativa');
reset role;
update private.storage_jobs set next_attempt_at = now() - interval '1 second' where id = (select t from ref where k = 'job1')::bigint;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is((select attempts from public.storage_janitor_claim(50) where job_id = (select t from ref where k = 'job1')::bigint), 2, 'tentativa 2');
reset role;
select is((select next_attempt_at - now() from private.storage_jobs where id = (select t from ref where k = 'job1')::bigint), interval '5 minutes', 'espera após a tentativa 2: 5 minutes');
reset role;
update private.storage_jobs set next_attempt_at = now() - interval '1 second' where id = (select t from ref where k = 'job1')::bigint;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is((select attempts from public.storage_janitor_claim(50) where job_id = (select t from ref where k = 'job1')::bigint), 3, 'tentativa 3');
reset role;
select is((select next_attempt_at - now() from private.storage_jobs where id = (select t from ref where k = 'job1')::bigint), interval '30 minutes', 'espera após a tentativa 3: 30 minutes');
reset role;
update private.storage_jobs set next_attempt_at = now() - interval '1 second' where id = (select t from ref where k = 'job1')::bigint;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is((select attempts from public.storage_janitor_claim(50) where job_id = (select t from ref where k = 'job1')::bigint), 4, 'tentativa 4');
reset role;
select is((select next_attempt_at - now() from private.storage_jobs where id = (select t from ref where k = 'job1')::bigint), interval '2 hours', 'espera após a tentativa 4: 2 hours');
reset role;
update private.storage_jobs set next_attempt_at = now() - interval '1 second' where id = (select t from ref where k = 'job1')::bigint;
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is((select attempts from public.storage_janitor_claim(50) where job_id = (select t from ref where k = 'job1')::bigint), 5, 'tentativa 5');
reset role;
select is((select next_attempt_at - now() from private.storage_jobs where id = (select t from ref where k = 'job1')::bigint), interval '2 hours', 'espera após a tentativa 5: 2 hours');
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(public.storage_janitor_complete((select t from ref where k = 'job1')::bigint, true), 'feito', 'cópia conferida: feito');
select is(public.storage_janitor_complete((select t from ref where k = 'job1')::bigint, false, 'tarde'), 'feito', 'conclusão é idempotente');
select throws_ok($$ select public.storage_janitor_complete(-1, true) $$, 'P0001', 'job_unavailable', 'job inexistente');
reset role;
select results_eq($$ select evidence_status, copied_at = now(), purge_after = now() + interval '85 days' from public.report_evidence where id = (select t from ref where k = 'ev1')::bigint $$,
  $$ values ('copiada'::text, true, true) $$, 'evidência copiada; exclusão a partir do dia 85');
select is((select count(*)::int from public.audit_log where action = 'report_evidence_copied' and entity_id = (select t from ref where k = 'ev1')), 1, 'cópia auditada');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select results_eq($$ select (public.admin_authorize_report_audio((select id from ref where k = 'rep1')))->>'bucket', ((public.admin_authorize_report_audio((select id from ref where k = 'rep1')))->>'expires_in')::int $$,
  $$ values ('report-evidence'::text, 120) $$, 'admin ouve a cópia (link curto)');
reset role;
select ok((select count(*) from public.audit_log where action = 'report_audio_played' and entity_id = (select id from ref where k = 'rep1')::text) >= 1, 'escuta auditada');
update public.report_evidence set copied_at = now() - interval '85 days', purge_after = now() where id = (select t from ref where k = 'ev1')::bigint;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select throws_ok($$ select public.admin_authorize_report_audio((select id from ref where k = 'rep1')) $$, 'P0001', 'evidence_expired', 'dia 85: acesso negado mesmo com o arquivo presente');
select results_eq($$ select (public.admin_get_report((select id from ref where k = 'rep1')))->'audio_evidence'->>'status' $$, $$ values ('expirada'::text) $$, 'painel mostra expirada no dia 85');
reset role;
select is((private.storage_maintenance()->>'evidence_deletes_enqueued')::int, 1, 'dia 85: exclusão da cópia enfileirada');
select is((private.storage_maintenance()->>'evidence_deletes_enqueued')::int, 0, 'manutenção não duplica o job');
insert into ref (k, t) select 'del1', id::text from private.storage_jobs where ref_kind = 'evidence' and op = 'delete' and ref_id = (select t from ref where k = 'ev1');
select results_eq($$ select bucket, deadline = now() + interval '5 days' from private.storage_jobs where id = (select t from ref where k = 'del1')::bigint $$,
  $$ values ('report-evidence'::text, true) $$, 'prazo duro do job = cópia + 90 dias');
update public.report_evidence set copied_at = now() - interval '88 days' where id = (select t from ref where k = 'ev1')::bigint;
select is((private.storage_maintenance()->>'critical_alerts')::int, 1, 'dia 88 com o arquivo presente: alerta crítico');
select is((private.storage_maintenance()->>'critical_alerts')::int, 0, 'alerta só uma vez');
select ok((select metadata->>'procedure' from public.audit_log where action = 'storage_alert_critical') like '%storage rm%', 'alerta traz o procedimento manual');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select results_eq($$ select jsonb_array_length((public.admin_storage_status())->'critical_alerts'), ((public.admin_storage_status())->>'janitor_stale')::boolean $$,
  $$ values (1, true) $$, 'painel: alerta crítico e janitor sem rodar há > 30 min');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.admin_storage_status() $$, 'P0001', 'not_allowed', 'só admin vê o estado do Storage');
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select lives_ok($$ select public.storage_janitor_heartbeat() $$, 'janitor registra a execução');
select results_eq($$ select op, bucket from public.storage_janitor_claim(50) where job_id = (select t from ref where k = 'del1')::bigint $$,
  $$ values ('delete'::text, 'report-evidence'::text) $$, 'janitor reserva a exclusão da cópia');
select is(public.storage_janitor_complete((select t from ref where k = 'del1')::bigint, false, 'ainda existe'), 'pendente', 'exclusão não conferida segue pendente (sem limite de tentativas)');
select is(public.storage_janitor_complete((select t from ref where k = 'del1')::bigint, true), 'feito', 'Storage voltou: 404 + listagem vazia conferidos');
reset role;
select results_eq($$ select evidence_status, expired_at is not null from public.report_evidence where id = (select t from ref where k = 'ev1')::bigint $$,
  $$ values ('expirada'::text, true) $$, 'evidência expirada antes do dia 90');
select is((select count(*)::int from public.audit_log where action = 'report_evidence_purged' and entity_id = (select t from ref where k = 'ev1')), 1, 'exclusão auditada');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select results_eq($$ select ((public.admin_storage_status())->>'janitor_stale')::boolean, jsonb_array_length((public.admin_storage_status())->'critical_alerts') $$,
  $$ values (false, 0) $$, 'painel limpo depois da exclusão');
-- resolução da denúncia antes do dia 85
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select lives_ok($$ insert into ref (k, id) values ('rep2', public.report_user('b1000000-0000-4000-8000-00000000000b', 'card', 'assedio')) $$, 'match denuncia o áudio');
reset role;
insert into ref (k, t) select 'ev2', id::text from public.report_evidence where report_id = (select id from ref where k = 'rep2') and kind = 'audio';
select is(public.storage_janitor_complete((select id from private.storage_jobs where ref_id = (select t from ref where k = 'ev2') and op = 'copy_to_evidence'), true), 'feito', 'cópia 2 feita');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_resolve_report((select id from ref where k = 'rep2'), 'archive') $$, 'admin arquiva a denúncia');
reset role;
select is((private.storage_maintenance()->>'evidence_deletes_enqueued')::int, 1, 'denúncia resolvida: exclusão da cópia enfileirada antes do dia 85');
update private.storage_jobs set deadline = now() - interval '1 second', alerted_at = now()
  where op = 'delete' and ref_kind = 'evidence' and ref_id = (select t from ref where k = 'ev2');
select is((private.storage_maintenance()->>'critical_alerts')::int, 1, 'dia 90 vencido com o arquivo presente: segundo alerta crítico');
select is((private.storage_maintenance()->>'critical_alerts')::int, 0, 'segundo alerta só uma vez');
select ok(exists (select 1 from public.audit_log where action = 'storage_alert_deadline_missed'), 'alerta de prazo vencido auditado');
-- cópia sem sucesso em 24 h
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select lives_ok($$ insert into ref (k, id) values ('rep3', public.report_user('b1000000-0000-4000-8000-00000000000b', 'card', 'outro')) $$, 'R denuncia');
reset role;
insert into ref (k, t) select 'ev3', id::text from public.report_evidence where report_id = (select id from ref where k = 'rep3') and kind = 'audio';
update private.storage_jobs set deadline = now() - interval '1 second' where ref_id = (select t from ref where k = 'ev3') and op = 'copy_to_evidence';
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
reset role;
select ok((private.storage_maintenance()->>'copies_failed')::int >= 1, 'manutenção encerra a cópia vencida');
select results_eq($$ select evidence_status from public.report_evidence where id = (select t from ref where k = 'ev3')::bigint $$, $$ values ('indisponivel'::text) $$, '24 h sem cópia: indisponível');
select ok(exists (select 1 from public.reports where id = (select id from ref where k = 'rep3')), 'a denúncia continua registrada');
select is((select count(*)::int from public.audit_log where action = 'report_evidence_unavailable' and entity_id = (select t from ref where k = 'ev3')), 1, 'indisponível auditado');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select throws_ok($$ select public.admin_authorize_report_audio((select id from ref where k = 'rep3')) $$, 'P0001', 'evidence_unavailable', 'painel: "Cópia do áudio indisponível"');
select results_eq($$ select (public.admin_get_report((select id from ref where k = 'rep3')))->'audio_evidence'->>'question' $$, $$ values ('Um prato que me leva de volta a uma viagem:'::text) $$,
  'evidência indisponível guarda só metadados (pergunta)');
-- original apagado com cópia pendente: uma tentativa e apaga de qualquer jeito
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select lives_ok($$ insert into ref (k, id) values ('rep4', public.report_user('b1000000-0000-4000-8000-00000000000b', 'card', 'outro')) $$, 'R denuncia de novo');
select lives_ok($$ insert into ref (k, id) values ('rep5', public.report_user('b1000000-0000-4000-8000-00000000000b', 'card', 'golpe')) $$, 'e mais uma');
reset role;
insert into ref (k, t) select 'ev4', id::text from public.report_evidence where report_id = (select id from ref where k = 'rep4') and kind = 'audio';
insert into ref (k, t) select 'ev5', id::text from public.report_evidence where report_id = (select id from ref where k = 'rep5') and kind = 'audio';
insert into ref (k, t) select 'cj4', id::text from private.storage_jobs where ref_id = (select t from ref where k = 'ev4') and op = 'copy_to_evidence';
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select is(public.storage_janitor_complete((select t from ref where k = 'cj4')::bigint, false, 'falhou', true),
  'falhou', 'uma tentativa antes de apagar falhou: definitiva');
reset role;
select results_eq($$ select evidence_status from public.report_evidence where id = (select t from ref where k = 'ev4')::bigint $$, $$ values ('indisponivel'::text) $$, 'evidência indisponível (só metadados)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select lives_ok($$ select public.delete_profile_prompt((select id from ref where k = 'b_audio')) $$, 'B exclui o áudio com cópia pendente');
reset role;
insert into ref (k, t) select 'del_orig', id::text from private.storage_jobs where op = 'delete' and path = 'final/b1000000-0000-4000-8000-00000000000b/a1.m4a' and status = 'pendente';
select ok((select t from ref where k = 'del_orig') is not null, 'exclusão do original enfileirada');
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select results_eq($$ select jsonb_array_length(pending_copies) from public.storage_janitor_claim(200) where job_id = (select t from ref where k = 'del_orig')::bigint $$,
  $$ values (1) $$, 'janitor recebe a cópia pendente junto com a exclusão');
select is(public.storage_janitor_complete((select t from ref where k = 'del_orig')::bigint, true), 'feito', 'original apagado');
reset role;
select results_eq($$ select evidence_status from public.report_evidence where id = (select t from ref where k = 'ev5')::bigint $$, $$ values ('indisponivel'::text) $$,
  'cópia não feita antes de apagar o original: indisponível (nunca bloqueia a exclusão)');
select results_eq($$ select status, last_error from private.storage_jobs where ref_id = (select t from ref where k = 'ev5') and op = 'copy_to_evidence' $$,
  $$ values ('falhou'::text, 'source_deleted'::text) $$, 'job de cópia encerrado');
-- substituição do áudio apaga o anterior
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
insert into ref (k, t) values ('b_st2', public.audio_begin_upload('prato_viagem'));
insert into ref (k, t) values ('b_st3', public.audio_begin_upload('cafe_domingo'));
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select lives_ok($$ insert into ref (k, id) values ('b_audio2', public.audio_finalize('b1000000-0000-4000-8000-00000000000b', (select t from ref where k = 'b_st2'), 'final/b1000000-0000-4000-8000-00000000000b/a2.m4a', 8000)) $$, 'novo áudio');
select is(public.audio_finalize('b1000000-0000-4000-8000-00000000000b', (select t from ref where k = 'b_st3'), 'final/b1000000-0000-4000-8000-00000000000b/a3.m4a', 9000), (select id from ref where k = 'b_audio2'), 'substituição mantém a mesma resposta');
reset role;
select results_eq($$ select prompt_key, audio_path from public.profile_prompt_answers where id = (select id from ref where k = 'b_audio2') $$,
  $$ values ('cafe_domingo'::text, 'final/b1000000-0000-4000-8000-00000000000b/a3.m4a'::text) $$, 'pergunta e arquivo trocados');
select is((select count(*)::int from private.storage_jobs where op = 'delete' and path = 'final/b1000000-0000-4000-8000-00000000000b/a2.m4a' and ref_kind = 'answer'), 1,
  'arquivo anterior enfileirado para exclusão');
select is((select count(*)::int from public.profile_prompt_answers where profile_id = 'b1000000-0000-4000-8000-00000000000b' and kind = 'audio'), 1, 'continua 1 áudio');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('resposta', (select id from ref where k = 'b_audio2'), true, 'áudio impróprio') $$, 'admin oculta o áudio novo');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
insert into ref (k, t) values ('b_st5', public.audio_begin_upload('cafe_domingo'));
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select lives_ok($$ select public.audio_finalize('b1000000-0000-4000-8000-00000000000b', (select t from ref where k = 'b_st5'), 'final/b1000000-0000-4000-8000-00000000000b/a5.m4a', 9000) $$, 'B regrava o áudio oculto');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.authorize_profile_audio((select id from ref where k = 'b_audio2')) $$, 'P0001', 'audio_unavailable',
  'QA #40 P1: regravar não tira a ocultação da moderação');
select ok(not ((public.get_profile_card('b1000000-0000-4000-8000-00000000000b'))->>'has_audio')::boolean, 'card não anuncia o áudio oculto');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select lives_ok($$ select public.delete_profile_prompt((select id from ref where k = 'b_audio2')) $$, 'B apaga o áudio oculto');
insert into ref (k, t) values ('b_st6', public.audio_begin_upload('prato_viagem'));
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select lives_ok($$ insert into ref (k, id) values ('b_audio3', public.audio_finalize('b1000000-0000-4000-8000-00000000000b', (select t from ref where k = 'b_st6'), 'final/b1000000-0000-4000-8000-00000000000b/a6.m4a', 7000)) $$,
  'B grava um áudio novo em outra pergunta');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.authorize_profile_audio((select id from ref where k = 'b_audio3')) $$, 'P0001', 'audio_unavailable',
  'apagar e regravar não reexibe: B está em revisão (M9A1-03)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select results_eq($$ select (p->>'hidden_by_moderation')::boolean from jsonb_array_elements(public.get_my_profile_extras()->'prompts') p
  where p->>'kind' = 'audio' $$, $$ values (true) $$, 'autor vê o áudio novo pendente de revisão');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('resposta', (select id from ref where k = 'b_audio3'), false) $$, 'admin reexibe depois de revisar');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select lives_ok($$ select public.authorize_profile_audio((select id from ref where k = 'b_audio3')) $$, 'aprovado: link liberado');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
insert into ref (k, t) values ('b_st4', public.audio_begin_upload('prato_viagem'));
reset role;
update private.audio_uploads set created_at = now() - interval '71 minutes' where staging_path = (select t from ref where k = 'b_st4');
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select throws_ok($$ select public.audio_finalize('b1000000-0000-4000-8000-00000000000b', (select t from ref where k = 'b_st4'), 'final/b1000000-0000-4000-8000-00000000000b/a4.m4a', 9000) $$, 'P0001', 'audio_upload_expired', 'staging com mais de 1 h não finaliza');
reset role;
delete from private.storage_jobs where path = (select t from ref where k = 'b_st4');
select private.storage_maintenance();
select is((select count(*)::int from private.storage_jobs where path = (select t from ref where k = 'b_st4') and op = 'delete' and status = 'pendente'), 1,
  'staging > 1 h sem job: manutenção enfileira a exclusão');
insert into private.audio_uploads (staging_path, profile_id, prompt_key)
select 'staging/b1000000-0000-4000-8000-00000000000b/' || gen_random_uuid() || '.m4a', 'b1000000-0000-4000-8000-00000000000b', 'prato_viagem' from generate_series(1, 10);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select throws_ok($$ select public.audio_begin_upload('prato_viagem') $$, '53400', null, 'até 10 inícios por hora');
-- exclusão de conta (D-08, US-71)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
insert into ref (k, t) values ('b2_st', public.audio_begin_upload('prato_viagem'));
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select lives_ok($$ select public.audio_finalize('b1000000-0000-4000-8000-0000000000b2', (select t from ref where k = 'b2_st'), 'final/b1000000-0000-4000-8000-0000000000b2/v.m4a', 5000) $$, 'B2 grava áudio');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select lives_ok($$ select public.report_user('b1000000-0000-4000-8000-0000000000b2', 'card', 'outro') $$, 'A denuncia B2 (cópia pendente)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
select lives_ok($$ select public.prepare_account_deletion() $$, 'B2 exclui a conta');
reset role;
select is((select count(*)::int from private.storage_jobs where op = 'delete' and path = 'final/b1000000-0000-4000-8000-0000000000b2/v.m4a' and status = 'pendente'), 1,
  'exclusão de conta enfileira o arquivo de áudio');
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select results_eq($$ select path from public.storage_pending_copies_for_profile('b1000000-0000-4000-8000-0000000000b2') $$, $$ values ('final/b1000000-0000-4000-8000-0000000000b2/v.m4a'::text) $$,
  'delete-account recebe a cópia pendente para tentar uma vez');
-- ---------------------------------------------------------------- jogo com revelação (US-66..US-69)
reset role;
insert into public.matches (user_a, user_b) values (least('b1000000-0000-4000-8000-00000000000a'::uuid, 'b1000000-0000-4000-8000-000000000004'::uuid), greatest('b1000000-0000-4000-8000-00000000000a'::uuid, 'b1000000-0000-4000-8000-000000000004'::uuid));
insert into ref (k, id) select 'ar', id from public.matches where user_a = least('b1000000-0000-4000-8000-00000000000a'::uuid, 'b1000000-0000-4000-8000-000000000004'::uuid) and user_b = greatest('b1000000-0000-4000-8000-00000000000a'::uuid, 'b1000000-0000-4000-8000-000000000004'::uuid);
insert into ref (k, id) select 'ac', id from public.matches where user_a = least('b1000000-0000-4000-8000-00000000000a'::uuid, 'b1000000-0000-4000-8000-00000000000c'::uuid) and user_b = greatest('b1000000-0000-4000-8000-00000000000a'::uuid, 'b1000000-0000-4000-8000-00000000000c'::uuid);
insert into ref (k, id) select 'ad', id from public.matches where user_a = least('b1000000-0000-4000-8000-00000000000a'::uuid, 'b1000000-0000-4000-8000-00000000000d'::uuid) and user_b = greatest('b1000000-0000-4000-8000-00000000000a'::uuid, 'b1000000-0000-4000-8000-00000000000d'::uuid);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is((select count(*)::int from public.catalog_icebreaker_questions), 30, 'catálogo com as 30 perguntas (§4)');
select lives_ok($$ insert into ref (k, id) values ('g1', public.send_icebreaker((select id from ref where k = 'ar'), 'pimenta')) $$, 'A envia uma pergunta');
select throws_ok($$ select public.send_icebreaker((select id from ref where k = 'ar'), 'tempero') $$, 'P0001', 'game_limit', '1 pergunta aberta por pessoa no match');
select throws_ok($$ select * from public.icebreaker_games $$, '42501', null, 'sem leitura direta da tabela do jogo');
reset role;
update public.catalog_icebreaker_questions set active = (key in ('pimenta', 'melhor_refeicao'));
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select lives_ok($$ insert into ref (k, id) values ('g2', public.send_icebreaker((select id from ref where k = 'ar'))) $$, 'R pede "surpreenda-me"');
select ok((select question_key from public.get_icebreaker_games((select id from ref where k = 'ar')) where game_id = (select id from ref where k = 'g2')) = 'melhor_refeicao', 'sorteio só entre ativas não usadas no match');
select results_eq($$ select status, my_answer, other_answer, pending_for_me, sent_by_me from public.get_icebreaker_games((select id from ref where k = 'ar')) where game_id = (select id from ref where k = 'g1') $$,
  $$ values ('aguardando'::text, null::text, null::text, true, false) $$, 'R vê a pergunta de A aguardando e "1 pergunta para você"');
reset role;
update public.catalog_icebreaker_questions set active = true;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is(public.answer_icebreaker((select id from ref where k = 'g1'), 'Até a malagueta'), 'aberta', 'A responde a própria pergunta');
select results_eq($$ select my_answer, other_answer, pending_for_me from public.get_icebreaker_games((select id from ref where k = 'ar')) where game_id = (select id from ref where k = 'g1') $$,
  $$ values ('Até a malagueta'::text, null::text, false) $$, 'A vê só a própria resposta');
select throws_ok($$ select public.answer_icebreaker((select id from ref where k = 'g1'), 'Mudei de ideia') $$, 'P0001', 'game_answered', 'sem edição depois de enviada');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select results_eq($$ select status, other_answer from public.get_icebreaker_games((select id from ref where k = 'ar')) where game_id = (select id from ref where k = 'g1') $$,
  $$ values ('aguardando'::text, null::text) $$, 'antes de R responder, a resposta de A não sai pela API');
select throws_ok($$ select public.answer_icebreaker((select id from ref where k = 'g1'), 'meu insta é rr') $$, 'P0001', 'answer_not_allowed', 'resposta com contato');
select throws_ok($$ select public.answer_icebreaker((select id from ref where k = 'g1'), '   ') $$, 'P0001', 'answer_invalid', 'resposta vazia');
select throws_ok($$ select public.answer_icebreaker((select id from ref where k = 'g1'), repeat('r', 201)) $$, 'P0001', 'answer_invalid', 'resposta com 201');
select is(public.answer_icebreaker((select id from ref where k = 'g2'), 'Resposta de R ainda secreta'), 'aberta', 'R responde a própria pergunta (A ainda não)');
select is(public.answer_icebreaker((select id from ref where k = 'g1'), 'Só a do reino'), 'revelada', 'segunda resposta revela');
select results_eq($$ select status, other_answer from public.get_icebreaker_games((select id from ref where k = 'ar')) where game_id = (select id from ref where k = 'g1') $$,
  $$ values ('revelada'::text, 'Até a malagueta'::text) $$, 'revelado: R vê a resposta de A');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select other_answer from public.get_icebreaker_games((select id from ref where k = 'ar')) where game_id = (select id from ref where k = 'g1') $$,
  $$ values ('Só a do reino'::text) $$, 'e A vê a de R, ao mesmo tempo');
select results_eq($$ select other_answer, pending_for_me from public.get_icebreaker_games((select id from ref where k = 'ar')) where game_id = (select id from ref where k = 'g2') $$,
  $$ values (null::text, true) $$, 'jogo de R: A não vê a resposta de R antes de responder');
select throws_ok($$ select public.send_icebreaker((select id from ref where k = 'ar'), 'pimenta') $$, 'P0001', 'question_unavailable', 'pergunta já usada no match');
select throws_ok($$ select public.send_icebreaker((select id from ref where k = 'ar'), 'nao_existe') $$, 'P0001', 'question_unavailable', 'pergunta fora do catálogo');
select lives_ok($$ insert into ref (k, id) values ('g3', public.send_icebreaker((select id from ref where k = 'ar'), 'tempero')) $$, 'depois da revelação, A envia a 2ª do dia');
reset role;
update public.icebreaker_games set answer_a = 'x', answer_b = 'y', revealed_at = now() where id = (select id from ref where k = 'g3');
update public.catalog_icebreaker_questions set active = false where key = 'como_cafe';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.send_icebreaker((select id from ref where k = 'ar'), 'como_cafe') $$, 'P0001', 'question_unavailable', 'pergunta inativa');
select lives_ok($$ insert into ref (k, id) values ('g4', public.send_icebreaker((select id from ref where k = 'ar'), 'frutos_do_mar')) $$, '3ª do dia');
reset role;
update public.icebreaker_games set answer_a = 'x', answer_b = 'y', revealed_at = now() where id = (select id from ref where k = 'g4');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.send_icebreaker((select id from ref where k = 'ar'), 'bebida_combina') $$, 'P0001', 'game_limit', '4ª no mesmo dia de Recife: game_limit');
reset role;
update public.icebreaker_games set created_at = (((now() at time zone 'America/Recife')::date)::timestamp at time zone 'America/Recife') - interval '1 second'
  where id in ((select id from ref where k = 'g3'), (select id from ref where k = 'g4'));
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select lives_ok($$ insert into ref (k, id) values ('g5', public.send_icebreaker((select id from ref where k = 'ar'), 'bebida_combina')) $$,
  'perguntas de ontem (23:59:59 de Recife) não contam hoje');
reset role;
update public.icebreaker_games set expires_at = now() - interval '1 second' where id = (select id from ref where k = 'g5');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select throws_ok($$ select public.answer_icebreaker((select id from ref where k = 'g5'), 'Água de coco') $$, 'P0001', 'game_expired', '7 dias sem as duas respostas: expirada');
select results_eq($$ select status, pending_for_me from public.get_icebreaker_games((select id from ref where k = 'ar')) where game_id = (select id from ref where k = 'g5') $$,
  $$ values ('expirada'::text, false) $$, 'leitura mostra expirada');
reset role;
insert into public.messages (match_id, sender_id, body) select (select id from ref where k = 'ar'), 'b1000000-0000-4000-8000-00000000000a', 'msg ' || g from generate_series(1, 20) g;
update public.icebreaker_games set created_at = now() - interval '2 days' where id = (select id from ref where k = 'g5');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.send_message((select id from ref where k = 'ar'), 'mais uma') $$, '53400', null, 'pré-condição: limite de mensagens atingido');
select lives_ok($$ insert into ref (k, id) values ('g6', public.send_icebreaker((select id from ref where k = 'ar'), 'lanche_madrugada')) $$,
  'pergunta aceita mesmo com o limite de mensagens (limites separados)');
select is((select count(*)::int from public.messages where match_id = (select id from ref where k = 'ar')), 20, 'pergunta não vira mensagem (não lidas inalteradas)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select throws_ok($$ select public.send_icebreaker((select id from ref where k = 'ar'), 'tempero') $$, '42501', 'no active match', 'quem não é do match não envia');
select throws_ok($$ select * from public.get_icebreaker_games((select id from ref where k = 'ar')) $$, '42501', 'no active match', 'nem lê');
select throws_ok($$ select public.answer_icebreaker((select id from ref where k = 'g6'), 'intruso') $$, 'P0001', 'game_unavailable', 'nem responde');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select * from public.get_icebreaker_games((select id from ref where k = 'ar')) $$, '42501', 'no active match', 'restaurante não lê o jogo');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select lives_ok($$ insert into ref (k, id) values ('rep_chat', public.report_user('b1000000-0000-4000-8000-000000000004', 'chat', 'assedio')) $$, 'A denuncia R pelo chat');
reset role;
select results_eq($$ select kind, jsonb_array_length(snapshot) from public.report_evidence where report_id = (select id from ref where k = 'rep_chat') and kind = 'jogo' $$,
  $$ values ('jogo'::text, 6) $$, 'cópia do jogo na evidência');
select ok((select snapshot::text from public.report_evidence where report_id = (select id from ref where k = 'rep_chat') and kind = 'jogo') like '%Só a do reino%',
  'resposta revelada do denunciado é copiada');
select ok((select snapshot::text from public.report_evidence where report_id = (select id from ref where k = 'rep_chat') and kind = 'jogo') not like '%ainda secreta%',
  'resposta não revelada do denunciado NÃO é copiada');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select ok(jsonb_typeof((public.admin_get_report((select id from ref where k = 'rep_chat')))->'game_evidence') = 'array', 'admin vê a cópia do jogo');
select lives_ok($$ select public.admin_moderate_content('jogo', (select id from ref where k = 'g6'), true, 'pergunta usada para assédio') $$, 'admin oculta um jogo');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select is((select count(*)::int from public.get_icebreaker_games((select id from ref where k = 'ar')) where game_id = (select id from ref where k = 'g6')), 0, 'jogo oculto some para os dois');
select throws_ok($$ select public.answer_icebreaker((select id from ref where k = 'g6'), 'oi') $$, 'P0001', 'game_unavailable', 'e não aceita resposta');
reset role;
select results_eq($$ select private.in_review('b1000000-0000-4000-8000-00000000000a'), private.in_review('b1000000-0000-4000-8000-000000000004') $$, $$ values (false, false) $$,
  'ocultar o jogo inteiro não põe ninguém em revisão (nem quem enviou nem quem respondeu)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select lives_ok($$ insert into ref (k, id) values ('gc', public.send_icebreaker((select id from ref where k = 'ac'), 'pimenta')) $$, 'jogo no match A–C');
select is(public.answer_icebreaker((select id from ref where k = 'gc'), 'Até a malagueta'), 'aberta', 'A responde');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select is(public.answer_icebreaker((select id from ref where k = 'gc'), 'Resposta ofensiva de C'), 'revelada', 'C responde algo ofensivo e revela');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select throws_ok($$ select public.admin_moderate_content('jogo_resposta', (select id from ref where k = 'gc'), true, 'ofensivo') $$, 'P0001', 'content_unavailable',
  'ocultar resposta exige o autor');
select throws_ok($$ select public.admin_moderate_content('jogo_resposta', (select id from ref where k = 'gc'), true, 'x', 'b1000000-0000-4000-8000-000000000004') $$, 'P0001', 'content_unavailable',
  'autor precisa ser do match');
select lives_ok($$ select public.admin_moderate_content('jogo_resposta', (select id from ref where k = 'gc'), true, 'ofensivo', 'b1000000-0000-4000-8000-00000000000c') $$, 'admin oculta só a resposta de C');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select my_answer, other_answer, other_in_review from public.get_icebreaker_games((select id from ref where k = 'ac')) where game_id = (select id from ref where k = 'gc') $$,
  $$ values ('Até a malagueta'::text, null::text, true) $$, 'A não vê mais a resposta de C; a própria continua');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select results_eq($$ select other_answer from public.get_icebreaker_games((select id from ref where k = 'ac')) where game_id = (select id from ref where k = 'gc') $$,
  $$ values ('Até a malagueta'::text) $$, 'C continua vendo a resposta de A (não ocultada)');
reset role;
select results_eq($$ select private.in_review('b1000000-0000-4000-8000-00000000000c'), private.in_review('b1000000-0000-4000-8000-00000000000a') $$, $$ values (true, false) $$,
  'QA #41 P2: só o autor da resposta ocultada entra em revisão');
select results_eq($$ select metadata->>'owner_id', metadata->>'admin_id', actor_id::text from public.audit_log
  where action = 'content_hidden' and entity = 'icebreaker_games' and metadata->>'kind' = 'jogo_resposta' $$,
  $$ values ('b1000000-0000-4000-8000-00000000000c'::text, 'b1000000-0000-4000-8000-000000000009'::text, 'b1000000-0000-4000-8000-000000000009'::text) $$, 'auditoria com o autor e o admin');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('jogo_resposta', (select id from ref where k = 'g1'), true, 'teste de revisão', 'b1000000-0000-4000-8000-00000000000a') $$,
  'admin oculta uma resposta de A (A entra em revisão)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select lives_ok($$ insert into ref (k, id) values ('gc2', public.send_icebreaker((select id from ref where k = 'ac'), 'tempero')) $$, 'novo jogo A–C');
select is(public.answer_icebreaker((select id from ref where k = 'gc2'), 'Coentro sempre'), 'aberta', 'A (em revisão) responde: pendente');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select is(public.answer_icebreaker((select id from ref where k = 'gc2'), 'Cominho'), 'revelada', 'C (em revisão) responde: pendente');
select results_eq($$ select other_answer, other_in_review from public.get_icebreaker_games((select id from ref where k = 'ac')) where game_id = (select id from ref where k = 'gc2') $$,
  $$ values (null::text, true) $$, 'resposta pendente não aparece para o outro');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select is((select count(*)::int from jsonb_array_elements((public.admin_list_review_queue())->'pending') x
  where x->>'kind' = 'jogo_resposta' and x->>'id' = (select id from ref where k = 'gc2')::text), 2, 'as duas respostas pendentes são itens separados na fila');
select lives_ok($$ select public.admin_moderate_content('jogo_resposta', (select id from ref where k = 'gc2'), false, null, 'b1000000-0000-4000-8000-00000000000c') $$, 'admin aprova só a resposta de C');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select other_answer, other_in_review from public.get_icebreaker_games((select id from ref where k = 'ac')) where game_id = (select id from ref where k = 'gc2') $$,
  $$ values ('Cominho'::text, false) $$, 'resposta aprovada aparece');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select results_eq($$ select other_answer, other_in_review from public.get_icebreaker_games((select id from ref where k = 'ac')) where game_id = (select id from ref where k = 'gc2') $$,
  $$ values (null::text, true) $$, 'QA #41 P2: aprovar a resposta de C não aprova a de A');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select throws_ok($$ select public.admin_moderate_content('jogo_resposta', (select id from ref where k = 'gc2'), false, null, 'b1000000-0000-4000-8000-00000000000c') $$, 'P0001', 'content_unavailable',
  'aprovar de novo o que já está liberado não é ação (sem auditoria)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select lives_ok($$ select public.send_icebreaker((select id from ref where k = 'ad'), 'pimenta') $$, 'jogo no match A–D');
select lives_ok($$ select public.unmatch((select id from ref where k = 'ad')) $$, 'A desfaz o match com D');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select lives_ok($$ select public.block_user('b1000000-0000-4000-8000-00000000000a') $$, 'C bloqueia A');
reset role;
select results_eq($$ select (select count(*)::int from public.icebreaker_games where match_id = (select id from ref where k = 'ad')), (select count(*)::int from public.icebreaker_games where match_id = (select id from ref where k = 'ac')) $$,
  $$ values (0, 0) $$, 'desfazer match e bloqueio apagam o jogo para os dois');
update public.icebreaker_games set expires_at = now() - interval '31 days' where id = (select id from ref where k = 'g2');
select ok((private.purge_expired()->>'icebreaker_games_expired')::int = 1, 'retenção: jogo expirado sem revelação há > 30 dias é apagado');
select ok((select (metadata->'counts'->'storage') is not null from public.audit_log where action = 'retention_purge' order by id desc limit 1),
  'purge auditado com a manutenção do Storage');
select * from finish();
rollback;
