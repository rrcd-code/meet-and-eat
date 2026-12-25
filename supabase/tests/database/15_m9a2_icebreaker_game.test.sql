-- Testes do M9-A2 (pgTAP): jogo de perguntas com revelação (sem vazamento antes da revelação, limites, expiração,
-- cascatas, evidência, moderação por resposta e revisão por pessoa) e D-23 (áudio adiado: nada de áudio no esquema).
-- US-66..US-69. Dados 100% sintéticos; tempos relativos ao now() da transação.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(90);

-- ---------------------------------------------------------------- fixtures (como postgres)
-- A mulher (vê B) · B homem · B2 homem · C, D homens com match com A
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
insert into public.food_profiles (profile_id, cuisines, outing_styles, price_ranges, relationship_intent)
select id, '{frutos_do_mar,japonesa,nordestina}', '{jantar_romantico}', '{2}', 'namoro_serio' from public.profiles where id::text like 'b1000000%';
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

-- ---------------------------------------------------------------- D-23: áudio adiado (sem buckets, fila nem RPCs de áudio)
select is((select count(*)::int from storage.buckets where id in ('profile-audio', 'report-evidence')), 0, 'D-23: sem buckets de áudio');
select ok(to_regclass('private.storage_jobs') is null and to_regclass('private.audio_uploads') is null, 'D-23: sem fila de arquivos');
select ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'private')
  and p.proname in ('audio_begin_upload', 'audio_finalize', 'authorize_profile_audio', 'storage_janitor_claim',
    'storage_janitor_complete', 'admin_authorize_report_audio', 'admin_storage_status', 'kick_janitor')), 'D-23: sem RPCs de áudio');
select throws_ok($$ insert into public.like_comments (actor_id, target_id, target_kind, target_ref) values ('b1000000-0000-4000-8000-00000000000a', 'b1000000-0000-4000-8000-00000000000b', 'audio', gen_random_uuid()) $$,
  '23514', null, 'D-23: curtida não mira áudio');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.proname in ('send_icebreaker', 'answer_icebreaker', 'get_icebreaker_games',
    'on_match_closed_games', 'admin_moderate_content', 'admin_list_review_queue', 'report_user', 'admin_get_report')
  and not (p.prosecdef and array_to_string(p.proconfig, ';') = 'search_path=""')), 0, 'funções do jogo: security definer e search_path vazio');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select lives_ok($$ insert into ref (k, id) values ('rep_card', public.report_user('b1000000-0000-4000-8000-00000000000b', 'card', 'outro')) $$, 'denúncia pelo card');
reset role;
select ok((select snapshot::text from public.report_evidence where report_id = (select id from ref where k = 'rep_card') and kind = 'perfil')
  not like '%duracao%', 'D-23: cópia do perfil sem campos de áudio');
select is((select count(*)::int from public.report_evidence where report_id = (select id from ref where k = 'rep_card')), 1, 'só a cópia do perfil (sem evidência de áudio)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select ok(not ((public.admin_get_report((select id from ref where k = 'rep_card'))) ? 'audio_evidence'), 'D-23: painel sem evidência de áudio');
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
select ok(pg_get_function_result('public.get_icebreaker_games(uuid)'::regprocedure) not like '%review%',
  'GK #41 P2: leitura do jogo sem nenhum campo de moderação');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select lives_ok($$ insert into ref (k, id) values ('gc', public.send_icebreaker((select id from ref where k = 'ac'), 'pimenta')) $$, 'jogo no match A–C');
select is(public.answer_icebreaker((select id from ref where k = 'gc'), 'Até a malagueta'), 'aberta', 'A responde');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select is(public.answer_icebreaker((select id from ref where k = 'gc'), 'Resposta ofensiva de C'), 'revelada', 'C (sem revisão) responde e revela');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select throws_ok($$ select public.admin_moderate_content('jogo_resposta', (select id from ref where k = 'gc'), true, 'ofensivo') $$, 'P0001', 'content_unavailable',
  'ocultar resposta exige o autor');
select throws_ok($$ select public.admin_moderate_content('jogo_resposta', (select id from ref where k = 'gc'), true, 'x', 'b1000000-0000-4000-8000-000000000004') $$, 'P0001', 'content_unavailable',
  'autor precisa ser do match');
select lives_ok($$ select public.admin_moderate_content('jogo_resposta', (select id from ref where k = 'gc'), true, 'ofensivo', 'b1000000-0000-4000-8000-00000000000c') $$, 'admin oculta só a resposta de C');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select status, my_answer, other_answer, revealed_at is null, pending_for_me from public.get_icebreaker_games((select id from ref where k = 'ac')) where game_id = (select id from ref where k = 'gc') $$,
  $$ values ('aguardando'::text, 'Até a malagueta'::text, null::text, true, false) $$,
  'resposta oculta de C: para A é como se C nunca tivesse respondido (aguardando, sem revelação)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select results_eq($$ select status, my_answer, other_answer, revealed_at is null, pending_for_me from public.get_icebreaker_games((select id from ref where k = 'ac')) where game_id = (select id from ref where k = 'gc') $$,
  $$ values ('aguardando'::text, 'Resposta ofensiva de C'::text, null::text, true, false) $$,
  'C vê a própria resposta como enviada, sem aviso de moderação, e não vê mais a de A');
reset role;
select results_eq($$ select private.in_review('b1000000-0000-4000-8000-00000000000c'), private.in_review('b1000000-0000-4000-8000-00000000000a') $$, $$ values (true, false) $$,
  'só o autor da resposta ocultada entra em revisão');
select results_eq($$ select metadata->>'owner_id', metadata->>'admin_id', actor_id::text from public.audit_log
  where action = 'content_hidden' and entity = 'icebreaker_games' and metadata->>'kind' = 'jogo_resposta' $$,
  $$ values ('b1000000-0000-4000-8000-00000000000c'::text, 'b1000000-0000-4000-8000-000000000009'::text, 'b1000000-0000-4000-8000-000000000009'::text) $$, 'auditoria com o autor e o admin');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('jogo_resposta', (select id from ref where k = 'g1'), true, 'teste de revisão', 'b1000000-0000-4000-8000-00000000000a') $$,
  'admin oculta uma resposta de A (A entra em revisão)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select lives_ok($$ insert into ref (k, id) values ('gc2', public.send_icebreaker((select id from ref where k = 'ac'), 'tempero')) $$, 'C envia uma pergunta a A');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is(public.answer_icebreaker((select id from ref where k = 'gc2'), 'Coentro sempre'), 'aberta', 'A em revisão responde: mesmo retorno de sempre');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select results_eq($$ select status, my_answer, other_answer, revealed_at is null, pending_for_me, sent_by_me from public.get_icebreaker_games((select id from ref where k = 'ac')) where game_id = (select id from ref where k = 'gc2') $$,
  $$ values ('aguardando'::text, null::text, null::text, true, true, true) $$,
  'GK #41 P2: resposta pendente de A é, para C, igual a "A ainda não respondeu" (inclui "1 pergunta para você")');
select is(public.answer_icebreaker((select id from ref where k = 'gc2'), 'Cominho'), 'aberta', 'C (em revisão) responde: não revela, retorno igual a esperar o outro');
select results_eq($$ select status, my_answer, other_answer, revealed_at is null, pending_for_me from public.get_icebreaker_games((select id from ref where k = 'ac')) where game_id = (select id from ref where k = 'gc2') $$,
  $$ values ('aguardando'::text, 'Cominho'::text, null::text, true, false) $$, 'C não vê a resposta de A antes da aprovação');
select throws_ok($$ select public.send_icebreaker((select id from ref where k = 'ac'), 'bebida_combina') $$, 'P0001', 'game_limit',
  'jogo com resposta pendente segue aberto para quem enviou (como se o outro não tivesse respondido)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select status, my_answer, other_answer, revealed_at is null, pending_for_me from public.get_icebreaker_games((select id from ref where k = 'ac')) where game_id = (select id from ref where k = 'gc2') $$,
  $$ values ('aguardando'::text, 'Coentro sempre'::text, null::text, true, false) $$,
  'A (pendente) vê só a própria resposta como enviada, sem aviso de moderação e sem a de C');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select is((select count(*)::int from jsonb_array_elements((public.admin_list_review_queue())->'pending') x
  where x->>'kind' = 'jogo_resposta' and x->>'id' = (select id from ref where k = 'gc2')::text), 2, 'admin vê as duas respostas pendentes como itens separados');
select lives_ok($$ select public.admin_moderate_content('jogo_resposta', (select id from ref where k = 'gc2'), false, null, 'b1000000-0000-4000-8000-00000000000c') $$, 'admin aprova só a de C');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select status, my_answer, other_answer, revealed_at is null, pending_for_me from public.get_icebreaker_games((select id from ref where k = 'ac')) where game_id = (select id from ref where k = 'gc2') $$,
  $$ values ('aguardando'::text, 'Coentro sempre'::text, null::text, true, false) $$, 'aprovar só uma não revela (a de A segue pendente)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('jogo_resposta', (select id from ref where k = 'gc2'), false, null, 'b1000000-0000-4000-8000-00000000000a') $$, 'admin aprova a de A');
select throws_ok($$ select public.admin_moderate_content('jogo_resposta', (select id from ref where k = 'gc2'), false, null, 'b1000000-0000-4000-8000-00000000000c') $$, 'P0001', 'content_unavailable',
  'aprovar de novo o que já está liberado não é ação (sem auditoria)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select status, my_answer, other_answer, revealed_at is null, pending_for_me from public.get_icebreaker_games((select id from ref where k = 'ac')) where game_id = (select id from ref where k = 'gc2') $$,
  $$ values ('revelada'::text, 'Coentro sempre'::text, 'Cominho'::text, false, false) $$, 'as duas liberadas: revela para os dois');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select results_eq($$ select status, other_answer from public.get_icebreaker_games((select id from ref where k = 'ac')) where game_id = (select id from ref where k = 'gc2') $$,
  $$ values ('revelada'::text, 'Coentro sempre'::text) $$, 'e C vê a de A ao mesmo tempo');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select lives_ok($$ insert into ref (k, id) values ('rep_c', public.report_user('b1000000-0000-4000-8000-00000000000c', 'chat', 'assedio')) $$, 'A denuncia C pelo chat');
reset role;
select ok((select snapshot::text from public.report_evidence where report_id = (select id from ref where k = 'rep_c') and kind = 'jogo') not like '%ofensiva%',
  'denúncia segue a revelação: resposta oculta (não revelada) do outro não é copiada');
update public.icebreaker_games set expires_at = now() - interval '1 second' where id = (select id from ref where k = 'gc');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select results_eq($$ select status, other_answer from public.get_icebreaker_games((select id from ref where k = 'ac')) where game_id = (select id from ref where k = 'gc') $$,
  $$ values ('expirada'::text, null::text) $$, 'jogo com resposta oculta expira normalmente, sem revelação');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('jogo_resposta', (select id from ref where k = 'gc'), false, null, 'b1000000-0000-4000-8000-00000000000c') $$, 'admin aprova depois do prazo');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select status, other_answer from public.get_icebreaker_games((select id from ref where k = 'ac')) where game_id = (select id from ref where k = 'gc') $$,
  $$ values ('expirada'::text, null::text) $$, 'aprovada depois do prazo: continua expirada (sem revelação)');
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
select ok((select (metadata->'counts' ? 'icebreaker_games_expired') from public.audit_log where action = 'retention_purge' order by id desc limit 1),
  'purge auditado com a contagem dos jogos');
select * from finish();
rollback;
