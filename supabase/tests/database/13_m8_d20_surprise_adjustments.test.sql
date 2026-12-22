-- D-20 (pgTAP): (a) pedido_de_namoro × nada_em_publico é conflito; (c) item do cardápio na surpresa de comida —
-- validação, marca de indisponível para o restaurante e visão do convidado idêntica com/sem item; (d) nova tentativa
-- só depois de recusa do restaurante, no máximo uma, invisível para o convidado. P3: cascata do bloqueio do recurso
-- (QA PR #36 P3-4), admin com vínculo antigo no restaurante (nit GK PR #36), decide_until (QA PR #36 P3-2).
-- Migration: 20261222040000_m8_d20_surprise_adjustments.sql. Dados 100% sintéticos.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(104);

create function pg_temp.login(p_uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;

-- ---------------------------------------------------------------- fixtures
-- M1 A(titular)–B, M2 D(titular)–E. C de fora. R1: dono DN, funcionário FU. R2 outro restaurante.
-- AD admin; AO admin com vínculo antigo de dono em R1.
insert into auth.users (id, email) values
  ('e1000000-0000-4000-8000-000000000001', 'a@example.test'),
  ('e1000000-0000-4000-8000-000000000002', 'b@example.test'),
  ('e1000000-0000-4000-8000-000000000003', 'c@example.test'),
  ('e1000000-0000-4000-8000-000000000004', 'd@example.test'),
  ('e1000000-0000-4000-8000-000000000005', 'e@example.test'),
  ('e1000000-0000-4000-8000-000000000021', 'dn@example.test'),
  ('e1000000-0000-4000-8000-000000000023', 'fu@example.test'),
  ('e1000000-0000-4000-8000-000000000031', 'ad@example.test'),
  ('e1000000-0000-4000-8000-000000000032', 'ao@example.test');
update public.profiles set status = 'active', display_name = 'Pessoa Teste' where id::text like 'e1000000%';
update public.profiles set platform_role = 'restaurant_operator'
  where id in ('e1000000-0000-4000-8000-000000000021', 'e1000000-0000-4000-8000-000000000023');
update public.profiles set platform_role = 'admin'
  where id in ('e1000000-0000-4000-8000-000000000031', 'e1000000-0000-4000-8000-000000000032');
-- limite de 30 dias alto só aqui (o fluxo cria muitas surpresas da mesma pessoa)
update public.app_config set value = jsonb_set(value, '{per_user_30_days}', '50') where key = 'surprise_rules';

insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status) values
  ('e2000000-0000-4000-8000-000000000001', 'D20 Um', 'Boa Viagem', 'Rua de Teste, 1', '{nordestina}', 2, 'active'),
  ('e2000000-0000-4000-8000-000000000002', 'D20 Dois', 'Graças', 'Rua de Teste, 2', '{italiana}', 2, 'active');
insert into public.restaurant_members (restaurant_id, user_id, role) values
  ('e2000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000021', 'dono'),
  ('e2000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000023', 'funcionario'),
  ('e2000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000032', 'dono');

insert into public.menu_categories (id, restaurant_id, name, position) values
  ('e5000000-0000-4000-8000-000000000001', 'e2000000-0000-4000-8000-000000000001', 'Pratos', 0),
  ('e5000000-0000-4000-8000-000000000002', 'e2000000-0000-4000-8000-000000000002', 'Pratos R2', 0);
insert into public.menu_items (id, restaurant_id, category_id, name, price_cents, is_available, hidden_by_admin, hidden_reason) values
  ('e6000000-0000-4000-8000-000000000001', 'e2000000-0000-4000-8000-000000000001', 'e5000000-0000-4000-8000-000000000001',
   'Moqueca Sintética', 5000, true, false, null),
  ('e6000000-0000-4000-8000-000000000002', 'e2000000-0000-4000-8000-000000000001', 'e5000000-0000-4000-8000-000000000001',
   'Esgotado Sintético', 3000, false, false, null),
  ('e6000000-0000-4000-8000-000000000003', 'e2000000-0000-4000-8000-000000000001', 'e5000000-0000-4000-8000-000000000001',
   'Oculto Sintético', 3000, true, true, 'teste'),
  ('e6000000-0000-4000-8000-000000000004', 'e2000000-0000-4000-8000-000000000002', 'e5000000-0000-4000-8000-000000000002',
   'Item do R2', 3000, true, false, null);

insert into public.matches (id, user_a, user_b) values
  ('e4000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000002'),
  ('e4000000-0000-4000-8000-000000000002', 'e1000000-0000-4000-8000-000000000004', 'e1000000-0000-4000-8000-000000000005');

insert into public.reservation_requests (id, match_id, proposer_id, restaurant_id, starts_at, contact_first_name, status)
select ('e3000000-0000-4000-8000-0000000000' || v.n)::uuid, ('e4000000-0000-4000-8000-00000000000' || v.m)::uuid,
  v.proposer::uuid, 'e2000000-0000-4000-8000-000000000001', now() + v.offs, 'Anabela', 'confirmed'
from (values
  ('01', '1', 'e1000000-0000-4000-8000-000000000001', interval '48 hours'),
  ('02', '1', 'e1000000-0000-4000-8000-000000000001', interval '48 hours'),
  ('03', '1', 'e1000000-0000-4000-8000-000000000001', interval '48 hours'),
  ('04', '1', 'e1000000-0000-4000-8000-000000000001', interval '48 hours'),
  ('05', '1', 'e1000000-0000-4000-8000-000000000001', interval '48 hours'),
  ('06', '1', 'e1000000-0000-4000-8000-000000000001', interval '48 hours'),
  ('07', '1', 'e1000000-0000-4000-8000-000000000001', interval '48 hours'),
  ('08', '1', 'e1000000-0000-4000-8000-000000000001', interval '48 hours'),
  ('09', '1', 'e1000000-0000-4000-8000-000000000001', interval '48 hours'),
  ('10', '1', 'e1000000-0000-4000-8000-000000000001', interval '48 hours'),
  ('11', '1', 'e1000000-0000-4000-8000-000000000001', interval '48 hours'),
  ('12', '1', 'e1000000-0000-4000-8000-000000000001', interval '11 hours'),
  ('20', '2', 'e1000000-0000-4000-8000-000000000004', interval '48 hours'),
  ('21', '2', 'e1000000-0000-4000-8000-000000000004', interval '20 hours'),
  ('22', '2', 'e1000000-0000-4000-8000-000000000004', interval '48 hours')
) v(n, m, proposer, offs);

-- 12: tentativa 1 recusada pelo restaurante, a 11 h do horário (já não dá para criar outra). 21: D criou, prazo
-- do convidado vencido (efetivo: expirada) — base da cascata do bloqueio.
insert into public.surprises (id, reservation_id, restaurant_id, starts_at, creator_id, invitee_id, invitee_is_holder,
  surprise_type, status, invitee_deadline, invitee_accepted_at, sent_to_restaurant_at, decided_at, decline_reason)
select ('e7000000-0000-4000-8000-0000000000' || v.n)::uuid, rr.id, rr.restaurant_id, rr.starts_at, v.creator::uuid,
  v.invitee::uuid, false, 'aniversario', v.st::public.surprise_status, now() + v.dl,
  case when v.acc then now() - interval '2 hours' end, case when v.acc then now() - interval '2 hours' end,
  case when v.acc then now() - interval '1 hour' end,
  case when v.acc then 'nao_oferecemos'::public.surprise_decline_reason end
from (values
  ('12', 'recusada_restaurante', interval '-1 day', true, 'e1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000002'),
  ('21', 'aguardando_convidado', interval '-1 minute', false, 'e1000000-0000-4000-8000-000000000004', 'e1000000-0000-4000-8000-000000000005')
) v(n, st, dl, acc, creator, invitee)
join public.reservation_requests rr on rr.id = ('e3000000-0000-4000-8000-0000000000' || v.n)::uuid;

create temp table sid (k text primary key, id uuid);
grant select on sid to authenticated;
create function pg_temp.keep(p_k text, p_reservation text, p_attempt int default 1) returns void language sql as $$
  insert into sid select p_k, s.id from public.surprises s
  where s.reservation_id = ('e3000000-0000-4000-8000-0000000000' || p_reservation)::uuid and s.attempt = p_attempt;
$$;

-- ---------------------------------------------------------------- estrutura
select ok(exists (select 1 from pg_constraint where conname = 'surprises_reservation_attempt_key' and contype = 'u'),
  'único por (reserva, tentativa)');
select ok(not exists (select 1 from pg_constraint where conname = 'surprises_reservation_id_key'),
  'único só por reserva removido');
select ok(private.surprise_conflicts('pedido_de_namoro', '{nada_em_publico}'), 'D-20 (a): pedido_de_namoro × nada_em_publico conflita');
select ok(not private.surprise_conflicts('pedido_de_namoro', '{sem_alcool,sem_fotos_ou_video}'),
  'pedido_de_namoro com outros limites não conflita');
select ok(private.surprise_conflicts('musica', '{sem_musica_ao_vivo}') and private.surprise_conflicts('decoracao', '{sem_decoracao_chamativa}'),
  'conflitos anteriores mantidos');

-- ---------------------------------------------------------------- (a) conflito vai para ajuste
set local role authenticated;
select pg_temp.login('e1000000-0000-4000-8000-000000000002');
select lives_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000001', 'pedido_de_namoro') $$,
  'B cria pedido de namoro');
reset role;
select pg_temp.keep('s01', '01');
set local role authenticated;
select pg_temp.login('e1000000-0000-4000-8000-000000000001');
select lives_ok($$ select public.respond_surprise((select id from sid where k = 's01'), true, '{nada_em_publico}') $$,
  'A aceita com "nada em público"');
select results_eq($$ select status, can_respond from public.get_my_surprises('e3000000-0000-4000-8000-000000000001') $$,
  $$ values ('aguardando_confirmacao'::text, false) $$, 'convidado vê só aguardando_confirmacao (o conflito não aparece)');
select pg_temp.login('e1000000-0000-4000-8000-000000000002');
select results_eq($$ select status, can_edit from public.get_my_surprises('e3000000-0000-4000-8000-000000000001') $$,
  $$ values ('ajuste_necessario'::text, true) $$, 'criador vê ajuste_necessario');
select throws_ok($$ select public.update_surprise((select id from sid where k = 's01'), 'pedido_de_namoro') $$,
  'P0001', 'conflicts_with_limits', 'ajustar mantendo pedido de namoro é recusado');
select pg_temp.login('e1000000-0000-4000-8000-000000000021');
select is((select count(*)::int from public.restaurant_list_surprises('e2000000-0000-4000-8000-000000000001')
  where request_id = 'e3000000-0000-4000-8000-000000000001'), 0, 'restaurante não vê a surpresa em conflito');
select pg_temp.login('e1000000-0000-4000-8000-000000000002');
select lives_ok($$ select public.update_surprise((select id from sid where k = 's01'), 'aniversario') $$,
  'criador troca o tipo');
select results_eq($$ select status from public.get_my_surprises('e3000000-0000-4000-8000-000000000001') $$,
  $$ values ('aguardando_restaurante'::text) $$, 'sem conflito, vai ao restaurante');

-- ---------------------------------------------------------------- (c) item do cardápio
select pg_temp.login('e1000000-0000-4000-8000-000000000001');
select throws_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000002', 'comida_especifica', null, 'e6000000-0000-4000-8000-000000000002') $$,
  'P0001', 'invalid_item', 'item esgotado recusado');
select throws_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000002', 'comida_especifica', null, 'e6000000-0000-4000-8000-000000000003') $$,
  'P0001', 'invalid_item', 'item oculto recusado');
select throws_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000002', 'comida_especifica', null, 'e6000000-0000-4000-8000-000000000004') $$,
  'P0001', 'invalid_item', 'item de outro restaurante recusado');
select throws_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000002', 'comida_especifica', null, 'e6000000-0000-4000-8000-0000000000ff') $$,
  'P0001', 'invalid_item', 'item inexistente recusado');
select lives_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000002', 'comida_especifica', 'Prato favorito', 'e6000000-0000-4000-8000-000000000001') $$,
  'A cria comida especial COM item (02)');
select lives_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000003', 'comida_especifica', 'Prato favorito') $$,
  'A cria comida especial SEM item (03), mesmo horário');
select results_eq($$ select menu_item_name from public.get_my_surprises('e3000000-0000-4000-8000-000000000002') $$,
  $$ values ('Moqueca Sintética'::text) $$, 'criador vê o item escolhido');
reset role;
select pg_temp.keep('s02', '02');
select pg_temp.keep('s03', '03');
create temp view inv_item as
  select x.reservation_id, row_to_json(x)::jsonb - 'surprise_id' - 'reservation_id' as proj
  from public.get_my_surprises() x
  where x.reservation_id in ('e3000000-0000-4000-8000-000000000002', 'e3000000-0000-4000-8000-000000000003');
grant select on inv_item to authenticated;
set local role authenticated;
select pg_temp.login('e1000000-0000-4000-8000-000000000002');
select is((select count(distinct proj)::int from inv_item), 1, 'convidado: linha idêntica com e sem item (antes de responder)');
select ok((select bool_and(proj::text !~* '(moqueca|e6000000|prato favorito|comida)') from inv_item),
  'convidado não recebe item, nome do item, tipo nem observação');
select lives_ok($$ select public.respond_surprise((select id from sid where k = 's02'), true, '{sem_alcool}') $$, 'B aceita 02');
select lives_ok($$ select public.respond_surprise((select id from sid where k = 's03'), true, '{sem_alcool}') $$, 'B aceita 03');
select is((select count(distinct proj)::int from inv_item), 1, 'convidado: idêntica com e sem item (depois do aceite)');
select pg_temp.login('e1000000-0000-4000-8000-000000000023');
select results_eq($$ select menu_item_name, menu_item_unavailable from public.restaurant_list_surprises('e2000000-0000-4000-8000-000000000001')
  where request_id = 'e3000000-0000-4000-8000-000000000002' $$,
  $$ values ('Moqueca Sintética'::text, false) $$, 'restaurante (funcionário) vê o nome do item, disponível');
select results_eq($$ select menu_item_name, menu_item_unavailable from public.restaurant_list_surprises('e2000000-0000-4000-8000-000000000001')
  where request_id = 'e3000000-0000-4000-8000-000000000003' $$,
  $$ values (null::text, null::boolean) $$, 'sem item: sem nome e sem marca');
reset role;
update public.menu_items set is_available = false where id = 'e6000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.login('e1000000-0000-4000-8000-000000000021');
select results_eq($$ select menu_item_name, menu_item_unavailable from public.restaurant_list_surprises('e2000000-0000-4000-8000-000000000001')
  where request_id = 'e3000000-0000-4000-8000-000000000002' $$,
  $$ values ('Moqueca Sintética'::text, true) $$, 'item esgotado depois: restaurante vê o nome e a marca');
reset role;
update public.menu_items set is_available = true, hidden_by_admin = true, hidden_reason = 'teste' where id = 'e6000000-0000-4000-8000-000000000001';
set local role authenticated;
select results_eq($$ select menu_item_unavailable from public.restaurant_list_surprises('e2000000-0000-4000-8000-000000000001')
  where request_id = 'e3000000-0000-4000-8000-000000000002' $$,
  $$ values (true) $$, 'item ocultado pela moderação depois: marca ligada');
select pg_temp.login('e1000000-0000-4000-8000-000000000002');
select is((select count(distinct proj)::int from inv_item), 1, 'convidado: segue idêntica com item esgotado/oculto');
select pg_temp.login('e1000000-0000-4000-8000-000000000021');
select lives_ok($$ select public.restaurant_decide_surprise((select id from sid where k = 's02'), true) $$,
  'o restaurante ainda decide (a marca só informa)');
reset role;
select pg_temp.login('e1000000-0000-4000-8000-000000000031');
select results_eq($$ select (public.admin_get_surprise(id) ->> 'menu_item_unavailable')::boolean,
    (public.admin_get_surprise(id) ->> 'attempt')::int from sid where k = 's02' $$,
  $$ values (true, 1) $$, 'admin vê tentativa e marca do item');

-- ---------------------------------------------------------------- (c) item excluído: marca para o restaurante (QA PR #37 P3-2)
reset role;
delete from public.menu_items where id = 'e6000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.login('e1000000-0000-4000-8000-000000000021');
select results_eq($$ select menu_item_name, menu_item_unavailable from public.restaurant_list_surprises('e2000000-0000-4000-8000-000000000001')
  where request_id = 'e3000000-0000-4000-8000-000000000002' $$,
  $$ values (null::text, true) $$, 'item excluído: sem nome, mas com a marca');
select pg_temp.login('e1000000-0000-4000-8000-000000000002');
select is((select count(distinct proj)::int from inv_item), 1, 'convidado: segue idêntica com o item excluído');
reset role;
select pg_temp.login('e1000000-0000-4000-8000-000000000031');
select is((public.admin_get_surprise((select id from sid where k = 's02')) ->> 'menu_item_unavailable')::boolean, true,
  'admin vê a marca do item excluído');

-- ---------------------------------------------------------------- (d)+(e) nova tentativa herda o aceite
create temp table snap (label text primary key, proj jsonb);
grant select, insert on snap to authenticated;
create function pg_temp.snap(p_label text, p_reservation text) returns void language sql as $$
  insert into snap select p_label, row_to_json(x)::jsonb
  from public.get_my_surprises(('e3000000-0000-4000-8000-0000000000' || p_reservation)::uuid) x;
$$;
grant execute on function pg_temp.snap(text, text) to authenticated;
set local role authenticated;
select pg_temp.login('e1000000-0000-4000-8000-000000000001');
select lives_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000004', 'aniversario') $$, 'A cria (04, tentativa 1)');
reset role;
select pg_temp.keep('s04a', '04', 1);
set local role authenticated;
select pg_temp.login('e1000000-0000-4000-8000-000000000002');
select lives_ok($$ select public.respond_surprise((select id from sid where k = 's04a'), true, '{sem_decoracao_chamativa}', 'Discreto por favor') $$,
  'B aceita com limite e observação');
select pg_temp.snap('1_aceite', '04');
select pg_temp.login('e1000000-0000-4000-8000-000000000021');
select lives_ok($$ select public.restaurant_decide_surprise((select id from sid where k = 's04a'), false, 'sem_estrutura_no_horario') $$,
  'restaurante recusa');
select pg_temp.login('e1000000-0000-4000-8000-000000000002');
select pg_temp.snap('2_recusa', '04');
select pg_temp.login('e1000000-0000-4000-8000-000000000001');
select results_eq($$ select status, can_create_again from public.get_my_surprises('e3000000-0000-4000-8000-000000000004') $$,
  $$ values ('recusada_restaurante'::text, true) $$, 'criador vê a recusa e pode criar outra ideia');
select pg_temp.login('e1000000-0000-4000-8000-000000000002');
select results_eq($$ select status, can_create_again from public.get_my_surprises('e3000000-0000-4000-8000-000000000004') $$,
  $$ values ('aguardando_confirmacao'::text, false) $$, 'convidado segue sem saber da recusa');
select throws_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000004', 'musica') $$,
  'P0001', 'surprise_exists', 'o convidado não cria a nova tentativa');
select pg_temp.login('e1000000-0000-4000-8000-000000000001');
select throws_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000004', 'decoracao') $$,
  'P0001', 'conflicts_with_limits', 'nova ideia em conflito com os limites herdados é recusada ao criador');
select lives_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000004', 'outro', 'Outra ideia') $$,
  'criador cria a tentativa 2');
reset role;
select pg_temp.keep('s04b', '04', 2);
select results_eq($$ select status::text, invitee_limits::text, invitee_note, invitee_accepted_at is not null,
    sent_to_restaurant_at is not null from public.surprises where id = (select id from sid where k = 's04b') $$,
  $$ values ('aguardando_restaurante'::text, '{sem_decoracao_chamativa}'::text, 'Discreto por favor'::text, true, true) $$,
  'tentativa 2 herda aceite, limites e observação e vai ao restaurante');
select ok((select a.invitee_deadline = b.invitee_deadline and a.invitee_accepted_at = b.invitee_accepted_at
  from public.surprises a, public.surprises b where a.id = (select id from sid where k = 's04a') and b.id = (select id from sid where k = 's04b')),
  'mesmo prazo e mesmo aceite da tentativa 1');
select results_eq($$ select to_status::text, actor_kind, reason from public.surprise_status_history where surprise_id = (select id from sid where k = 's04b') $$,
  $$ values ('aguardando_restaurante'::text, 'criador'::text, 'nova_tentativa'::text) $$, 'histórico marca a nova tentativa (sem conteúdo)');
set local role authenticated;
select pg_temp.login('e1000000-0000-4000-8000-000000000002');
select pg_temp.snap('3_tentativa2', '04');
select is((select count(*)::int from public.get_my_surprises('e3000000-0000-4000-8000-000000000004')), 1, 'convidado: uma linha só');
select results_eq($$ select surprise_id from public.get_my_surprises('e3000000-0000-4000-8000-000000000004') $$,
  $$ select id from sid where k = 's04a' $$, 'convidado mantém o id da tentativa 1');
select pg_temp.login('e1000000-0000-4000-8000-000000000021');
select results_eq($$ select attempt, status, invitee_limits::text from public.restaurant_list_surprises('e2000000-0000-4000-8000-000000000001')
  where request_id = 'e3000000-0000-4000-8000-000000000004' order by attempt $$,
  $$ values (1::smallint, 'recusada_restaurante'::text, null::text), (2::smallint, 'aguardando_restaurante'::text, '{sem_decoracao_chamativa}'::text) $$,
  'restaurante vê as duas tentativas; a 2 com os limites herdados');
select lives_ok($$ select public.restaurant_decide_surprise((select id from sid where k = 's04b'), true) $$, 'restaurante confirma a tentativa 2');
select pg_temp.login('e1000000-0000-4000-8000-000000000002');
select pg_temp.snap('4_confirmada', '04');
select is((select count(distinct proj)::int from snap), 1,
  'convidado: linha idêntica (todos os campos, inclusive id) no aceite, na recusa, na tentativa 2 e na confirmação');
select is((select count(*)::int from snap), 4, '4 fotos da visão do convidado');
select pg_temp.login('e1000000-0000-4000-8000-000000000001');
select is((select count(*)::int from public.get_my_surprises('e3000000-0000-4000-8000-000000000004')), 2,
  'criador vê as duas tentativas');
select ok((select bool_and(not can_create_again) from public.get_my_surprises('e3000000-0000-4000-8000-000000000004')),
  'com a tentativa 2 criada, não há outra');
select throws_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000004', 'aniversario') $$,
  'P0001', 'surprise_exists', 'terceira tentativa recusada (máx. 1 extra)');

reset role;
-- visão do convidado ao longo do tempo: X = tentativa única; Y = tentativa 1 recusada + tentativa 2 no mesmo estado.
-- Instantes t1 = 10 h antes, t2 = T (3 h antes), t3 = 2 h 30 antes; estados k1 aguardando_restaurante, k2 confirmada,
-- k3 recusada_restaurante. Mesmo aceite, prazo e criação (da tentativa 1).
insert into public.reservation_requests (id, match_id, proposer_id, restaurant_id, starts_at, contact_first_name, status)
select ('e3100000-0000-4000-8000-000000000' || g || t || k)::uuid, 'e4000000-0000-4000-8000-000000000001',
  'e1000000-0000-4000-8000-000000000001', 'e2000000-0000-4000-8000-000000000001',
  now() + case t when 1 then interval '10 hours' when 2 then interval '3 hours' else interval '2 hours 30 minutes' end,
  'Anabela', 'confirmed'
from generate_series(1, 2) g, generate_series(1, 3) t, generate_series(1, 3) k;
insert into public.surprises (id, reservation_id, attempt, restaurant_id, starts_at, creator_id, invitee_id, invitee_is_holder,
  surprise_type, status, invitee_deadline, invitee_accepted_at, sent_to_restaurant_at, invitee_limits, invitee_note,
  decided_at, created_at)
select ('e7100000-0000-4000-8000-00000000' || g || t || k || '1')::uuid, rr.id, 1, rr.restaurant_id, rr.starts_at,
  'e1000000-0000-4000-8000-000000000001', 'e1000000-0000-4000-8000-000000000002', false, 'aniversario',
  (case when g = 2 then 'recusada_restaurante' when k = 1 then 'aguardando_restaurante' when k = 2 then 'confirmada'
     else 'recusada_restaurante' end)::public.surprise_status,
  now() - interval '1 minute', now() - interval '30 minutes', now() - interval '20 minutes', '{sem_alcool}', 'Discreto',
  case when g = 2 or k <> 1 then now() - interval '10 minutes' end, now() - interval '1 hour'
from generate_series(1, 2) g cross join generate_series(1, 3) t cross join generate_series(1, 3) k
join public.reservation_requests rr on rr.id = ('e3100000-0000-4000-8000-000000000' || g || t || k)::uuid;
insert into public.surprises (id, reservation_id, attempt, restaurant_id, starts_at, creator_id, invitee_id, invitee_is_holder,
  surprise_type, status, invitee_deadline, invitee_accepted_at, sent_to_restaurant_at, invitee_limits, invitee_note,
  decided_at, created_at)
select ('e7100000-0000-4000-8000-00000000' || '2' || t || k || '2')::uuid, f.reservation_id, 2, f.restaurant_id, f.starts_at,
  f.creator_id, f.invitee_id, false, 'musica',
  (case k when 1 then 'aguardando_restaurante' when 2 then 'confirmada' else 'recusada_restaurante' end)::public.surprise_status,
  f.invitee_deadline, f.invitee_accepted_at, now() - interval '5 minutes', f.invitee_limits, f.invitee_note,
  case when k <> 1 then now() - interval '2 minutes' end, now() - interval '6 minutes'
from generate_series(1, 3) t cross join generate_series(1, 3) k
join public.surprises f on f.id = ('e7100000-0000-4000-8000-00000000' || '2' || t || k || '1')::uuid;
create temp view inv_time as
  select substr(x.reservation_id::text, 34, 1)::int as g, substr(x.reservation_id::text, 35, 1)::int as t,
    substr(x.reservation_id::text, 36, 1)::int as k, x.surprise_id,
    row_to_json(x)::jsonb - 'surprise_id' - 'reservation_id' as proj
  from public.get_my_surprises() x where x.reservation_id::text like 'e3100000%';
grant select on inv_time to authenticated;
set local role authenticated;
select pg_temp.login('e1000000-0000-4000-8000-000000000002');
select is((select count(*)::int from inv_time), 18, 'convidado: uma linha por reserva (9 X + 9 Y)');
select is((select count(*)::int from (select t, k from inv_time group by t, k having count(distinct proj) = 1) z), 9,
  'em cada instante e estado, X e Y são idênticas em todos os campos');
select ok((select bool_and(surprise_id::text like '%1') from inv_time where g = 2), 'Y mostra o id da tentativa 1');
select results_eq($$ select string_agg(t::text || k::text || ':' || (proj ->> 'status'), ',' order by t, k) from inv_time where g = 2 $$,
  $$ values ('11:aguardando_confirmacao,12:aguardando_confirmacao,13:aguardando_confirmacao,21:nao_vai_acontecer,22:confirmada,23:nao_vai_acontecer,31:nao_vai_acontecer,32:confirmada,33:nao_vai_acontecer'::text) $$,
  'o resultado da tentativa 2 só aparece no instante comum T');
reset role;

-- outros finais não liberam nova tentativa: 06 recusa do convidado, 07 cancelamento do criador, 08 revogação,
-- 09 cancelamento do admin, 10 cancelamento do restaurante, 11 revogação depois da recusa do restaurante
set local role authenticated;
select pg_temp.login('e1000000-0000-4000-8000-000000000001');
select lives_ok($$ select count(public.create_surprise(('e3000000-0000-4000-8000-0000000000' || n)::uuid, 'aniversario'))
  from unnest(array['06','07','08','09','10','11']) n $$, 'A cria em 06..11');
reset role;
select pg_temp.keep('s' || n, n) from unnest(array['06','07','08','09','10','11']) n;
set local role authenticated;
select pg_temp.login('e1000000-0000-4000-8000-000000000002');
select lives_ok($$ select public.respond_surprise((select id from sid where k = 's06'), false) $$, '06: B recusa');
select lives_ok($$ select count(public.respond_surprise(id, true)) from sid where k in ('s08','s09','s10','s11') $$, 'B aceita 08..11');
select lives_ok($$ select public.revoke_surprise((select id from sid where k = 's08')) $$, '08: B revoga');
select pg_temp.login('e1000000-0000-4000-8000-000000000001');
select lives_ok($$ select public.cancel_surprise((select id from sid where k = 's07')) $$, '07: A cancela');
select pg_temp.login('e1000000-0000-4000-8000-000000000031');
select lives_ok($$ select public.admin_cancel_surprise((select id from sid where k = 's09'), 'Moderação sintética') $$, '09: admin cancela');
select pg_temp.login('e1000000-0000-4000-8000-000000000021');
select lives_ok($$ select public.restaurant_decide_surprise((select id from sid where k = 's10'), true) $$, '10: restaurante confirma');
select lives_ok($$ select public.restaurant_cancel_surprise((select id from sid where k = 's10'), 'outro') $$, '10: restaurante cancela');
select lives_ok($$ select public.restaurant_decide_surprise((select id from sid where k = 's11'), false, 'nao_oferecemos') $$, '11: restaurante recusa');
select pg_temp.login('e1000000-0000-4000-8000-000000000002');
select lives_ok($$ select public.revoke_surprise((select id from sid where k = 's11')) $$, '11: B revoga depois (sem saber da recusa)');
select pg_temp.login('e1000000-0000-4000-8000-000000000001');
select ok((select bool_and(not can_create_again) from public.get_my_surprises() x
  where x.reservation_id::text ~ '^e3000000-0000-4000-8000-0000000000(06|07|08|09|10|11|12)$'), 'nenhum desses finais oferece nova tentativa');
select throws_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000006', 'musica') $$,
  'P0001', 'surprise_exists', 'após recusa do convidado: não');
select throws_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000007', 'musica') $$,
  'P0001', 'surprise_exists', 'após cancelamento do criador: não');
select throws_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000008', 'musica') $$,
  'P0001', 'surprise_exists', 'após revogação do convidado: não');
select throws_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000009', 'musica') $$,
  'P0001', 'surprise_exists', 'após cancelamento do admin: não');
select throws_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000010', 'musica') $$,
  'P0001', 'surprise_exists', 'após cancelamento do restaurante: não');
select throws_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000011', 'musica') $$,
  'P0001', 'surprise_exists', 'após recusa do restaurante seguida de revogação: não');
select throws_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000012', 'musica') $$,
  'P0001', 'too_late', 'nova tentativa respeita o prazo de criação (12 h)');
reset role;
select throws_ok($$ insert into public.surprises (reservation_id, attempt, restaurant_id, starts_at, creator_id, invitee_id,
    invitee_is_holder, surprise_type, invitee_deadline)
  select reservation_id, 2, restaurant_id, starts_at, creator_id, invitee_id, invitee_is_holder, 'musica', invitee_deadline
  from public.surprises where id = (select id from sid where k = 's06') $$,
  '23514', 'surprise retry not allowed', 'escrita direta: tentativa 2 sem recusa do restaurante barrada');
select throws_ok($$ update public.surprises set attempt = 2 where id = (select id from sid where k = 's06') $$,
  '23514', null, 'tentativa é imutável');

-- ---------------------------------------------------------------- P3: cascata do bloqueio do recurso (QA PR #36 P3-4)
set local role authenticated;
select pg_temp.login('e1000000-0000-4000-8000-000000000004');
select lives_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000020', 'aniversario') $$, 'D cria 20 (aberta)');
select pg_temp.login('e1000000-0000-4000-8000-000000000005');
select lives_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000022', 'aniversario') $$, 'E cria 22 (D convidado)');
select pg_temp.login('e1000000-0000-4000-8000-000000000031');
select lives_ok($$ select public.admin_set_surprise_block('e1000000-0000-4000-8000-000000000004', true, 'Denúncia sintética') $$,
  'admin bloqueia o recurso de D');
reset role;
select results_eq($$ select rr.n, s.status::text, h.actor_kind, h.reason from public.surprises s
    join (values ('20'), ('21'), ('22')) rr(n) on s.reservation_id = ('e3000000-0000-4000-8000-0000000000' || rr.n)::uuid
    left join lateral (select actor_kind, reason from public.surprise_status_history x where x.surprise_id = s.id
      order by x.at desc, x.id desc limit 1) h on true
    order by rr.n $$,
  $$ values ('20'::text, 'cancelada'::text, 'admin'::text, 'recurso_bloqueado'::text),
            ('21', 'expirada', 'sistema', 'prazo'),
            ('22', 'aguardando_convidado', 'criador', null) $$,
  'bloqueio: aberta criada por D cancelada; vencida vira expirada; a que D só recebeu fica');
select is((select (metadata ->> 'cancelled')::int from public.audit_log where action = 'surprise_feature_blocked'
  and entity_id = 'e1000000-0000-4000-8000-000000000004'), 1, 'auditoria conta só a cancelada');

-- ---------------------------------------------------------------- P3: admin com vínculo antigo; decide_until
set local role authenticated;
select pg_temp.login('e1000000-0000-4000-8000-000000000032');
select ok((select not bool_or(can_decide) from public.restaurant_list_surprises('e2000000-0000-4000-8000-000000000001')),
  'admin com vínculo de dono não aparece como quem decide');
select throws_ok($$ select public.restaurant_decide_surprise((select id from sid where k = 's01'), true) $$,
  'P0001', 'not_allowed', 'admin com vínculo de dono não decide (papel admin prevalece)');
reset role;
select is((select count(*)::int from public.audit_log where action = 'surprises_listed'
  and actor_id = 'e1000000-0000-4000-8000-000000000032'), 1, 'e a leitura dele é auditada');
set local role authenticated;
select pg_temp.login('e1000000-0000-4000-8000-000000000021');
select ok((select bool_and(decide_until = starts_at - interval '3 hours') from public.restaurant_list_surprises('e2000000-0000-4000-8000-000000000001')),
  'decide_until = horário − restaurant_min_hours_before');
reset role;

set local role authenticated;
select pg_temp.login('e1000000-0000-4000-8000-000000000001');
-- id estável: revogar e denunciar com o id da tentativa 1 agem na tentativa atual (QA PR #37 P3-1)
select lives_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000005', 'aniversario') $$, 'A cria (05)');
reset role;
select pg_temp.keep('s05a', '05', 1);
set local role authenticated;
select pg_temp.login('e1000000-0000-4000-8000-000000000002');
select lives_ok($$ select public.respond_surprise((select id from sid where k = 's05a'), true) $$, 'B aceita 05');
select pg_temp.login('e1000000-0000-4000-8000-000000000021');
select lives_ok($$ select public.restaurant_decide_surprise((select id from sid where k = 's05a'), false, 'outro') $$, 'restaurante recusa 05');
select pg_temp.login('e1000000-0000-4000-8000-000000000001');
select lives_ok($$ select public.create_surprise('e3000000-0000-4000-8000-000000000005', 'musica') $$, 'A cria a tentativa 2 em 05');
reset role;
select pg_temp.keep('s05b', '05', 2);
set local role authenticated;
select pg_temp.login('e1000000-0000-4000-8000-000000000002');
select lives_ok($$ select public.report_surprise((select id from sid where k = 's05a'), 'outro') $$, 'B denuncia com o id estável');
select lives_ok($$ select public.revoke_surprise((select id from sid where k = 's05a')) $$, 'B revoga com o id estável');
select results_eq($$ select surprise_id, status from public.get_my_surprises('e3000000-0000-4000-8000-000000000005') $$,
  $$ select id, 'revogada'::text from sid where k = 's05a' $$, 'convidado vê revogada, mesmo id');
reset role;
select results_eq($$ select status::text, invitee_revoked_at is not null from public.surprises
    where reservation_id = 'e3000000-0000-4000-8000-000000000005' order by attempt $$,
  $$ values ('recusada_restaurante'::text, false), ('revogada'::text, true) $$, 'a revogação tirou o consentimento da tentativa atual');
select is((select surprise_id from public.surprise_report_snapshots order by created_at desc limit 1),
  (select id from sid where k = 's05b'), 'a denúncia copiou a tentativa atual');

reset role;

-- GK PR #37 P2-1: consentimento é um fato da reserva — as ações do convidado travam o pedido da reserva (mesma trava
-- de create_surprise) antes de escolher a tentativa. A corrida em duas sessões está em
-- supabase/tests/concurrency/d20_revoke_race.sh (as duas ordens); aqui, a ordem das travas e os dois caminhos.
select ok(pg_get_functiondef('public.revoke_surprise(uuid)'::regprocedure)
  ~ 'reservation_requests rr\s+where rr\.id = \(select s\.reservation_id[^;]*for update;\s+--[^\n]*\n\s+p_surprise_id := coalesce\(private\.surprise_invitee_current',
  'revoke_surprise trava o pedido da reserva antes de resolver a tentativa atual');
select ok(pg_get_functiondef('public.report_surprise(uuid, public.report_category, text)'::regprocedure)
  ~ 'reservation_requests rr\s+where rr\.id = \(select s\.reservation_id[^;]*for update;\s+--[^\n]*\n\s+p_surprise_id := coalesce\(private\.surprise_invitee_current',
  'report_surprise idem (cópia da tentativa certa)');
select ok(pg_get_functiondef('public.respond_surprise(uuid, boolean, text[], text)'::regprocedure)
  ~ 'reservation_requests where id = v_s\.reservation_id for update;\s+select \* into v_s from public\.surprises where id = p_surprise_id for update',
  'respond_surprise: pedido da reserva → surpresa (mesma ordem)');
select ok(pg_get_functiondef('public.create_surprise(uuid, text, text, uuid)'::regprocedure)
  ~ 'reservation_requests where id = p_reservation_id for update;.*from public\.surprises s where s\.reservation_id = v_r\.id order by s\.attempt desc limit 1 for update',
  'create_surprise: pedido da reserva → tentativa anterior (relida sob a trava)');
set local role authenticated;
select pg_temp.login('e1000000-0000-4000-8000-000000000021');
select is((select count(*)::int from public.restaurant_list_surprises('e2000000-0000-4000-8000-000000000001')
  where request_id = 'e3000000-0000-4000-8000-000000000005' and status in ('aguardando_restaurante', 'confirmada')), 0,
  'depois da revogação (id antigo) nenhuma tentativa fica ativa para o restaurante');
reset role;
select is(private.surprise_can_retry((select s from public.surprises s where s.id = (select id from sid where k = 's11'))), false,
  'revogada depois da recusa: sem nova tentativa (ordem revogar → criar)');
select ok(not (select prosecdef from pg_proc where oid = 'private.surprise_can_retry(public.surprises)'::regprocedure),
  'surprise_can_retry é SECURITY INVOKER (nit GK)');

select * from finish();
rollback;
