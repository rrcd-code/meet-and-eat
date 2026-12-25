-- Testes do M9-A1 (pgTAP): intenção com 4 valores e amizade isolada, respostas no perfil, detalhes com
-- visibilidade por campo, filtro de intenção, limite diário (fuso de Recife), curtida com comentário, feed,
-- moderação do admin, denúncia com cópia do perfil e exclusão. US-52, US-55..US-65, US-70. Dados sintéticos.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(218);

-- ---------------------------------------------------------------- fixtures (como postgres)
-- A mulher namoro (quem vê) · B homem namoro · C homem casual · D homem ainda_descobrindo · H homem namoro (bloqueia)
-- F mulher amizade · G homem amizade · G2 homem amizade que busca homens · O operador · Z admin · P pendente
-- X homem namoro (exclusão) · L mulher longe com 26 homens T (limite diário) · Y mulher longe (dia anterior)
insert into auth.users (id, email) values
  ('a1000000-0000-4000-8000-00000000000a', 'm9a1-0@example.test'),
  ('a1000000-0000-4000-8000-00000000000b', 'm9a1-1@example.test'),
  ('a1000000-0000-4000-8000-00000000000c', 'm9a1-2@example.test'),
  ('a1000000-0000-4000-8000-00000000000d', 'm9a1-3@example.test'),
  ('a1000000-0000-4000-8000-00000000000f', 'm9a1-4@example.test'),
  ('a1000000-0000-4000-8000-000000000007', 'm9a1-5@example.test'),
  ('a1000000-0000-4000-8000-000000000072', 'm9a1-6@example.test'),
  ('a1000000-0000-4000-8000-000000000008', 'm9a1-7@example.test'),
  ('a1000000-0000-4000-8000-000000000001', 'm9a1-8@example.test'),
  ('a1000000-0000-4000-8000-000000000009', 'm9a1-9@example.test'),
  ('a1000000-0000-4000-8000-000000000010', 'm9a1-10@example.test'),
  ('a1000000-0000-4000-8000-000000000011', 'm9a1-11@example.test'),
  ('a1000000-0000-4000-8000-000000000012', 'm9a1-12@example.test'),
  ('a1000000-0000-4000-8000-000000000013', 'm9a1-13@example.test'),
  ('a1000000-0000-4000-8000-000000000014', 'm9a1-14@example.test'),
  ('a2000000-0000-4000-8000-000000000001', 'm9a1-15@example.test'),
  ('a2000000-0000-4000-8000-000000000002', 'm9a1-16@example.test'),
  ('a2000000-0000-4000-8000-000000000003', 'm9a1-17@example.test'),
  ('a2000000-0000-4000-8000-000000000004', 'm9a1-18@example.test'),
  ('a2000000-0000-4000-8000-000000000005', 'm9a1-19@example.test'),
  ('a2000000-0000-4000-8000-000000000006', 'm9a1-20@example.test'),
  ('a2000000-0000-4000-8000-000000000007', 'm9a1-21@example.test'),
  ('a2000000-0000-4000-8000-000000000008', 'm9a1-22@example.test'),
  ('a2000000-0000-4000-8000-000000000009', 'm9a1-23@example.test'),
  ('a2000000-0000-4000-8000-000000000010', 'm9a1-24@example.test'),
  ('a2000000-0000-4000-8000-000000000011', 'm9a1-25@example.test'),
  ('a2000000-0000-4000-8000-000000000012', 'm9a1-26@example.test'),
  ('a2000000-0000-4000-8000-000000000013', 'm9a1-27@example.test'),
  ('a2000000-0000-4000-8000-000000000014', 'm9a1-28@example.test'),
  ('a2000000-0000-4000-8000-000000000015', 'm9a1-29@example.test'),
  ('a2000000-0000-4000-8000-000000000016', 'm9a1-30@example.test'),
  ('a2000000-0000-4000-8000-000000000017', 'm9a1-31@example.test'),
  ('a2000000-0000-4000-8000-000000000018', 'm9a1-32@example.test'),
  ('a2000000-0000-4000-8000-000000000019', 'm9a1-33@example.test'),
  ('a2000000-0000-4000-8000-000000000020', 'm9a1-34@example.test'),
  ('a2000000-0000-4000-8000-000000000021', 'm9a1-35@example.test'),
  ('a2000000-0000-4000-8000-000000000022', 'm9a1-36@example.test'),
  ('a2000000-0000-4000-8000-000000000023', 'm9a1-37@example.test'),
  ('a2000000-0000-4000-8000-000000000024', 'm9a1-38@example.test'),
  ('a2000000-0000-4000-8000-000000000025', 'm9a1-39@example.test'),
  ('a2000000-0000-4000-8000-000000000026', 'm9a1-40@example.test');
update public.profiles set status = 'active', display_name = 'Pessoa M9' where id::text like 'a_000000%';
update public.profiles set status = 'pending_onboarding' where id = 'a1000000-0000-4000-8000-000000000010';
update public.profiles set platform_role = 'restaurant_operator' where id = 'a1000000-0000-4000-8000-000000000001';
update public.profiles set platform_role = 'admin' where id = 'a1000000-0000-4000-8000-000000000009';
insert into public.consents (profile_id, type, version)
select id, 'genero_preferencia', 'v1' from public.profiles where id::text like 'a_000000%';
update public.profile_private set birth_date = '1995-01-01', radius_km = 10, lat_rounded = -8.12, lng_rounded = -34.90,
  gender = 'homem', seeking = '{mulher}' where profile_id::text like 'a_000000%';
update public.profile_private set gender = 'mulher', seeking = '{homem}' where profile_id in ('a1000000-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-00000000000f', 'a1000000-0000-4000-8000-000000000012', 'a1000000-0000-4000-8000-000000000013');
update public.profile_private set seeking = '{homem}' where profile_id = 'a1000000-0000-4000-8000-000000000072';
update public.profile_private set lat_rounded = -7.10, lng_rounded = -34.84
  where profile_id in ('a1000000-0000-4000-8000-000000000012', 'a1000000-0000-4000-8000-000000000013', 'a1000000-0000-4000-8000-000000000014') or profile_id::text like 'a2000000%';
insert into public.food_profiles (profile_id, cuisines, outing_styles, price_ranges, relationship_intent)
select id, '{frutos_do_mar,japonesa,nordestina}', '{jantar_romantico}', '{2}', 'namoro_serio'
from public.profiles where id::text like 'a_000000%' and id <> 'a1000000-0000-4000-8000-000000000010';
update public.food_profiles set relationship_intent = 'casual' where profile_id = 'a1000000-0000-4000-8000-00000000000c';
update public.food_profiles set relationship_intent = 'ainda_descobrindo' where profile_id = 'a1000000-0000-4000-8000-00000000000d';
update public.food_profiles set relationship_intent = 'amizade' where profile_id in ('a1000000-0000-4000-8000-00000000000f', 'a1000000-0000-4000-8000-000000000007', 'a1000000-0000-4000-8000-000000000072');
insert into public.availability (profile_id, weekday, period)
select id, 5, 'noite' from public.profiles where id::text like 'a_000000%' and id <> 'a1000000-0000-4000-8000-000000000010';
insert into storage.objects (bucket_id, name) values ('profile-photos', 'a1000000-0000-4000-8000-00000000000a/a.jpg'), ('profile-photos', 'a1000000-0000-4000-8000-00000000000b/b.jpg'),
  ('profile-photos', 'a1000000-0000-4000-8000-000000000012/l.jpg');
insert into public.profile_photos (id, profile_id, path, position) values
  ('a3000000-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-00000000000a/a.jpg', 0),
  ('a3000000-0000-4000-8000-00000000000b', 'a1000000-0000-4000-8000-00000000000b', 'a1000000-0000-4000-8000-00000000000b/b.jpg', 0),
  ('a3000000-0000-4000-8000-000000000012', 'a1000000-0000-4000-8000-000000000012', 'a1000000-0000-4000-8000-000000000012/l.jpg', 0);
create temp table ref (k text primary key, id uuid);
grant select on ref to authenticated;

-- ---------------------------------------------------------------- intenção (US-55)
select results_eq($$ select enum_range(null::public.relationship_intent)::text $$,
  $$ values ('{namoro_serio,casual,amizade,ainda_descobrindo}'::text) $$, 'intenção tem os 4 valores novos');
update public.food_profiles set intent_confirm_needed = true where profile_id in ('a1000000-0000-4000-8000-00000000000b', 'a1000000-0000-4000-8000-00000000000c');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select throws_ok($$ update public.food_profiles set intent_confirm_needed = false where profile_id = (select auth.uid()) $$,
  '42501', null, 'usuário não mexe direto na marca de confirmação');
select throws_ok($$ select public.confirm_relationship_intent('conhecer_pessoas') $$, 'P0001', 'invalid_option', 'valor antigo é recusado');
select lives_ok($$ select public.confirm_relationship_intent('namoro_serio') $$, 'confirma a intenção atual');
select results_eq($$ select (public.get_my_profile_extras()->>'intent_confirm_needed')::boolean $$, $$ values (false) $$,
  'confirmação limpa a marca');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select lives_ok($$ update public.food_profiles set relationship_intent = 'ainda_descobrindo' where profile_id = (select auth.uid()) $$,
  'mudar a intenção pelo app (coluna liberada)');
select results_eq($$ select intent_confirm_needed from public.food_profiles $$, $$ values (false) $$, 'mudar a intenção também confirma');
select lives_ok($$ update public.food_profiles set relationship_intent = 'casual' where profile_id = (select auth.uid()) $$, 'volta para casual');
reset role;
select is((private.compute_score('a1000000-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-00000000000b')->>'score')::int, 100, 'score: mesma intenção = 1 (perfis idênticos → 100)');
select is((private.compute_score('a1000000-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-00000000000d')->>'score')::int, 92, 'score: ainda_descobrindo × namoro_serio = 0,5 (paridade com o shared; M14-B R-P5: faixa oculta sai, 82,5/90)');
select is((private.compute_score('a1000000-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-00000000000c')->>'score')::int, 83, 'score: namoro_serio × casual = 0 (M14-B R-P5: 75/90)');
select is((private.compute_score('a1000000-0000-4000-8000-00000000000f', 'a1000000-0000-4000-8000-000000000007')->>'score')::int, 100, 'score: amizade × amizade = 1');
-- ---------------------------------------------------------------- respostas no perfil (US-52)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is((select count(*)::int from public.catalog_profile_prompts), 21, 'catálogo de perguntas com as 21 da lista (§3)');
select lives_ok($$ select public.save_profile_prompt('comida_conforto', '  Feijoada   da minha avó  ') $$, 'responde a 1ª pergunta');
select results_eq($$ select position::int, answer_text from public.profile_prompt_answers $$, $$ values (1, 'Feijoada da minha avó') $$,
  'resposta aparada e na posição 1');
select throws_ok($$ select public.save_profile_prompt('comida_conforto', 'Outra resposta') $$, 'P0001', 'prompt_duplicate', 'mesma pergunta duas vezes');
select throws_ok($$ select public.save_profile_prompt('regra_mesa', 'a') $$, 'P0001', 'answer_invalid', 'resposta com 1 caractere');
select throws_ok($$ select public.save_profile_prompt('regra_mesa', repeat('x', 201)) $$, 'P0001', 'answer_invalid', 'resposta com 201 caracteres');
select lives_ok($$ select public.save_profile_prompt('regra_mesa', repeat('y', 200)) $$, 'resposta com 200 caracteres é aceita');
select throws_ok($$ select public.save_profile_prompt('cozinho_bem', '    ') $$, 'P0001', 'answer_invalid', 'resposta só com espaços');
select throws_ok($$ select public.save_profile_prompt('cozinho_bem', 'me chama no @ana') $$, 'P0001', 'answer_not_allowed', 'resposta com @');
select throws_ok($$ select public.save_profile_prompt('cozinho_bem', 'liga 81 9999 8888') $$, 'P0001', 'answer_not_allowed', 'resposta com telefone');
select throws_ok($$ select public.save_profile_prompt('cozinho_bem', 'veja ana.com.br') $$, 'P0001', 'answer_not_allowed', 'resposta com domínio');
select throws_ok($$ select public.save_profile_prompt('nao_existe', 'Qualquer coisa') $$, 'P0001', 'question_unavailable', 'pergunta fora do catálogo');
select lives_ok($$ select public.save_profile_prompt('cozinho_bem', 'Moqueca de peixe') $$, '3ª resposta');
select throws_ok($$ select public.save_profile_prompt('piquenique', 'Queijo coalho') $$, 'P0001', 'prompt_limit', '4ª resposta é recusada');
select throws_ok($$ insert into public.profile_prompt_answers (profile_id, prompt_key, position, kind, answer_text)
  values (auth.uid(), 'piquenique', 3, 'texto', 'Direto na tabela') $$, '42501', null, 'sem insert direto');
select throws_ok($$ update public.profile_prompt_answers set answer_text = 'mudou' $$, '42501', null, 'sem update direto');
select throws_ok($$ select hidden_note from public.profile_prompt_answers $$, '42501', null, 'nota da moderação não é legível pelo dono');
reset role;
update public.catalog_profile_prompts set active = false where key = 'regra_mesa';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select lives_ok($$ select public.save_profile_prompt('regra_mesa', 'Nunca dividir a sobremesa',
  (select id from public.profile_prompt_answers where prompt_key = 'regra_mesa')) $$, 'editar resposta de pergunta inativa mantendo a pergunta');
select results_eq($$ select count(*)::int from public.catalog_profile_prompts where key = 'regra_mesa' $$, $$ values (0) $$,
  'pergunta inativa some do catálogo para o usuário');
select lives_ok($$ select public.reorder_profile_prompts(array(select id from public.profile_prompt_answers order by position desc)) $$,
  'reordena as respostas');
select results_eq($$ select prompt_key from public.profile_prompt_answers order by position $$,
  $$ values ('cozinho_bem'), ('regra_mesa'), ('comida_conforto') $$, 'nova ordem gravada');
select throws_ok($$ select public.reorder_profile_prompts(array(select id from public.profile_prompt_answers limit 2)) $$,
  '22023', null, 'reordenar exige todas as respostas');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select lives_ok($$ select public.save_profile_prompt('comida_rua', 'Acarajé na praia') $$, 'B responde');
select results_eq($$ select count(*)::int from public.profile_prompt_answers where profile_id <> auth.uid() $$, $$ values (0) $$,
  'B não lê respostas de A pela tabela');
select throws_ok($$ select public.save_profile_prompt('comida_rua', 'Editar de outra pessoa', gen_random_uuid()) $$,
  'P0001', 'answer_unavailable', 'não edita resposta que não é sua');
select throws_ok($$ select public.delete_profile_prompt((select id from public.profile_prompt_answers limit 1)) $$,
  'P0001', 'prompt_required', 'perfil ativo não fica sem resposta em texto');
reset role;
select throws_ok($$ insert into public.profile_prompt_answers (profile_id, prompt_key, position, kind, answer_text)
  values ('a1000000-0000-4000-8000-00000000000b', 'piquenique', 2, 'audio', 'x') $$, '23514', null, 'D-23: resposta em áudio não existe (só texto)');
insert into public.profile_prompt_answers (profile_id, prompt_key, position, kind, answer_text)
  values ('a1000000-0000-4000-8000-00000000000b', 'piquenique', 2, 'texto', 'Queijo coalho e caldinho');
select ok(not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profile_prompt_answers'
  and column_name in ('audio_path', 'audio_duration_ms')), 'D-23: colunas de áudio removidas');
select ok(pg_get_function_result('public.get_discovery_feed(int)'::regprocedure) not like '%audio%', 'D-23: feed sem campo de áudio');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000010","role":"authenticated"}', true);
select lives_ok($$ select public.save_profile_prompt('comida_rua', 'Tapioca') $$, 'pendente responde');
select lives_ok($$ select public.delete_profile_prompt((select id from public.profile_prompt_answers)) $$,
  'no onboarding pode apagar a única resposta');
-- ---------------------------------------------------------------- detalhes (US-56..US-60)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select lives_ok($$ select public.set_profile_details('{"drinking":"as_vezes","smoking":"nunca","exercise":"frequente",
  "height_cm":180,"sign":"leao","children_plans":"talvez_futuro","profession":"Cozinheiro","education":"superior"}',
  array['height_cm']) $$, 'B preenche os detalhes e oculta a altura');
select throws_ok($$ select public.set_profile_details('{"drinking":"diario"}') $$, 'P0001', 'invalid_option', 'bebida fora da lista');
select throws_ok($$ select public.set_profile_details('{"religion":"x"}') $$, 'P0001', 'invalid_option', 'campo desconhecido (sem religião)');
select throws_ok($$ select public.set_profile_details('{"sign":"ofiuco"}') $$, 'P0001', 'invalid_option', 'signo fora da lista');
select throws_ok($$ select public.set_profile_details('{"children_plans":"talvez"}') $$, 'P0001', 'invalid_option', 'planos fora da lista');
select throws_ok($$ select public.set_profile_details('{"education":"doutorado"}') $$, 'P0001', 'invalid_option', 'escolaridade fora da lista');
select throws_ok($$ select public.set_profile_details('{"smoking":1}') $$, 'P0001', 'invalid_option', 'tipo errado vira invalid_option');
select throws_ok($$ select public.set_profile_details('{"height_cm":119}') $$, 'P0001', 'height_invalid', 'altura 119');
select throws_ok($$ select public.set_profile_details('{"height_cm":231}') $$, 'P0001', 'height_invalid', 'altura 231');
select throws_ok($$ select public.set_profile_details('{"height_cm":170.5}') $$, 'P0001', 'height_invalid', 'altura fracionada');
select throws_ok($$ select public.set_profile_details('{"height_cm":"180"}') $$, 'P0001', 'height_invalid', 'altura como texto');
select throws_ok($$ select public.set_profile_details('{"profession":"X"}') $$, 'P0001', 'profession_invalid', 'profissão com 1 caractere');
select throws_ok($$ select public.set_profile_details(jsonb_build_object('profession', repeat('p', 41))) $$, 'P0001', 'profession_invalid', 'profissão com 41');
select throws_ok($$ select public.set_profile_details('{"profession":"chef insta chefbruno"}') $$, 'P0001', 'answer_not_allowed', 'profissão com contato');
select throws_ok($$ select public.set_profile_details('{}', array['peso']) $$, 'P0001', 'invalid_option', 'visibilidade de campo desconhecido');
select results_eq($$ select height_cm::int, profession, hidden_fields::text from public.profile_details $$,
  $$ values (180, 'Cozinheiro', '{height_cm}') $$, 'recusas não mudaram nada');
select throws_ok($$ update public.profile_details set profession = 'Direto' $$, '42501', null, 'sem update direto nos detalhes');
select throws_ok($$ select profession_hidden_note from public.profile_details $$, '42501', null, 'nota da moderação da profissão não é legível');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
select lives_ok($$ select public.set_profile_details('{"height_cm":120}') $$, 'altura 120 (limite)');
select lives_ok($$ select public.set_profile_details('{"height_cm":230}') $$, 'altura 230 (limite)');
-- ---------------------------------------------------------------- visibilidade (US-60, US-61)
reset role;
insert into ref select 'b_text', id from public.profile_prompt_answers where profile_id = 'a1000000-0000-4000-8000-00000000000b' and prompt_key = 'comida_rua';
insert into ref select 'a_any', id from public.profile_prompt_answers where profile_id = 'a1000000-0000-4000-8000-00000000000a' order by position limit 1;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select intent, details ? 'height_cm', details->>'profession', details->>'drinking'
  from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-00000000000b' $$,
  $$ values ('namoro_serio', false, 'Cozinheiro', 'as_vezes') $$, 'feed: intenção sempre, campo oculto ausente, demais visíveis');
select results_eq($$ select jsonb_array_length(prompts), prompts->1->>'kind', (prompts->1) ? 'duration_ms', (public.get_profile_card('a1000000-0000-4000-8000-00000000000b')) ? 'has_audio'
  from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-00000000000b' $$,
  $$ values (2, 'texto', false, false) $$, 'D-23: respostas só em texto; card e feed sem nada de áudio');
select results_eq($$ select photos->0->>'id' from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-00000000000b' $$,
  $$ values ('a3000000-0000-4000-8000-00000000000b') $$, 'feed traz id das fotos (alvo de "curtir isto")');
select results_eq($$ select (public.get_profile_card('a1000000-0000-4000-8000-00000000000b'))->'details' ? 'height_cm' $$, $$ values (false) $$,
  'card detalhado também esconde o campo oculto');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('profissao', 'a1000000-0000-4000-8000-00000000000b', true, 'profissão com piada ofensiva') $$, 'admin oculta a profissão de B');
select lives_ok($$ select public.admin_moderate_content('resposta', (select id from ref where k = 'b_text'), true, 'texto impróprio') $$,
  'admin oculta a resposta em texto de B');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select details ? 'profession', jsonb_array_length(prompts) from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-00000000000b' $$,
  $$ values (false, 1) $$, 'conteúdo oculto pela moderação não sai no feed');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select results_eq($$ select (public.get_my_profile_extras()->>'profession_hidden_by_moderation')::boolean,
  (select bool_or((p->>'hidden_by_moderation')::boolean) from jsonb_array_elements(public.get_my_profile_extras()->'prompts') p),
  public.get_my_profile_extras()::text like '%profissão com piada%' $$,
  $$ values (true, true, false) $$, 'autor vê "oculto pela moderação" sem a nota do admin');
select lives_ok($$ select public.set_profile_details('{"drinking":"as_vezes","height_cm":181,"profession":"Cozinheiro."}') $$, 'B troca a profissão (só um ponto) sem p_hidden');
select lives_ok($$ select public.save_profile_prompt('comida_rua', 'Acarajé na praia.', (select id from public.profile_prompt_answers where prompt_key = 'comida_rua')) $$,
  'B edita a resposta oculta (só um ponto)');
select results_eq($$ select (public.get_my_profile_extras()->>'profession_hidden_by_moderation')::boolean,
  (select bool_or((p->>'hidden_by_moderation')::boolean) from jsonb_array_elements(public.get_my_profile_extras()->'prompts') p),
  public.get_my_profile_extras()->'hidden_fields' $$,
  $$ values (true, true, '["height_cm"]'::jsonb) $$, 'edição não tira a ocultação da moderação; sem p_hidden a visibilidade fica como estava');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select details ? 'profession', details ? 'height_cm', jsonb_array_length(prompts) from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-00000000000b' $$,
  $$ values (false, false, 1) $$, 'QA #40 P1: profissão e resposta editadas continuam ocultas para os outros; altura segue oculta');
select results_eq($$ select (public.get_profile_card('a1000000-0000-4000-8000-00000000000b'))->'details' ? 'profession', jsonb_array_length((public.get_profile_card('a1000000-0000-4000-8000-00000000000b'))->'prompts') $$,
  $$ values (false, 1) $$, 'card detalhado também não reexibe');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select lives_ok($$ select public.set_profile_details('{"drinking":"as_vezes","profession":"Chef de cozinha"}', '{}') $$, 'B religa tudo explicitamente');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select details ? 'profession', details ? 'height_cm', details->>'drinking' from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-00000000000b' $$,
  $$ values (false, false, 'as_vezes') $$, 'p_hidden vazio mostra os campos; profissão segue oculta pela moderação; altura ausente = vazia');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select public.get_profile_card('a1000000-0000-4000-8000-00000000000b') $$, 'P0001', 'profile_unavailable', 'operador de restaurante não vê card');
select throws_ok($$ select * from public.get_discovery_feed() $$, '42501', null, 'operador não tem feed');
select throws_ok($$ select public.get_my_profile_extras() $$, '42501', null, 'operador não usa RPC de perfil');
select throws_ok($$ select public.save_profile_prompt('comida_rua', 'Operador') $$, '42501', null, 'operador não responde perguntas');
reset role;
select ok(not has_function_privilege('anon', 'public.get_profile_card(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.interact(uuid, public.interaction_type, text, uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.save_profile_prompt(text, text, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.get_discovery_feed(int)', 'execute'), 'anon não executa as RPCs novas');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and p.proname in ('save_profile_prompt', 'delete_profile_prompt', 'reorder_profile_prompts',
    'set_profile_details', 'confirm_relationship_intent', 'set_discovery_intent_filter', 'get_profile_card', 'get_like_quota',
    'get_match_like_comments', 'get_my_profile_extras', 'admin_get_profile_content', 'admin_moderate_content', 'interact',
    'get_discovery_feed', 'profile_public_card', 'intent_group_ok', 'eligible_base', 'within_radius', 'like_target_exists')
  and not (p.prosecdef and array_to_string(p.proconfig, ';') = 'search_path=""')), 0,
  'todas as funções novas são security definer com search_path vazio');
-- ---------------------------------------------------------------- amizade isolada (C-7)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000f","role":"authenticated"}', true);
select results_eq($$ select array_agg(profile_id order by profile_id)::text from public.get_discovery_feed() $$,
  $$ values ('{a1000000-0000-4000-8000-000000000007}'::text) $$, 'amizade só vê amizade (e o "quero conhecer" continua: G2 fora)');
select lives_ok($$ select public.set_discovery_intent_filter('{namoro_serio}') $$, 'amizade grava filtro (ignorado)');
select ok(exists (select 1 from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-000000000007'), 'filtro não se aplica a quem é amizade');
select throws_ok($$ select public.interact('a1000000-0000-4000-8000-00000000000b', 'like') $$, '42501', 'target not available', 'amizade não curte namoro pela API (erro neutro)');
select throws_ok($$ select public.get_profile_card('a1000000-0000-4000-8000-00000000000b') $$, 'P0001', 'profile_unavailable', 'amizade não abre card de namoro');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select ok(not exists (select 1 from public.get_discovery_feed() where profile_id in ('a1000000-0000-4000-8000-000000000007', 'a1000000-0000-4000-8000-000000000072')), 'namoro não vê amizade');
select throws_ok($$ select public.interact('a1000000-0000-4000-8000-000000000007', 'like') $$, '42501', 'target not available', 'namoro não curte amizade pela API (erro neutro)');
select throws_ok($$ select public.interact('a2000000-0000-4000-8000-000000000001', 'like') $$, '42501', 'target not available',
  'QA #40 P2: fora do raio dá exatamente o mesmo erro (não revela grupo nem proximidade)');
select throws_ok($$ select public.interact('a1000000-0000-4000-8000-000000000072', 'pass') $$, '42501', 'target not available', 'passar também: mesmo erro neutro');
select throws_ok($$ select public.interact('a1000000-0000-4000-8000-000000000001', 'like') $$, '42501', 'target not available',
  'fora das regras por outro motivo: erro antigo');
select lives_ok($$ select public.interact('a1000000-0000-4000-8000-00000000000c', 'like') $$, 'A curte C');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select results_eq($$ select public.interact('a1000000-0000-4000-8000-00000000000a', 'like') is not null $$, $$ values (true) $$, 'A e C dão match');
select lives_ok($$ select public.confirm_relationship_intent('amizade') $$, 'C muda para amizade depois do match');
select ok(exists (select 1 from public.get_my_matches() where other_id = 'a1000000-0000-4000-8000-00000000000a'), 'match existente continua');
select ok((public.get_profile_card('a1000000-0000-4000-8000-00000000000a')) ? 'intent', 'no match ativo, o card continua visível');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.set_discovery_intent_filter('{amizade}') $$, 'P0001', 'invalid_option', 'filtro não aceita amizade');
select throws_ok($$ select public.set_discovery_intent_filter('{qualquer}') $$, 'P0001', 'invalid_option', 'filtro com valor fora da lista');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_clear_review('a1000000-0000-4000-8000-00000000000b', 'revisado') $$, 'admin encerra a revisão de B');
-- ---------------------------------------------------------------- curtida com comentário e ordem do feed (US-64, US-65)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select throws_ok($$ select public.interact('a1000000-0000-4000-8000-00000000000a', 'like', null, null, 'Oi!') $$, 'P0001', 'invalid_option', 'comentário sem alvo');
select throws_ok($$ select public.interact('a1000000-0000-4000-8000-00000000000a', 'like', 'foto', 'a3000000-0000-4000-8000-00000000000b') $$, 'P0001', 'like_target_invalid', 'foto de outra pessoa');
select throws_ok($$ select public.interact('a1000000-0000-4000-8000-00000000000a', 'like', 'video', 'a3000000-0000-4000-8000-00000000000a') $$, 'P0001', 'invalid_option', 'tipo de alvo fora da lista');
select throws_ok($$ select public.interact('a1000000-0000-4000-8000-00000000000a', 'like', 'audio', 'a3000000-0000-4000-8000-00000000000a') $$, 'P0001', 'invalid_option', 'D-23: curtir áudio não existe');
select throws_ok($$ select public.interact('a1000000-0000-4000-8000-00000000000a', 'like', 'foto', 'a3000000-0000-4000-8000-00000000000a', repeat('c', 141)) $$, 'P0001', 'comment_invalid', 'comentário com 141');
select throws_ok($$ select public.interact('a1000000-0000-4000-8000-00000000000a', 'like', 'foto', 'a3000000-0000-4000-8000-00000000000a', 'meu zap 81999998888') $$, 'P0001', 'answer_not_allowed', 'comentário com contato');
select throws_ok($$ select public.interact('a1000000-0000-4000-8000-00000000000a', 'pass', null, null, 'tchau') $$, '22023', null, 'passar não leva comentário');
select is((select count(*)::int from public.interactions where actor_id = 'a1000000-0000-4000-8000-00000000000b'), 0, 'recusas não gravaram nada');
select lives_ok($$ select public.interact('a1000000-0000-4000-8000-00000000000a', 'like', 'foto', 'a3000000-0000-4000-8000-00000000000a', repeat('c', 140)) $$, 'B curte a foto de A com comentário de 140');
select results_eq($$ select (public.get_like_quota()->>'used')::int $$, $$ values (1) $$, 'curtida com comentário conta 1');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
select lives_ok($$ select public.interact('a1000000-0000-4000-8000-00000000000a', 'like', 'resposta',
  (select (p->>'id')::uuid from public.get_discovery_feed() f, jsonb_array_elements(f.prompts) p where f.profile_id = 'a1000000-0000-4000-8000-00000000000a' and p->>'prompt_key' = 'comida_conforto'),
  'Também amo feijoada') $$, 'D curte uma resposta de A com comentário');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000008","role":"authenticated"}', true);
select lives_ok($$ select public.interact('a1000000-0000-4000-8000-00000000000a', 'like', 'foto', 'a3000000-0000-4000-8000-00000000000a') $$, 'H curte a foto de A sem comentário');
reset role;
update public.like_comments set created_at = now() - interval '2 hours' where actor_id = 'a1000000-0000-4000-8000-00000000000d';
update public.like_comments set created_at = now() - interval '1 hour' where actor_id = 'a1000000-0000-4000-8000-00000000000b';
select is((private.compute_score('a1000000-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-00000000000d')->>'score')::int < (private.compute_score('a1000000-0000-4000-8000-00000000000a', 'a1000000-0000-4000-8000-000000000008')->>'score')::int, true,
  'pré-condição: H tem score maior que D');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select profile_id from public.get_discovery_feed() limit 2 $$,
  $$ values ('a1000000-0000-4000-8000-00000000000d'::uuid), ('a1000000-0000-4000-8000-00000000000b'::uuid) $$, 'curtidas com comentário primeiro, a mais antiga primeiro (C-8)');
select results_eq($$ select liked_me->>'comment', liked_me->>'target_kind', (liked_me->>'target_removed')::boolean
  from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-00000000000d' $$, $$ values ('Também amo feijoada', 'resposta', false) $$,
  'card mostra o comentário e o alvo destacado');
select results_eq($$ select liked_me is null from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-000000000008' $$, $$ values (true) $$,
  'curtida sem comentário não vai para a frente nem mostra nada');
select lives_ok($$ select public.set_discovery_intent_filter('{ainda_descobrindo}') $$, 'A liga o filtro só ainda_descobrindo');
select results_eq($$ select array_agg(profile_id)::text from public.get_discovery_feed() $$, $$ values ('{a1000000-0000-4000-8000-00000000000d}'::text) $$,
  'com filtro: comentário de B (fora do filtro) não aparece; só D');
select lives_ok($$ select public.set_discovery_intent_filter('{}') $$, 'A desliga o filtro');
select ok(exists (select 1 from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-00000000000b' and liked_me is not null), 'filtro desligado: B volta com o comentário');
select lives_ok($$ select public.delete_profile_prompt((select id from public.profile_prompt_answers where prompt_key = 'comida_conforto')) $$,
  'A apaga a resposta comentada');
select results_eq($$ select (liked_me->>'target_removed')::boolean from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-00000000000d' $$,
  $$ values (true) $$, 'alvo removido: "conteúdo removido"');
select results_eq($$ select position::int from public.profile_prompt_answers order by position $$, $$ values (1), (2) $$,
  'posições reorganizadas após excluir');
reset role;
insert into ref select 'b_comment', id from public.like_comments where actor_id = 'a1000000-0000-4000-8000-00000000000b';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('comentario', (select id from ref where k = 'b_comment'), true, 'assédio') $$,
  'admin oculta o comentário de B');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select liked_me is null from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-00000000000b' $$, $$ values (true) $$,
  'comentário oculto pela moderação não aparece');
select lives_ok($$ select public.block_user('a1000000-0000-4000-8000-00000000000d') $$, 'A bloqueia D');
reset role;
select is((select count(*)::int from public.like_comments where actor_id = 'a1000000-0000-4000-8000-00000000000d'), 0, 'bloqueio apaga o comentário');
update public.like_comments set hidden_at = null, hidden_by = null, hidden_note = null where actor_id = 'a1000000-0000-4000-8000-00000000000b';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select public.interact('a1000000-0000-4000-8000-00000000000b', 'like') is not null $$, $$ values (true) $$, 'A curte B de volta: match');

reset role;
insert into ref select 'ab_match', id from public.matches where user_a = least('a1000000-0000-4000-8000-00000000000a'::uuid, 'a1000000-0000-4000-8000-00000000000b'::uuid) and user_b = greatest('a1000000-0000-4000-8000-00000000000a'::uuid, 'a1000000-0000-4000-8000-00000000000b'::uuid);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select from_me, target_kind, char_length(comment) from public.get_match_like_comments((select id from ref where k = 'ab_match')) $$,
  $$ values (false, 'foto', 140) $$, 'comentário da curtida no topo do chat (para quem recebeu)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select results_eq($$ select from_me from public.get_match_like_comments(
  (select id from ref where k = 'ab_match')) $$,
  $$ values (true) $$, 'e para quem enviou (from_me)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000008","role":"authenticated"}', true);
select throws_ok($$ select * from public.get_match_like_comments(
  (select id from ref where k = 'ab_match')) $$,
  '42501', 'no active match', 'quem não é do match não lê os comentários');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select * from public.get_match_like_comments(
  (select id from ref where k = 'ab_match')) $$,
  '42501', 'no active match', 'restaurante não lê comentários');
select throws_ok($$ select * from public.like_comments $$, '42501', null, 'sem leitura direta de like_comments');
-- ---------------------------------------------------------------- denúncia com cópia do perfil (US-65, US-70)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select lives_ok($$ select public.report_user('a1000000-0000-4000-8000-000000000008', 'card', 'assedio', 'comentário estranho') $$, 'A denuncia H pelo card');
reset role;
select results_eq($$ select kind, snapshot ? 'respostas', snapshot ? 'profissao', snapshot ? 'comentario' from public.report_evidence e
  join public.reports r on r.id = e.report_id where r.reported_id = 'a1000000-0000-4000-8000-000000000008' $$,
  $$ values ('perfil', true, true, true) $$, 'evidência do perfil copiada no contexto card');
insert into ref select 'h_report', id from public.reports where reported_id = 'a1000000-0000-4000-8000-000000000008';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select results_eq($$ select (public.admin_get_report((select id from ref where k = 'h_report')))->'profile_evidence' ? 'respostas',
  jsonb_typeof((public.admin_get_report((select id from ref where k = 'h_report')))->'evidence') $$,
  $$ values (true, 'array') $$, 'admin vê a cópia do perfil; lista de mensagens continua lista');
-- ---------------------------------------------------------------- moderação do admin (US-70)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select throws_ok($$ select public.admin_moderate_content('resposta', (select id from ref where k = 'a_any'), true, null) $$,
  'P0001', 'invalid_note', 'ocultar exige nota');
select throws_ok($$ select public.admin_moderate_content('foto', 'a1000000-0000-4000-8000-00000000000a', true, 'x') $$, 'P0001', 'invalid_action', 'tipo fora da lista');
select throws_ok($$ select public.admin_moderate_content('resposta', gen_random_uuid(), true, 'x') $$, 'P0001', 'content_unavailable', 'id inexistente');
select lives_ok($$ select public.admin_moderate_content('resposta', (select id from ref where k = 'b_text'), false) $$,
  'reexibir não exige nota');
select results_eq($$ select (public.admin_get_profile_content('a1000000-0000-4000-8000-00000000000b'))->'profession'->>'hidden' $$, $$ values ('true') $$, 'admin vê a profissão ainda oculta (só ele reexibe)');
reset role;
select results_eq($$ select array_agg(action order by id)::text from public.audit_log
  where action in ('content_hidden', 'content_unhidden', 'profile_content_viewed') $$,
  $$ values ('{content_hidden,content_hidden,content_hidden,content_unhidden,profile_content_viewed}'::text) $$, 'moderação e leitura auditadas');
select is((select count(*)::int from public.audit_log where action = 'content_hidden' and metadata::text like '%Cozinheiro%'), 0,
  'audit_log não copia o conteúdo moderado');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.admin_moderate_content('resposta', gen_random_uuid(), true, 'x') $$, 'P0001', 'not_allowed', 'usuário comum não modera');
select throws_ok($$ select public.admin_get_profile_content('a1000000-0000-4000-8000-00000000000b') $$, 'P0001', 'not_allowed', 'usuário comum não lê conteúdo pelo admin');
select results_eq($$ select jsonb_array_length((public.get_profile_card('a1000000-0000-4000-8000-00000000000b'))->'prompts') $$, $$ values (2) $$, 'resposta reexibida volta ao card');
-- ---------------------------------------------------------------- limite diário (US-63)
reset role;
select is(private.recife_day('2026-12-23 02:59:59+00'), '2026-12-22'::date, 'Recife 23:59:59 ainda é o dia anterior');
select is(private.recife_day('2026-12-23 03:00:00+00'), '2026-12-23'::date, 'Recife 00:00:00 já é o dia novo');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select results_eq($$ select (public.get_like_quota()->>'remaining')::int, (public.get_like_quota()->>'resets_at')::timestamptz
  = (((now() at time zone 'America/Recife')::date + 1)::timestamp at time zone 'America/Recife') $$, $$ values (25, true) $$,
  '25 por dia e volta à meia-noite de Recife');
reset role;
create temp table l_targets as select id from public.profiles where id::text like 'a2000000%' order by id;
grant select on l_targets to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select lives_ok($$ select public.interact(id, 'like') from (select id from l_targets order by id limit 25) t $$, '25 curtidas aceitas');
select throws_ok($$ select public.interact((select id from l_targets order by id desc limit 1), 'like') $$, 'P0001', 'daily_like_limit', '26ª curtida recusada');
select throws_ok($$ select public.interact((select id from l_targets order by id desc limit 1), 'like', 'foto', gen_random_uuid()) $$, 'P0001', 'like_target_invalid',
  'alvo inválido continua com o próprio erro');
select results_eq($$ select (select count(*)::int from public.interactions where actor_id = auth.uid()), (select used from public.daily_like_counters) $$,
  $$ values (25, 25) $$, 'recusa não gravou interação nem contou');
select throws_ok($$ select public.interact((select id from l_targets order by id limit 1), 'like') $$, '23505', null, 'repetida: erro antigo, sem consumir');
select lives_ok($$ select public.interact((select id from l_targets order by id desc limit 1), 'pass') $$, 'passar segue ilimitado');
select results_eq($$ select (public.get_like_quota()->>'remaining')::int $$, $$ values (0) $$, 'restam 0');
reset role;
update public.app_config set value = value || '{"daily_like_limit":26}' where key = 'profile_rules';
delete from public.interactions where actor_id = 'a1000000-0000-4000-8000-000000000012' and type = 'pass';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select lives_ok($$ select public.interact((select id from l_targets order by id desc limit 1), 'like') $$, 'limite configurável (26)');
reset role;
select throws_ok($$ update public.app_config set value = '{"daily_like_limit":0}' where key = 'profile_rules' $$, '22023', null, 'limite 0 recusado');
select throws_ok($$ update public.app_config set value = value || '{"like_comment_max_chars":141}' where key = 'profile_rules' $$, '22023', 'invalid profile rules',
  'QA #40 P2: comentário acima do limite da coluna (140) recusado com erro limpo');
select throws_ok($$ update public.app_config set value = value || '{"prompt_answer_max_chars":1}' where key = 'profile_rules' $$, '22023', 'invalid profile rules',
  'resposta com máximo abaixo do mínimo recusada');
select lives_ok($$ update public.app_config set value = value || '{"like_comment_max_chars":140}' where key = 'profile_rules' $$, 'comentário até 140 aceito');
select throws_ok($$ update public.app_config set value = '{"outra":5}' where key = 'profile_rules' $$, '22023', null, 'chave desconhecida recusada');
select throws_ok($$ update public.app_config set value = '[]' where key = 'profile_rules' $$, '22023', null, 'regras precisam ser objeto');
update public.app_config set value = value || '{"daily_like_limit":25}' where key = 'profile_rules';
insert into public.daily_like_counters (profile_id, day, used)
  values ('a1000000-0000-4000-8000-000000000013', private.recife_day(now()) - 1, 25);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000013","role":"authenticated"}', true);
select lives_ok($$ select public.interact((select id from l_targets order by id limit 1), 'like') $$, 'contador de ontem não bloqueia hoje');
select results_eq($$ select day = (now() at time zone 'America/Recife')::date, used from public.daily_like_counters order by day desc limit 1 $$,
  $$ values (true, 1) $$, 'hoje começa do 1');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a2000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select results_eq($$ select public.interact('a1000000-0000-4000-8000-000000000012', 'like') is not null $$, $$ values (true) $$, 'T1 curte L de volta: match');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select lives_ok($$ select public.unmatch((select match_id from public.get_my_matches() limit 1)) $$, 'L desfaz o match');
select results_eq($$ select used from public.daily_like_counters $$, $$ values (26) $$, 'desfazer match/bloqueio não devolve curtida');
-- ---------------------------------------------------------------- revisão por pessoa + impressão do texto (QA #40, M9A1-03)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000014","role":"authenticated"}', true);
select lives_ok($$ select public.save_profile_prompt('comida_rua', 'Me chama três três dois um');
  select public.save_profile_prompt('cafe_domingo', 'Sem celular na mesa');
  select public.set_profile_details('{"profession":"Barista"}') $$, 'W responde e informa a profissão');
reset role;
insert into ref select 'w_rua', id from public.profile_prompt_answers where profile_id = 'a1000000-0000-4000-8000-000000000014' and prompt_key = 'comida_rua';
insert into ref select 'w_cafe', id from public.profile_prompt_answers where profile_id = 'a1000000-0000-4000-8000-000000000014' and prompt_key = 'cafe_domingo';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000014","role":"authenticated"}', true);
select lives_ok($$ update public.profiles set bio = '  Gosto   de café ' where id = auth.uid() $$, 'W escreve a bio');
select throws_ok($$ update public.profiles set bio = 'me chama no zap 81999998888' where id = auth.uid() $$, 'P0001', 'answer_not_allowed',
  'bio com contato é recusada (mesmo filtro)');
select throws_ok($$ update public.profiles set bio_hidden_at = null where id = auth.uid() $$, '42501', null, 'dono não mexe na ocultação da bio');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select is(jsonb_array_length((public.get_profile_card('a1000000-0000-4000-8000-000000000014'))->'prompts'), 2, 'antes da moderação: fluxo normal (2 respostas visíveis)');
select results_eq($$ select bio from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-000000000014' $$, $$ values ('Gosto de café'::text) $$,
  'sem revisão: bio aparece (espaços aparados)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('resposta', (select id from ref where k = 'w_rua'), true, 'contato disfarçado');
  select public.admin_moderate_content('profissao', 'a1000000-0000-4000-8000-000000000014', true, 'profissão imprópria') $$, 'admin oculta uma resposta e a profissão de W');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000014","role":"authenticated"}', true);
select lives_ok($$ select public.save_profile_prompt('comida_nao_entendo', 'Me chama três três dois um') $$, 'W cola o texto oculto em outra pergunta');
select lives_ok($$ select public.save_profile_prompt('cafe_domingo', 'Sem celular na mesa, nunca', (select id from ref where k = 'w_cafe')) $$,
  'W edita uma resposta que estava visível');
select lives_ok($$ select public.set_profile_details('{"profession":"Garçom"}') $$, 'W troca a profissão');
select lives_ok($$ select public.interact('a1000000-0000-4000-8000-000000000012', 'like', 'foto', 'a3000000-0000-4000-8000-000000000012', 'Oi, adorei a foto') $$, 'W curte L com comentário');
select lives_ok($$ update public.profiles set bio = 'Me chama três três dois um' where id = auth.uid() $$, 'W cola o texto oculto na bio');
select ok((public.get_my_profile_extras()->>'bio_hidden_by_moderation')::boolean, 'autor vê a bio pendente');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select results_eq($$ select jsonb_array_length(c->'prompts'), c->'details' ? 'profession' from (select public.get_profile_card('a1000000-0000-4000-8000-000000000014') c) x $$,
  $$ values (0, false) $$, 'em revisão: texto colado em outra pergunta, resposta editada e profissão nova nascem ocultas');
select ok(not exists (select 1 from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-000000000014' and liked_me is not null),
  'comentário de quem está em revisão não aparece (pendente)');
select results_eq($$ select bio from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-000000000014' $$, $$ values (null::text) $$,
  'QA #40 reteste 2: texto oculto colado na bio não aparece');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000013","role":"authenticated"}', true);
select lives_ok($$ select public.save_profile_prompt('comida_rua', 'Me chama três três dois um');
  update public.profiles set bio = 'Me chama três três dois um' where id = auth.uid() $$, 'outra pessoa usa o mesmo texto (resposta e bio)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000014","role":"authenticated"}', true);
select is(jsonb_array_length((public.get_profile_card('a1000000-0000-4000-8000-000000000013'))->'prompts'), 1, 'outra pessoa não é afetada (sem revisão, sem impressão)');
select results_eq($$ select bio from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-000000000013' $$, $$ values ('Me chama três três dois um'::text) $$,
  'bio da outra pessoa também não é afetada');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select results_eq($$ select (select count(*)::int from jsonb_array_elements(q->'pending') x where x->>'user_id' = 'a1000000-0000-4000-8000-000000000014'),
  (select count(*)::int from jsonb_array_elements(q->'users_in_review') x where x->>'user_id' = 'a1000000-0000-4000-8000-000000000014') from (select public.admin_list_review_queue() q) z $$,
  $$ values (5, 1) $$, 'fila de revisão: 5 itens pendentes de W (resposta colada, editada, profissão, comentário, bio)');
select lives_ok($$ select public.admin_clear_review('a1000000-0000-4000-8000-000000000014', 'ok') $$, 'admin encerra a revisão de W');
select throws_ok($$ select public.admin_clear_review('a1000000-0000-4000-8000-000000000014') $$, 'P0001', 'review_unavailable', 'revisão já encerrada');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000014","role":"authenticated"}', true);
select lives_ok($$ select public.delete_profile_prompt((select id from ref where k = 'w_rua'));
  select public.delete_profile_prompt((select id from public.profile_prompt_answers where prompt_key = 'comida_nao_entendo')) $$, 'W apaga as respostas ocultas');
select lives_ok($$ select public.save_profile_prompt('piquenique', 'Queijo coalho') $$, 'sem revisão: resposta nova');
select lives_ok($$ select public.save_profile_prompt('comida_rua', '  ME chama, TRES tres... dois-um!  ') $$, 'variação de maiúsculas, acento, espaço e pontuação');
select lives_ok($$ select public.set_profile_details('{"profession":"  BARISTA! "}') $$, 'profissão oculta reescrita');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select results_eq($$ select (select array_agg(p->>'prompt_key' order by p->>'prompt_key') from jsonb_array_elements(c->'prompts') p)::text,
  c->'details' ? 'profession' from (select public.get_profile_card('a1000000-0000-4000-8000-000000000014') c) x $$,
  $$ values ('{piquenique}'::text, false) $$, 'impressão: o mesmo texto (qualquer variação) nasce oculto em qualquer lugar; texto novo aparece');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000014","role":"authenticated"}', true);
select lives_ok($$ select public.set_profile_details('{"profession":"Confeiteiro"}') $$, 'profissão diferente');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select ok(not ((public.get_profile_card('a1000000-0000-4000-8000-000000000014'))->'details' ? 'profession'), 'trocar profissão oculta nunca reexibe (fica pendente)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select ok(exists (select 1 from jsonb_array_elements((public.admin_list_review_queue())->'pending') x
  where x->>'kind' = 'profissao' and x->>'text' = 'Confeiteiro'), 'profissão alterada entra na fila');
select lives_ok($$ select public.admin_moderate_content('profissao', 'a1000000-0000-4000-8000-000000000014', false) $$, 'admin aprova a profissão');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select ok((public.get_profile_card('a1000000-0000-4000-8000-000000000014'))->'details' ? 'profession', 'aprovada: profissão aparece');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('resposta', (select id from ref where k = 'w_cafe'), false) $$, 'admin aprova a resposta editada');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select ok(exists (select 1 from jsonb_array_elements((public.get_profile_card('a1000000-0000-4000-8000-000000000014'))->'prompts') p where p->>'prompt_key' = 'cafe_domingo'),
  'aprovada: aparece');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000014","role":"authenticated"}', true);
select lives_ok($$ update public.profiles set bio = 'Gosto de chá' where id = auth.uid() $$, 'W troca a bio pendente');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select results_eq($$ select bio from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-000000000014' $$, $$ values (null::text) $$,
  'trocar a bio oculta nunca reexibe');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('bio', 'a1000000-0000-4000-8000-000000000014', false) $$, 'admin aprova a bio');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select results_eq($$ select bio from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-000000000014' $$, $$ values ('Gosto de chá'::text) $$, 'bio aprovada aparece');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000014","role":"authenticated"}', true);
select lives_ok($$ update public.profiles set bio = 'me CHAMA, tres três... dois um' where id = auth.uid() $$, 'W reusa o texto oculto (variação) na bio');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select results_eq($$ select bio from public.get_discovery_feed() where profile_id = 'a1000000-0000-4000-8000-000000000014' $$, $$ values (null::text) $$,
  'impressão: reuso na bio nasce oculto mesmo sem revisão');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('bio', 'a1000000-0000-4000-8000-000000000014', true, 'contato disfarçado') $$, 'admin também oculta bio diretamente');
select throws_ok($$ select public.admin_moderate_content('bio', 'a1000000-0000-4000-8000-00000000000a', true, 'x') $$, 'P0001', 'content_unavailable', 'bio vazia: nada a ocultar');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.admin_list_review_queue() $$, 'P0001', 'not_allowed', 'só admin vê a fila de revisão');
reset role;
select ok((select count(*) from public.audit_log where action in ('review_cleared', 'review_queue_viewed')) >= 3, 'revisão auditada');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000014","role":"authenticated"}', true);
select throws_ok($$ select * from private.moderation_fingerprints $$, '42501', null, 'cliente não lê as impressões nem a revisão');
-- ---------------------------------------------------------------- exclusão (D-08)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a1000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select lives_ok($$ select public.save_profile_prompt('comida_rua', 'Coxinha');
  select public.set_profile_details('{"sign":"touro"}');
  select public.set_discovery_intent_filter('{casual}');
  select public.interact('a1000000-0000-4000-8000-00000000000a', 'like', 'foto', 'a3000000-0000-4000-8000-00000000000a', 'Oi, tudo bem?') $$, 'X preenche tudo e comenta');
select lives_ok($$ select public.prepare_account_deletion() $$, 'X exclui a conta');
reset role;
select results_eq($$ select (select count(*) from public.profile_prompt_answers where profile_id = 'a1000000-0000-4000-8000-000000000011')
  + (select count(*) from public.profile_details where profile_id = 'a1000000-0000-4000-8000-000000000011')
  + (select count(*) from public.discovery_filters where profile_id = 'a1000000-0000-4000-8000-000000000011')
  + (select count(*) from public.daily_like_counters where profile_id = 'a1000000-0000-4000-8000-000000000011')
  + (select count(*) from public.like_comments where actor_id = 'a1000000-0000-4000-8000-000000000011' or target_id = 'a1000000-0000-4000-8000-000000000011') $$, $$ values (0::bigint) $$,
  'exclusão apaga respostas, detalhes, filtro, contador e comentários');
select * from finish();
rollback;
