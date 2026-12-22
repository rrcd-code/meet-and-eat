-- Testes do Marco 8, fatia C (pgTAP): surpresa com consentimento (US-42..US-50).
-- Migration: 20261222020000_m8c_surprise.sql. Dados 100% sintéticos; horários a partir de now() (fixo na transação).
-- Matriz: criador, convidado, outro usuário, anon, dono, gerente, funcionário, outro restaurante, admin.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(237);

create function pg_temp.login(p_uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;

-- ---------------------------------------------------------------- fixtures
-- Pares (match): M1 A(titular)–B, M2 D–E, M3 F–G, M4 H–I, M5 J–K, M6 P–Q (linhas inseridas direto, bordas de prazo).
-- C usuário de fora. R1: dono DN, gerente GR, funcionário FU. R2: dono O2. R3 ativo (será desativado). AD admin.
insert into auth.users (id, email) values
  ('c1000000-0000-4000-8000-000000000001', 'a@example.test'),
  ('c1000000-0000-4000-8000-000000000002', 'b@example.test'),
  ('c1000000-0000-4000-8000-000000000003', 'c@example.test'),
  ('c1000000-0000-4000-8000-000000000004', 'd@example.test'),
  ('c1000000-0000-4000-8000-000000000005', 'e@example.test'),
  ('c1000000-0000-4000-8000-000000000006', 'f@example.test'),
  ('c1000000-0000-4000-8000-000000000007', 'g@example.test'),
  ('c1000000-0000-4000-8000-000000000008', 'h@example.test'),
  ('c1000000-0000-4000-8000-000000000009', 'i@example.test'),
  ('c1000000-0000-4000-8000-00000000000a', 'j@example.test'),
  ('c1000000-0000-4000-8000-00000000000b', 'k@example.test'),
  ('c1000000-0000-4000-8000-00000000000c', 'p@example.test'),
  ('c1000000-0000-4000-8000-00000000000d', 'q@example.test'),
  ('c1000000-0000-4000-8000-000000000021', 'dn@example.test'),
  ('c1000000-0000-4000-8000-000000000022', 'gr@example.test'),
  ('c1000000-0000-4000-8000-000000000023', 'fu@example.test'),
  ('c1000000-0000-4000-8000-000000000024', 'o2@example.test'),
  ('c1000000-0000-4000-8000-000000000031', 'ad@example.test');
update public.profiles set status = 'active', display_name = 'Pessoa Teste' where id::text like 'c1000000%';
update public.profiles set display_name = 'Anabela Teste' where id = 'c1000000-0000-4000-8000-000000000001';
update public.profiles set display_name = 'Bartolomeu Teste' where id = 'c1000000-0000-4000-8000-000000000002';
update public.profiles set platform_role = 'restaurant_operator'
  where id in ('c1000000-0000-4000-8000-000000000021', 'c1000000-0000-4000-8000-000000000022',
               'c1000000-0000-4000-8000-000000000023', 'c1000000-0000-4000-8000-000000000024');
update public.profiles set platform_role = 'admin' where id = 'c1000000-0000-4000-8000-000000000031';

insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status) values
  ('c2000000-0000-4000-8000-000000000001', 'Surpresa Um', 'Boa Viagem', 'Rua de Teste, 1', '{nordestina}', 2, 'active'),
  ('c2000000-0000-4000-8000-000000000002', 'Surpresa Dois', 'Graças', 'Rua de Teste, 2', '{italiana}', 2, 'active'),
  ('c2000000-0000-4000-8000-000000000003', 'Surpresa Três', 'Derby', 'Rua de Teste, 3', '{pizza}', 2, 'active');
insert into public.restaurant_members (restaurant_id, user_id, role) values
  ('c2000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000021', 'dono'),
  ('c2000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000022', 'gerente'),
  ('c2000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000023', 'funcionario'),
  ('c2000000-0000-4000-8000-000000000002', 'c1000000-0000-4000-8000-000000000024', 'dono');

insert into public.menu_categories (id, restaurant_id, name, position) values
  ('c5000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000001', 'Pratos', 0),
  ('c5000000-0000-4000-8000-000000000002', 'c2000000-0000-4000-8000-000000000002', 'Pratos R2', 0);
insert into public.menu_items (id, restaurant_id, category_id, name, price_cents, is_available, hidden_by_admin, hidden_reason) values
  ('c6000000-0000-4000-8000-000000000001', 'c2000000-0000-4000-8000-000000000001', 'c5000000-0000-4000-8000-000000000001',
   'Bolo fictício', 3000, true, false, null),
  ('c6000000-0000-4000-8000-000000000002', 'c2000000-0000-4000-8000-000000000001', 'c5000000-0000-4000-8000-000000000001',
   'Esgotado fictício', 3000, false, false, null),
  ('c6000000-0000-4000-8000-000000000003', 'c2000000-0000-4000-8000-000000000001', 'c5000000-0000-4000-8000-000000000001',
   'Oculto fictício', 3000, true, true, 'teste'),
  ('c6000000-0000-4000-8000-000000000004', 'c2000000-0000-4000-8000-000000000002', 'c5000000-0000-4000-8000-000000000002',
   'Item do R2', 3000, true, false, null);

insert into public.matches (id, user_a, user_b) values
  ('c4000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000002'),
  ('c4000000-0000-4000-8000-000000000002', 'c1000000-0000-4000-8000-000000000004', 'c1000000-0000-4000-8000-000000000005'),
  ('c4000000-0000-4000-8000-000000000003', 'c1000000-0000-4000-8000-000000000006', 'c1000000-0000-4000-8000-000000000007'),
  ('c4000000-0000-4000-8000-000000000004', 'c1000000-0000-4000-8000-000000000008', 'c1000000-0000-4000-8000-000000000009'),
  ('c4000000-0000-4000-8000-000000000005', 'c1000000-0000-4000-8000-00000000000a', 'c1000000-0000-4000-8000-00000000000b'),
  ('c4000000-0000-4000-8000-000000000006', 'c1000000-0000-4000-8000-00000000000c', 'c1000000-0000-4000-8000-00000000000d');
insert into public.messages (match_id, sender_id, body)
  values ('c4000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001', 'mensagem sintética');

-- Pedidos de reserva (confirmados, exceto RES09 pendente). Titular = proposer_id.
insert into public.reservation_requests (id, match_id, proposer_id, restaurant_id, starts_at, contact_first_name, status)
select ('c3000000-0000-4000-8000-0000000000' || lpad(v.n, 2, '0'))::uuid, ('c4000000-0000-4000-8000-00000000000' || v.m)::uuid,
  v.proposer::uuid, ('c2000000-0000-4000-8000-00000000000' || v.r)::uuid, now() + v.offs, 'Anabela', v.st
from (values
  ('01', '1', 'c1000000-0000-4000-8000-000000000001', '1', interval '48 hours', 'confirmed'),
  ('02', '1', 'c1000000-0000-4000-8000-000000000001', '1', interval '49 hours', 'confirmed'),
  ('03', '1', 'c1000000-0000-4000-8000-000000000001', '1', interval '50 hours', 'confirmed'),
  ('04', '1', 'c1000000-0000-4000-8000-000000000001', '1', interval '51 hours', 'confirmed'),
  ('05', '1', 'c1000000-0000-4000-8000-000000000001', '1', interval '52 hours', 'confirmed'),
  ('06', '2', 'c1000000-0000-4000-8000-000000000004', '1', interval '12 hours', 'confirmed'),
  ('07', '2', 'c1000000-0000-4000-8000-000000000004', '1', interval '12 hours' - interval '1 minute', 'confirmed'),
  ('08', '2', 'c1000000-0000-4000-8000-000000000004', '1', interval '48 hours', 'confirmed'),
  ('09', '2', 'c1000000-0000-4000-8000-000000000004', '1', interval '48 hours', 'pending'),
  ('10', '3', 'c1000000-0000-4000-8000-000000000006', '1', interval '48 hours', 'confirmed'),
  ('11', '3', 'c1000000-0000-4000-8000-000000000006', '1', interval '49 hours', 'confirmed'),
  ('12', '4', 'c1000000-0000-4000-8000-000000000008', '1', interval '48 hours', 'confirmed'),
  ('13', '5', 'c1000000-0000-4000-8000-00000000000a', '1', interval '48 hours', 'confirmed'),
  ('14', '2', 'c1000000-0000-4000-8000-000000000004', '3', interval '48 hours', 'confirmed'),
  ('15', '2', 'c1000000-0000-4000-8000-000000000004', '1', interval '53 hours', 'confirmed'),
  ('16', '2', 'c1000000-0000-4000-8000-000000000004', '1', interval '54 hours', 'confirmed'),
  ('17', '2', 'c1000000-0000-4000-8000-000000000004', '1', interval '20 hours', 'confirmed'),
  ('18', '1', 'c1000000-0000-4000-8000-000000000001', '1', interval '55 hours', 'confirmed'),
  ('30', '6', 'c1000000-0000-4000-8000-00000000000c', '1', interval '20 hours', 'confirmed'),
  ('31', '6', 'c1000000-0000-4000-8000-00000000000c', '1', interval '20 hours', 'confirmed'),
  ('32', '6', 'c1000000-0000-4000-8000-00000000000c', '1', interval '3 hours', 'confirmed'),
  ('33', '6', 'c1000000-0000-4000-8000-00000000000c', '1', interval '3 hours' + interval '1 minute', 'confirmed'),
  ('34', '6', 'c1000000-0000-4000-8000-00000000000c', '1', interval '2 hours', 'confirmed'),
  ('35', '6', 'c1000000-0000-4000-8000-00000000000c', '1', interval '2 hours' + interval '1 minute', 'confirmed'),
  ('36', '6', 'c1000000-0000-4000-8000-00000000000c', '1', - interval '1 minute', 'confirmed'),
  ('37', '6', 'c1000000-0000-4000-8000-00000000000c', '1', - interval '31 days', 'confirmed'),
  ('38', '6', 'c1000000-0000-4000-8000-00000000000c', '1', - interval '29 days', 'confirmed'),
  ('39', '6', 'c1000000-0000-4000-8000-00000000000c', '1', interval '20 hours', 'confirmed')
) v(n, m, proposer, r, offs, st);

-- Surpresas inseridas direto (P cria, Q convidado) para as bordas de prazo
insert into public.surprises (id, reservation_id, restaurant_id, starts_at, creator_id, invitee_id, invitee_is_holder,
  surprise_type, creator_note, status, invitee_deadline, invitee_accepted_at, sent_to_restaurant_at, invitee_limits, invitee_note)
select ('c7000000-0000-4000-8000-0000000000' || v.n)::uuid, ('c3000000-0000-4000-8000-0000000000' || v.n)::uuid,
  'c2000000-0000-4000-8000-000000000001', rr.starts_at, 'c1000000-0000-4000-8000-00000000000c',
  'c1000000-0000-4000-8000-00000000000d', false, 'aniversario', 'Nota de borda', v.st::public.surprise_status,
  now() + v.dl, case when v.acc then now() - interval '1 hour' end, case when v.sent then now() - interval '1 hour' end,
  case when v.acc then '{sem_alcool}'::public.surprise_limit[] else '{}' end, case when v.acc then 'Limite de borda' end
from (values
  ('30', 'aguardando_convidado', interval '0', false, false),
  ('31', 'aguardando_convidado', interval '1 minute', false, false),
  ('32', 'aguardando_restaurante', interval '-1 day', true, true),
  ('33', 'aguardando_restaurante', interval '-1 day', true, true),
  ('34', 'confirmada', interval '-1 day', true, true),
  ('35', 'confirmada', interval '-1 day', true, true),
  ('36', 'confirmada', interval '-1 day', true, true),
  ('37', 'realizada', interval '-40 days', true, true),
  ('38', 'realizada', interval '-40 days', true, true),
  ('39', 'ajuste_necessario', interval '-1 minute', true, false)
) v(n, st, dl, acc, sent)
join public.reservation_requests rr on rr.id = ('c3000000-0000-4000-8000-0000000000' || v.n)::uuid;

-- ---------------------------------------------------------------- 1. estrutura e privilégios
select results_eq($$ select enum_range(null::public.surprise_type)::text $$,
  $$ values ('{comida_especifica,aniversario,pedido_de_namoro,musica,decoracao,outro}'::text) $$, 'tipos em lista fechada');
select results_eq($$ select enum_range(null::public.surprise_limit)::text $$,
  $$ values ('{sem_musica_ao_vivo,nada_em_publico,sem_fotos_ou_video,sem_alcool,sem_decoracao_chamativa}'::text) $$,
  'limites do convidado em lista fechada');
select ok('surpresa' = any (enum_range(null::public.report_context)::text[]), 'contexto de denúncia surpresa');
select ok(bool_and(c.relrowsecurity), 'RLS ligada nas tabelas da surpresa')
  from pg_class c where c.oid in ('public.surprises'::regclass, 'public.surprise_status_history'::regclass,
    'public.surprise_feature_blocks'::regclass, 'public.surprise_report_snapshots'::regclass);
select ok(not has_table_privilege('authenticated', 'public.surprises', 'select')
  and not has_table_privilege('authenticated', 'public.surprises', 'insert')
  and not has_table_privilege('authenticated', 'public.surprises', 'update')
  and not has_column_privilege('authenticated', 'public.surprises', 'status', 'select')
  and not has_column_privilege('authenticated', 'public.surprises', 'surprise_type', 'select')
  and not has_table_privilege('anon', 'public.surprises', 'select'), 'sem grant de tabela/coluna em surprises');
select ok(not has_table_privilege('authenticated', 'public.surprise_status_history', 'select')
  and not has_table_privilege('authenticated', 'public.surprise_report_snapshots', 'select')
  and not has_table_privilege('authenticated', 'public.surprise_feature_blocks', 'select'),
  'sem leitura direta de histórico, cópias de denúncia e bloqueios');
select ok(bool_and(p.prosecdef and p.proconfig @> array['search_path=""']), 'RPCs security definer com search_path vazio')
  from pg_proc p where p.oid in (
    'public.create_surprise(uuid, text, text, uuid)'::regprocedure,
    'public.respond_surprise(uuid, boolean, text[], text)'::regprocedure,
    'public.update_surprise(uuid, text, text, uuid)'::regprocedure,
    'public.revoke_surprise(uuid)'::regprocedure,
    'public.cancel_surprise(uuid)'::regprocedure,
    'public.get_my_surprises(uuid)'::regprocedure,
    'public.report_surprise(uuid, public.report_category, text)'::regprocedure,
    'public.restaurant_list_surprises(uuid)'::regprocedure,
    'public.restaurant_decide_surprise(uuid, boolean, text, text)'::regprocedure,
    'public.restaurant_cancel_surprise(uuid, text, text)'::regprocedure,
    'public.admin_get_surprise(uuid)'::regprocedure,
    'public.admin_get_report_surprise(uuid)'::regprocedure,
    'public.admin_moderate_surprise_note(uuid, text, boolean, text)'::regprocedure,
    'public.admin_set_surprise_block(uuid, boolean, text)'::regprocedure,
    'public.admin_cancel_surprise(uuid, text)'::regprocedure,
    'private.surprise_tick()'::regprocedure,
    'private.set_surprise_status(uuid, public.surprise_status, text, uuid, text)'::regprocedure);
select ok(bool_and(p.proconfig @> array['search_path=""']), 'todas as funções novas do private com search_path vazio')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and p.proname like '%surprise%';
select ok(not bool_or(has_function_privilege('anon', p.oid, 'execute')), 'anon não executa nenhuma RPC da surpresa')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where (n.nspname = 'public' and p.proname like '%surprise%') or (n.nspname = 'private' and p.proname like '%surprise%');
select ok(not bool_or(has_function_privilege('authenticated', p.oid, 'execute')), 'authenticated não executa auxiliares private')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and p.proname like '%surprise%';
select ok((select prorettype = 'void'::regtype from pg_proc where oid = 'public.respond_surprise(uuid, boolean, text[], text)'::regprocedure),
  'respond_surprise não devolve nada (o convidado não infere o resultado)');
select is((select (value ->> 'revoke_min_hours_before')::int from public.app_config where key = 'surprise_rules'), 2,
  'prazo de revogação PROPOSTA 2 h em app_config');
select throws_ok($$ update public.app_config set value = '{"create_min_hours":1}' where key = 'surprise_rules' $$,
  '22023', 'invalid surprise rules', 'regras incompletas recusadas');
select throws_ok($$ update public.app_config set value = '{"create_min_hours":12,"invitee_max_hours":24,"invitee_min_hours_before":2,"restaurant_min_hours_before":3,"revoke_min_hours_before":2,"per_user_30_days":3,"notes_retention_days":30}' where key = 'surprise_rules' $$,
  '22023', 'invalid surprise rules', 'prazos incoerentes recusados (convidado depois do restaurante)');

set local role anon;
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000001', 'aniversario') $$,
  '42501', null, 'anon não cria surpresa');
select throws_ok($$ select * from public.surprises $$, '42501', null, 'anon não lê surprises');
select throws_ok($$ select * from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001') $$,
  '42501', null, 'anon não lista surpresas do restaurante');
reset role;

-- ---------------------------------------------------------------- 2. criação (US-42)
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-000000000001');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000001', 'fogos') $$,
  'P0001', 'invalid_type', 'tipo fora da lista recusado');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000001', null) $$,
  'P0001', 'invalid_type', 'tipo obrigatório');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000001', 'aniversario', repeat('a', 201)) $$,
  'P0001', 'note_too_long', 'observação acima de 200 recusada');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000001', 'aniversario', 'veja https://exemplo.test') $$,
  'P0001', 'note_not_allowed', 'link recusado');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000001', 'aniversario', 'site exemplo.com.br') $$,
  'P0001', 'note_not_allowed', 'domínio recusado');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000001', 'aniversario', 'fala com pessoa@exemplo.test') $$,
  'P0001', 'note_not_allowed', 'e-mail recusado');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000001', 'aniversario', 'segue @perfil_teste') $$,
  'P0001', 'note_not_allowed', '@perfil recusado');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000001', 'aniversario', 'liga (81) 99999-0000') $$,
  'P0001', 'note_not_allowed', 'telefone recusado');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000001', 'aniversario', 'zap 81999990000') $$,
  'P0001', 'note_not_allowed', 'telefone sem separador recusado');
reset role;
select throws_ok($$ select private.surprise_clean_note('me chama no 81 9 9999 9999', 200) $$, 'P0001', 'note_not_allowed',
  'telefone com espaços recusado (QA P3)');
select throws_ok($$ select private.surprise_clean_note('8 1 9 8 7 6 5 4 3 2 1', 200) $$, 'P0001', 'note_not_allowed',
  'dígitos espaçados recusados');
select throws_ok($$ select private.surprise_clean_note('insta fulano_99', 200) $$, 'P0001', 'note_not_allowed', 'rede social recusada');
select throws_ok($$ select private.surprise_clean_note('fulano arroba gmail', 200) $$, 'P0001', 'note_not_allowed', '"arroba" recusado');
select throws_ok($$ select private.surprise_clean_note('fulano ponto com', 200) $$, 'P0001', 'note_not_allowed', '"ponto com" recusado');
select throws_ok($$ select private.surprise_clean_note('me acha no WhatsApp', 200) $$, 'P0001', 'note_not_allowed', 'WhatsApp recusado');
select is(private.surprise_clean_note('Aniversário 25/12/1998, mesa 12 com bolo de 3 andares', 200),
  'Aniversário 25/12/1998, mesa 12 com bolo de 3 andares', 'data e números curtos passam (limite documentado)');
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-000000000001');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000001', 'aniversario', null, 'c6000000-0000-4000-8000-000000000001') $$,
  'P0001', 'invalid_item', 'item só com o tipo comida_especifica');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000001', 'comida_especifica', null, 'c6000000-0000-4000-8000-000000000004') $$,
  'P0001', 'invalid_item', 'item de outro restaurante recusado');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000001', 'comida_especifica', null, 'c6000000-0000-4000-8000-000000000002') $$,
  'P0001', 'invalid_item', 'item indisponível recusado');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000001', 'comida_especifica', null, 'c6000000-0000-4000-8000-000000000003') $$,
  'P0001', 'invalid_item', 'item oculto pela moderação recusado');
select lives_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000001', 'aniversario',
  '  Bolo   com vela NotaSecreta 25 anos ') $$, 'A cria surpresa na reserva confirmada (S1)');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000001', 'musica') $$,
  'P0001', 'surprise_exists', 'segunda surpresa na mesma reserva recusada');
select pg_temp.login('c1000000-0000-4000-8000-000000000002');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000001', 'musica') $$,
  'P0001', 'surprise_exists', 'o outro participante também não cria outra');
select lives_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000002', 'comida_especifica',
  'Sobremesa favorita', 'c6000000-0000-4000-8000-000000000001') $$, 'B cria surpresa com item do cardápio (S2)');
select pg_temp.login('c1000000-0000-4000-8000-000000000003');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000003', 'aniversario') $$,
  'P0001', 'reservation_unavailable', 'usuário de fora não cria na reserva do casal');
select pg_temp.login('c1000000-0000-4000-8000-000000000021');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000003', 'aniversario') $$,
  'P0001', 'reservation_unavailable', 'dono do restaurante não cria surpresa');
select pg_temp.login('c1000000-0000-4000-8000-000000000031');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000003', 'aniversario') $$,
  'P0001', 'reservation_unavailable', 'admin não cria surpresa');
select pg_temp.login('c1000000-0000-4000-8000-000000000004');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000009', 'aniversario') $$,
  'P0001', 'reservation_unavailable', 'reserva pendente recusada');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000099', 'aniversario') $$,
  'P0001', 'reservation_unavailable', 'reserva inexistente recusada (mesmo erro)');
select lives_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000006', 'outro') $$,
  'criar exatamente 12 h antes é aceito (S5)');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000007', 'outro') $$,
  'P0001', 'too_late', 'criar a 12 h menos 1 min é recusado');
reset role;
select is((select invitee_deadline from public.surprises where reservation_id = 'c3000000-0000-4000-8000-000000000006'),
  now() + interval '6 hours', 'prazo do convidado = 6 h antes do horário quando vem antes de 24 h');
select is((select invitee_deadline from public.surprises where reservation_id = 'c3000000-0000-4000-8000-000000000001'),
  now() + interval '24 hours', 'prazo do convidado = 24 h quando vem antes');
select results_eq($$ select creator_id, invitee_id, invitee_is_holder, status::text, creator_note
  from public.surprises where reservation_id = 'c3000000-0000-4000-8000-000000000001' $$,
  $$ values ('c1000000-0000-4000-8000-000000000001'::uuid, 'c1000000-0000-4000-8000-000000000002'::uuid, false,
    'aguardando_convidado'::text, 'Bolo com vela NotaSecreta 25 anos'::text) $$,
  'S1: convidado = o outro, não é o titular; observação aparada; aguardando_convidado');
select is((select invitee_is_holder from public.surprises where reservation_id = 'c3000000-0000-4000-8000-000000000002'), true,
  'S2: criador B, convidado A = titular (calculado no servidor)');
select is((select count(*)::int from public.surprise_status_history h join public.surprises s on s.id = h.surprise_id
  where s.reservation_id = 'c3000000-0000-4000-8000-000000000001' and h.to_status = 'aguardando_convidado' and h.actor_kind = 'criador'),
  1, 'criação no histórico');
select ok(exists (select 1 from public.audit_log a join public.surprises s on s.id::text = a.entity_id
  where a.action = 'surprise_created' and s.reservation_id = 'c3000000-0000-4000-8000-000000000001'
    and a.metadata ->> 'type' = 'aniversario' and not (a.metadata::text ~ 'NotaSecreta')),
  'criação auditada sem o texto da observação');
select ok(exists (select 1 from public.events where name = 'surpresa_criada'), 'evento pseudonimizado surpresa_criada');

-- ---------------------------------------------------------------- 3. visão do convidado e de terceiros antes do aceite
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-000000000002');
select results_eq($$ select my_role, status, surprise_type, creator_note, menu_item_id, menu_item_name, decline_reason,
    can_respond, can_cancel
  from public.get_my_surprises('c3000000-0000-4000-8000-000000000001') $$,
  $$ values ('convidado'::text, 'aguardando_resposta'::text, null::text, null::text, null::uuid, null::text, null::text, true, false) $$,
  'convidado vê só a existência e o status neutro (sem tipo, observação, item)');
select ok((select string_agg(row_to_json(x)::text, '') from public.get_my_surprises() x where x.my_role = 'convidado')
  !~* '(aniversario|NotaSecreta|Bolo|Sobremesa|comida_especifica)', 'resposta inteira do convidado sem tipo nem conteúdo');
select throws_ok($$ select * from public.surprises $$, '42501', null, 'convidado não lê surprises direto');
select throws_ok($$ select surprise_type from public.surprises $$, '42501', null, 'convidado não lê a coluna do tipo');
select throws_ok($$ select * from public.surprise_status_history $$, '42501', null, 'convidado não lê o histórico');
select throws_ok($$ select * from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001') $$,
  'P0001', 'not_allowed', 'convidado não usa a lista do restaurante');
select throws_ok($$ select public.admin_get_surprise((select surprise_id from public.get_my_surprises('c3000000-0000-4000-8000-000000000001'))) $$,
  'P0001', 'not_allowed', 'convidado não usa a leitura do admin');
select is((select count(*)::int from public.audit_log), 0, 'convidado não lê audit_log');
select throws_ok($$ select public.cancel_surprise((select surprise_id from public.get_my_surprises('c3000000-0000-4000-8000-000000000001'))) $$,
  'P0001', 'surprise_unavailable', 'convidado não cancela como criador');
select throws_ok($$ select public.update_surprise((select surprise_id from public.get_my_surprises('c3000000-0000-4000-8000-000000000001')), 'musica') $$,
  'P0001', 'surprise_unavailable', 'convidado não edita');
select pg_temp.login('c1000000-0000-4000-8000-000000000001');
select results_eq($$ select my_role, status, surprise_type, creator_note, can_respond, can_cancel
  from public.get_my_surprises('c3000000-0000-4000-8000-000000000001') $$,
  $$ values ('criador'::text, 'aguardando_convidado'::text, 'aniversario'::text, 'Bolo com vela NotaSecreta 25 anos'::text, false, true) $$,
  'criador vê tudo');
select throws_ok($$ select public.respond_surprise((select surprise_id from public.get_my_surprises('c3000000-0000-4000-8000-000000000001')), true) $$,
  'P0001', 'surprise_unavailable', 'criador não responde a própria surpresa');
select pg_temp.login('c1000000-0000-4000-8000-000000000003');
select is((select count(*)::int from public.get_my_surprises()), 0, 'usuário de fora não vê nenhuma surpresa');
reset role;
-- ids das surpresas criadas por RPC, para os próximos passos (lidos como superusuário)
create temp table ids as select reservation_id, id from public.surprises;
grant select on ids to authenticated;
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-000000000003');
select throws_ok($$ select public.respond_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001'), true) $$,
  'P0001', 'surprise_unavailable', 'usuário de fora não responde');
select throws_ok($$ select public.revoke_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001')) $$,
  'P0001', 'surprise_unavailable', 'usuário de fora não revoga');
select throws_ok($$ select public.report_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001'), 'assedio') $$,
  'P0001', 'surprise_unavailable', 'usuário de fora não denuncia a surpresa');
select pg_temp.login('c1000000-0000-4000-8000-000000000021');
select is((select count(*)::int from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001')
  where request_id = 'c3000000-0000-4000-8000-000000000001'), 0, 'restaurante não vê surpresa antes do aceite do convidado');
select throws_ok($$ select public.restaurant_decide_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001'), true) $$,
  'P0001', 'surprise_unavailable', 'restaurante não decide antes do aceite (responde como inexistente)');
reset role;

-- ---------------------------------------------------------------- 4. resposta do convidado (US-43, US-44)
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-000000000002');
select throws_ok($$ select public.respond_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001'), null) $$,
  '22023', null, 'resposta obrigatória');
select throws_ok($$ select public.respond_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001'), true, '{sem_fogos}') $$,
  'P0001', 'invalid_limit', 'limite fora da lista recusado');
select throws_ok($$ select public.respond_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001'), true, '{sem_alcool}', repeat('b', 141)) $$,
  'P0001', 'note_too_long', 'observação do convidado acima de 140 recusada');
select throws_ok($$ select public.respond_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001'), true, '{sem_alcool}', 'me chama no www.exemplo.test') $$,
  'P0001', 'note_not_allowed', 'observação do convidado também é moderada');
select lives_ok($$ select public.respond_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001'),
  true, '{sem_fotos_ou_video,sem_alcool,sem_alcool}', 'Prefiro discreto') $$, 'convidado aceita com limites');
select results_eq($$ select status, surprise_type, creator_note, invitee_limits, invitee_note, can_respond, can_revoke
  from public.get_my_surprises('c3000000-0000-4000-8000-000000000001') $$,
  $$ values ('aguardando_confirmacao'::text, null::text, null::text, '{sem_fotos_ou_video,sem_alcool}'::text[],
    'Prefiro discreto'::text, false, true) $$, 'convidado vê os próprios limites e o status neutro, ainda sem tipo');
select throws_ok($$ select public.respond_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001'), false) $$,
  'P0001', 'surprise_unavailable', 'não responde duas vezes');
select pg_temp.login('c1000000-0000-4000-8000-000000000001');
select results_eq($$ select status, invitee_limits, invitee_note from public.get_my_surprises('c3000000-0000-4000-8000-000000000001') $$,
  $$ values ('aguardando_restaurante'::text, '{sem_fotos_ou_video,sem_alcool}'::text[], 'Prefiro discreto'::text) $$,
  'criador vê aguardando_restaurante e os limites');
-- S2: A (titular) recusa
select lives_ok($$ select public.respond_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000002'), false) $$,
  'A recusa a surpresa de B');
select results_eq($$ select my_role, status from public.get_my_surprises('c3000000-0000-4000-8000-000000000002') $$,
  $$ values ('convidado'::text, 'recusada'::text) $$, 'convidado vê a própria recusa');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000002', 'aniversario') $$,
  'P0001', 'surprise_exists', 'depois da recusa ninguém cria outra surpresa nessa reserva');
select pg_temp.login('c1000000-0000-4000-8000-000000000002');
select results_eq($$ select status, invitee_limits, invitee_note from public.get_my_surprises('c3000000-0000-4000-8000-000000000002') $$,
  $$ values ('recusada_convidado'::text, '{}'::text[], null::text) $$, 'criador vê a recusa sem detalhes');
-- S3: conflito tipo × limite
select pg_temp.login('c1000000-0000-4000-8000-000000000001');
select lives_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000003', 'musica', 'Violão na mesa') $$, 'A cria S3 (música)');
reset role;
insert into ids select reservation_id, id from public.surprises where reservation_id = 'c3000000-0000-4000-8000-000000000003';
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-000000000002');
select lives_ok($$ select public.respond_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000003'), true, '{sem_musica_ao_vivo}') $$,
  'B aceita com limite que conflita');
select results_eq($$ select status, surprise_type from public.get_my_surprises('c3000000-0000-4000-8000-000000000003') $$,
  $$ values ('aguardando_confirmacao'::text, null::text) $$,
  'convidado vê o mesmo status com ou sem conflito (não infere o tipo)');
select ok((select string_agg(row_to_json(x)::text, '') from public.get_my_surprises('c3000000-0000-4000-8000-000000000003') x)
  !~ '("musica"|Violão|ajuste)', 'resposta do convidado sem tipo, observação nem estado de ajuste');
select pg_temp.login('c1000000-0000-4000-8000-000000000021');
select is((select count(*)::int from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001')
  where request_id = 'c3000000-0000-4000-8000-000000000003'), 0, 'restaurante não vê surpresa em ajuste');
select pg_temp.login('c1000000-0000-4000-8000-000000000001');
select results_eq($$ select status, can_edit from public.get_my_surprises('c3000000-0000-4000-8000-000000000003') $$,
  $$ values ('ajuste_necessario'::text, true) $$, 'criador vê ajuste_necessario e pode editar');
select throws_ok($$ select public.update_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000003'), 'musica', 'Outra música') $$,
  'P0001', 'conflicts_with_limits', 'edição que ainda conflita é recusada');
select throws_ok($$ select public.update_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001'), 'musica') $$,
  'P0001', 'surprise_unavailable', 'editar fora de ajuste_necessario é recusado');
select lives_ok($$ select public.update_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000003'), 'decoracao', 'Flores na mesa') $$,
  'criador ajusta para decoração');
select results_eq($$ select status, surprise_type, creator_note from public.get_my_surprises('c3000000-0000-4000-8000-000000000003') $$,
  $$ values ('aguardando_restaurante'::text, 'decoracao'::text, 'Flores na mesa'::text) $$, 'ajuste vai ao restaurante');
select pg_temp.login('c1000000-0000-4000-8000-000000000002');
select results_eq($$ select status, surprise_type, creator_note from public.get_my_surprises('c3000000-0000-4000-8000-000000000003') $$,
  $$ values ('aguardando_confirmacao'::text, null::text, null::text) $$, 'convidado segue sem ver o tipo depois do ajuste');
reset role;

-- ---------------------------------------------------------------- 5. visão do restaurante (US-46) e decisão (US-45)
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-000000000021');
select results_eq($$ select recipient, recipient_label, status, surprise_type, creator_note, invitee_limits, invitee_note, can_decide
  from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001') where request_id = 'c3000000-0000-4000-8000-000000000001' $$,
  $$ values ('acompanhante'::text, 'Surpresa para o acompanhante'::text, 'aguardando_restaurante'::text, 'aniversario'::text,
    'Bolo com vela NotaSecreta 25 anos'::text, '{sem_fotos_ou_video,sem_alcool}'::text[], 'Prefiro discreto'::text, true) $$,
  'dono vê tipo, observações e limites após o aceite, com rótulo acompanhante');
select ok((select string_agg(row_to_json(x)::text, '') from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001') x)
  !~* '(c1000000|Anabela|Bartolomeu|Pessoa Teste|example\.test)', 'resposta do restaurante sem nome, id de usuário ou e-mail');
select ok(not (p.proargnames && array['creator_id', 'invitee_id', 'user_id', 'display_name', 'contact_first_name',
    'birth_date', 'name', 'invitee_is_holder']), 'contrato do restaurante não tem coluna de pessoa')
  from pg_proc p where p.oid = 'public.restaurant_list_surprises(uuid)'::regprocedure;
select pg_temp.login('c1000000-0000-4000-8000-000000000023');
select results_eq($$ select surprise_type, creator_note, invitee_limits, can_decide
  from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001') where request_id = 'c3000000-0000-4000-8000-000000000001' $$,
  $$ values ('aniversario'::text, 'Bolo com vela NotaSecreta 25 anos'::text, '{sem_fotos_ou_video,sem_alcool}'::text[], false) $$,
  'funcionário lê tipo, observação e limites, sem poder decidir');
select throws_ok($$ select public.restaurant_decide_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001'), true) $$,
  'P0001', 'not_allowed', 'funcionário não aceita');
select throws_ok($$ select public.restaurant_decide_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001'), false, 'nao_oferecemos') $$,
  'P0001', 'not_allowed', 'funcionário não recusa');
select pg_temp.login('c1000000-0000-4000-8000-000000000024');
select throws_ok($$ select * from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001') $$,
  'P0001', 'not_allowed', 'dono de outro restaurante não lista');
select throws_ok($$ select public.restaurant_decide_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001'), true) $$,
  'P0001', 'surprise_unavailable', 'dono de outro restaurante não decide (responde como inexistente)');
select is((select count(*)::int from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000002')), 0,
  'outro restaurante não vê surpresas de R1 na própria lista');
select pg_temp.login('c1000000-0000-4000-8000-000000000003');
select throws_ok($$ select * from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001') $$,
  'P0001', 'not_allowed', 'usuário comum não lista surpresas do restaurante');
select throws_ok($$ select public.restaurant_decide_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001'), true) $$,
  'P0001', 'surprise_unavailable', 'usuário comum não decide');
select pg_temp.login('c1000000-0000-4000-8000-000000000031');
select is((select count(*)::int from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001')
  where request_id in ('c3000000-0000-4000-8000-000000000001', 'c3000000-0000-4000-8000-000000000003')), 2, 'admin lista as surpresas de R1');
select ok((select not bool_or(can_decide) from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001')),
  'admin não aparece como quem decide');
select throws_ok($$ select public.restaurant_decide_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001'), true) $$,
  'P0001', 'not_allowed', 'admin não decide em nome do restaurante');
select pg_temp.login('c1000000-0000-4000-8000-000000000022');
select throws_ok($$ select public.restaurant_decide_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001'), null) $$,
  '22023', null, 'decisão obrigatória');
select lives_ok($$ select public.restaurant_decide_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001'), true, 'ignorado') $$,
  'gerente aceita S1');
select throws_ok($$ select public.restaurant_decide_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001'), false, 'outro') $$,
  'P0001', 'surprise_unavailable', 'segunda decisão recusada');
select results_eq($$ select status, decline_reason, can_decide from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001')
  where request_id = 'c3000000-0000-4000-8000-000000000001' $$,
  $$ values ('confirmada'::text, null::text, false) $$, 'S1 confirmada (motivo ignorado no aceite)');
select pg_temp.login('c1000000-0000-4000-8000-000000000021');
select throws_ok($$ select public.restaurant_decide_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000003'), false) $$,
  'P0001', 'invalid_reason', 'recusa exige motivo');
select throws_ok($$ select public.restaurant_decide_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000003'), false, 'nao_gostei') $$,
  'P0001', 'invalid_reason', 'motivo fora da lista recusado');
select throws_ok($$ select public.restaurant_decide_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000003'), false, 'outro', 'liga 81 99999-0000') $$,
  'P0001', 'note_not_allowed', 'texto da recusa também é moderado');
select lives_ok($$ select public.restaurant_decide_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000003'), false, 'nao_oferecemos', 'Sem flores hoje') $$,
  'dono recusa S3 com motivo');
select results_eq($$ select status, surprise_type, creator_note, decline_reason, decline_text
  from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001') where request_id = 'c3000000-0000-4000-8000-000000000003' $$,
  $$ values ('recusada_restaurante'::text, null::text, null::text, 'nao_oferecemos'::text, 'Sem flores hoje'::text) $$,
  'depois da recusa o restaurante não recebe mais o conteúdo');
reset role;
select results_eq($$ select actor_kind, actor_id, reason from public.surprise_status_history
  where surprise_id = (select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001') and to_status = 'confirmada' $$,
  $$ values ('restaurante'::text, 'c1000000-0000-4000-8000-000000000022'::uuid, null::text) $$, 'histórico grava quem decidiu');
select is((select decided_by from public.surprises where reservation_id = 'c3000000-0000-4000-8000-000000000001'),
  'c1000000-0000-4000-8000-000000000022'::uuid, 'decided_by e decided_at gravados');
select is((select count(*)::int from public.audit_log where action = 'surprise_status_changed'
  and entity_id = (select id::text from ids where reservation_id = 'c3000000-0000-4000-8000-000000000003')), 3,
  'transições de S3 auditadas (aceite, ajuste, recusa)');
select ok(exists (select 1 from public.events where name = 'surpresa_confirmada'), 'evento surpresa_confirmada');
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-000000000001');
select results_eq($$ select status, decline_reason, decline_text from public.get_my_surprises('c3000000-0000-4000-8000-000000000003') $$,
  $$ values ('recusada_restaurante'::text, 'nao_oferecemos'::text, 'Sem flores hoje'::text) $$, 'criador vê o motivo do restaurante');
select pg_temp.login('c1000000-0000-4000-8000-000000000002');
select results_eq($$ select status, decline_reason, decline_text, updated_at from public.get_my_surprises('c3000000-0000-4000-8000-000000000003') $$,
  $$ values ('aguardando_confirmacao'::text, null::text, null::text, null::timestamptz) $$,
  'recusa do restaurante antes do instante comum: convidado segue vendo aguardando_confirmacao (R-07, QA P1)');
select results_eq($$ select status, can_revoke from public.get_my_surprises('c3000000-0000-4000-8000-000000000001') $$,
  $$ values ('aguardando_confirmacao'::text, true) $$, 'confirmação também só aparece no instante comum');
select ok((select bool_and(updated_at is null) from public.get_my_surprises() where my_role = 'convidado'),
  'convidado não recebe updated_at');
-- titular: S2 foi recusada pelo convidado; nova reserva em que B cria e A (titular) aceita
select pg_temp.login('c1000000-0000-4000-8000-000000000002');
select lives_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000004', 'pedido_de_namoro') $$, 'B cria S4 para A (titular)');
reset role;
insert into ids select reservation_id, id from public.surprises where reservation_id = 'c3000000-0000-4000-8000-000000000004';
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-000000000001');
select lives_ok($$ select public.respond_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000004'), true, '{sem_fotos_ou_video}') $$,
  'A aceita S4');
select pg_temp.login('c1000000-0000-4000-8000-000000000021');
select results_eq($$ select recipient, recipient_label from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001')
  where request_id = 'c3000000-0000-4000-8000-000000000004' $$,
  $$ values ('titular'::text, 'Surpresa para o titular da reserva'::text) $$, 'convidado = quem propôs → titular da reserva');
select ok((select string_agg(row_to_json(x)::text, '') from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001') x
  where x.request_id = 'c3000000-0000-4000-8000-000000000004') !~* '(c1000000|Anabela|Bartolomeu)', 'caso titular também sem nome nem id');
reset role;

-- ---------------------------------------------------------------- 6. revogação (US-47) e cancelamento (US-48)
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-000000000001');
select throws_ok($$ select public.revoke_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001')) $$,
  'P0001', 'surprise_unavailable', 'criador não revoga (só o convidado)');
select pg_temp.login('c1000000-0000-4000-8000-000000000002');
select lives_ok($$ select public.revoke_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001')) $$,
  'convidado revoga S1 confirmada');
select results_eq($$ select status, can_revoke from public.get_my_surprises('c3000000-0000-4000-8000-000000000001') $$,
  $$ values ('revogada'::text, false) $$, 'convidado vê revogada');
select throws_ok($$ select public.revoke_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001')) $$,
  'P0001', 'surprise_unavailable', 'não revoga duas vezes');
select throws_ok($$ select public.revoke_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000002')) $$,
  'P0001', 'surprise_unavailable', 'não revoga surpresa em que não é convidado');
select pg_temp.login('c1000000-0000-4000-8000-000000000021');
select results_eq($$ select status, surprise_type, creator_note, invitee_limits, invitee_note
  from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001') where request_id = 'c3000000-0000-4000-8000-000000000001' $$,
  $$ values ('revogada'::text, null::text, null::text, null::text[], null::text) $$,
  'restaurante vê revogada sem motivo e sem mais o conteúdo');
-- bordas da revogação (Q convidado de S34/S35 confirmadas)
select pg_temp.login('c1000000-0000-4000-8000-00000000000d');
select throws_ok($$ select public.revoke_surprise('c7000000-0000-4000-8000-000000000034') $$,
  'P0001', 'too_late', 'revogar exatamente 2 h antes é recusado');
select lives_ok($$ select public.revoke_surprise('c7000000-0000-4000-8000-000000000035') $$, 'revogar 2 h + 1 min antes é aceito');
-- cancelamento pelo criador
select pg_temp.login('c1000000-0000-4000-8000-000000000001');
select throws_ok($$ select public.cancel_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000004')) $$,
  'P0001', 'surprise_unavailable', 'quem não criou não cancela');
select pg_temp.login('c1000000-0000-4000-8000-000000000002');
select lives_ok($$ select public.cancel_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000004')) $$,
  'criador cancela S4');
select throws_ok($$ select public.cancel_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000004')) $$,
  'P0001', 'surprise_unavailable', 'não cancela surpresa já cancelada');
select pg_temp.login('c1000000-0000-4000-8000-000000000001');
select results_eq($$ select status from public.get_my_surprises('c3000000-0000-4000-8000-000000000004') $$,
  $$ values ('aguardando_confirmacao'::text) $$, 'cancelamento do criador depois do aceite só aparece no instante comum');
select pg_temp.login('c1000000-0000-4000-8000-00000000000c');
select throws_ok($$ select public.cancel_surprise('c7000000-0000-4000-8000-000000000036') $$,
  'P0001', 'surprise_unavailable', 'não cancela depois do horário (já realizada)');
-- cancelamento pelo restaurante (só confirmada; dono/gerente)
select pg_temp.login('c1000000-0000-4000-8000-000000000023');
select throws_ok($$ select public.restaurant_cancel_surprise('c7000000-0000-4000-8000-000000000034', 'sem_estrutura_no_horario') $$,
  'P0001', 'not_allowed', 'funcionário não cancela pelo restaurante');
select pg_temp.login('c1000000-0000-4000-8000-000000000021');
select throws_ok($$ select public.restaurant_cancel_surprise('c7000000-0000-4000-8000-000000000034', null) $$,
  'P0001', 'invalid_reason', 'cancelamento do restaurante exige motivo');
select lives_ok($$ select public.restaurant_cancel_surprise('c7000000-0000-4000-8000-000000000034', 'sem_estrutura_no_horario', 'Equipe reduzida') $$,
  'dono cancela surpresa confirmada com motivo');
select pg_temp.login('c1000000-0000-4000-8000-00000000000d');
select results_eq($$ select status, decline_reason from public.get_my_surprises('c3000000-0000-4000-8000-000000000034') $$,
  $$ values ('nao_vai_acontecer'::text, null::text) $$, 'convidado não vê o motivo do restaurante');
reset role;

-- ---------------------------------------------------------------- 7. prazos nas bordas (US-49)
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-00000000000d');
select throws_ok($$ select public.respond_surprise('c7000000-0000-4000-8000-000000000030', true) $$,
  'P0001', 'surprise_unavailable', 'responder exatamente no prazo é recusado');
select results_eq($$ select status, can_respond from public.get_my_surprises('c3000000-0000-4000-8000-000000000030') $$,
  $$ values ('expirada'::text, false) $$, 'leitura já mostra expirada no prazo (sem esperar o job)');
select lives_ok($$ select public.respond_surprise('c7000000-0000-4000-8000-000000000031', false) $$,
  'responder 1 min antes do prazo é aceito');
select pg_temp.login('c1000000-0000-4000-8000-00000000000c');
select results_eq($$ select status from public.get_my_surprises('c3000000-0000-4000-8000-000000000039') $$,
  $$ values ('expirada'::text) $$, 'ajuste_necessario vencido aparece expirada');
select throws_ok($$ select public.update_surprise('c7000000-0000-4000-8000-000000000039', 'outro') $$,
  'P0001', 'surprise_unavailable', 'não edita ajuste vencido');
select pg_temp.login('c1000000-0000-4000-8000-000000000021');
select throws_ok($$ select public.restaurant_decide_surprise('c7000000-0000-4000-8000-000000000032', true) $$,
  'P0001', 'surprise_unavailable', 'restaurante não decide exatamente 3 h antes');
select is((select status from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001')
  where request_id = 'c3000000-0000-4000-8000-000000000032'), 'expirada', 'painel mostra expirada a 3 h');
select lives_ok($$ select public.restaurant_decide_surprise('c7000000-0000-4000-8000-000000000033', true) $$,
  'restaurante decide 3 h + 1 min antes');
select is((select status from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001')
  where request_id = 'c3000000-0000-4000-8000-000000000036'), 'realizada', 'confirmada com horário passado aparece realizada');
reset role;
select is(private.surprise_tick(), '{"done": 1, "expired": 3}'::jsonb, 'job expira 3 e marca 1 realizada');
select is(private.surprise_tick(), '{"done": 0, "expired": 0}'::jsonb, 'job idempotente');
select results_eq($$ select id::text, status::text from public.surprises where id::text like 'c7000000%' and id::text ~ '(30|32|36|39)$' order by id $$,
  $$ values ('c7000000-0000-4000-8000-000000000030', 'expirada'), ('c7000000-0000-4000-8000-000000000032', 'expirada'),
            ('c7000000-0000-4000-8000-000000000036', 'realizada'), ('c7000000-0000-4000-8000-000000000039', 'expirada') $$,
  'estados persistidos pelo job');
select is((select count(*)::int from public.surprise_status_history where actor_kind = 'sistema' and reason = 'prazo'), 3,
  'expirações do job no histórico');

-- ---------------------------------------------------------------- 7b. visão do convidado é função só do que ele sabe (QA PR #34 P1)
-- Relógio simulado por três instantes relativos ao horário (t1 = 10 h antes, antes do instante comum T = horário − 3 h;
-- t2 = exatamente T; t3 = 2 h 30 antes). Em cada instante, 7 estados internos com o mesmo aceite e os mesmos prazos:
-- 1 aguardando_restaurante · 2 ajuste_necessario vencido (música) · 3 ajustada depois (updated_at diferente) ·
-- 4 confirmada · 5 cancelada pelo criador durante o ajuste · 6 recusada pelo restaurante · 7 observação ocultada.
insert into public.reservation_requests (id, match_id, proposer_id, restaurant_id, starts_at, contact_first_name, status)
select ('c3100000-0000-4000-8000-0000000000' || t || k)::uuid, 'c4000000-0000-4000-8000-000000000006',
  'c1000000-0000-4000-8000-00000000000c', 'c2000000-0000-4000-8000-000000000001',
  now() + case t when 1 then interval '10 hours' when 2 then interval '3 hours' else interval '2 hours 30 minutes' end,
  'Pessoa', 'confirmed'
from generate_series(1, 3) t, generate_series(1, 7) k;
insert into public.surprises (id, reservation_id, restaurant_id, starts_at, creator_id, invitee_id, invitee_is_holder,
  surprise_type, creator_note, creator_note_hidden, status, invitee_deadline, invitee_accepted_at, sent_to_restaurant_at,
  invitee_limits, invitee_note, decided_at, decline_reason, decline_text, created_at, updated_at)
select ('c7100000-0000-4000-8000-0000000000' || t || k)::uuid, rr.id, rr.restaurant_id, rr.starts_at,
  'c1000000-0000-4000-8000-00000000000c', 'c1000000-0000-4000-8000-00000000000d', false,
  (case k when 2 then 'musica' when 3 then 'decoracao' when 5 then 'musica' when 7 then 'outro' else 'aniversario' end)::public.surprise_type,
  'Nota interna', k = 7,
  (case k when 1 then 'aguardando_restaurante' when 2 then 'ajuste_necessario' when 3 then 'aguardando_restaurante'
     when 4 then 'confirmada' when 5 then 'cancelada' when 6 then 'recusada_restaurante' else 'aguardando_restaurante' end)::public.surprise_status,
  now() - interval '1 minute', now() - interval '30 minutes',
  case when k in (2, 5) then null else now() - interval '20 minutes' end,
  '{sem_musica_ao_vivo}', 'Discreto',
  case when k in (4, 6) then now() - interval '10 minutes' end,
  case when k = 6 then 'nao_oferecemos'::public.surprise_decline_reason end, case when k = 6 then 'Sem estrutura' end,
  now() - interval '1 hour', now() - case k when 3 then interval '1 second' else interval '50 minutes' end
from generate_series(1, 3) t cross join generate_series(1, 7) k
join public.reservation_requests rr on rr.id = ('c3100000-0000-4000-8000-0000000000' || t || k)::uuid;
create temp view inv_proj as
  select substr(x.reservation_id::text, 35, 1)::int as t, substr(x.reservation_id::text, 36, 1)::int as k,
    row_to_json(x)::jsonb - 'surprise_id' - 'reservation_id' as proj
  from public.get_my_surprises() x where x.reservation_id::text like 'c3100000%';
grant select on inv_proj to authenticated;
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-00000000000d');
select is((select count(*)::int from inv_proj), 21, 'convidado vê as 21 linhas (3 instantes × 7 estados)');
select is((select count(distinct proj)::int from inv_proj where t = 1), 1,
  't1: as 7 linhas do convidado são idênticas em todos os campos');
select results_eq($$ select distinct proj ->> 'status', (proj ->> 'can_revoke')::boolean, proj ->> 'updated_at',
    proj ->> 'surprise_type', proj ->> 'creator_note', proj ->> 'decline_reason' from inv_proj where t = 1 $$,
  $$ values ('aguardando_confirmacao'::text, true, null::text, null::text, null::text, null::text) $$,
  't1: aguardando_confirmacao, pode revogar, sem updated_at, tipo, observação nem motivo');
select is((select count(distinct proj)::int from inv_proj where t = 2 and k <> 4), 1, 't2 (= T): não confirmadas idênticas');
select results_eq($$ select distinct proj ->> 'status', (proj ->> 'can_revoke')::boolean from inv_proj where t = 2 and k <> 4 $$,
  $$ values ('nao_vai_acontecer'::text, false) $$, 't2: o resultado aparece para todos no mesmo instante');
select results_eq($$ select proj ->> 'status', (proj ->> 'can_revoke')::boolean from inv_proj where t = 2 and k = 4 $$,
  $$ values ('confirmada'::text, true) $$, 't2: confirmada aparece em T e ainda pode revogar (> 2 h)');
select is((select count(distinct proj)::int from inv_proj where t = 3 and k <> 4), 1, 't3: não confirmadas idênticas');
select is((select count(distinct (proj - 'starts_at'))::int from inv_proj where t in (2, 3) and k <> 4), 1,
  't2 e t3 iguais a menos do horário');
select throws_ok($$ select public.respond_surprise('c7100000-0000-4000-8000-000000000011', true) $$,
  'P0001', 'surprise_unavailable', 'responder de novo: mesmo erro com espera do restaurante');
select throws_ok($$ select public.respond_surprise('c7100000-0000-4000-8000-000000000012', true) $$,
  'P0001', 'surprise_unavailable', 'responder de novo: mesmo erro com ajuste vencido');
select throws_ok($$ select public.revoke_surprise('c7100000-0000-4000-8000-000000000021') $$,
  'P0001', 'surprise_unavailable', 't2: revogar não confirmada recusado (espera vencida)');
select throws_ok($$ select public.revoke_surprise('c7100000-0000-4000-8000-000000000022') $$,
  'P0001', 'surprise_unavailable', 't2: revogar não confirmada recusado (ajuste vencido) — mesmo erro');
select lives_ok($$ select public.revoke_surprise('c7100000-0000-4000-8000-000000000024') $$, 't2: revogar confirmada aceito');
select lives_ok($$ select count(public.revoke_surprise(id)) from (select ('c7100000-0000-4000-8000-00000000001' || k)::uuid as id
  from generate_series(1, 7) k) z $$, 't1: revogar é aceito nos 7 estados internos');
select results_eq($$ select count(distinct proj)::int, min(proj ->> 'status') from inv_proj where t = 1 $$,
  $$ values (1, 'revogada'::text) $$, 't1: depois de revogar, as 7 linhas seguem idênticas (revogada)');
reset role;
select results_eq($$ select string_agg(substr(id::text, 36, 1) || ':' || status::text, ',' order by id) from public.surprises
  where id::text like 'c7100000-0000-4000-8000-00000000001%' $$,
  $$ values ('1:revogada,2:ajuste_necessario,3:revogada,4:revogada,5:cancelada,6:recusada_restaurante,7:revogada'::text) $$,
  'por dentro: abertas viram revogada; já encerradas só guardam a revogação');
select is((select count(*)::int from public.surprises where id::text like 'c7100000-0000-4000-8000-00000000001%'
  and invitee_revoked_at is not null), 7, 'revogação registrada nas 7');
select is((select count(*)::int from public.audit_log where action = 'surprise_revoked_after_end'), 3,
  'revogação depois do fim interno auditada (ajuste vencido, cancelada, recusada)');

-- ---------------------------------------------------------------- 8. cascatas (US-48)
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-000000000006');
select lives_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000010', 'aniversario') $$, 'F cria S6');
select lives_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000011', 'aniversario') $$, 'F cria S7');
select lives_ok($$ select public.cancel_reservation('c3000000-0000-4000-8000-000000000010') $$, 'F cancela a reserva de S6');
select is((select status from public.get_my_surprises('c3000000-0000-4000-8000-000000000010')), 'cancelada',
  'reserva cancelada → surpresa cancelada');
select pg_temp.login('c1000000-0000-4000-8000-000000000007');
select lives_ok($$ select public.unmatch('c4000000-0000-4000-8000-000000000003') $$, 'G desfaz o match');
select is((select status from public.get_my_surprises('c3000000-0000-4000-8000-000000000011')), 'nao_vai_acontecer',
  'desfazer match → surpresa cancelada (convidado vê neutro)');
select pg_temp.login('c1000000-0000-4000-8000-000000000008');
select lives_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000012', 'musica') $$, 'H cria S8');
select pg_temp.login('c1000000-0000-4000-8000-000000000009');
select lives_ok($$ select public.block_user('c1000000-0000-4000-8000-000000000008') $$, 'I bloqueia H');
select pg_temp.login('c1000000-0000-4000-8000-00000000000a');
select lives_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000013', 'decoracao') $$, 'J cria S9');
select pg_temp.login('c1000000-0000-4000-8000-000000000004');
select lives_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000014', 'outro') $$, 'D cria S10 no R3');
reset role;
select is((select status::text from public.surprises where reservation_id = 'c3000000-0000-4000-8000-000000000012'), 'cancelada',
  'bloqueio → surpresa cancelada');
update public.profiles set status = 'suspended' where id = 'c1000000-0000-4000-8000-00000000000b';
select results_eq($$ select status::text, (select reason from public.surprise_status_history h where h.surprise_id = s.id order by h.id desc limit 1)
  from public.surprises s where reservation_id = 'c3000000-0000-4000-8000-000000000013' $$,
  $$ values ('cancelada'::text, 'conta_indisponivel'::text) $$, 'suspensão do convidado → surpresa cancelada (sistema)');
update public.restaurants set status = 'inactive' where id = 'c2000000-0000-4000-8000-000000000003';
select is((select status::text from public.surprises where reservation_id = 'c3000000-0000-4000-8000-000000000014'), 'cancelada',
  'restaurante desativado → surpresa cancelada');
select is((select count(*)::int from public.surprise_status_history h join public.surprises s on s.id = h.surprise_id
  where s.reservation_id in ('c3000000-0000-4000-8000-000000000010', 'c3000000-0000-4000-8000-000000000011',
    'c3000000-0000-4000-8000-000000000012', 'c3000000-0000-4000-8000-000000000014')
    and h.to_status = 'cancelada' and h.actor_kind = 'sistema' and h.reason = 'reserva_cancelada'), 4,
  'cascatas registradas como sistema/reserva_cancelada');
-- exclusão da conta no Auth: a reserva é cancelada antes da cascata, a surpresa também; os ids viram null
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-000000000004');
select lives_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000017', 'outro') $$, 'D cria S11');
reset role;
delete from auth.users where id = 'c1000000-0000-4000-8000-000000000005';
delete from public.profiles where id = 'c1000000-0000-4000-8000-000000000005';
select results_eq($$ select status::text, invitee_id from public.surprises where reservation_id = 'c3000000-0000-4000-8000-000000000017' $$,
  $$ values ('cancelada'::text, null::uuid) $$, 'exclusão da conta do convidado → cancelada e id removido');

-- ---------------------------------------------------------------- 9. máquina de estados no banco
select throws_ok($$ update public.surprises set status = 'aguardando_convidado' where id = 'c7000000-0000-4000-8000-000000000036' $$,
  '23514', null, 'realizada não volta');
select throws_ok($$ update public.surprises set status = 'confirmada' where id = 'c7000000-0000-4000-8000-000000000030' $$,
  '23514', null, 'expirada não vira confirmada');
select throws_ok($$ update public.surprises set status = 'confirmada' where id = 'c7000000-0000-4000-8000-000000000031' $$,
  '23514', null, 'recusada_convidado não vira confirmada');
select throws_ok($$ update public.surprises set invitee_is_holder = true where id = 'c7000000-0000-4000-8000-000000000033' $$,
  '23514', null, 'rótulo titular/acompanhante é imutável');
select throws_ok($$ update public.surprises set creator_id = 'c1000000-0000-4000-8000-000000000003' where id = 'c7000000-0000-4000-8000-000000000033' $$,
  '23514', null, 'criador é imutável');
select throws_ok($$ update public.surprise_status_history set to_status = 'confirmada' where id = (select min(id) from public.surprise_status_history) $$,
  '23514', null, 'histórico é append-only');
select throws_ok($$ insert into public.surprises (reservation_id, restaurant_id, starts_at, creator_id, invitee_id, invitee_is_holder,
    surprise_type, invitee_deadline, menu_item_id)
  values ('c3000000-0000-4000-8000-000000000015', 'c2000000-0000-4000-8000-000000000001', now(), null, null, false, 'aniversario', now(),
    'c6000000-0000-4000-8000-000000000001') $$, '23514', null, 'item só em comida_especifica (constraint)');

-- ---------------------------------------------------------------- 10. limite por pessoa e bloqueio do recurso
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-000000000001');
select lives_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000005', 'aniversario') $$,
  'terceira surpresa criada por A em 30 dias é aceita');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000018', 'aniversario') $$,
  'P0001', 'rate_limited', 'quarta surpresa criada por A em 30 dias é recusada');
reset role;

-- ---------------------------------------------------------------- 11. denúncia (US-50) e moderação do admin
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-000000000002');
select lives_ok($$ select public.report_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000003'),
  'assedio', 'Denúncia sintética') $$, 'convidado denuncia a surpresa');
select is((select count(*)::int from public.reports where context::text = 'surpresa'), 1, 'denunciante vê a própria denúncia (contexto surpresa)');
select throws_ok($$ select * from public.surprise_report_snapshots $$, '42501', null, 'denunciante não lê a cópia da surpresa');
select throws_ok($$ select public.admin_get_report_surprise((select id from public.reports where context::text = 'surpresa')) $$,
  'P0001', 'not_allowed', 'denunciante não usa a leitura do admin');
select throws_ok($$ select public.report_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000003'), null) $$,
  '22023', null, 'categoria obrigatória');
reset role;
select results_eq($$ select r.reported_id, (select count(*)::int from public.report_evidence e where e.report_id = r.id),
    s.snapshot ->> 'type', s.snapshot ->> 'creator_note', s.snapshot ->> 'reporter_role'
  from public.reports r join public.surprise_report_snapshots s on s.report_id = r.id where r.context::text = 'surpresa' $$,
  $$ values ('c1000000-0000-4000-8000-000000000001'::uuid, 1, 'decoracao'::text, 'Flores na mesa'::text, 'convidado'::text) $$,
  'alvo = criador; mensagens e surpresa copiadas para a evidência');
select ok(exists (select 1 from public.audit_log where action = 'report_created' and actor_id is null
  and metadata ->> 'context' = 'surpresa'), 'denúncia auditada sem o id de quem denunciou');
create temp table rep as select id from public.reports where context::text = 'surpresa';
grant select on rep to authenticated;
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-000000000031');
select is((select public.admin_get_report_surprise((select id from rep)) ->> 'type'),
  'decoracao', 'admin lê a cópia da surpresa da denúncia');
select is((select public.admin_get_surprise((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000001')) ->> 'status'),
  'revogada', 'admin lê a surpresa');
select throws_ok($$ select public.admin_moderate_surprise_note((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000003'), 'tudo', true, 'x') $$,
  'P0001', 'invalid_value', 'campo de moderação inválido');
select throws_ok($$ select public.admin_moderate_surprise_note((select id from ids where reservation_id = 'c3000000-0000-4000-8000-000000000003'), 'criador', true) $$,
  'P0001', 'invalid_note', 'ocultar exige motivo');
select lives_ok($$ select public.admin_moderate_surprise_note('c7000000-0000-4000-8000-000000000033', 'criador', true, 'Texto impróprio') $$,
  'admin oculta a observação do criador');
select lives_ok($$ select public.admin_moderate_surprise_note('c7000000-0000-4000-8000-000000000033', 'convidado', true, 'Texto impróprio') $$,
  'admin oculta a observação do convidado');
select pg_temp.login('c1000000-0000-4000-8000-000000000021');
select results_eq($$ select creator_note, invitee_note, surprise_type from public.restaurant_list_surprises('c2000000-0000-4000-8000-000000000001')
  where request_id = 'c3000000-0000-4000-8000-000000000033' $$,
  $$ values (null::text, null::text, 'aniversario'::text) $$, 'restaurante deixa de ver observações ocultadas');
select throws_ok($$ select public.admin_moderate_surprise_note('c7000000-0000-4000-8000-000000000033', 'criador', false) $$,
  'P0001', 'not_allowed', 'dono não reexibe observação ocultada');
select throws_ok($$ select public.admin_set_surprise_block('c1000000-0000-4000-8000-000000000004', true) $$,
  'P0001', 'not_allowed', 'dono não bloqueia o recurso');
select pg_temp.login('c1000000-0000-4000-8000-00000000000c');
select results_eq($$ select creator_note, creator_note_hidden from public.get_my_surprises('c3000000-0000-4000-8000-000000000033') $$,
  $$ values (null::text, true) $$, 'criador vê que a observação foi ocultada');
reset role;
insert into public.reservation_requests (id, match_id, proposer_id, restaurant_id, starts_at, contact_first_name, status)
  values ('c3000000-0000-4000-8000-000000000040', 'c4000000-0000-4000-8000-000000000006', 'c1000000-0000-4000-8000-00000000000c',
    'c2000000-0000-4000-8000-000000000001', now() + interval '20 hours', 'Pessoa', 'confirmed');
insert into public.surprises (id, reservation_id, restaurant_id, starts_at, creator_id, invitee_id, invitee_is_holder,
  surprise_type, status, invitee_deadline, invitee_accepted_at, sent_to_restaurant_at, decided_at)
  values ('c7000000-0000-4000-8000-000000000040', 'c3000000-0000-4000-8000-000000000040', 'c2000000-0000-4000-8000-000000000001',
    now() + interval '20 hours', 'c1000000-0000-4000-8000-00000000000c', 'c1000000-0000-4000-8000-00000000000d', false,
    'aniversario', 'confirmada', now(), now(), now(), now());
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-000000000031');
select throws_ok($$ select public.restaurant_cancel_surprise('c7000000-0000-4000-8000-000000000040', 'outro') $$,
  'P0001', 'not_allowed', 'admin não cancela pelo restaurante');
select throws_ok($$ select public.admin_cancel_surprise('c7000000-0000-4000-8000-000000000040', null) $$,
  'P0001', 'invalid_note', 'cancelamento do admin exige nota');
select lives_ok($$ select public.admin_cancel_surprise('c7000000-0000-4000-8000-000000000040', 'Moderação sintética') $$,
  'admin cancela (moderação)');
select throws_ok($$ select public.admin_cancel_surprise('c7000000-0000-4000-8000-000000000040', 'De novo') $$,
  'P0001', 'surprise_unavailable', 'não cancela duas vezes');
select pg_temp.login('c1000000-0000-4000-8000-000000000021');
select throws_ok($$ select public.admin_cancel_surprise('c7000000-0000-4000-8000-000000000033', 'x') $$,
  'P0001', 'not_allowed', 'dono não usa o cancelamento do admin');
reset role;
select results_eq($$ select status::text, (select actor_kind || '/' || reason from public.surprise_status_history h
    where h.surprise_id = s.id order by h.id desc limit 1),
    (select count(*)::int from public.audit_log a where a.action = 'surprise_cancelled_by_admin' and a.entity_id = s.id::text)
  from public.surprises s where s.id = 'c7000000-0000-4000-8000-000000000040' $$,
  $$ values ('cancelada'::text, 'admin/moderacao'::text, 1) $$, 'cancelamento do admin no histórico e no audit_log');
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-000000000031');
select lives_ok($$ select public.admin_set_surprise_block('c1000000-0000-4000-8000-00000000000c', true, 'Denúncia procedente') $$,
  'admin bloqueia o recurso para P');
select throws_ok($$ select public.admin_set_surprise_block('c1000000-0000-4000-8000-000000000021', true) $$,
  'P0001', 'user_not_found', 'bloqueio só para conta de usuário do app');
reset role;
select is((select status::text from public.surprises where id = 'c7000000-0000-4000-8000-000000000033'), 'cancelada',
  'bloqueio cancela as surpresas abertas criadas pela conta');
select is((select actor_kind from public.surprise_status_history where surprise_id = 'c7000000-0000-4000-8000-000000000033'
  order by id desc limit 1), 'admin', 'cancelamento pelo admin no histórico');
select ok((select count(*) from public.audit_log where action in ('surprise_note_hidden', 'surprise_feature_blocked',
  'surprise_viewed', 'report_surprise_viewed')) = 5, 'ações do admin auditadas');
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-00000000000c');
select throws_ok($$ select public.create_surprise('c3000000-0000-4000-8000-000000000030', 'outro') $$,
  'P0001', 'surprise_blocked', 'conta bloqueada não cria surpresa');
reset role;

-- ---------------------------------------------------------------- 12. retenção
set local role authenticated;
select pg_temp.login('c1000000-0000-4000-8000-000000000031');
select is((public.admin_run_purge() ->> 'surprise_notes')::int, 1, 'limpeza apaga observações 30 dias após o horário');
reset role;
select results_eq($$ select id::text, creator_note, invitee_note, invitee_limits::text[], notes_purged_at is not null
  from public.surprises where id in ('c7000000-0000-4000-8000-000000000037', 'c7000000-0000-4000-8000-000000000038') order by id $$,
  $$ values ('c7000000-0000-4000-8000-000000000037', null::text, null::text, '{}'::text[], true),
            ('c7000000-0000-4000-8000-000000000038', 'Nota de borda'::text, 'Limite de borda'::text, '{sem_alcool}'::text[], false) $$,
  '31 dias: apagado; 29 dias: mantido');
select is((select status::text from public.surprises where id = 'c7000000-0000-4000-8000-000000000037'), 'realizada',
  'status e histórico seguem (prazo do pedido)');
select ok((select metadata -> 'periods' ->> 'surprise_notes_days' from public.audit_log where action = 'retention_purge') = '30',
  'limpeza auditada com o prazo das observações');

select * from finish();
rollback;
