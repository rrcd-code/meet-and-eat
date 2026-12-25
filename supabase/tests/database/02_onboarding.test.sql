-- Testes do onboarding gastronômico (pgTAP). US-03, US-05..US-09, OQ-06b. Dados sintéticos.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(56);

-- ---------------------------------------------------------------- fixtures
insert into auth.users (id, email) values
  ('10000000-0000-4000-8000-00000000000a', 'ana@example.test'),
  ('10000000-0000-4000-8000-00000000000b', 'bia@example.test'),
  ('10000000-0000-4000-8000-00000000000c', 'admin@example.test'),
  ('10000000-0000-4000-8000-00000000000d', 'menor@example.test');
update public.profiles set platform_role = 'admin', status = 'active' where id = '10000000-0000-4000-8000-00000000000c';
update public.profiles set status = 'underage' where id = '10000000-0000-4000-8000-00000000000d';
update public.profile_private set birth_date = '1995-01-01' where profile_id = '10000000-0000-4000-8000-00000000000a';

insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status) values
  ('20000000-0000-4000-8000-000000000001', 'R1', 'Boa Viagem', 'Rua 1', '{japonesa}', 2, 'active'),
  ('20000000-0000-4000-8000-000000000002', 'R2', 'Boa Viagem', 'Rua 2', '{italiana}', 2, 'active'),
  ('20000000-0000-4000-8000-000000000003', 'R3', 'Boa Viagem', 'Rua 3', '{pizza}', 2, 'active'),
  ('20000000-0000-4000-8000-000000000004', 'R4', 'Boa Viagem', 'Rua 4', '{arabe}', 2, 'active'),
  ('20000000-0000-4000-8000-000000000005', 'R5', 'Boa Viagem', 'Rua 5', '{peruana}', 2, 'active'),
  ('20000000-0000-4000-8000-000000000006', 'R6', 'Boa Viagem', 'Rua 6', '{chinesa}', 2, 'active'),
  ('20000000-0000-4000-8000-000000000007', 'R7 inativo', 'Boa Viagem', 'Rua 7', '{chinesa}', 2, 'inactive');

-- ---------------------------------------------------------------- usuária A: catálogos e restaurantes
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);

select ok((select count(*) from public.catalog_cuisines) >= 10, 'catálogo de culinárias legível');
select results_eq($$ select count(*)::int from public.restaurants where id::text like '20000000%' $$, $$ values (6) $$,
  'usuário vê só restaurantes ativos');
select throws_ok($$ insert into public.restaurants (name, neighborhood, address, price_range) values ('X', 'Y', 'Z', 1) $$,
  '42501', null, 'usuário não cadastra restaurante');
select throws_ok($$ insert into public.catalog_cuisines (key, label) values ('nova', 'Nova') $$,
  '42501', null, 'usuário não altera catálogo');

-- onboarding incompleto é recusado listando o que falta
select throws_ok($$ select public.complete_onboarding() $$, '22023', null, 'onboarding incompleto é recusado');

-- perfil gastronômico
select throws_ok($$ insert into public.food_profiles (profile_id, cuisines) values ('10000000-0000-4000-8000-00000000000a', '{inventada}') $$,
  '22023', null, 'culinária fora do catálogo é recusada');
select lives_ok($$ insert into public.food_profiles (profile_id, cuisines, outing_styles, price_ranges, relationship_intent)
  values ('10000000-0000-4000-8000-00000000000a', '{japonesa,nordestina,frutos_do_mar,japonesa}', '{boteco}', '{2}', 'namoro_serio') $$,
  'usuário cria o próprio perfil gastronômico');
select results_eq($$ select cuisines::text from public.food_profiles $$, $$ values ('{frutos_do_mar,japonesa,nordestina}') $$,
  'culinárias repetidas são normalizadas');
select throws_ok($$ insert into public.food_profiles (profile_id) values ('10000000-0000-4000-8000-00000000000b') $$,
  '42501', null, 'usuário não cria perfil gastronômico de outro');

-- restrições alimentares: sensível, exige consentimento
select throws_ok($$ insert into public.dietary_private (profile_id, restrictions) values ('10000000-0000-4000-8000-00000000000a', '{halal}') $$,
  '42501', null, 'restrições exigem consentimento específico');
select lives_ok($$ insert into public.consents (profile_id, type, version) values ('10000000-0000-4000-8000-00000000000a', 'restricoes_alimentares', 'v1') $$,
  'usuário consente com restrições');
select lives_ok($$ insert into public.dietary_private (profile_id, restrictions) values ('10000000-0000-4000-8000-00000000000a', '{halal,sem_gluten}') $$,
  'com consentimento, usuário salva restrições');
select throws_ok($$ update public.dietary_private set restrictions = '{inventada}' where profile_id = '10000000-0000-4000-8000-00000000000a' $$,
  '22023', null, 'restrição fora do catálogo é recusada');
select lives_ok($$ update public.consents set revoked_at = now() where profile_id = '10000000-0000-4000-8000-00000000000a' and type = 'restricoes_alimentares' $$,
  'usuário revoga consentimento de restrições');
select results_eq($$ select count(*)::int from public.dietary_private $$, $$ values (0) $$,
  'revogar apaga as restrições (LGPD)');

-- favoritos
select lives_ok($$ insert into public.favorite_restaurants (profile_id, restaurant_id) select '10000000-0000-4000-8000-00000000000a', id from public.restaurants where id::text like '20000000%' and name in ('R1','R2','R3','R4','R5') $$,
  'usuário adiciona 5 favoritos');
select throws_ok($$ insert into public.favorite_restaurants (profile_id, restaurant_id) values ('10000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-000000000006') $$,
  '22023', null, 'sexto favorito é recusado (US-08)');
select throws_ok($$ insert into public.favorite_restaurants (profile_id, restaurant_id) values ('10000000-0000-4000-8000-00000000000a', '20000000-0000-4000-8000-000000000007') $$,
  '22023', null, 'restaurante inativo não pode ser favorito');

-- disponibilidade
select lives_ok($$ insert into public.availability (profile_id, weekday, period) values ('10000000-0000-4000-8000-00000000000a', 5, 'noite'), ('10000000-0000-4000-8000-00000000000a', 6, 'tarde') $$,
  'usuário informa disponibilidade');
select throws_ok($$ insert into public.availability (profile_id, weekday, period) values ('10000000-0000-4000-8000-00000000000b', 5, 'noite') $$,
  '42501', null, 'usuário não informa disponibilidade de outro');
select throws_ok($$ insert into public.availability (profile_id, weekday, period) values ('10000000-0000-4000-8000-00000000000a', 7, 'noite') $$,
  '23514', null, 'dia da semana inválido é recusado');

-- fotos
select throws_ok($$ insert into public.profile_photos (profile_id, path, position) values ('10000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-00000000000b/x.jpg', 0) $$,
  '23514', null, 'foto precisa estar na pasta do próprio usuário');
select throws_ok($$ insert into public.profile_photos (profile_id, path, position) values ('10000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-00000000000a/../10000000-0000-4000-8000-00000000000b/x.jpg', 0) $$,
  '23514', null, 'caminho com ../ é recusado');
select throws_ok($$ insert into public.profile_photos (profile_id, path, position) values ('10000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-00000000000a/semarquivo.jpg', 0) $$,
  '23503', null, 'registro de foto sem arquivo no storage é recusado (GK-01)');
select lives_ok($$ insert into storage.objects (bucket_id, name) values ('profile-photos', '10000000-0000-4000-8000-00000000000a/f1.jpg') $$,
  'upload na própria pasta do storage');
select lives_ok($$ insert into public.profile_photos (profile_id, path, position) values ('10000000-0000-4000-8000-00000000000a', '10000000-0000-4000-8000-00000000000a/f1.jpg', 0) $$,
  'usuário registra a própria foto');
-- o Supabase bloqueia DELETE direto em storage.objects; liberamos só nesta transação para testar a política
select set_config('storage.allow_delete_query', 'true', true);
select results_eq($$ with d as (delete from storage.objects where name = '10000000-0000-4000-8000-00000000000a/f1.jpg' returning 1) select count(*)::int from d $$,
  $$ values (0) $$, 'arquivo referenciado não pode ser apagado do storage (GK-01)');
select throws_ok($$ select public.set_favorites(array['20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000005','20000000-0000-4000-8000-000000000006']::uuid[]) $$,
  '22023', null, 'set_favorites recusa mais de 5');
select results_eq($$ select count(*)::int from public.favorite_restaurants $$, $$ values (5) $$, 'favoritos anteriores preservados após recusa');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('profile-photos', '10000000-0000-4000-8000-00000000000b/f1.jpg') $$,
  '42501', null, 'upload na pasta de outro é recusado');

-- dados básicos + termos e conclusão
select lives_ok($$ update public.profiles set display_name = 'Ana' where id = '10000000-0000-4000-8000-00000000000a' $$, 'usuário define nome');
select lives_ok($$ insert into public.consents (profile_id, type, version) values
  ('10000000-0000-4000-8000-00000000000a', 'termos', 'v1'), ('10000000-0000-4000-8000-00000000000a', 'privacidade', 'v1'),
  ('10000000-0000-4000-8000-00000000000a', 'genero_preferencia', 'v1') $$, 'usuário aceita termos, privacidade e consentimento de gênero');
select lives_ok($$ update public.profile_private set gender = 'mulher', seeking = '{homem}' where profile_id = '10000000-0000-4000-8000-00000000000a' $$,
  'usuário define gênero e quem quer conhecer');
select throws_ok($$ select public.complete_onboarding() $$, 'P0001', 'prompt_required', 'sem resposta em texto: prompt_required (US-52)');
select lives_ok($$ select public.save_profile_prompt('comida_conforto', 'Feijoada da minha avó') $$, 'usuário responde uma pergunta do perfil');
select results_eq($$ select public.complete_onboarding()::text $$, $$ values ('active') $$, 'onboarding completo ativa o perfil');
select throws_ok($$ delete from public.profile_photos where profile_id = '10000000-0000-4000-8000-00000000000a'; set constraints all immediate $$,
  '23514', null, 'perfil ativo não fica sem foto');
select throws_ok($$ update public.food_profiles set cuisines = '{arabe}' where profile_id = '10000000-0000-4000-8000-00000000000a'; set constraints all immediate $$,
  '23514', null, 'perfil ativo não fica com menos de 3 culinárias');
select lives_ok($$ select public.set_availability('[{"weekday":1,"period":"manha"},{"weekday":1,"period":"manha"}]'::jsonb); set constraints all immediate $$,
  'troca de disponibilidade atômica (sem duplicar)');
select throws_ok($$ select public.set_availability('[]'::jsonb); set constraints all immediate $$,
  '23514', null, 'perfil ativo não fica sem disponibilidade');
select throws_ok($$ select public.complete_onboarding() $$, '42501', null, 'onboarding não roda duas vezes');
reset role;

-- ---------------------------------------------------------------- usuária B não vê dados de A
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select results_eq($$ select (select count(*) from public.food_profiles) + (select count(*) from public.availability)
  + (select count(*) from public.favorite_restaurants) + (select count(*) from public.profile_photos) + (select count(*) from public.dietary_private) $$,
  $$ values (0::bigint) $$, 'usuário não lê dados de onboarding de outro');
select results_eq($$ select count(*)::int from storage.objects where bucket_id = 'profile-photos' $$, $$ values (0) $$,
  'usuário não lê fotos de outro no storage');
select results_eq($$ with d as (delete from public.availability where profile_id = '10000000-0000-4000-8000-00000000000a' returning 1) select count(*)::int from d $$,
  $$ values (0) $$, 'usuário não apaga disponibilidade de outro');
reset role;

-- ---------------------------------------------------------------- conta underage não edita
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
select throws_ok($$ insert into public.food_profiles (profile_id) values ('10000000-0000-4000-8000-00000000000d') $$,
  '42501', null, 'conta underage não cria perfil gastronômico');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('profile-photos', '10000000-0000-4000-8000-00000000000d/a.jpg') $$,
  '42501', null, 'conta underage não envia foto (QA)');
reset role;

-- ---------------------------------------------------------------- admin
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
-- M5 (QA PR #17, P2-2): cadastro só pela RPC auditada; escrita direta na tabela foi revogada
select lives_ok($$ select public.admin_upsert_restaurant(null, '{"name": "Novo", "neighborhood": "Pina", "address": "Rua 9", "price_range": 2}') $$,
  'admin cadastra restaurante (US-30)');
select results_eq($$ select count(*)::int from public.food_profiles $$, $$ values (0) $$,
  'admin não lê perfil gastronômico direto (só via funções futuras)');
-- M5: nem o admin lê events direto (só métricas agregadas); a contagem é conferida sem papel
reset role;
select results_eq($$ select count(*)::int from public.events where name = 'onboarding_concluido' $$, $$ values (1) $$,
  'conclusão do onboarding gera evento pseudonimizado (US-09/US-33)');
select ok((select user_pseudo_id from public.events where name = 'onboarding_concluido') !~ '10000000', 'evento não contém o id real');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select count(*)::int from public.events $$, '42501', null, 'usuário comum não lê events');
select throws_ok($$ select * from private.settings $$, '42501', null, 'usuário não lê o sal');
select throws_ok($$ select private.pseudo_id('10000000-0000-4000-8000-00000000000a') $$, '42501', null, 'usuário não chama pseudo_id');
select throws_ok($$ insert into public.events (name, user_pseudo_id) values ('x', 'y') $$, '42501', null, 'usuário não grava events');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"10000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select results_eq($$ select count(*)::int from public.dietary_private $$, $$ values (0) $$, 'admin não lê restrições alimentares');
select throws_ok($$ select public.admin_upsert_restaurant(null, '{"name": "X", "neighborhood": "Y", "address": "Z", "price_range": 2, "cuisines": ["inventada"]}') $$,
  'P0001', 'invalid_restaurant', 'restaurante com culinária fora do catálogo é recusado (GK-04)');
reset role;

select * from finish();
rollback;
