-- Testes do Marco 4: encontro a partir do match, pedido de reserva e painel do restaurante (pgTAP).
-- US-19..US-24, US-29..US-32. Dados 100% sintéticos. Horários calculados a partir de now() (sem datas fixas).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(145);

-- ---------------------------------------------------------------- fixtures
-- A–B (M1), D–E (M2: bloqueio), F–G (M3: desfazer match), H–I (M4: exclusão de conta), C de fora,
-- O1 operador do R1, O2 operador do R2, Z admin, P conta comum que o admin vai vincular.
insert into auth.users (id, email) values
  ('70000000-0000-4000-8000-00000000000a', 'a@example.test'),
  ('70000000-0000-4000-8000-00000000000b', 'b@example.test'),
  ('70000000-0000-4000-8000-00000000000c', 'c@example.test'),
  ('70000000-0000-4000-8000-00000000000d', 'd@example.test'),
  ('70000000-0000-4000-8000-00000000000e', 'e@example.test'),
  ('70000000-0000-4000-8000-00000000000f', 'f@example.test'),
  ('70000000-0000-4000-8000-000000000010', 'g@example.test'),
  ('70000000-0000-4000-8000-000000000011', 'h@example.test'),
  ('70000000-0000-4000-8000-000000000012', 'i@example.test'),
  ('70000000-0000-4000-8000-000000000001', 'o1@example.test'),
  ('70000000-0000-4000-8000-000000000002', 'o2@example.test'),
  ('70000000-0000-4000-8000-000000000003', 'Novo.Operador@example.test'),
  ('70000000-0000-4000-8000-000000000009', 'z@example.test'),
  ('70000000-0000-4000-8000-000000000013', 'j@example.test'),
  ('70000000-0000-4000-8000-000000000014', 'k@example.test'),
  ('70000000-0000-4000-8000-000000000015', 'l@example.test');
update public.profiles set status = 'active', display_name = 'Pessoa Teste' where id::text like '70000000%';
update public.profiles set display_name = 'Ana Maria Teste' where id = '70000000-0000-4000-8000-00000000000a';
update public.profiles set display_name = 'Helena Teste' where id = '70000000-0000-4000-8000-000000000011';
update public.profiles set platform_role = 'admin' where id = '70000000-0000-4000-8000-000000000009';
update public.profiles set platform_role = 'restaurant_operator', display_name = 'Olga Operadora'
  where id = '70000000-0000-4000-8000-000000000001';
update public.profiles set platform_role = 'restaurant_operator', display_name = 'Otto Operador'
  where id = '70000000-0000-4000-8000-000000000002';
update public.profiles set status = 'pending_onboarding'
  where id in ('70000000-0000-4000-8000-000000000003', '70000000-0000-4000-8000-000000000015');

-- dados de usuário que o operador NÃO pode ler
insert into public.consents (profile_id, type, version) values ('70000000-0000-4000-8000-00000000000a', 'restricoes_alimentares', 'v1');
update public.profile_private set birth_date = '1995-01-01', neighborhood = 'Boa Viagem'
  where profile_id = '70000000-0000-4000-8000-00000000000a';
insert into public.food_profiles (profile_id, cuisines, outing_styles, price_range, relationship_intent)
  values ('70000000-0000-4000-8000-00000000000a', '{japonesa,nordestina,pizza}', '{boteco}', 2, 'conhecer_pessoas');
insert into public.dietary_private (profile_id, restrictions) values ('70000000-0000-4000-8000-00000000000a', '{vegano}');
insert into storage.objects (bucket_id, name) values ('profile-photos', '70000000-0000-4000-8000-00000000000a/a.jpg');
insert into public.profile_photos (profile_id, path, position)
  values ('70000000-0000-4000-8000-00000000000a', '70000000-0000-4000-8000-00000000000a/a.jpg', 0);

-- R1 aberto o dia todo (todo dia); R2 só 12:00–13:00; R3 inativo
insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status) values
  ('71000000-0000-4000-8000-000000000001', 'Teste Um', 'Boa Viagem', 'Rua de Teste, 1', '{japonesa}', 2, 'active'),
  ('71000000-0000-4000-8000-000000000002', 'Teste Dois', 'Graças', 'Rua de Teste, 2', '{italiana}', 2, 'active'),
  ('71000000-0000-4000-8000-000000000003', 'Teste Três', 'Derby', 'Rua de Teste, 3', '{pizza}', 2, 'inactive'),
  ('71000000-0000-4000-8000-000000000004', 'Teste Quatro', 'Derby', 'Rua de Teste, 4', '{pizza}', 2, 'active'),
  ('71000000-0000-4000-8000-000000000005', 'Teste Cinco', 'Derby', 'Rua de Teste, 5', '{pizza}', 2, 'active');
insert into public.restaurant_hours (restaurant_id, weekday, opens, closes)
select r, d, o, c from generate_series(0, 6) d,
  (values ('71000000-0000-4000-8000-000000000001'::uuid, time '00:00', time '24:00'),
          ('71000000-0000-4000-8000-000000000002'::uuid, time '12:00', time '13:00'),
          ('71000000-0000-4000-8000-000000000003'::uuid, time '00:00', time '24:00'),
          ('71000000-0000-4000-8000-000000000004'::uuid, time '00:00', time '24:00')) v(r, o, c);
insert into public.restaurant_members (restaurant_id, user_id) values
  ('71000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-000000000001'),
  ('71000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-000000000002');

insert into public.matches (id, user_a, user_b) values
  ('72000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-00000000000a', '70000000-0000-4000-8000-00000000000b'),
  ('72000000-0000-4000-8000-000000000002', '70000000-0000-4000-8000-00000000000d', '70000000-0000-4000-8000-00000000000e'),
  ('72000000-0000-4000-8000-000000000003', '70000000-0000-4000-8000-00000000000f', '70000000-0000-4000-8000-000000000010'),
  ('72000000-0000-4000-8000-000000000004', '70000000-0000-4000-8000-000000000011', '70000000-0000-4000-8000-000000000012'),
  ('72000000-0000-4000-8000-000000000005', '70000000-0000-4000-8000-000000000013', '70000000-0000-4000-8000-000000000014');
insert into public.interactions (actor_id, target_id, type)
  values ('70000000-0000-4000-8000-000000000015', '70000000-0000-4000-8000-00000000000a', 'like');
insert into public.messages (match_id, sender_id, body)
  values ('72000000-0000-4000-8000-000000000001', '70000000-0000-4000-8000-00000000000a', 'mensagem privada');

-- ---------------------------------------------------------------- horários e validações da proposta (A)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);

select results_eq(
  $$ select to_char(starts_at at time zone 'America/Recife', 'HH24:MI')
     from public.get_restaurant_slots('71000000-0000-4000-8000-000000000002', (now() at time zone 'America/Recife')::date + 2) $$,
  $$ values ('12:00'), ('12:30') $$, 'slots de 30 min dentro do horário do dia');
select is((select count(*) from public.get_restaurant_slots('71000000-0000-4000-8000-000000000003', (now() at time zone 'America/Recife')::date + 2)),
  0::bigint, 'restaurante inativo não tem slots');
select is((select count(*) from public.get_restaurant_slots('71000000-0000-4000-8000-000000000001', (now() at time zone 'America/Recife')::date + 31)),
  0::bigint, 'sem slots além de 30 dias');
select ok((select coalesce(bool_and(starts_at >= now() + interval '1 hour'), true)
  from public.get_restaurant_slots('71000000-0000-4000-8000-000000000001', (now() at time zone 'America/Recife')::date)), 'só slots com 1 h de antecedência');
select is((select count(*) from public.restaurant_hours where restaurant_id = '71000000-0000-4000-8000-000000000001'), 7::bigint,
  'usuário lê o horário de restaurante ativo');
select is((select count(*) from public.restaurant_hours where restaurant_id = '71000000-0000-4000-8000-000000000003'), 0::bigint,
  'usuário não lê o horário de restaurante inativo');
select throws_ok($$ insert into public.restaurant_hours (restaurant_id, weekday, opens, closes)
  values ('71000000-0000-4000-8000-000000000002', 1, '06:00', '07:00') $$, '42501', null, 'usuário não altera horários');

select throws_ok($$ select public.propose_date('72000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001',
  date_trunc('hour', now())) $$, 'P0001', 'past_date', 'data passada (ou com menos de 1 h) é recusada');
select throws_ok($$ select public.propose_date('72000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001',
  date_trunc('hour', now()) + interval '31 days') $$, 'P0001', 'too_far', 'mais de 30 dias é recusado');
select throws_ok($$ select public.propose_date('72000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000002',
  (((now() at time zone 'America/Recife')::date + 2) + time '14:00') at time zone 'America/Recife') $$,
  'P0001', 'outside_hours', 'fora do horário de funcionamento é recusado');
select throws_ok($$ select public.propose_date('72000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000002',
  (((now() at time zone 'America/Recife')::date + 2) + time '12:45') at time zone 'America/Recife') $$,
  'P0001', 'outside_hours', 'horário fora da grade de 30 min é recusado');
select throws_ok($$ select public.propose_date('72000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000002',
  (((now() at time zone 'America/Recife')::date + 2) + time '13:00') at time zone 'America/Recife') $$,
  'P0001', 'outside_hours', 'horário de fechamento não é slot');
select throws_ok($$ select public.propose_date('72000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000003',
  date_trunc('hour', now()) + interval '3 hours') $$, 'P0001', 'restaurant_unavailable', 'restaurante inativo é recusado');
select throws_ok($$ select public.propose_date('72000000-0000-4000-8000-000000000002', '71000000-0000-4000-8000-000000000001',
  date_trunc('hour', now()) + interval '3 hours') $$, 'P0001', 'match_unavailable', 'quem não é do match não propõe');

select ok(public.propose_date('72000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000002',
  (((now() at time zone 'America/Recife')::date + 2) + time '12:00') at time zone 'America/Recife') is not null,
  'participante propõe encontro (US-19)');
select throws_ok($$ select public.propose_date('72000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001',
  date_trunc('hour', now()) + interval '3 hours') $$, 'P0001', 'open_plan_exists', 'um plano aberto por match');
select results_eq($$ select proposed_by_me, restaurant_name, proposal_status, reservation_id is null
  from public.get_match_plans('72000000-0000-4000-8000-000000000001') $$,
  $$ values (true, 'Teste Dois'::text, 'pending'::text, true) $$, 'get_match_plans mostra a proposta pendente');
select throws_ok($$ select public.respond_date_proposal(
  (select proposal_id from public.get_match_plans('72000000-0000-4000-8000-000000000001') limit 1), true) $$,
  'P0001', 'proposal_unavailable', 'quem propôs não aceita a própria proposta');
select throws_ok($$ select * from public.date_proposals $$, '42501', null, 'sem leitura direta de date_proposals');
reset role;

-- ---------------------------------------------------------------- C (de fora) não vê nem age
select set_config('t.p1', (select id::text from public.date_proposals where match_id = '72000000-0000-4000-8000-000000000001'), true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select is((select count(*) from public.get_match_plans('72000000-0000-4000-8000-000000000001')), 0::bigint,
  'quem não é do match não vê os planos');
select throws_ok($$ select public.respond_date_proposal(current_setting('t.p1')::uuid, true) $$,
  'P0001', 'match_unavailable', 'quem não é do match não responde');
select throws_ok($$ select public.withdraw_date_proposal(current_setting('t.p1')::uuid) $$,
  'P0001', 'proposal_unavailable', 'quem não é do match não retira a proposta');
reset role;

-- ---------------------------------------------------------------- B recusa; A propõe de novo; B aceita
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select throws_ok($$ select public.withdraw_date_proposal(
  (select proposal_id from public.get_match_plans('72000000-0000-4000-8000-000000000001') limit 1)) $$,
  'P0001', 'proposal_unavailable', 'só quem propôs retira a proposta');
select is(public.respond_date_proposal(
  (select proposal_id from public.get_match_plans('72000000-0000-4000-8000-000000000001') limit 1), false), null::uuid,
  'recusar a proposta devolve null');
select results_eq($$ select proposed_by_me, proposal_status from public.get_match_plans('72000000-0000-4000-8000-000000000001') $$,
  $$ values (false, 'declined'::text) $$, 'proposta recusada');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select ok(public.propose_date('72000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001',
  date_trunc('hour', now()) + interval '5 hours') is not null, 'nova proposta depois da recusa');
select lives_ok($$ select public.withdraw_date_proposal(
  (select proposal_id from public.get_match_plans('72000000-0000-4000-8000-000000000001') limit 1)) $$, 'quem propôs retira');
select results_eq($$ select proposal_status from public.get_match_plans('72000000-0000-4000-8000-000000000001') limit 1 $$,
  $$ values ('withdrawn'::text) $$, 'proposta retirada');
select ok(public.propose_date('72000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001',
  date_trunc('hour', now()) + interval '3 hours') is not null, 'proposta para o caminho feliz');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select ok(public.respond_date_proposal(
  (select proposal_id from public.get_match_plans('72000000-0000-4000-8000-000000000001') limit 1), true) is not null,
  'o outro participante aceita e o pedido de reserva é criado (US-20)');
select results_eq($$ select proposal_status, reservation_status from public.get_match_plans('72000000-0000-4000-8000-000000000001') limit 1 $$,
  $$ values ('accepted'::text, 'pending'::text) $$, 'proposta aceita e pedido pendente');
select throws_ok($$ select public.respond_date_proposal(
  (select proposal_id from public.get_match_plans('72000000-0000-4000-8000-000000000001') limit 1), true) $$,
  'P0001', 'proposal_unavailable', 'proposta já respondida não é respondida de novo');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.propose_date('72000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001',
  date_trunc('hour', now()) + interval '6 hours') $$, 'P0001', 'open_plan_exists', 'pedido pendente também é plano aberto');
reset role;

select results_eq($$ select contact_first_name, party_size, status from public.reservation_requests
  where match_id = '72000000-0000-4000-8000-000000000001' $$,
  $$ values ('Ana'::text, 2::smallint, 'pending'::text) $$, 'pedido guarda só o primeiro nome de quem propôs e 2 pessoas');

-- ---------------------------------------------------------------- operador O1 (R1)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select results_eq($$ select restaurant_id, name from public.get_operator_restaurants() $$,
  $$ values ('71000000-0000-4000-8000-000000000001'::uuid, 'Teste Um'::text) $$, 'operador vê só o restaurante vinculado');
select results_eq($$ select contact_first_name, party_size, status, decline_reason, decided_at
  from public.get_restaurant_requests('71000000-0000-4000-8000-000000000001') $$,
  $$ values ('Ana'::text, 2::smallint, 'pending'::text, null::text, null::timestamptz) $$, 'operador lista os pedidos do seu restaurante (US-29)');
select is((select count(*) from public.get_restaurant_requests('71000000-0000-4000-8000-000000000001', 'confirmed')), 0::bigint,
  'filtro por status');
select throws_ok($$ select * from public.get_restaurant_requests('71000000-0000-4000-8000-000000000002') $$,
  'P0001', 'not_allowed', 'operador não lista pedidos de outro restaurante');
select throws_ok($$ select public.decide_reservation(
  (select request_id from public.get_restaurant_requests('71000000-0000-4000-8000-000000000001') limit 1), false, repeat('x', 201)) $$,
  '22023', null, 'motivo com mais de 200 caracteres é recusado');
select lives_ok($$ select public.decide_reservation(
  (select request_id from public.get_restaurant_requests('71000000-0000-4000-8000-000000000001') limit 1), true, repeat('x', 300)) $$,
  'operador confirma (US-30); motivo é ignorado na confirmação, mesmo longo');
select throws_ok($$ select public.decide_reservation(
  (select request_id from public.get_restaurant_requests('71000000-0000-4000-8000-000000000001') limit 1), false) $$,
  'P0001', 'reservation_unavailable', 'segunda decisão sobre o mesmo pedido recebe reservation_unavailable');
select results_eq($$ select status, decline_reason, decided_at is not null from public.get_restaurant_requests('71000000-0000-4000-8000-000000000001') $$,
  $$ values ('confirmed'::text, null::text, true) $$, 'pedido confirmado sem motivo');
select results_eq($$ select from_status, to_status, actor from public.get_request_history(
  (select request_id from public.get_restaurant_requests('71000000-0000-4000-8000-000000000001') limit 1)) $$,
  $$ values (null::text, 'pending'::text, 'cliente'::text), ('pending', 'confirmed', 'Olga Operadora') $$,
  'histórico com cliente e nome do operador (US-31)');
reset role;

select is((select count(*) from public.audit_log where action = 'reservation_confirmed'
  and entity_id = (select id::text from public.reservation_requests where match_id = '72000000-0000-4000-8000-000000000001')),
  1::bigint, 'decisão auditada');
select ok(pg_get_functiondef('public.decide_reservation(uuid, boolean, text)'::regprocedure) ~* 'for update',
  'decide_reservation trava a linha (FOR UPDATE) contra decisões simultâneas');

-- ---------------------------------------------------------------- isolamento: O2 (R2) não alcança pedido do R1
select set_config('t.r1', (select id::text from public.reservation_requests where match_id = '72000000-0000-4000-8000-000000000001'), true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select results_eq($$ select name from public.get_operator_restaurants() $$, $$ values ('Teste Dois'::text) $$,
  'outro operador vê só o próprio restaurante');
select throws_ok($$ select public.decide_reservation(current_setting('t.r1')::uuid, false) $$,
  'P0001', 'not_allowed', 'operador de outro restaurante não decide');
select throws_ok($$ select * from public.get_request_history(current_setting('t.r1')::uuid) $$,
  'P0001', 'not_allowed', 'operador de outro restaurante não vê o histórico');
select throws_ok($$ select * from public.get_restaurant_requests('71000000-0000-4000-8000-000000000001') $$,
  'P0001', 'not_allowed', 'operador de outro restaurante não lista');
reset role;

-- ---------------------------------------------------------------- operador não lê dados dos usuários
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is((select count(*) from public.profiles where id <> '70000000-0000-4000-8000-000000000001'), 0::bigint, 'operador não lê profiles de usuários');
select is((select count(*) from public.profile_private where profile_id <> '70000000-0000-4000-8000-000000000001'), 0::bigint,
  'operador não lê profile_private (gênero, nascimento, localização)');
select is((select count(*) from public.messages), 0::bigint, 'operador não lê mensagens');
select is((select count(*) from public.food_profiles), 0::bigint, 'operador não lê food_profiles');
select is((select count(*) from public.dietary_private), 0::bigint, 'operador não lê restrições alimentares');
select is((select count(*) from public.profile_photos), 0::bigint, 'operador não lê registros de fotos');
select is((select count(*) from storage.objects where bucket_id = 'profile-photos'), 0::bigint, 'operador não lê arquivos de fotos');
select throws_ok($$ select * from public.reservation_requests $$, '42501', null, 'operador não lê reservation_requests direto');
select throws_ok($$ select * from public.reservation_status_history $$, '42501', null, 'operador não lê o histórico direto');
select throws_ok($$ select * from public.matches $$, '42501', null, 'operador não lê matches');
select is((select count(*) from public.get_match_plans('72000000-0000-4000-8000-000000000001')), 0::bigint, 'operador não vê planos do match');
select throws_ok($$ select public.propose_date('72000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001',
  date_trunc('hour', now()) + interval '8 hours') $$, 'P0001', 'match_unavailable', 'operador não propõe encontro');
reset role;

select ok(not has_column_privilege('authenticated', 'public.reservation_requests', 'match_id', 'select')
  and not has_column_privilege('authenticated', 'public.reservation_requests', 'contact_first_name', 'select')
  and not has_column_privilege('authenticated', 'public.date_proposals', 'proposer_id', 'select'),
  'nenhuma coluna das tabelas de reserva é legível diretamente');
select is(pg_get_function_result('public.get_restaurant_requests(uuid, text)'::regprocedure),
  'TABLE(request_id uuid, contact_first_name text, party_size smallint, starts_at timestamp with time zone, status text, decline_reason text, created_at timestamp with time zone, decided_at timestamp with time zone)',
  'painel recebe só as colunas do US-23 (sem ids de usuários, chat, fotos, preferências)');
select is(pg_get_function_result('public.get_request_history(uuid)'::regprocedure),
  'TABLE(from_status text, to_status text, actor text, at timestamp with time zone)', 'histórico sem ids de pessoas');

-- ---------------------------------------------------------------- cancelamento pelo participante; recusa com motivo
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select throws_ok($$ select public.cancel_reservation(current_setting('t.r1')::uuid) $$,
  'P0001', 'reservation_unavailable', 'quem não é do match não cancela');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select lives_ok($$ select public.cancel_reservation(
  (select reservation_id from public.get_match_plans('72000000-0000-4000-8000-000000000001') limit 1)) $$,
  'participante cancela reserva confirmada (US-22)');
select results_eq($$ select reservation_status from public.get_match_plans('72000000-0000-4000-8000-000000000001') limit 1 $$,
  $$ values ('cancelled'::text) $$, 'reserva cancelada');
select throws_ok($$ select public.cancel_reservation(
  (select reservation_id from public.get_match_plans('72000000-0000-4000-8000-000000000001') limit 1)) $$,
  'P0001', 'reservation_unavailable', 'reserva cancelada não é cancelada de novo');
select ok(public.propose_date('72000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001',
  date_trunc('hour', now()) + interval '4 hours') is not null, 'reserva cancelada libera nova proposta');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select ok(public.respond_date_proposal(
  (select proposal_id from public.get_match_plans('72000000-0000-4000-8000-000000000001') limit 1), true) is not null,
  'A aceita a proposta de B');
reset role;

select is((select contact_first_name from public.reservation_requests where status = 'pending'
  and match_id = '72000000-0000-4000-8000-000000000001'), 'Pessoa'::text, 'primeiro nome é de quem propôs (B)');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$ select public.decide_reservation(
  (select request_id from public.get_restaurant_requests('71000000-0000-4000-8000-000000000001', 'pending') limit 1), false,
  '  Lotado nesse horário  ') $$, 'operador recusa com motivo (US-30)');
select results_eq($$ select r.status from public.get_restaurant_requests('71000000-0000-4000-8000-000000000001') r $$,
  $$ values ('declined'::text), ('cancelled'::text) $$, 'ordem: pendentes primeiro, depois os demais por data desc');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select results_eq($$ select reservation_status, decline_reason from public.get_match_plans('72000000-0000-4000-8000-000000000001') limit 1 $$,
  $$ values ('declined'::text, 'Lotado nesse horário'::text) $$, 'participante vê a recusa e o motivo (US-21)');
select is((select count(*) from public.get_match_plans('72000000-0000-4000-8000-000000000001')), 4::bigint, 'histórico de planos do match');
reset role;
select is((select count(*) from public.audit_log where action = 'reservation_declined'
  and metadata ->> 'with_reason' = 'true'), 1::bigint, 'recusa auditada');

-- ---------------------------------------------------------------- bloqueio cancela proposta pendente (M2)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
select ok(public.propose_date('72000000-0000-4000-8000-000000000002', '71000000-0000-4000-8000-000000000001',
  date_trunc('hour', now()) + interval '3 hours') is not null, 'D propõe');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-00000000000e","role":"authenticated"}', true);
select lives_ok($$ select public.block_user('70000000-0000-4000-8000-00000000000d') $$, 'E bloqueia D');
reset role;
select is((select status from public.date_proposals where match_id = '72000000-0000-4000-8000-000000000002'), 'cancelled'::text,
  'bloqueio cancela a proposta pendente');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
select throws_ok($$ select public.propose_date('72000000-0000-4000-8000-000000000002', '71000000-0000-4000-8000-000000000001',
  date_trunc('hour', now()) + interval '3 hours') $$, 'P0001', 'match_unavailable', 'bloqueado não propõe');
reset role;

-- ---------------------------------------------------------------- desfazer match cancela reserva confirmada (M3)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-00000000000f","role":"authenticated"}', true);
select ok(public.propose_date('72000000-0000-4000-8000-000000000003', '71000000-0000-4000-8000-000000000001',
  date_trunc('hour', now()) + interval '3 hours') is not null, 'F propõe');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000010","role":"authenticated"}', true);
select ok(public.respond_date_proposal(
  (select proposal_id from public.get_match_plans('72000000-0000-4000-8000-000000000003') limit 1), true) is not null, 'G aceita');
reset role;
select set_config('t.r3', (select id::text from public.reservation_requests where match_id = '72000000-0000-4000-8000-000000000003'), true);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$ select public.decide_reservation(current_setting('t.r3')::uuid, true) $$, 'O1 confirma');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000010","role":"authenticated"}', true);
select lives_ok($$ select public.unmatch('72000000-0000-4000-8000-000000000003') $$, 'G desfaz o match');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select results_eq($$ select from_status, to_status, actor from public.get_request_history(current_setting('t.r3')::uuid)
  order by at desc limit 1 $$,
  $$ values ('confirmed'::text, 'cancelled'::text, 'sistema'::text) $$, 'desfazer match cancela a reserva (ator sistema)');
reset role;

-- ---------------------------------------------------------------- exclusão de conta cancela pedido pendente (M4)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select ok(public.propose_date('72000000-0000-4000-8000-000000000004', '71000000-0000-4000-8000-000000000001',
  date_trunc('hour', now()) + interval '3 hours') is not null, 'H propõe');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select ok(public.respond_date_proposal(
  (select proposal_id from public.get_match_plans('72000000-0000-4000-8000-000000000004') limit 1), true) is not null, 'I aceita');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select lives_ok($$ select public.prepare_account_deletion() $$, 'H exclui a conta');
reset role;
select results_eq($$ select rr.status, rr.contact_first_name, h.actor_kind, h.actor_id
  from public.reservation_requests rr join public.reservation_status_history h on h.request_id = rr.id and h.to_status = 'cancelled'
  where rr.match_id = '72000000-0000-4000-8000-000000000004' $$,
  $$ values ('cancelled'::text, 'Cliente'::text, 'sistema'::text, null::uuid) $$,
  'exclusão de conta cancela o pedido (sistema) e remove o nome de quem propôs');
delete from auth.users where id = '70000000-0000-4000-8000-000000000012';
select results_eq($$ select status, match_id from public.reservation_requests rr
  where rr.restaurant_id = '71000000-0000-4000-8000-000000000001' and rr.contact_first_name = 'Cliente' $$,
  $$ values ('cancelled'::text, null::uuid) $$, 'remoção no Auth mantém o pedido cancelado para o restaurante, sem vínculo');

-- ---------------------------------------------------------------- admin vincula/desvincula operador
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.admin_link_operator('novo.operador@example.test', '71000000-0000-4000-8000-000000000002') $$,
  'P0001', 'not_allowed', 'usuário comum não vincula operador');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select public.admin_link_operator('novo.operador@example.test', '71000000-0000-4000-8000-000000000001') $$,
  'P0001', 'not_allowed', 'operador não vincula operador');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select throws_ok($$ select public.admin_link_operator('ninguem@example.test', '71000000-0000-4000-8000-000000000002') $$,
  'P0001', 'user_not_found', 'e-mail inexistente');
select lives_ok($$ select public.admin_link_operator('novo.operador@example.test', '71000000-0000-4000-8000-000000000002') $$,
  'admin vincula operador por e-mail (US-32)');
select results_eq($$ select platform_role::text, status::text from public.profiles where id = '70000000-0000-4000-8000-000000000003' $$,
  $$ values ('restaurant_operator'::text, 'active'::text) $$, 'conta vira operador ativo');
select is((select count(*) from public.audit_log where action = 'operator_linked'
  and metadata ->> 'user_id' = '70000000-0000-4000-8000-000000000003'), 1::bigint, 'vínculo auditado');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select results_eq($$ select name from public.get_operator_restaurants() $$, $$ values ('Teste Dois'::text) $$, 'novo operador vê o restaurante');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_unlink_operator('70000000-0000-4000-8000-000000000003', '71000000-0000-4000-8000-000000000002') $$,
  'admin desvincula operador');
select is((select count(*) from public.audit_log where action = 'operator_unlinked'
  and metadata ->> 'user_id' = '70000000-0000-4000-8000-000000000003'), 1::bigint, 'desvínculo auditado');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok($$ select * from public.get_restaurant_requests('71000000-0000-4000-8000-000000000002') $$,
  'P0001', 'not_allowed', 'desvinculado perde o acesso');
select throws_ok($$ select public.admin_unlink_operator('70000000-0000-4000-8000-000000000002', '71000000-0000-4000-8000-000000000002') $$,
  'P0001', 'not_allowed', 'não admin não desvincula');
reset role;

-- ---------------------------------------------------------------- correções QA: participante suspenso/menor (M5: J–K)
update public.profiles set status = 'suspended' where id = '70000000-0000-4000-8000-000000000014';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000013","role":"authenticated"}', true);
select throws_ok($$ select public.propose_date('72000000-0000-4000-8000-000000000005', '71000000-0000-4000-8000-000000000004', date_trunc('hour', now()) + interval '3 hours') $$,
  'P0001', 'match_unavailable', 'outro participante suspenso: não propõe');
reset role;
update public.profiles set status = 'underage' where id = '70000000-0000-4000-8000-000000000014';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000013","role":"authenticated"}', true);
select throws_ok($$ select public.propose_date('72000000-0000-4000-8000-000000000005', '71000000-0000-4000-8000-000000000004', date_trunc('hour', now()) + interval '3 hours') $$,
  'P0001', 'match_unavailable', 'outro participante menor de idade: não propõe');
reset role;
update public.profiles set status = 'active' where id = '70000000-0000-4000-8000-000000000014';

-- ---------------------------------------------------------------- QA P2-1: restaurante muda depois da proposta
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000013","role":"authenticated"}', true);
select ok(public.propose_date('72000000-0000-4000-8000-000000000005', '71000000-0000-4000-8000-000000000004', date_trunc('hour', now()) + interval '3 hours') is not null, 'J propõe no R4');
reset role;
delete from public.restaurant_hours where restaurant_id = '71000000-0000-4000-8000-000000000004';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000014","role":"authenticated"}', true);
select throws_ok($$ select public.respond_date_proposal((select proposal_id from public.get_match_plans('72000000-0000-4000-8000-000000000005') limit 1), true) $$,
  'P0001', 'proposal_unavailable', 'horário deixou de existir: aceite recusado');
reset role;
insert into public.restaurant_hours (restaurant_id, weekday, opens, closes) select '71000000-0000-4000-8000-000000000004', d, '00:00', '24:00' from generate_series(0, 6) d;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000014","role":"authenticated"}', true);
select ok(public.respond_date_proposal((select proposal_id from public.get_match_plans('72000000-0000-4000-8000-000000000005') limit 1), true) is not null,
  'K aceita com o horário de volta');
reset role;
update public.restaurants set status = 'inactive' where id = '71000000-0000-4000-8000-000000000004';
select results_eq($$ select rr.status, h.actor_kind from public.reservation_requests rr
  join public.reservation_status_history h on h.request_id = rr.id and h.to_status = 'cancelled'
  where rr.match_id = '72000000-0000-4000-8000-000000000005' $$, $$ values ('cancelled'::text, 'sistema'::text) $$,
  'desativar o restaurante cancela o pedido futuro (sistema)');
update public.restaurants set status = 'active' where id = '71000000-0000-4000-8000-000000000004';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000013","role":"authenticated"}', true);
select ok(public.propose_date('72000000-0000-4000-8000-000000000005', '71000000-0000-4000-8000-000000000004', date_trunc('hour', now()) + interval '4 hours') is not null, 'J propõe de novo');
reset role;
update public.restaurants set status = 'inactive' where id = '71000000-0000-4000-8000-000000000004';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000014","role":"authenticated"}', true);
select results_eq($$ select proposal_status from public.get_match_plans('72000000-0000-4000-8000-000000000005') limit 1 $$, $$ values ('cancelled'::text) $$,
  'desativar o restaurante cancela a proposta pendente');
select throws_ok($$ select public.respond_date_proposal((select proposal_id from public.get_match_plans('72000000-0000-4000-8000-000000000005') limit 1), true) $$,
  'P0001', 'proposal_unavailable', 'proposta cancelada não é aceita');
reset role;
update public.restaurants set status = 'active' where id = '71000000-0000-4000-8000-000000000004';

-- ---------------------------------------------------------------- QA P3-5: proposta vencida aparece e fica como expired
insert into public.date_proposals (match_id, proposer_id, restaurant_id, starts_at)
  values ('72000000-0000-4000-8000-000000000005', '70000000-0000-4000-8000-000000000013', '71000000-0000-4000-8000-000000000004', now() + interval '30 minutes');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000013","role":"authenticated"}', true);
select results_eq($$ select proposal_status from public.get_match_plans('72000000-0000-4000-8000-000000000005') limit 1 $$, $$ values ('expired'::text) $$,
  'proposta pendente vencida aparece como expired');
select throws_ok($$ select public.withdraw_date_proposal((select proposal_id from public.get_match_plans('72000000-0000-4000-8000-000000000005') limit 1)) $$,
  'P0001', 'proposal_unavailable', 'proposta vencida não é retirada');
reset role;

-- ---------------------------------------------------------------- QA P2-2: conta em uso não vira operador
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select throws_ok($$ select public.admin_link_operator('a@example.test', '71000000-0000-4000-8000-000000000001') $$,
  'P0001', 'account_in_use', 'conta ativa com match não vira operador');
select throws_ok($$ select public.admin_link_operator('l@example.test', '71000000-0000-4000-8000-000000000001') $$,
  'P0001', 'account_in_use', 'conta com curtida não vira operador');
select lives_ok($$ select public.admin_link_operator('o2@example.test', '71000000-0000-4000-8000-000000000001') $$,
  'operador existente pode ser vinculado a outro restaurante');
reset role;

-- defesa em profundidade: conta que deixou de ser 'user' perde as funções de usuário
insert into public.messages (match_id, sender_id, body) values ('72000000-0000-4000-8000-000000000005', '70000000-0000-4000-8000-000000000013', 'oi K');
update public.profiles set platform_role = 'restaurant_operator' where id = '70000000-0000-4000-8000-000000000014';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000014","role":"authenticated"}', true);
select is((select count(*) from public.get_my_matches()), 0::bigint, 'não usuário: get_my_matches vazio');
select is((select count(*) from public.messages), 0::bigint, 'não usuário: não lê mensagens');
select throws_ok($$ select public.send_message('72000000-0000-4000-8000-000000000005', 'oi') $$, '42501', null, 'não usuário: não envia mensagem');
select throws_ok($$ select * from public.get_icebreakers('72000000-0000-4000-8000-000000000005') $$, '42501', null, 'não usuário: sem quebra-gelo');
select is(private.can_view_profile('70000000-0000-4000-8000-000000000013'), false, 'não usuário: não vê fotos do match');
select is((select count(*) from public.get_match_plans('72000000-0000-4000-8000-000000000005')), 0::bigint, 'não usuário: get_match_plans vazio');
select throws_ok($$ select public.propose_date('72000000-0000-4000-8000-000000000005', '71000000-0000-4000-8000-000000000004', date_trunc('hour', now()) + interval '6 hours') $$,
  'P0001', 'match_unavailable', 'não usuário: não propõe');
select throws_ok(format('select public.cancel_reservation(%L)', current_setting('t.r1')), 'P0001', 'reservation_unavailable',
  'não usuário: não cancela reserva');
select throws_ok($$ select * from public.get_discovery_feed() $$, '42501', null, 'não usuário: sem descoberta');
select throws_ok($$ select public.interact('70000000-0000-4000-8000-000000000013', 'like') $$, '42501', null, 'não usuário: não curte');
select throws_ok($$ select public.undo_last_pass() $$, '42501', null, 'não usuário: não desfaz passar');
select throws_ok($$ select * from public.get_match_restaurants('72000000-0000-4000-8000-000000000005') $$, '42501', null, 'não usuário: sem restaurantes do match');
select throws_ok($$ select public.unmatch('72000000-0000-4000-8000-000000000005') $$, '42501', null, 'não usuário: não desfaz match');
select throws_ok($$ select public.block_user('70000000-0000-4000-8000-000000000013') $$, '42501', null, 'não usuário: não bloqueia');
select throws_ok($$ select public.report_user('70000000-0000-4000-8000-000000000013', 'chat', 'outro') $$, '42501', null, 'não usuário: não denuncia');
reset role;

update public.matches set status = 'unmatched' where id = '72000000-0000-4000-8000-000000000005';
select is((select status from public.date_proposals where match_id = '72000000-0000-4000-8000-000000000005' order by created_at desc limit 1), 'expired'::text,
  'cancelamento automático grava a proposta vencida como expired');

-- ---------------------------------------------------------------- QA P2-3: remoção no Auth independe da ordem das cascatas
insert into auth.users (id, email) values ('70000000-0000-4000-8000-000000000016', 'u@example.test'), ('70000000-0000-4000-8000-000000000017', 'v@example.test'), ('70000000-0000-4000-8000-000000000018', 'w@example.test'),
  ('70000000-0000-4000-8000-000000000019', 'x@example.test'), ('70000000-0000-4000-8000-00000000001a', 'y@example.test'), ('70000000-0000-4000-8000-00000000001b', 'q@example.test');
update public.profiles set status = 'active', display_name = 'Ursula Teste' where id in ('70000000-0000-4000-8000-000000000016', '70000000-0000-4000-8000-000000000017', '70000000-0000-4000-8000-000000000018', '70000000-0000-4000-8000-000000000019', '70000000-0000-4000-8000-00000000001a', '70000000-0000-4000-8000-00000000001b');
insert into public.matches (id, user_a, user_b) values ('72000000-0000-4000-8000-000000000006', '70000000-0000-4000-8000-000000000016', '70000000-0000-4000-8000-000000000017'), ('72000000-0000-4000-8000-000000000007', '70000000-0000-4000-8000-000000000018', '70000000-0000-4000-8000-000000000019'), ('72000000-0000-4000-8000-000000000008', '70000000-0000-4000-8000-00000000001a', '70000000-0000-4000-8000-00000000001b');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000016","role":"authenticated"}', true);
select ok(public.propose_date('72000000-0000-4000-8000-000000000006', '71000000-0000-4000-8000-000000000001', date_trunc('hour', now()) + interval '3 hours') is not null, 'M6: propõe');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000017","role":"authenticated"}', true);
select ok(public.respond_date_proposal((select proposal_id from public.get_match_plans('72000000-0000-4000-8000-000000000006') limit 1), true) is not null, 'M6: aceita');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000018","role":"authenticated"}', true);
select ok(public.propose_date('72000000-0000-4000-8000-000000000007', '71000000-0000-4000-8000-000000000001', date_trunc('hour', now()) + interval '3 hours') is not null, 'M7: propõe');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000019","role":"authenticated"}', true);
select ok(public.respond_date_proposal((select proposal_id from public.get_match_plans('72000000-0000-4000-8000-000000000007') limit 1), true) is not null, 'M7: aceita');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-00000000001a","role":"authenticated"}', true);
select ok(public.propose_date('72000000-0000-4000-8000-000000000008', '71000000-0000-4000-8000-000000000001', date_trunc('hour', now()) + interval '3 hours') is not null, 'M8: propõe');
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-00000000001b","role":"authenticated"}', true);
select ok(public.respond_date_proposal((select proposal_id from public.get_match_plans('72000000-0000-4000-8000-000000000008') limit 1), true) is not null, 'M8: aceita');
reset role;
select set_config('t.m6', (select id::text from public.reservation_requests where match_id = '72000000-0000-4000-8000-000000000006'), true);
select set_config('t.m7', (select id::text from public.reservation_requests where match_id = '72000000-0000-4000-8000-000000000007'), true);
select set_config('t.m8', (select id::text from public.reservation_requests where match_id = '72000000-0000-4000-8000-000000000008'), true);

-- ordem 1: a que o banco escolher
delete from auth.users where id = '70000000-0000-4000-8000-000000000016';
select results_eq($$ select rr.status, rr.contact_first_name, rr.proposer_id is null, h.actor_kind
  from public.reservation_requests rr join public.reservation_status_history h on h.request_id = rr.id and h.to_status = 'cancelled'
  where rr.id = current_setting('t.m6')::uuid $$,
  $$ values ('cancelled'::text, 'Cliente'::text, true, 'sistema'::text) $$, 'remoção no Auth (m6): pedido cancelado pelo sistema e sem o nome');

-- ordem 2: força a cascata profiles → date_proposals a rodar antes de profiles → matches (gatilhos RI disparam por nome)
do $$
declare t text;
begin
  select tg.tgname into t from pg_trigger tg join pg_constraint c on c.oid = tg.tgconstraint
  where tg.tgrelid = 'public.profiles'::regclass and c.conrelid = 'public.date_proposals'::regclass
    and tg.tgfoid = '"RI_FKey_cascade_del"'::regproc;
  execute format('alter trigger %I on public.profiles rename to %I', t, 'RI_ConstraintTrigger_a_0');
end;
$$;
select ok(exists (select 1 from pg_trigger where tgrelid = 'public.profiles'::regclass and tgname = 'RI_ConstraintTrigger_a_0'),
  'cascata de date_proposals forçada a rodar primeiro');
delete from auth.users where id = '70000000-0000-4000-8000-000000000018';
select results_eq($$ select rr.status, rr.contact_first_name, rr.proposer_id is null, h.actor_kind
  from public.reservation_requests rr join public.reservation_status_history h on h.request_id = rr.id and h.to_status = 'cancelled'
  where rr.id = current_setting('t.m7')::uuid $$,
  $$ values ('cancelled'::text, 'Cliente'::text, true, 'sistema'::text) $$, 'remoção no Auth (m7): pedido cancelado pelo sistema e sem o nome');

-- P3-1: match já encerrado e depois exclusão pelo app — o nome sai mesmo assim
update public.matches set status = 'unmatched' where id = '72000000-0000-4000-8000-000000000008';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-00000000001a","role":"authenticated"}', true);
select lives_ok($$ select public.prepare_account_deletion() $$, 'Y exclui a conta com o match já encerrado');
reset role;
select is((select contact_first_name from public.reservation_requests where id = current_setting('t.m8')::uuid), 'Cliente'::text,
  'exclusão pelo app remove o nome mesmo com o match já encerrado');

-- ---------------------------------------------------------------- QA P3-2: ordem do painel e operador suspenso
insert into public.reservation_requests (restaurant_id, starts_at, contact_first_name, status) values
  ('71000000-0000-4000-8000-000000000005', now() - interval '1 hour', 'Passado', 'pending'),
  ('71000000-0000-4000-8000-000000000005', now() + interval '3 days', 'Conf', 'confirmed'),
  ('71000000-0000-4000-8000-000000000005', now() + interval '2 days', 'Futuro', 'pending');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select results_eq($$ select contact_first_name from public.get_restaurant_requests('71000000-0000-4000-8000-000000000005') $$,
  $$ values ('Futuro'::text), ('Conf'), ('Passado') $$, 'pendentes futuros primeiro; pendente vencido vai para baixo');
reset role;
update public.profiles set status = 'suspended' where id = '70000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"70000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select * from public.get_restaurant_requests('71000000-0000-4000-8000-000000000001') $$,
  'P0001', 'not_allowed', 'operador suspenso perde o acesso');
select is((select count(*) from public.get_operator_restaurants()), 0::bigint, 'operador suspenso não lista restaurantes');
reset role;

select * from finish();
rollback;
