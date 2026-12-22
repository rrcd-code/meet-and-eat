-- Testes do Marco 5: administração e confiança (pgTAP). US-27, US-30, US-31, moderação de fotos, US-33,
-- retenção (LGPD) e admin no painel do restaurante (M4-11). Dados 100% sintéticos.
-- Tempos determinísticos: métricas usam datas fixas (março/2026, fuso de Recife); retenção usa now() da
-- transação (fixo durante o teste) com margens de 1 mês/1 dia em volta de cada prazo.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(224);

-- ---------------------------------------------------------------- fixtures
-- Z admin, E admin suspenso, O operador do R1; A, C denunciantes; B, D, F denunciados; G perfil com 1 foto;
-- P–Q match com plano no R1.
insert into auth.users (id, email) values
  ('90000000-0000-4000-8000-000000000001', 'z@example.test'),
  ('90000000-0000-4000-8000-000000000003', 'o@example.test'),
  ('90000000-0000-4000-8000-00000000000a', 'a@example.test'),
  ('90000000-0000-4000-8000-00000000000b', 'b@example.test'),
  ('90000000-0000-4000-8000-00000000000c', 'c@example.test'),
  ('90000000-0000-4000-8000-00000000000d', 'd@example.test'),
  ('90000000-0000-4000-8000-00000000000e', 'e@example.test'),
  ('90000000-0000-4000-8000-00000000000f', 'f@example.test'),
  ('90000000-0000-4000-8000-000000000010', 'g@example.test'),
  ('90000000-0000-4000-8000-000000000012', 'p@example.test'),
  ('90000000-0000-4000-8000-000000000013', 'q@example.test');
update public.profiles set status = 'active', display_name = 'Pessoa Teste' where id::text like '90000000%';
update public.profiles set platform_role = 'admin', display_name = 'Zara Admin' where id = '90000000-0000-4000-8000-000000000001';
update public.profiles set platform_role = 'admin', status = 'suspended' where id = '90000000-0000-4000-8000-00000000000e';
update public.profiles set platform_role = 'restaurant_operator', display_name = 'Olga Operadora'
  where id = '90000000-0000-4000-8000-000000000003';
update public.profiles set display_name = 'Bruno Teste' where id = '90000000-0000-4000-8000-00000000000b';
update public.profiles set display_name = 'Fabio Teste', last_active_at = '2026-01-01 12:00-03'
  where id = '90000000-0000-4000-8000-00000000000f';

-- B e G: perfis completos, compatíveis entre si e no mesmo lugar (descoberta e match)
insert into public.consents (profile_id, type, version) values
  ('90000000-0000-4000-8000-00000000000b', 'genero_preferencia', 'v1'),
  ('90000000-0000-4000-8000-000000000010', 'genero_preferencia', 'v1');
update public.profile_private set birth_date = '1995-01-01', gender = 'homem', seeking = '{mulher}',
  lat_rounded = -8.12, lng_rounded = -34.90, radius_km = 10
  where profile_id = '90000000-0000-4000-8000-00000000000b';
update public.profile_private set birth_date = '1996-01-01', gender = 'mulher', seeking = '{homem}',
  lat_rounded = -8.12, lng_rounded = -34.90, radius_km = 10
  where profile_id = '90000000-0000-4000-8000-000000000010';
insert into public.food_profiles (profile_id, cuisines, outing_styles, price_range, relationship_intent) values
  ('90000000-0000-4000-8000-00000000000b', '{japonesa,nordestina,pizza}', '{boteco}', 2, 'casual'),
  ('90000000-0000-4000-8000-000000000010', '{japonesa,nordestina,pizza}', '{boteco}', 2, 'casual');
insert into public.availability (profile_id, weekday, period) values
  ('90000000-0000-4000-8000-00000000000b', 5, 'noite'), ('90000000-0000-4000-8000-000000000010', 5, 'noite');
insert into storage.objects (bucket_id, name) values
  ('profile-photos', '90000000-0000-4000-8000-00000000000b/b0.jpg'),
  ('profile-photos', '90000000-0000-4000-8000-00000000000b/b1.jpg'),
  ('profile-photos', '90000000-0000-4000-8000-000000000010/g0.jpg'),
  ('profile-photos', '90000000-0000-4000-8000-000000000010/g1.jpg');
insert into public.profile_photos (id, profile_id, path, position) values
  ('94000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-00000000000b', '90000000-0000-4000-8000-00000000000b/b0.jpg', 0),
  ('94000000-0000-4000-8000-000000000002', '90000000-0000-4000-8000-00000000000b', '90000000-0000-4000-8000-00000000000b/b1.jpg', 1),
  ('94000000-0000-4000-8000-000000000003', '90000000-0000-4000-8000-000000000010', '90000000-0000-4000-8000-000000000010/g0.jpg', 0);

-- R1 ativo (com operador O e um plano futuro de P–Q), R2 ativo, R3 inativo
insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status) values
  ('91000000-0000-4000-8000-000000000001', 'Teste Um M5', 'Boa Viagem', 'Rua de Teste, 1', '{japonesa}', 2, 'active'),
  ('91000000-0000-4000-8000-000000000002', 'Teste Dois M5', 'Graças', 'Rua de Teste, 2', '{italiana}', 2, 'active'),
  ('91000000-0000-4000-8000-000000000003', 'Teste Três M5', 'Derby', 'Rua de Teste, 3', '{pizza}', 2, 'inactive');
insert into public.restaurant_members (restaurant_id, user_id) values
  ('91000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000003');
insert into public.matches (id, user_a, user_b) values
  ('92000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000012', '90000000-0000-4000-8000-000000000013');
insert into public.date_proposals (id, match_id, proposer_id, restaurant_id, starts_at) values
  ('95000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000012',
   '91000000-0000-4000-8000-000000000001', date_trunc('hour', now()) + interval '3 days');
insert into public.reservation_requests (id, match_id, proposer_id, restaurant_id, starts_at, contact_first_name) values
  ('96000000-0000-4000-8000-000000000001', '92000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-000000000012',
   '91000000-0000-4000-8000-000000000001', date_trunc('hour', now()) + interval '4 days', 'Pedro');

-- Denúncias: 01 A→B (com evidência), 02 C→B, 03 A→D, 04 C→F, 06 C→D, 07 A→F
insert into public.reports (id, reporter_id, reported_id, context, category, description, created_at) values
  ('93000000-0000-4000-8000-000000000001', '90000000-0000-4000-8000-00000000000a', '90000000-0000-4000-8000-00000000000b',
   'chat', 'assedio', 'texto livre do denunciante', '2026-03-01 10:00-03'),
  ('93000000-0000-4000-8000-000000000002', '90000000-0000-4000-8000-00000000000c', '90000000-0000-4000-8000-00000000000b',
   'card', 'perfil_falso', null, '2026-03-01 11:00-03'),
  ('93000000-0000-4000-8000-000000000003', '90000000-0000-4000-8000-00000000000a', '90000000-0000-4000-8000-00000000000d',
   'card', 'outro', null, '2026-03-01 12:00-03'),
  ('93000000-0000-4000-8000-000000000004', '90000000-0000-4000-8000-00000000000c', '90000000-0000-4000-8000-00000000000f',
   'encontro', 'aconteceu_no_encontro', null, '2026-03-01 13:00-03'),
  ('93000000-0000-4000-8000-000000000006', '90000000-0000-4000-8000-00000000000c', '90000000-0000-4000-8000-00000000000d',
   'card', 'golpe', null, '2026-03-01 14:00-03'),
  ('93000000-0000-4000-8000-000000000007', '90000000-0000-4000-8000-00000000000a', '90000000-0000-4000-8000-00000000000f',
   'card', 'golpe', null, '2026-03-01 15:00-03');
insert into public.report_evidence (report_id, snapshot) values
  ('93000000-0000-4000-8000-000000000001', '[
     {"id": 1, "de": "denunciante", "texto": "oi, tudo bem?", "em": "2026-02-28T20:00:00-03:00"},
     {"id": 2, "de": "denunciado", "texto": "mensagem grosseira", "em": "2026-02-28T20:01:00-03:00"}]');

-- tabela auxiliar para ids criados durante o teste
create temporary table ids (k text primary key, v uuid) on commit drop;
grant select, insert on ids to authenticated;

-- ---------------------------------------------------------------- permissões: ninguém além do admin ativo
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$ select * from public.admin_list_reports() $$, '42501', null, 'anon: admin_list_reports');
select throws_ok($$ select public.admin_get_report('93000000-0000-4000-8000-000000000001') $$, '42501', null, 'anon: admin_get_report');
select throws_ok($$ select public.admin_resolve_report('93000000-0000-4000-8000-000000000001', 'archive') $$, '42501', null, 'anon: admin_resolve_report');
select throws_ok($$ select public.admin_reinstate_account('90000000-0000-4000-8000-00000000000d', 'x') $$, '42501', null, 'anon: admin_reinstate_account');
select throws_ok($$ select * from public.admin_list_restaurants() $$, '42501', null, 'anon: admin_list_restaurants');
select throws_ok($$ select public.admin_upsert_restaurant(null, '{"name":"X","neighborhood":"Y","address":"Z","price_range":2}') $$, '42501', null, 'anon: admin_upsert_restaurant');
select throws_ok($$ select public.admin_set_restaurant_status('91000000-0000-4000-8000-000000000001', false) $$, '42501', null, 'anon: admin_set_restaurant_status');
select throws_ok($$ select public.admin_set_restaurant_hours('91000000-0000-4000-8000-000000000001', '[]') $$, '42501', null, 'anon: admin_set_restaurant_hours');
select throws_ok($$ select * from public.admin_list_operators() $$, '42501', null, 'anon: admin_list_operators');
select throws_ok($$ select * from public.admin_list_profile_photos('90000000-0000-4000-8000-00000000000b') $$, '42501', null, 'anon: admin_list_profile_photos');
select throws_ok($$ select public.admin_remove_photo('94000000-0000-4000-8000-000000000001', 'x') $$, '42501', null, 'anon: admin_remove_photo');
select throws_ok($$ select * from public.admin_metrics_funnel('2026-03-01', '2026-03-31') $$, '42501', null, 'anon: admin_metrics_funnel');
select throws_ok($$ select * from public.admin_metrics_d30('2026-03-01', '2026-03-31') $$, '42501', null, 'anon: admin_metrics_d30');
select throws_ok($$ select public.admin_run_purge() $$, '42501', null, 'anon: admin_run_purge');
select throws_ok($$ select * from public.admin_find_user_by_email('a@example.test') $$, '42501', null, 'anon: admin_find_user_by_email');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select * from public.admin_list_reports() $$, 'P0001', 'not_allowed', 'usuário: admin_list_reports');
select throws_ok($$ select public.admin_get_report('93000000-0000-4000-8000-000000000001') $$, 'P0001', 'not_allowed', 'usuário: admin_get_report');
select throws_ok($$ select public.admin_resolve_report('93000000-0000-4000-8000-000000000001', 'archive') $$, 'P0001', 'not_allowed', 'usuário: admin_resolve_report');
select throws_ok($$ select public.admin_reinstate_account('90000000-0000-4000-8000-00000000000d', 'x') $$, 'P0001', 'not_allowed', 'usuário: admin_reinstate_account');
select throws_ok($$ select * from public.admin_list_restaurants() $$, 'P0001', 'not_allowed', 'usuário: admin_list_restaurants');
select throws_ok($$ select public.admin_upsert_restaurant(null, '{"name":"X","neighborhood":"Y","address":"Z","price_range":2}') $$, 'P0001', 'not_allowed', 'usuário: admin_upsert_restaurant');
select throws_ok($$ select public.admin_set_restaurant_status('91000000-0000-4000-8000-000000000001', false) $$, 'P0001', 'not_allowed', 'usuário: admin_set_restaurant_status');
select throws_ok($$ select public.admin_set_restaurant_hours('91000000-0000-4000-8000-000000000001', '[]') $$, 'P0001', 'not_allowed', 'usuário: admin_set_restaurant_hours');
select throws_ok($$ select * from public.admin_list_operators() $$, 'P0001', 'not_allowed', 'usuário: admin_list_operators');
select throws_ok($$ select * from public.admin_list_profile_photos('90000000-0000-4000-8000-00000000000b') $$, 'P0001', 'not_allowed', 'usuário: admin_list_profile_photos');
select throws_ok($$ select public.admin_remove_photo('94000000-0000-4000-8000-000000000001', 'x') $$, 'P0001', 'not_allowed', 'usuário: admin_remove_photo');
select throws_ok($$ select * from public.admin_metrics_funnel('2026-03-01', '2026-03-31') $$, 'P0001', 'not_allowed', 'usuário: admin_metrics_funnel');
select throws_ok($$ select * from public.admin_metrics_d30('2026-03-01', '2026-03-31') $$, 'P0001', 'not_allowed', 'usuário: admin_metrics_d30');
select throws_ok($$ select public.admin_run_purge() $$, 'P0001', 'not_allowed', 'usuário: admin_run_purge');
select throws_ok($$ select * from public.admin_find_user_by_email('a@example.test') $$, 'P0001', 'not_allowed', 'usuário: admin_find_user_by_email');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok($$ select * from public.admin_list_reports() $$, 'P0001', 'not_allowed', 'operador: admin_list_reports');
select throws_ok($$ select public.admin_get_report('93000000-0000-4000-8000-000000000001') $$, 'P0001', 'not_allowed', 'operador: admin_get_report');
select throws_ok($$ select public.admin_resolve_report('93000000-0000-4000-8000-000000000001', 'archive') $$, 'P0001', 'not_allowed', 'operador: admin_resolve_report');
select throws_ok($$ select public.admin_reinstate_account('90000000-0000-4000-8000-00000000000d', 'x') $$, 'P0001', 'not_allowed', 'operador: admin_reinstate_account');
select throws_ok($$ select * from public.admin_list_restaurants() $$, 'P0001', 'not_allowed', 'operador: admin_list_restaurants');
select throws_ok($$ select public.admin_upsert_restaurant(null, '{"name":"X","neighborhood":"Y","address":"Z","price_range":2}') $$, 'P0001', 'not_allowed', 'operador: admin_upsert_restaurant');
select throws_ok($$ select public.admin_set_restaurant_status('91000000-0000-4000-8000-000000000001', false) $$, 'P0001', 'not_allowed', 'operador: admin_set_restaurant_status');
select throws_ok($$ select public.admin_set_restaurant_hours('91000000-0000-4000-8000-000000000001', '[]') $$, 'P0001', 'not_allowed', 'operador: admin_set_restaurant_hours');
select throws_ok($$ select * from public.admin_list_operators() $$, 'P0001', 'not_allowed', 'operador: admin_list_operators');
select throws_ok($$ select * from public.admin_list_profile_photos('90000000-0000-4000-8000-00000000000b') $$, 'P0001', 'not_allowed', 'operador: admin_list_profile_photos');
select throws_ok($$ select public.admin_remove_photo('94000000-0000-4000-8000-000000000001', 'x') $$, 'P0001', 'not_allowed', 'operador: admin_remove_photo');
select throws_ok($$ select * from public.admin_metrics_funnel('2026-03-01', '2026-03-31') $$, 'P0001', 'not_allowed', 'operador: admin_metrics_funnel');
select throws_ok($$ select * from public.admin_metrics_d30('2026-03-01', '2026-03-31') $$, 'P0001', 'not_allowed', 'operador: admin_metrics_d30');
select throws_ok($$ select public.admin_run_purge() $$, 'P0001', 'not_allowed', 'operador: admin_run_purge');
select throws_ok($$ select * from public.admin_find_user_by_email('a@example.test') $$, 'P0001', 'not_allowed', 'operador: admin_find_user_by_email');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-00000000000e","role":"authenticated"}', true);
select throws_ok($$ select * from public.admin_list_reports() $$, 'P0001', 'not_allowed', 'admin suspenso: admin_list_reports');
select throws_ok($$ select public.admin_get_report('93000000-0000-4000-8000-000000000001') $$, 'P0001', 'not_allowed', 'admin suspenso: admin_get_report');
select throws_ok($$ select public.admin_resolve_report('93000000-0000-4000-8000-000000000001', 'archive') $$, 'P0001', 'not_allowed', 'admin suspenso: admin_resolve_report');
select throws_ok($$ select public.admin_reinstate_account('90000000-0000-4000-8000-00000000000d', 'x') $$, 'P0001', 'not_allowed', 'admin suspenso: admin_reinstate_account');
select throws_ok($$ select * from public.admin_list_restaurants() $$, 'P0001', 'not_allowed', 'admin suspenso: admin_list_restaurants');
select throws_ok($$ select public.admin_upsert_restaurant(null, '{"name":"X","neighborhood":"Y","address":"Z","price_range":2}') $$, 'P0001', 'not_allowed', 'admin suspenso: admin_upsert_restaurant');
select throws_ok($$ select public.admin_set_restaurant_status('91000000-0000-4000-8000-000000000001', false) $$, 'P0001', 'not_allowed', 'admin suspenso: admin_set_restaurant_status');
select throws_ok($$ select public.admin_set_restaurant_hours('91000000-0000-4000-8000-000000000001', '[]') $$, 'P0001', 'not_allowed', 'admin suspenso: admin_set_restaurant_hours');
select throws_ok($$ select * from public.admin_list_operators() $$, 'P0001', 'not_allowed', 'admin suspenso: admin_list_operators');
select throws_ok($$ select * from public.admin_list_profile_photos('90000000-0000-4000-8000-00000000000b') $$, 'P0001', 'not_allowed', 'admin suspenso: admin_list_profile_photos');
select throws_ok($$ select public.admin_remove_photo('94000000-0000-4000-8000-000000000001', 'x') $$, 'P0001', 'not_allowed', 'admin suspenso: admin_remove_photo');
select throws_ok($$ select * from public.admin_metrics_funnel('2026-03-01', '2026-03-31') $$, 'P0001', 'not_allowed', 'admin suspenso: admin_metrics_funnel');
select throws_ok($$ select * from public.admin_metrics_d30('2026-03-01', '2026-03-31') $$, 'P0001', 'not_allowed', 'admin suspenso: admin_metrics_d30');
select throws_ok($$ select public.admin_run_purge() $$, 'P0001', 'not_allowed', 'admin suspenso: admin_run_purge');
select throws_ok($$ select * from public.admin_find_user_by_email('a@example.test') $$, 'P0001', 'not_allowed', 'admin suspenso: admin_find_user_by_email');
reset role;

-- ---------------------------------------------------------------- catálogo: atributos de segurança
create temporary table m5_functions (sig regprocedure) on commit drop;
insert into m5_functions values
  ('public.admin_list_reports(text, int)'), ('public.admin_get_report(uuid)'),
  ('public.admin_resolve_report(uuid, text, text)'), ('public.admin_reinstate_account(uuid, text)'),
  ('public.admin_list_restaurants()'), ('public.admin_upsert_restaurant(uuid, jsonb)'),
  ('public.admin_set_restaurant_status(uuid, boolean)'), ('public.admin_set_restaurant_hours(uuid, jsonb)'),
  ('public.admin_list_operators(uuid)'), ('public.admin_list_profile_photos(uuid)'),
  ('public.admin_remove_photo(uuid, text)'), ('public.admin_metrics_funnel(date, date)'),
  ('public.admin_metrics_d30(date, date)'), ('public.admin_run_purge()'), ('public.admin_find_user_by_email(text)'),
  -- redefinidas no M5
  ('public.prepare_account_deletion()'), ('public.admin_link_operator(text, uuid)'),
  ('public.get_operator_restaurants()'), ('public.interact(uuid, public.interaction_type, text, uuid, text)'),
  ('public.report_user(uuid, public.report_context, public.report_category, text)');

select is(
  (select count(*)::int from m5_functions r join pg_proc p on p.oid = r.sig
   where p.prosecdef and array_to_string(p.proconfig, ';') = 'search_path=""'
     and not has_function_privilege('anon', p.oid, 'execute')
     and has_function_privilege('authenticated', p.oid, 'execute')
     and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                     where a.grantee = 0 and a.privilege_type = 'EXECUTE')),
  20, 'RPCs do M5 e redefinidas: security definer, search_path vazio, sem PUBLIC/anon, com authenticated');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private'
     and p.proname in ('require_admin', 'admin_audit', 'admin_note', 'purge_expired', 'metrics_k',
                       'metrics_check_range', 'report_status_label', 'restaurant_hours_json', 'clear_photo_removed')
     and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))),
  0, 'auxiliares privadas do M5 sem EXECUTE para authenticated/anon');
select ok(
  (select bool_and(has_table_privilege('anon', 'public.account_warnings', priv) = false)
   from unnest(array['select', 'insert', 'update', 'delete']) priv),
  'anon não acessa account_warnings');
select ok(not exists (select 1 from pg_proc where proname = 'admin_list_reports' and 'reporter_id' = any (proargnames)),
  'admin_list_reports não tem coluna de quem denunciou');

-- ---------------------------------------------------------------- US-27: fila de denúncias (admin Z)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

select results_eq(
  $$ select report_id from public.admin_list_reports() where report_id::text like '93000000%' $$,
  $$ values ('93000000-0000-4000-8000-000000000001'::uuid), ('93000000-0000-4000-8000-000000000002'::uuid),
            ('93000000-0000-4000-8000-000000000003'::uuid), ('93000000-0000-4000-8000-000000000004'::uuid),
            ('93000000-0000-4000-8000-000000000006'::uuid), ('93000000-0000-4000-8000-000000000007'::uuid) $$,
  'fila aberta em ordem de chegada');
select results_eq(
  $$ select category, context, status, reported_id, reported_display_name, reported_status, reports_against_count, has_evidence
     from public.admin_list_reports('open') where report_id = '93000000-0000-4000-8000-000000000001' $$,
  $$ values ('assedio'::text, 'chat'::text, 'open'::text, '90000000-0000-4000-8000-00000000000b'::uuid,
             'Bruno Teste'::text, 'active'::text, 2, true) $$,
  'item da fila: categoria, contexto, denunciado, contagem de denúncias e evidência');
select throws_ok($$ select * from public.admin_list_reports('xyz') $$, 'P0001', 'invalid_status', 'status de fila inválido');

select is((public.admin_get_report('93000000-0000-4000-8000-000000000001')) ->> 'description', 'texto livre do denunciante',
  'detalhe mostra o texto livre de quem denunciou');
select is(jsonb_array_length((public.admin_get_report('93000000-0000-4000-8000-000000000001')) -> 'evidence'), 2,
  'detalhe mostra as mensagens de evidência');
select is((public.admin_get_report('93000000-0000-4000-8000-000000000001')) -> 'evidence' -> 1,
  '{"sender": "denunciado", "body": "mensagem grosseira", "sent_at": "2026-02-28T20:01:00-03:00"}'::jsonb,
  'evidência: remetente (denunciante/denunciado), texto e horário');
select ok(position('90000000-0000-4000-8000-00000000000a' in (public.admin_get_report('93000000-0000-4000-8000-000000000001'))::text) = 0,
  'detalhe não revela quem denunciou');
select throws_ok($$ select public.admin_get_report('93000000-0000-4000-8000-0000000000ff') $$, 'P0001', 'report_unavailable',
  'denúncia inexistente');
select is((select count(*)::int from public.audit_log where action = 'report_viewed'
  and entity_id = '93000000-0000-4000-8000-000000000001'), 4, 'abrir o detalhe da denúncia é auditado (QA P3-5)');
select throws_ok($$ select public.admin_resolve_report('93000000-0000-4000-8000-000000000001', 'delete') $$, 'P0001', 'invalid_action',
  'ação inválida');
select throws_ok($$ select public.admin_resolve_report('93000000-0000-4000-8000-000000000001', 'warn', repeat('x', 501)) $$,
  'P0001', 'invalid_note', 'nota longa demais');

-- advertir
select lives_ok($$ select public.admin_resolve_report('93000000-0000-4000-8000-000000000001', 'warn', 'primeira advertência') $$,
  'admin adverte (US-27)');
select results_eq($$ select user_id, report_id, reason, created_by from public.account_warnings $$,
  $$ values ('90000000-0000-4000-8000-00000000000b'::uuid, '93000000-0000-4000-8000-000000000001'::uuid,
             'primeira advertência'::text, '90000000-0000-4000-8000-000000000001'::uuid) $$,
  'advertência registrada em account_warnings');
select is((select status::text from public.profiles where id = '90000000-0000-4000-8000-00000000000b'), 'active',
  'advertir não muda o status da conta');
select is((select status from public.admin_list_reports(null) where report_id = '93000000-0000-4000-8000-000000000001'), 'actioned',
  'denúncia tratada sai da fila aberta');
select is((select status from public.admin_list_reports() where report_id = '93000000-0000-4000-8000-000000000002'), 'open',
  'outra denúncia contra a mesma pessoa continua aberta');
select throws_ok($$ select public.admin_resolve_report('93000000-0000-4000-8000-000000000001', 'archive') $$, 'P0001',
  'report_unavailable', 'denúncia já tratada não é tratada de novo');

-- suspender e reativar (D tem perfil incompleto → volta ao onboarding)
select lives_ok($$ select public.admin_resolve_report('93000000-0000-4000-8000-000000000003', 'suspend', 'investigação') $$,
  'admin suspende');
select is((select status::text from public.profiles where id = '90000000-0000-4000-8000-00000000000d'), 'suspended', 'conta suspensa');
select throws_ok($$ select public.admin_reinstate_account('90000000-0000-4000-8000-00000000000b', 'x') $$, 'P0001', 'not_suspended',
  'só conta suspensa é reativada');
select lives_ok($$ select public.admin_reinstate_account('90000000-0000-4000-8000-00000000000d', 'apurado') $$, 'admin reativa');
select is((select status::text from public.profiles where id = '90000000-0000-4000-8000-00000000000d'), 'pending_onboarding',
  'reativação de perfil incompleto volta ao onboarding (não pula etapas)');

-- B (perfil completo): suspensa e reativada volta a ativa
select lives_ok($$ select public.admin_resolve_report('93000000-0000-4000-8000-000000000002', 'suspend') $$, 'suspende B');
select lives_ok($$ select public.admin_reinstate_account('90000000-0000-4000-8000-00000000000b', null) $$, 'reativa B');
select is((select status::text from public.profiles where id = '90000000-0000-4000-8000-00000000000b'), 'active',
  'perfil completo reativado volta a ativo');

-- banir
select lives_ok($$ select public.admin_resolve_report('93000000-0000-4000-8000-000000000004', 'ban', 'agressão no encontro') $$,
  'admin bane');
select is((select status::text from public.profiles where id = '90000000-0000-4000-8000-00000000000f'), 'banned', 'conta banida');
select throws_ok($$ select public.admin_reinstate_account('90000000-0000-4000-8000-00000000000f', 'x') $$, 'P0001', 'not_suspended',
  'banida não é reativada');
select lives_ok($$ select public.admin_resolve_report('93000000-0000-4000-8000-000000000007', 'suspend') $$, 'suspender banida');
select is((select status::text from public.profiles where id = '90000000-0000-4000-8000-00000000000f'), 'banned',
  'suspender não rebaixa um banimento');
select throws_ok($$ select public.admin_link_operator('f@example.test', '91000000-0000-4000-8000-000000000002') $$, 'P0001',
  'not_allowed', 'conta banida não vira operador');

-- arquivar
select lives_ok($$ select public.admin_resolve_report('93000000-0000-4000-8000-000000000006', 'archive', 'sem indícios') $$,
  'admin arquiva');
select is((select status::text from public.profiles where id = '90000000-0000-4000-8000-00000000000d'), 'pending_onboarding',
  'arquivar não muda a conta');
select results_eq($$ select report_id from public.admin_list_reports('archived') where report_id::text like '93000000%' $$,
  $$ values ('93000000-0000-4000-8000-000000000006'::uuid) $$, 'fila de arquivadas');
select is((select count(*)::int from public.admin_list_reports('actioned') where report_id::text like '93000000%'), 5,
  'fila de tratadas');
select is((select count(*)::int from public.admin_list_reports('open') where report_id::text like '93000000%'), 0,
  'fila aberta vazia');

-- conta banida não usa funções de usuário
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-00000000000f","role":"authenticated"}', true);
select throws_ok($$ select * from public.get_discovery_feed() $$, '42501', null, 'banida: sem descoberta');
select throws_ok($$ select public.report_user('90000000-0000-4000-8000-00000000000a', 'card', 'outro') $$, '42501', null,
  'banida: não denuncia');
select throws_ok($$ select public.block_user('90000000-0000-4000-8000-00000000000a') $$, '42501', null, 'banida: não bloqueia');
select throws_ok($$ select public.prepare_account_deletion() $$, '42501', null, 'banida: não se autoexclui (suporte)');
select throws_ok($$ select public.complete_onboarding() $$, '42501', null, 'banida: não refaz onboarding');
update public.profiles set display_name = 'Outro Nome' where id = '90000000-0000-4000-8000-00000000000f';
select public.touch_activity();
select throws_ok($$ insert into public.consents (profile_id, type, version)
  values ('90000000-0000-4000-8000-00000000000f', 'termos', 'v2') $$, '42501', null, 'banida: não registra consentimento');
-- conta suspensa (D antes de reativar já foi testada no M3/M4): banida vale o mesmo
reset role;
select results_eq(
  $$ select display_name, last_active_at from public.profiles where id = '90000000-0000-4000-8000-00000000000f' $$,
  $$ values ('Fabio Teste'::text, '2026-01-01 12:00-03'::timestamptz) $$,
  'banida: não edita o perfil e não conta atividade');

-- ---------------------------------------------------------------- QA PR #17 P2-2: nada de acesso direto que pule as RPCs
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select reporter_id from public.reports $$, '42501', null, 'admin não lê quem denunciou direto');
select is((select count(*)::int from public.reports), 0, 'admin não lê denúncias direto (só pelas RPCs auditadas — GK2)');
select throws_ok($$ select count(*) from public.report_evidence $$, '42501', null, 'admin não lê evidência direto (GK2)');
select throws_ok($$ update public.reports set status = 'arquivada' $$, '42501', null, 'admin não altera denúncia direto');
select throws_ok($$ update public.restaurants set status = 'inactive' where id = '91000000-0000-4000-8000-000000000002' $$,
  '42501', null, 'admin não altera restaurante direto');
select throws_ok($$ insert into public.restaurants (name, neighborhood, address, price_range) values ('X', 'Y', 'Z', 2) $$,
  '42501', null, 'admin não cria restaurante direto');
select throws_ok($$ delete from public.restaurant_hours $$, '42501', null, 'admin não apaga horários direto');
select throws_ok($$ insert into public.restaurant_hours (restaurant_id, weekday, opens, closes)
  values ('91000000-0000-4000-8000-000000000002', 1, '10:00', '11:00') $$, '42501', null, 'admin não cria horários direto');
select throws_ok($$ insert into public.account_warnings (user_id, reason) values ('90000000-0000-4000-8000-00000000000b', 'x') $$,
  '42501', null, 'admin não cria advertência direto');
select is(private.photo_path_in_use('90000000-0000-4000-8000-00000000000b/b0.jpg'), true, 'admin consulta se o arquivo está em uso');
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select reporter_id from public.reports $$, '42501', null, 'quem denunciou também não lê reporter_id direto');
select is((select count(*)::int from public.reports), 3, 'quem denunciou ainda vê as próprias denúncias (RLS)');
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select is((select count(*)::int from public.reports), 0, 'denunciado não vê denúncias');
-- GK1: denúncia nova pela RPC não deixa rastro de quem denunciou em nada que o admin lê
reset role;
insert into public.interactions (actor_id, target_id, type)
  values ('90000000-0000-4000-8000-00000000000c', '90000000-0000-4000-8000-00000000000b', 'like');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
insert into ids select 'denuncia', public.report_user('90000000-0000-4000-8000-00000000000b', 'card', 'golpe', 'texto do denunciante C');
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select results_eq(
  $$ select actor_id, metadata ->> 'actor' from public.audit_log where action = 'report_created'
     and entity_id = (select v from ids where k = 'denuncia')::text $$,
  $$ values (null::uuid, 'usuario'::text) $$, 'auditoria da denúncia sem o id de quem denunciou (GK1)');
select is((select count(*)::int from public.audit_log where action = 'report_created' and actor_id is not null), 0,
  'nenhuma auditoria de denúncia (inclusive antigas, migradas) identifica quem denunciou');
select is((select count(*)::int from public.audit_log where actor_id = '90000000-0000-4000-8000-00000000000c'
  or metadata::text like '%90000000-0000-4000-8000-00000000000c%'), 0,
  'audit_log não tem nenhuma linha que leve a quem denunciou');
select ok(position('90000000-0000-4000-8000-00000000000c' in (public.admin_get_report((select v from ids where k = 'denuncia')))::text) = 0,
  'detalhe da denúncia nova não revela quem denunciou');
select is((select count(*)::int from public.reports), 0, 'admin continua sem leitura direta de reports');
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select is(private.photo_path_in_use('90000000-0000-4000-8000-00000000000b/b0.jpg'), false,
  'photo_path_in_use não responde para quem não é admin');
select is((select count(*)::int from public.restaurants where id = '91000000-0000-4000-8000-000000000002'), 1,
  'usuário continua lendo restaurantes ativos');
reset role;
select is((select status::text from public.restaurants where id = '91000000-0000-4000-8000-000000000002'), 'active',
  'tentativas diretas não mudaram nada');

-- ---------------------------------------------------------------- US-30: restaurantes (admin Z)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-000000000001","role":"authenticated"}', true);

insert into ids select 'novo', public.admin_upsert_restaurant(null,
  '{"name": "  Novo Lugar ", "neighborhood": "Casa Forte", "address": "Rua Nova, 10", "cuisines": ["pizza", "italiana", "pizza"],
    "price_range": 3, "dietary_options": ["vegano"], "lat": -8.03, "lng": -34.92}');
select results_eq(
  $$ select name, neighborhood, cuisines, price_range, dietary_options, status::text from public.restaurants
     where id = (select v from ids where k = 'novo') $$,
  $$ values ('Novo Lugar'::text, 'Casa Forte'::text, '{italiana,pizza}'::text[], 3::smallint, '{vegano}'::text[], 'active'::text) $$,
  'admin cria restaurante (US-30), com dados normalizados');
select throws_ok($$ select public.admin_upsert_restaurant(null, '{"name": "X", "neighborhood": "Y", "address": "Z"}') $$,
  'P0001', 'invalid_restaurant', 'criação sem campo obrigatório');
select throws_ok($$ select public.admin_upsert_restaurant(null, '{"name": "X", "neighborhood": "Y", "address": "Z", "price_range": 2, "status": "inactive"}') $$,
  'P0001', 'invalid_restaurant', 'campo desconhecido');
select throws_ok($$ select public.admin_upsert_restaurant(null, '{"name": "X", "neighborhood": "Y", "address": "Z", "price_range": 2, "cuisines": ["marciana"]}') $$,
  'P0001', 'invalid_restaurant', 'culinária fora do catálogo');
select throws_ok($$ select public.admin_upsert_restaurant(null, '{"name": "X", "neighborhood": "Y", "address": "Z", "price_range": 5}') $$,
  'P0001', 'invalid_restaurant', 'faixa de preço fora de 1–4');
select throws_ok($$ select public.admin_upsert_restaurant(null, '{"name": "X", "neighborhood": "Y", "address": "Z", "price_range": "2"}') $$,
  'P0001', 'invalid_restaurant', 'faixa de preço como texto');
select throws_ok($$ select public.admin_upsert_restaurant(null, '{"name": "X", "neighborhood": "Y", "address": "Z", "price_range": 2, "lat": -8.0}') $$,
  'P0001', 'invalid_restaurant', 'latitude sem longitude');
select throws_ok($$ select public.admin_upsert_restaurant(null, '{"name": "X", "neighborhood": "Y", "address": "Z", "price_range": 2, "lat": 91, "lng": 0}') $$,
  'P0001', 'invalid_restaurant', 'latitude fora da faixa');
select throws_ok($$ select public.admin_upsert_restaurant(null, '{"name": "X", "neighborhood": "Y", "address": "Z", "price_range": 2, "lat": 999, "lng": 0}') $$,
  'P0001', 'invalid_restaurant', 'latitude que estouraria a coluna (QA P3-1)');
select throws_ok($$ select public.admin_upsert_restaurant(null, '{"name": "X", "neighborhood": "Y", "address": "Z", "price_range": 2, "lat": 0, "lng": -1000}') $$,
  'P0001', 'invalid_restaurant', 'longitude fora da faixa');
select throws_ok(format($$ select public.admin_upsert_restaurant(null, '{"name": "%s", "neighborhood": "Y", "address": "Z", "price_range": 2}') $$, repeat('n', 81)),
  'P0001', 'invalid_restaurant', 'nome longo demais');
select throws_ok($$ select public.admin_upsert_restaurant(null, '{"name": "   ", "neighborhood": "Y", "address": "Z", "price_range": 2}') $$,
  'P0001', 'invalid_restaurant', 'nome em branco');
select throws_ok($$ select public.admin_upsert_restaurant(null, '["x"]') $$, 'P0001', 'invalid_restaurant', 'dados que não são objeto');

select is(public.admin_upsert_restaurant((select v from ids where k = 'novo'), '{"name": "Novo Lugar 2"}'),
  (select v from ids where k = 'novo'), 'edição devolve o mesmo id');
select results_eq(
  $$ select name, cuisines, price_range from public.restaurants where id = (select v from ids where k = 'novo') $$,
  $$ values ('Novo Lugar 2'::text, '{italiana,pizza}'::text[], 3::smallint) $$, 'edição parcial mantém os outros campos');
select throws_ok($$ select public.admin_upsert_restaurant('91000000-0000-4000-8000-0000000000ff', '{"name": "X"}') $$,
  'P0001', 'restaurant_unavailable', 'edição de restaurante inexistente');
select is(
  (select metadata #>> '{before,name}' from public.audit_log
   where action = 'restaurant_updated' and entity_id = (select v from ids where k = 'novo')::text),
  'Novo Lugar', 'edição auditada com antes/depois');

-- horários
select lives_ok($$ select public.admin_set_restaurant_hours((select v from ids where k = 'novo'),
  '[{"weekday": 5, "opens": "00:00", "closes": "24:00"}, {"weekday": 1, "opens": "18:00", "closes": "23:00"},
    {"weekday": 1, "opens": "12:00", "closes": "15:00"}]') $$, 'admin define horários');
select is((select hours from public.admin_list_restaurants() where restaurant_id = (select v from ids where k = 'novo')),
  '[{"weekday": 1, "opens": "12:00", "closes": "15:00"}, {"weekday": 1, "opens": "18:00", "closes": "23:00"},
    {"weekday": 5, "opens": "00:00", "closes": "24:00"}]'::jsonb, 'lista de restaurantes traz os horários');
select throws_ok($$ select public.admin_set_restaurant_hours((select v from ids where k = 'novo'),
  '[{"weekday": 1, "opens": "12:00", "closes": "15:00"}, {"weekday": 1, "opens": "14:30", "closes": "16:00"}]') $$,
  'P0001', 'invalid_hours', 'faixas sobrepostas no mesmo dia');
select throws_ok($$ select public.admin_set_restaurant_hours((select v from ids where k = 'novo'),
  '[{"weekday": 1, "opens": "12:00", "closes": "15:00"}, {"weekday": 1, "opens": "12:00", "closes": "15:00"}]') $$,
  'P0001', 'invalid_hours', 'faixa repetida');
select throws_ok($$ select public.admin_set_restaurant_hours((select v from ids where k = 'novo'),
  '[{"weekday": 2, "opens": "15:00", "closes": "15:00"}]') $$, 'P0001', 'invalid_hours', 'abre = fecha');
select throws_ok($$ select public.admin_set_restaurant_hours((select v from ids where k = 'novo'),
  '[{"weekday": 2, "opens": "22:00", "closes": "02:00"}]') $$, 'P0001', 'invalid_hours', 'abre depois de fechar');
select throws_ok($$ select public.admin_set_restaurant_hours((select v from ids where k = 'novo'),
  '[{"weekday": 2, "opens": "12:15", "closes": "15:00"}]') $$, 'P0001', 'invalid_hours', 'fora da grade de 30 min');
select throws_ok($$ select public.admin_set_restaurant_hours((select v from ids where k = 'novo'),
  '[{"weekday": 7, "opens": "12:00", "closes": "15:00"}]') $$, 'P0001', 'invalid_hours', 'dia da semana inválido');
select throws_ok($$ select public.admin_set_restaurant_hours((select v from ids where k = 'novo'),
  '[{"weekday": 2, "opens": "aa:bb", "closes": "15:00"}]') $$, 'P0001', 'invalid_hours', 'horário mal formatado');
select throws_ok($$ select public.admin_set_restaurant_hours((select v from ids where k = 'novo'),
  '[{"weekday": 2, "opens": "12:00", "closes": "15:00", "extra": 1}]') $$, 'P0001', 'invalid_hours', 'campo desconhecido');
select throws_ok($$ select public.admin_set_restaurant_hours((select v from ids where k = 'novo'), '[[1, 2]]') $$,
  'P0001', 'invalid_hours', 'item que não é objeto');
select throws_ok($$ select public.admin_set_restaurant_hours((select v from ids where k = 'novo'), '{"weekday": 1}') $$,
  'P0001', 'invalid_hours', 'horários que não são lista');
select is((select count(*)::int from public.restaurant_hours where restaurant_id = (select v from ids where k = 'novo')), 3,
  'horários inválidos não mudam nada');
select throws_ok($$ select public.admin_set_restaurant_hours('91000000-0000-4000-8000-0000000000ff', '[]') $$,
  'P0001', 'restaurant_unavailable', 'horários de restaurante inexistente');

-- desativar reaproveita o cancelamento automático do M4
select lives_ok($$ select public.admin_set_restaurant_status('91000000-0000-4000-8000-000000000001', false) $$, 'admin desativa');
reset role;
select results_eq(
  $$ select (select status from public.date_proposals where id = '95000000-0000-4000-8000-000000000001'),
            (select status from public.reservation_requests where id = '96000000-0000-4000-8000-000000000001'),
            (select actor_kind from public.reservation_status_history where request_id = '96000000-0000-4000-8000-000000000001'
             order by id desc limit 1) $$,
  $$ values ('cancelled'::text, 'cancelled'::text, 'sistema'::text) $$,
  'desativação cancela proposta e pedido futuros (sistema)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$ select public.admin_set_restaurant_status('91000000-0000-4000-8000-000000000001', false) $$, 'desativar de novo');
select is((select count(*)::int from public.audit_log where action = 'restaurant_deactivated'
  and entity_id = '91000000-0000-4000-8000-000000000001'), 1, 'repetir a desativação não gera auditoria nova');
select throws_ok($$ select public.admin_set_restaurant_status('91000000-0000-4000-8000-0000000000ff', true) $$,
  'P0001', 'restaurant_unavailable', 'status de restaurante inexistente');

-- M4-11: admin abre o painel com todos os restaurantes ATIVOS
select results_eq($$ select restaurant_id, name from public.get_operator_restaurants() $$,
  $$ select id, name from public.restaurants where status = 'active' order by name $$,
  'admin vê todos os restaurantes ativos no painel');
select ok(not exists (select 1 from public.get_operator_restaurants()
  where restaurant_id in ('91000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000003')),
  'admin não vê restaurante inativo no painel');
select lives_ok($$ select public.admin_set_restaurant_status('91000000-0000-4000-8000-000000000001', true) $$, 'admin reativa');
select ok(exists (select 1 from public.get_operator_restaurants() where restaurant_id = '91000000-0000-4000-8000-000000000001'),
  'restaurante reativado volta ao painel do admin');
select results_eq(
  $$ select restaurant_id, operators_count from public.admin_list_restaurants()
     where restaurant_id in ('91000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000003') $$,
  $$ values ('91000000-0000-4000-8000-000000000003'::uuid, 0), ('91000000-0000-4000-8000-000000000001'::uuid, 1) $$,
  'lista de restaurantes inclui inativos e conta operadores');

-- US-31: operadores
select results_eq(
  $$ select user_id, email, display_name, restaurant_id, restaurant_name
     from public.admin_list_operators('91000000-0000-4000-8000-000000000001') $$,
  $$ values ('90000000-0000-4000-8000-000000000003'::uuid, 'o@example.test'::text, 'Olga Operadora'::text,
             '91000000-0000-4000-8000-000000000001'::uuid, 'Teste Um M5'::text) $$,
  'admin lista operadores do restaurante');
select ok(exists (select 1 from public.admin_list_operators() where user_id = '90000000-0000-4000-8000-000000000003'),
  'admin lista todos os operadores');
select is((select count(*)::int from public.admin_list_operators('91000000-0000-4000-8000-000000000002')), 0,
  'restaurante sem operador');
-- busca de conta usada pela invite-operator para só desfazer convite de conta criada na própria chamada (QA P2-3)
select results_eq($$ select user_id, status, platform_role, links from public.admin_find_user_by_email(' O@Example.test ') $$,
  $$ values ('90000000-0000-4000-8000-000000000003'::uuid, 'active'::text, 'restaurant_operator'::text, 1) $$,
  'admin busca conta por e-mail (sem diferenciar maiúsculas), com vínculos');
reset role;
update auth.users set created_at = '2026-01-01 12:00-03' where id = '90000000-0000-4000-8000-000000000003';
set local role authenticated;
select is((select created_at from public.admin_find_user_by_email('o@example.test')), '2026-01-01 12:00-03'::timestamptz,
  'busca traz a data de criação');
select is((select count(*)::int from public.admin_find_user_by_email('ninguem@example.test')), 0, 'e-mail sem conta: nenhuma linha');

-- operador continua vendo só o vinculado
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select results_eq($$ select restaurant_id from public.get_operator_restaurants() $$,
  $$ values ('91000000-0000-4000-8000-000000000001'::uuid) $$, 'operador vê só o restaurante vinculado');

-- ---------------------------------------------------------------- moderação de fotos
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select results_eq($$ select photo_id, storage_path, "position" from public.admin_list_profile_photos('90000000-0000-4000-8000-00000000000b') $$,
  $$ values ('94000000-0000-4000-8000-000000000001'::uuid, '90000000-0000-4000-8000-00000000000b/b0.jpg'::text, 0::smallint),
            ('94000000-0000-4000-8000-000000000002'::uuid, '90000000-0000-4000-8000-00000000000b/b1.jpg'::text, 1::smallint) $$,
  'admin lista as fotos do perfil');
select ok(exists (select 1 from storage.objects where name = '90000000-0000-4000-8000-00000000000b/b0.jpg'),
  'admin lê o objeto da foto no storage (URL assinada)');
select lives_ok($$ select public.admin_remove_photo('94000000-0000-4000-8000-000000000002', 'conteúdo impróprio') $$,
  'admin remove foto');
select is((select count(*)::int from public.admin_list_profile_photos('90000000-0000-4000-8000-00000000000b')), 1, 'foto removida');
select throws_ok($$ select public.admin_remove_photo('94000000-0000-4000-8000-000000000002', 'x') $$, 'P0001', 'photo_unavailable',
  'foto inexistente');
-- arquivo: o painel apaga depois que o registro sai; arquivo ainda referenciado não é apagado
-- (o Supabase bloqueia DELETE direto em storage.objects; liberado só nesta transação, como no 02)
select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects where name in ('90000000-0000-4000-8000-00000000000b/b0.jpg', '90000000-0000-4000-8000-00000000000b/b1.jpg');
reset role;
select results_eq($$ select name from storage.objects where name like '90000000-0000-4000-8000-00000000000b/%' order by name $$,
  $$ values ('90000000-0000-4000-8000-00000000000b/b0.jpg'::text) $$,
  'admin apaga só o arquivo sem registro (b1), não o que ainda está em uso (b0)');
select is(private.mutually_eligible('90000000-0000-4000-8000-00000000000b', '90000000-0000-4000-8000-000000000010'), true,
  'G está na descoberta antes da moderação');

-- regra da última foto
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$ select public.admin_remove_photo('94000000-0000-4000-8000-000000000003', 'não é a pessoa') $$,
  'admin remove a última foto');
select lives_ok($$ set constraints all immediate $$, 'perfil ativo sem foto é aceito quando a moderação removeu a última');
reset role;
select ok((select photo_removed_at is not null from public.profiles where id = '90000000-0000-4000-8000-000000000010'),
  'perfil marcado como sem foto pela moderação');
select is(private.mutually_eligible('90000000-0000-4000-8000-00000000000b', '90000000-0000-4000-8000-000000000010'), false,
  'sem foto: some da descoberta');
select is(private.mutually_eligible('90000000-0000-4000-8000-000000000010', '90000000-0000-4000-8000-00000000000b'), false,
  'sem foto: não navega na descoberta');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select throws_ok($$ delete from public.profile_photos where id = '94000000-0000-4000-8000-000000000001' $$, '23514', null,
  'usuário continua sem poder apagar a própria última foto');
reset role;
insert into public.profile_photos (id, profile_id, path, position) values
  ('94000000-0000-4000-8000-000000000004', '90000000-0000-4000-8000-000000000010', '90000000-0000-4000-8000-000000000010/g1.jpg', 0);
select ok((select photo_removed_at is null from public.profiles where id = '90000000-0000-4000-8000-000000000010'),
  'nova foto limpa a marca');
select is(private.mutually_eligible('90000000-0000-4000-8000-00000000000b', '90000000-0000-4000-8000-000000000010'), true,
  'com foto nova volta à descoberta');

-- ---------------------------------------------------------------- US-33: evento `match`
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select is(public.interact('90000000-0000-4000-8000-000000000010', 'like'), null::uuid, 'like de B');
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-000000000010","role":"authenticated"}', true);
select ok(public.interact('90000000-0000-4000-8000-00000000000b', 'like') is not null, 'like de volta cria o match');
reset role;
select is((select count(distinct user_pseudo_id)::int from public.events where name = 'match'), 2,
  'match gera evento `match` pseudonimizado para as duas pessoas');

-- ---------------------------------------------------------------- US-33: métricas agregadas (datas fixas, Recife)
-- Março/2026: repro do QA (7 onboardings em 01/03 e 1 em 02/03) + p09 (31/03 23:30 em Recife) + p12 = 10.
-- p11 (01/04 00:30) cai em abril; p10 (28/02 23:00 em Recife) cai em fevereiro.
insert into public.events (name, user_pseudo_id, created_at)
select 'onboarding_concluido', 'p0' || i, timestamptz '2026-03-01 12:00-03' from generate_series(1, 7) i
union all select 'onboarding_concluido', 'p08', '2026-03-02 12:00-03'
union all select 'onboarding_concluido', 'p09', '2026-03-31 23:30-03'
union all select 'onboarding_concluido', 'p12', '2026-03-15 12:00-03'
union all select 'onboarding_concluido', 'p11', '2026-04-01 00:30-03'
union all select 'onboarding_concluido', 'p10', '2026-02-28 23:00-03'
union all select 'match', 'p0' || i, '2026-03-10 12:00-03' from generate_series(1, 6) i
union all select 'match', 'p01', '2026-03-11 12:00-03'
union all select 'primeira_mensagem', 'p0' || i, '2026-03-12 12:00-03' from generate_series(1, 5) i
union all select 'proposta_encontro', 'p0' || i, '2026-03-13 12:00-03' from generate_series(1, 4) i
-- D30 de março: p01–p05 voltam no dia 31 (evento fora do funil)
union all select 'app_atividade', 'p0' || i, timestamptz '2026-03-01 12:00-03' + interval '31 days' from generate_series(1, 5) i
-- fevereiro: p40–p48 + p10 = 10; retidos p40–p43 (exatamente no dia 30) e p44 (dia 37 + 1 h) = 5;
-- p45 no dia 38 e p46 no dia 29 não contam
union all select 'onboarding_concluido', 'p4' || i, '2026-02-10 12:00-03' from generate_series(0, 8) i
union all select 'app_atividade', 'p4' || i, timestamptz '2026-02-10 12:00-03' + interval '30 days' from generate_series(0, 3) i
union all select 'app_atividade', 'p44', timestamptz '2026-02-10 12:00-03' + interval '37 days 1 hour'
union all select 'app_atividade', 'p45', timestamptz '2026-02-10 12:00-03' + interval '38 days'
union all select 'app_atividade', 'p46', timestamptz '2026-02-10 12:00-03' + interval '29 days'
-- janeiro: repro do complemento do QA (coorte 6, 5 retidos → revelaria 1 não retido)
union all select 'onboarding_concluido', 'p2' || i, '2026-01-10 12:00-03' from generate_series(0, 5) i
union all select 'app_atividade', 'p2' || i, timestamptz '2026-01-10 12:00-03' + interval '31 days' from generate_series(0, 4) i;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
-- QA P2-1: períodos que não são meses inteiros são recusados (sem diferença entre 01/03 e 01–02/03)
select throws_ok($$ select * from public.admin_metrics_funnel('2026-03-01', '2026-03-01') $$, 'P0001', 'invalid_range',
  'repro QA: dia isolado recusado');
select throws_ok($$ select * from public.admin_metrics_funnel('2026-03-01', '2026-03-02') $$, 'P0001', 'invalid_range',
  'repro QA: período parcial recusado');
select throws_ok($$ select * from public.admin_metrics_funnel('2026-03-02', '2026-03-31') $$, 'P0001', 'invalid_range',
  'início fora do 1º dia do mês recusado');
select throws_ok($$ select * from public.admin_metrics_d30('2026-03-01', '2026-03-30') $$, 'P0001', 'invalid_range',
  'fim fora do último dia do mês recusado');
select throws_ok($$ select * from public.admin_metrics_funnel('2025-03-01', '2026-03-31') $$, 'P0001', 'invalid_range',
  'mais de 12 meses recusado');
select throws_ok($$ select * from public.admin_metrics_funnel('2026-03-31', '2026-03-01') $$, 'P0001', 'invalid_range',
  'período invertido');
select throws_ok($$ select * from public.admin_metrics_funnel(null, '2026-03-31') $$, 'P0001', 'invalid_range', 'período sem início');
select results_eq($$ select month, step, people, suppressed from public.admin_metrics_funnel('2026-02-01', '2026-04-30') $$,
  $$ values ('2026-02-01'::date, 'onboarding_concluido'::text, 10, false), ('2026-02-01'::date, 'match'::text, 0, false),
            ('2026-02-01'::date, 'primeira_mensagem'::text, 0, false), ('2026-02-01'::date, 'proposta_encontro'::text, 0, false),
            ('2026-02-01'::date, 'reserva_confirmada'::text, 0, false),
            ('2026-03-01'::date, 'onboarding_concluido'::text, 10, false), ('2026-03-01'::date, 'match'::text, 5, false),
            ('2026-03-01'::date, 'primeira_mensagem'::text, 5, false), ('2026-03-01'::date, 'proposta_encontro'::text, 0, true),
            ('2026-03-01'::date, 'reserva_confirmada'::text, 0, false),
            ('2026-04-01'::date, 'onboarding_concluido'::text, 0, true), ('2026-04-01'::date, 'match'::text, 0, false),
            ('2026-04-01'::date, 'primeira_mensagem'::text, 0, false), ('2026-04-01'::date, 'proposta_encontro'::text, 0, false),
            ('2026-04-01'::date, 'reserva_confirmada'::text, 0, false) $$,
  'funil por mês (dias de Recife): pessoas distintas, < 5 suprimido, múltiplos de 5 (match 6 → 5)');
select results_eq($$ select people from public.admin_metrics_funnel('2026-03-01', '2026-03-31') where step = 'onboarding_concluido'
                     union all
                     select people from public.admin_metrics_funnel('2026-03-01', '2026-04-30') where step = 'onboarding_concluido' $$,
  $$ values (10), (10), (0) $$, 'repro QA: períodos sobrepostos dão as mesmas células mensais (nada a subtrair)');
select results_eq($$ select cohort_month, cohort_size, retained_d30, rate, suppressed from public.admin_metrics_d30('2026-01-01', '2026-04-30') $$,
  $$ values ('2026-01-01'::date, 0, 0, null::numeric, true), ('2026-02-01'::date, 10, 5, 0.50::numeric, false),
            ('2026-03-01'::date, 10, 5, 0.50::numeric, false), ('2026-04-01'::date, 0, 0, null::numeric, true) $$,
  'D30 por mês: retido entre o dia 30 e o 37; complemento < 5 (jan) e coorte < 5 (abr) suprimidos');
select results_eq($$ select cohort_size, retained_d30, rate, suppressed from public.admin_metrics_d30('2025-01-01', '2025-01-31') $$,
  $$ values (0, 0, null::numeric, false) $$, 'D30: coorte vazia');
select is((select count(*)::int from public.audit_log where action = 'metrics_viewed'
  and actor_id = '90000000-0000-4000-8000-000000000001'), 5, 'cada consulta de métrica aceita é auditada');
select throws_ok($$ select count(*) from public.events $$, '42501', null, 'admin não lê events direto (k-anonimato)');
-- GK3: só meses fechados (o mês corrente muda a cada dia); D30 só 38 dias depois do fim do mês
select throws_ok(format($$ select * from public.admin_metrics_funnel(%L, %L) $$,
  date_trunc('month', now() at time zone 'America/Recife')::date,
  (date_trunc('month', now() at time zone 'America/Recife') + interval '1 month - 1 day')::date),
  'P0001', 'invalid_range', 'mês corrente recusado (GK3)');
select throws_ok(format($$ select * from public.admin_metrics_d30(%L, %L) $$,
  (date_trunc('month', now() at time zone 'America/Recife') - interval '1 month')::date,
  (date_trunc('month', now() at time zone 'America/Recife')::date - 1)),
  'P0001', 'invalid_range', 'D30 do último mês fechado recusado até a coorte completar 38 dias (GK3)');

-- ---------------------------------------------------------------- retenção (LGPD, prazos PROPOSTA)
reset role;
select results_eq($$ select key, value from public.app_config where key like 'retention%' order by key $$,
  $$ values ('retention_deleted_archive_days'::text, '90'::jsonb), ('retention_events_months'::text, '13'::jsonb),
            ('retention_reservations_months'::text, '12'::jsonb) $$, 'prazos de retenção no app_config');
delete from public.events;
insert into public.events (name, user_pseudo_id, created_at) values
  ('x_old', 'p90', now() - interval '14 months'), ('x_new', 'p91', now() - interval '12 months');
insert into public.reservation_requests (id, restaurant_id, starts_at, contact_first_name, status) values
  ('96000000-0000-4000-8000-000000000002', '91000000-0000-4000-8000-000000000002', now() - interval '13 months' - interval '1 day', 'Ana', 'confirmed'),
  ('96000000-0000-4000-8000-000000000003', '91000000-0000-4000-8000-000000000002', now() - interval '11 months', 'Bia', 'confirmed');
insert into public.reservation_status_history (request_id, from_status, to_status, actor_kind) values
  ('96000000-0000-4000-8000-000000000002', null, 'pending', 'cliente'),
  ('96000000-0000-4000-8000-000000000002', 'pending', 'confirmed', 'restaurante'),
  ('96000000-0000-4000-8000-000000000003', null, 'pending', 'cliente');
insert into public.deleted_conversation_archive (remaining_user_id, snapshot, created_at) values
  ('90000000-0000-4000-8000-00000000000a', '[]', now() - interval '91 days'),
  ('90000000-0000-4000-8000-00000000000a', '[]', now() - interval '89 days');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is(public.admin_run_purge(),
  '{"events": 1, "reservation_requests": 1, "reservation_status_history": 2, "deleted_conversation_archive": 1, "surprises": 0, "surprise_notes": 0, "icebreaker_games_expired": 0, "storage": {"copies_failed": 0, "critical_alerts": 0, "evidence_deletes_enqueued": 0}}'::jsonb,
  'admin roda a limpeza: só o que passou do prazo, por tabela');
reset role;
select results_eq(
  $$ select (select array_agg(name order by name) from public.events),
            (select count(*)::int from public.reservation_requests where id::text like '96000000%'),
            (select count(*)::int from public.reservation_status_history where request_id = '96000000-0000-4000-8000-000000000003'),
            (select count(*)::int from public.deleted_conversation_archive) $$,
  $$ values ('{x_new}'::text[], 2, 1, 1) $$, 'dentro do prazo fica (evento, pedidos, histórico e arquivo)');
select results_eq(
  $$ select actor_id, metadata -> 'counts', metadata ->> 'origin' from public.audit_log where action = 'retention_purge' $$,
  $$ values ('90000000-0000-4000-8000-000000000001'::uuid,
             '{"events": 1, "reservation_requests": 1, "reservation_status_history": 2, "deleted_conversation_archive": 1, "surprises": 0, "surprise_notes": 0, "icebreaker_games_expired": 0, "storage": {"copies_failed": 0, "critical_alerts": 0, "evidence_deletes_enqueued": 0}}'::jsonb,
             'manual'::text) $$, 'limpeza manual auditada com as contagens');
select set_config('request.jwt.claims', '', true);
select is(private.purge_expired(),
  '{"events": 0, "reservation_requests": 0, "reservation_status_history": 0, "deleted_conversation_archive": 0, "surprises": 0, "surprise_notes": 0, "icebreaker_games_expired": 0, "storage": {"copies_failed": 0, "critical_alerts": 0, "evidence_deletes_enqueued": 0}}'::jsonb,
  'limpeza agendada (sem usuário) é idempotente');
select is((select metadata ->> 'origin' from public.audit_log where action = 'retention_purge' and actor_id is null), 'scheduled',
  'limpeza agendada auditada');
select ok(
  case when to_regclass('cron.job') is null then true
  when not has_table_privilege(to_regclass('cron.job'), 'select') then true
  else (xpath('/row/n/text()', query_to_xml(
    'select count(*) as n from cron.job where jobname = ''meet-and-eat-purge-expired'' and command = ''select private.purge_expired()''',
    false, true, '')))[1]::text::int = 1 end,
  'com pg_cron, a limpeza está agendada diariamente');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"90000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ update public.app_config set value = '0' where key = 'retention_events_months' $$, '22023', null,
  'prazo de retenção zero é recusado');
select throws_ok($$ update public.app_config set value = '13.5' where key = 'retention_reservations_months' $$, '22023', null,
  'prazo de retenção fracionado é recusado');
select lives_ok($$ update public.app_config set value = '120' where key = 'retention_deleted_archive_days' $$,
  'admin ajusta prazo válido (auditado pelo app_config)');

-- ---------------------------------------------------------------- toda ação de admin vai para a auditoria
reset role;
select results_eq(
  $$ select distinct action from public.audit_log where actor_id = '90000000-0000-4000-8000-000000000001' order by action $$,
  $$ values ('account_banned'::text), ('account_reinstated'::text), ('account_suspended'::text), ('account_warned'::text),
            ('app_config_update'::text), ('metrics_viewed'::text), ('photo_removed'::text), ('report_resolved'::text),
            ('report_viewed'::text), ('restaurant_activated'::text),
            ('restaurant_created'::text), ('restaurant_deactivated'::text), ('restaurant_hours_set'::text),
            ('restaurant_updated'::text), ('retention_purge'::text) $$,
  'cada tipo de ação do admin gravou audit_log');
select results_eq(
  $$ select metadata ->> 'action', metadata ->> 'after', metadata ->> 'note' from public.audit_log
     where action = 'report_resolved' and entity_id = '93000000-0000-4000-8000-000000000004' $$,
  $$ values ('ban'::text, 'actioned'::text, 'agressão no encontro'::text) $$, 'auditoria da denúncia: ação, depois e nota');
select results_eq(
  $$ select metadata ->> 'before', metadata ->> 'after' from public.audit_log
     where action = 'account_banned' and entity_id = '90000000-0000-4000-8000-00000000000f' $$,
  $$ values ('active'::text, 'banned'::text) $$, 'auditoria da conta: antes/depois');
select results_eq(
  $$ select (metadata ->> 'last_photo')::boolean from public.audit_log where action = 'photo_removed' order by id $$,
  $$ values (false), (true) $$, 'auditoria da foto indica se era a última');
select is((select count(*)::int from public.audit_log where action = 'report_resolved'), 6, 'uma auditoria por denúncia tratada');

select * from finish();
rollback;
