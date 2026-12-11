-- Testes do endurecimento P3 (pgTAP). Migration: 20261211050000_p3_hardening.sql. Dados 100% sintéticos.
-- GK9-2 (anon x M4), PR #9 P3-4 / US-33 (eventos), PR #5 P3 (mensagem invisível, touch_activity,
-- admin não lê mensagens de match ATIVO) e atributos de segurança das funções redefinidas.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(71);

-- ---------------------------------------------------------------- fixtures
-- A–B match ativo (M1); C–D match ativo (M2); O operador do R1; Z admin;
-- X conta excluída, S conta suspensa, E usuário ativo sem match (controle de touch_activity).
insert into auth.users (id, email) values
  ('80000000-0000-4000-8000-00000000000a', 'a@example.test'),
  ('80000000-0000-4000-8000-00000000000b', 'b@example.test'),
  ('80000000-0000-4000-8000-00000000000c', 'c@example.test'),
  ('80000000-0000-4000-8000-00000000000d', 'd@example.test'),
  ('80000000-0000-4000-8000-00000000000e', 'e@example.test'),
  ('80000000-0000-4000-8000-000000000001', 'o@example.test'),
  ('80000000-0000-4000-8000-000000000009', 'z@example.test'),
  ('80000000-0000-4000-8000-000000000010', 'x@example.test'),
  ('80000000-0000-4000-8000-000000000011', 's@example.test');
update public.profiles set status = 'active', display_name = 'Pessoa Teste' where id::text like '80000000%';
update public.profiles set platform_role = 'admin' where id = '80000000-0000-4000-8000-000000000009';
update public.profiles set platform_role = 'restaurant_operator' where id = '80000000-0000-4000-8000-000000000001';
update public.profiles set status = 'deleted' where id = '80000000-0000-4000-8000-000000000010';
update public.profiles set status = 'suspended' where id = '80000000-0000-4000-8000-000000000011';

insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status) values
  ('81000000-0000-4000-8000-000000000001', 'Teste Um', 'Boa Viagem', 'Rua de Teste, 1', '{japonesa}', 2, 'active');
insert into public.restaurant_hours (restaurant_id, weekday, opens, closes)
select '81000000-0000-4000-8000-000000000001', d, time '00:00', time '24:00' from generate_series(0, 6) d;
insert into public.restaurant_members (restaurant_id, user_id)
  values ('81000000-0000-4000-8000-000000000001', '80000000-0000-4000-8000-000000000001');

insert into public.matches (id, user_a, user_b) values
  ('82000000-0000-4000-8000-000000000001', '80000000-0000-4000-8000-00000000000a', '80000000-0000-4000-8000-00000000000b'),
  ('82000000-0000-4000-8000-000000000002', '80000000-0000-4000-8000-00000000000c', '80000000-0000-4000-8000-00000000000d');

-- ---------------------------------------------------------------- GK9-2: anon x M4 (catálogo)
-- Todas as funções criadas ou redefinidas em 20261211040000_reservations.sql
create temporary table m4_functions (fname text primary key) on commit drop;
insert into m4_functions values
  ('private.biz_error'), ('private.can_operate_restaurant'), ('private.can_plan_in_match'),
  ('private.can_view_profile'), ('private.cancel_match_plans'), ('private.is_active_match_participant'),
  ('private.is_regular_user'), ('private.is_valid_slot'), ('private.on_match_closed'),
  ('private.on_profile_deleted'), ('private.on_profile_marked_deleted'), ('private.on_restaurant_deactivated'),
  ('private.require_regular_user'), ('private.set_reservation_status'), ('private.touch_proposal'),
  ('private.validate_reservation_transition'), ('private.validate_restaurant_hours'),
  ('public.admin_link_operator'), ('public.admin_unlink_operator'), ('public.block_user'),
  ('public.cancel_reservation'), ('public.decide_reservation'), ('public.get_match_plans'),
  ('public.get_match_restaurants'), ('public.get_my_matches'), ('public.get_operator_restaurants'),
  ('public.get_request_history'), ('public.get_restaurant_requests'), ('public.get_restaurant_slots'),
  ('public.propose_date'), ('public.report_user'), ('public.respond_date_proposal'),
  ('public.undo_last_pass'), ('public.unmatch'), ('public.withdraw_date_proposal');
grant select on m4_functions to anon, authenticated;

select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname || '.' || p.proname in (select fname from m4_functions)),
  35, 'catálogo: as 35 funções do M4 existem');
select results_eq(
  $$ select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname || '.' || p.proname in (select fname from m4_functions)
       and has_function_privilege('anon', p.oid, 'execute')
     order by 1 $$,
  $$ select null::text where false $$,
  'anon não tem EXECUTE em nenhuma função do M4 (GK9-2)');
select results_eq(
  $$ select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where n.nspname || '.' || p.proname in (select fname from m4_functions)
       and a.grantee = 0 and a.privilege_type = 'EXECUTE'
     order by 1 $$,
  $$ select null::text where false $$,
  'nenhuma função do M4 tem EXECUTE para PUBLIC (inclui as funções de gatilho)');
select results_eq(
  $$ select t || ':' || pr from unnest(array['public.restaurant_hours', 'public.restaurant_members',
       'public.date_proposals', 'public.reservation_requests', 'public.reservation_status_history']) t
     cross join unnest(array['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger']) pr
     where has_table_privilege('anon', t, pr) order by 1 $$,
  $$ select null::text where false $$,
  'anon não tem privilégio nenhum nas tabelas do M4 (GK9-2)');

-- ---------------------------------------------------------------- GK9-2: anon chamando de fato
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

select throws_ok($$ select * from public.get_restaurant_slots('81000000-0000-4000-8000-000000000001', current_date + 2) $$,
  '42501', null, 'anon: get_restaurant_slots');
select throws_ok($$ select public.propose_date('82000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001', now() + interval '1 day') $$,
  '42501', null, 'anon: propose_date');
select throws_ok($$ select public.respond_date_proposal(gen_random_uuid(), true) $$, '42501', null, 'anon: respond_date_proposal');
select throws_ok($$ select public.withdraw_date_proposal(gen_random_uuid()) $$, '42501', null, 'anon: withdraw_date_proposal');
select throws_ok($$ select public.cancel_reservation(gen_random_uuid()) $$, '42501', null, 'anon: cancel_reservation');
select throws_ok($$ select * from public.get_match_plans('82000000-0000-4000-8000-000000000001') $$, '42501', null, 'anon: get_match_plans');
select throws_ok($$ select * from public.get_operator_restaurants() $$, '42501', null, 'anon: get_operator_restaurants');
select throws_ok($$ select * from public.get_restaurant_requests('81000000-0000-4000-8000-000000000001', null) $$,
  '42501', null, 'anon: get_restaurant_requests');
select throws_ok($$ select public.decide_reservation(gen_random_uuid(), true, null) $$, '42501', null, 'anon: decide_reservation');
select throws_ok($$ select * from public.get_request_history(gen_random_uuid()) $$, '42501', null, 'anon: get_request_history');
select throws_ok($$ select public.admin_link_operator('o@example.test', '81000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'anon: admin_link_operator');
select throws_ok($$ select public.admin_unlink_operator('80000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'anon: admin_unlink_operator');
select throws_ok($$ select * from public.get_my_matches() $$, '42501', null, 'anon: get_my_matches');
select throws_ok($$ select public.unmatch('82000000-0000-4000-8000-000000000001') $$, '42501', null, 'anon: unmatch');
select throws_ok($$ select public.block_user('80000000-0000-4000-8000-00000000000a') $$, '42501', null, 'anon: block_user');
select throws_ok($$ select public.report_user('80000000-0000-4000-8000-00000000000a', null::public.report_context,
  null::public.report_category, null::text) $$, '42501', null, 'anon: report_user');
select throws_ok($$ select public.undo_last_pass() $$, '42501', null, 'anon: undo_last_pass');
select throws_ok($$ select * from public.get_match_restaurants('82000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'anon: get_match_restaurants');
select throws_ok($$ select public.send_message('82000000-0000-4000-8000-000000000001', 'oi') $$, '42501', null, 'anon: send_message');
select throws_ok($$ select public.touch_activity() $$, '42501', null, 'anon: touch_activity');

select throws_ok($$ select count(*) from public.restaurant_hours $$, '42501', null, 'anon não lê restaurant_hours');
select throws_ok($$ select count(*) from public.restaurant_members $$, '42501', null, 'anon não lê restaurant_members');
select throws_ok($$ select count(*) from public.date_proposals $$, '42501', null, 'anon não lê date_proposals');
select throws_ok($$ select count(*) from public.reservation_requests $$, '42501', null, 'anon não lê reservation_requests');
select throws_ok($$ select count(*) from public.reservation_status_history $$, '42501', null, 'anon não lê reservation_status_history');
reset role;

-- ---------------------------------------------------------------- US-33: proposta_encontro
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"80000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select ok(public.propose_date('82000000-0000-4000-8000-000000000001', '81000000-0000-4000-8000-000000000001',
  (((now() at time zone 'America/Recife')::date + 2) + time '20:00') at time zone 'America/Recife') is not null,
  'A propõe encontro');
select set_config('request.jwt.claims', '{"sub":"80000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
select ok(public.propose_date('82000000-0000-4000-8000-000000000002', '81000000-0000-4000-8000-000000000001',
  (((now() at time zone 'America/Recife')::date + 3) + time '20:00') at time zone 'America/Recife') is not null,
  'D propõe encontro');
reset role;

select results_eq(
  $$ select user_pseudo_id, props from public.events where name = 'proposta_encontro' order by created_at, id $$,
  $$ values (private.pseudo_id('80000000-0000-4000-8000-00000000000a'), '{}'::jsonb),
            (private.pseudo_id('80000000-0000-4000-8000-00000000000d'), '{}'::jsonb) $$,
  'proposta_encontro gravado uma vez por proposta, com o pseudo_id de quem propôs e sem props (US-33)');
select is((select count(*)::int from public.events where name = 'encontro_proposto'), 0,
  'nome antigo encontro_proposto não é mais gravado');
select ok((select bool_and(user_pseudo_id !~ '80000000' and user_pseudo_id ~ '^[0-9a-f]{64}$')
  from public.events where name = 'proposta_encontro'), 'evento não contém o id real (só hash)');

-- os convidados aceitam: viram pedidos pendentes (nenhum evento de reserva confirmada ainda)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"80000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select ok(public.respond_date_proposal(
  (select proposal_id from public.get_match_plans('82000000-0000-4000-8000-000000000001')), true) is not null, 'B aceita');
select set_config('request.jwt.claims', '{"sub":"80000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select ok(public.respond_date_proposal(
  (select proposal_id from public.get_match_plans('82000000-0000-4000-8000-000000000002')), true) is not null, 'C aceita');
reset role;
select is((select count(*)::int from public.events where name = 'reserva_confirmada'), 0, 'pedido pendente não gera reserva_confirmada');

select set_config('t.req_ab', (select id::text from public.reservation_requests
  where match_id = '82000000-0000-4000-8000-000000000001'), true);
select set_config('t.req_cd', (select id::text from public.reservation_requests
  where match_id = '82000000-0000-4000-8000-000000000002'), true);

-- ---------------------------------------------------------------- US-33: reserva_confirmada
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"80000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$ select public.decide_reservation(current_setting('t.req_cd')::uuid, false, 'Lotado') $$, 'operador recusa C–D');
select lives_ok($$ select public.decide_reservation(current_setting('t.req_ab')::uuid, true, null) $$, 'operador confirma A–B');
select throws_ok($$ select public.decide_reservation(current_setting('t.req_ab')::uuid, true, null) $$,
  'P0001', 'reservation_unavailable', 'segunda confirmação falha (sem evento duplicado)');
reset role;

select results_eq(
  $$ select user_pseudo_id, props from public.events where name = 'reserva_confirmada' $$,
  $$ values (private.pseudo_id('80000000-0000-4000-8000-00000000000a'), '{}'::jsonb) $$,
  'reserva_confirmada: uma vez, só na confirmação, com o pseudo_id de quem propôs (US-33)');
select is((select count(*)::int from public.events
  where user_pseudo_id = private.pseudo_id('80000000-0000-4000-8000-000000000001')), 0,
  'nenhum evento com o pseudo_id do operador');
select ok(not exists (select 1 from public.events where name in ('proposta_encontro', 'reserva_confirmada')
  and (props::text ~ '8[0-2]000000' or user_pseudo_id ~ '8[0-2]000000')),
  'eventos sem ids de pessoa, match, restaurante ou pedido');

-- ---------------------------------------------------------------- PR #5 P3: mensagem só com caracteres invisíveis
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"80000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.send_message('82000000-0000-4000-8000-000000000001', E'　') $$,
  '22023', 'invalid message', 'recusa U+3000 (espaço ideográfico)');
select throws_ok($$ select public.send_message('82000000-0000-4000-8000-000000000001', E' ‍') $$,
  '22023', 'invalid message', 'recusa U+2003 + U+200D');
select throws_ok($$ select public.send_message('82000000-0000-4000-8000-000000000001', E'​') $$,
  '22023', 'invalid message', 'recusa U+200B');
select throws_ok($$ select public.send_message('82000000-0000-4000-8000-000000000001', E'‌') $$,
  '22023', 'invalid message', 'recusa U+200C');
select throws_ok($$ select public.send_message('82000000-0000-4000-8000-000000000001', E'‍') $$,
  '22023', 'invalid message', 'recusa U+200D');
select throws_ok($$ select public.send_message('82000000-0000-4000-8000-000000000001', E'⁠') $$,
  '22023', 'invalid message', 'recusa U+2060');
select throws_ok($$ select public.send_message('82000000-0000-4000-8000-000000000001', E'﻿') $$,
  '22023', 'invalid message', 'recusa U+FEFF');
select throws_ok($$ select public.send_message('82000000-0000-4000-8000-000000000001', E' ') $$,
  '22023', 'invalid message', 'recusa U+00A0');
select throws_ok($$ select public.send_message('82000000-0000-4000-8000-000000000001',
  E' \t\n　 ​‌‍⁠﻿ ­ㅤ⠀️') $$,
  '22023', 'invalid message', 'recusa mistura de espaços Unicode e invisíveis');
select throws_ok($$ select public.send_message('82000000-0000-4000-8000-000000000001', '') $$,
  '22023', 'invalid message', 'recusa vazia (regressão)');
select lives_ok($$ select public.send_message('82000000-0000-4000-8000-000000000001', E'　oi​') $$,
  'aceita texto visível cercado de invisíveis');
select lives_ok($$ select public.send_message('82000000-0000-4000-8000-000000000001', 'Bora no japonês?') $$,
  'aceita mensagem normal');
reset role;
select is((select count(*)::int from public.messages where match_id = '82000000-0000-4000-8000-000000000001'), 2,
  'só as duas mensagens válidas foram gravadas');

-- ---------------------------------------------------------------- PR #5 P3: admin não lê mensagens (match ATIVO)
select is((select status::text from public.matches where id = '82000000-0000-4000-8000-000000000001'), 'active',
  'pré-condição: match A–B ativo');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"80000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select is((select count(*)::int from public.messages where match_id = '82000000-0000-4000-8000-000000000001'), 2,
  'controle: participante lê as mensagens do match ativo');
select set_config('request.jwt.claims', '{"sub":"80000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select is((select count(*)::int from public.messages), 0, 'admin não lê mensagens de match ativo');
select set_config('request.jwt.claims', '{"sub":"80000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from public.messages), 0, 'operador não lê mensagens de match ativo');
reset role;

-- ---------------------------------------------------------------- PR #5 P3: touch_activity
update public.profiles set last_active_at = '2020-01-01T00:00:00Z' where id::text like '80000000%';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"80000000-0000-4000-8000-000000000010","role":"authenticated"}', true);
select lives_ok($$ select public.touch_activity() $$, 'conta excluída chama touch_activity sem erro');
select set_config('request.jwt.claims', '{"sub":"80000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select lives_ok($$ select public.touch_activity() $$, 'conta suspensa chama touch_activity sem erro');
select set_config('request.jwt.claims', '{"sub":"80000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$ select public.touch_activity() $$, 'operador chama touch_activity sem erro');
select set_config('request.jwt.claims', '{"sub":"80000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.touch_activity() $$, 'admin chama touch_activity sem erro');
select set_config('request.jwt.claims', '{"sub":"80000000-0000-4000-8000-00000000000e","role":"authenticated"}', true);
select lives_ok($$ select public.touch_activity() $$, 'usuário ativo chama touch_activity');
reset role;
select results_eq(
  $$ select id::text, last_active_at > '2020-01-01T00:00:00Z' from public.profiles
     where id in ('80000000-0000-4000-8000-000000000010', '80000000-0000-4000-8000-000000000011',
                  '80000000-0000-4000-8000-000000000001', '80000000-0000-4000-8000-000000000009') order by 1 $$,
  $$ values ('80000000-0000-4000-8000-000000000001', false), ('80000000-0000-4000-8000-000000000009', false),
            ('80000000-0000-4000-8000-000000000010', false), ('80000000-0000-4000-8000-000000000011', false) $$,
  'touch_activity não mexe em conta excluída, suspensa, operador nem admin');
select is((select status::text from public.profiles where id = '80000000-0000-4000-8000-000000000010'), 'deleted',
  'conta excluída continua excluída');
select ok((select last_active_at > '2020-01-01T00:00:00Z' from public.profiles where id = '80000000-0000-4000-8000-00000000000e'),
  'controle: usuário ativo tem a atividade registrada');

-- ---------------------------------------------------------------- atributos de segurança das funções redefinidas
create temporary table redefined (sig regprocedure) on commit drop;
insert into redefined values
  ('public.send_message(uuid, text)'), ('public.touch_activity()'),
  ('public.propose_date(uuid, uuid, timestamptz)'), ('public.decide_reservation(uuid, boolean, text)');

select results_eq(
  -- proconfig tem collation "C" no catálogo: normaliza para texto com a collation padrão (pgTAP real compara com EXCEPT)
  $$ select r.sig::text collate "default", p.prosecdef, array_to_string(p.proconfig, ';') collate "default",
       has_function_privilege('anon', p.oid, 'execute'),
       has_function_privilege('authenticated', p.oid, 'execute'),
       exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
               where a.grantee = 0 and a.privilege_type = 'EXECUTE')
     from redefined r join pg_proc p on p.oid = r.sig order by 1 $$,
  $$ values ('decide_reservation(uuid,boolean,text)', true, 'search_path=""', false, true, false),
            ('propose_date(uuid,uuid,timestamp with time zone)', true, 'search_path=""', false, true, false),
            ('send_message(uuid,text)', true, 'search_path=""', false, true, false),
            ('touch_activity()', true, 'search_path=""', false, true, false) $$,
  'redefinidas: security definer, search_path vazio, sem PUBLIC/anon, com authenticated');
select is(
  (select count(distinct (select array_agg(x::text order by x::text) from unnest(p.proacl) x))::int
   from pg_proc p
   where p.oid in (select sig from redefined) or p.oid = 'public.get_match_plans(uuid)'::regprocedure),
  1, 'redefinidas têm o mesmo proacl das demais RPCs do M4');
select ok((select bool_and(p.proacl is not null) from pg_proc p where p.oid in (select sig from redefined)),
  'redefinidas têm ACL explícita (não o padrão com PUBLIC)');

select * from finish();
rollback;
