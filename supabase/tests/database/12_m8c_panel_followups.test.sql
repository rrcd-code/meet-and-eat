-- Follow-ups do Gatekeeper do PR #34 (pgTAP): P3-1 (auditoria do admin em restaurant_list_surprises) e
-- P3-2 (cascatas pelo status efetivo). Migration: 20261222030000_m8c_panel_followups.sql. Dados 100% sintéticos.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(14);

create function pg_temp.login(p_uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;

-- ---------------------------------------------------------------- fixtures
-- Par A–B (match M1), par C–D (M2). R1 com dono DN e funcionário FU. AD admin.
insert into auth.users (id, email) values
  ('d1000000-0000-4000-8000-000000000001', 'a@example.test'),
  ('d1000000-0000-4000-8000-000000000002', 'b@example.test'),
  ('d1000000-0000-4000-8000-000000000003', 'c@example.test'),
  ('d1000000-0000-4000-8000-000000000004', 'd@example.test'),
  ('d1000000-0000-4000-8000-000000000021', 'dn@example.test'),
  ('d1000000-0000-4000-8000-000000000023', 'fu@example.test'),
  ('d1000000-0000-4000-8000-000000000031', 'ad@example.test');
update public.profiles set status = 'active', display_name = 'Pessoa Teste' where id::text like 'd1000000%';
update public.profiles set platform_role = 'restaurant_operator'
  where id in ('d1000000-0000-4000-8000-000000000021', 'd1000000-0000-4000-8000-000000000023');
update public.profiles set platform_role = 'admin' where id = 'd1000000-0000-4000-8000-000000000031';

insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status) values
  ('d2000000-0000-4000-8000-000000000001', 'Follow-up Um', 'Boa Viagem', 'Rua de Teste, 1', '{nordestina}', 2, 'active');
insert into public.restaurant_members (restaurant_id, user_id, role) values
  ('d2000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000021', 'dono'),
  ('d2000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000023', 'funcionario');

insert into public.matches (id, user_a, user_b) values
  ('d4000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000002'),
  ('d4000000-0000-4000-8000-000000000002', 'd1000000-0000-4000-8000-000000000003', 'd1000000-0000-4000-8000-000000000004');

insert into public.reservation_requests (id, match_id, proposer_id, restaurant_id, starts_at, contact_first_name, status)
select ('d3000000-0000-4000-8000-0000000000' || v.n)::uuid, ('d4000000-0000-4000-8000-00000000000' || v.m)::uuid,
  v.proposer::uuid, 'd2000000-0000-4000-8000-000000000001', now() + v.offs, 'Anabela', 'confirmed'
from (values
  ('01', '1', 'd1000000-0000-4000-8000-000000000001', interval '48 hours'),
  ('02', '1', 'd1000000-0000-4000-8000-000000000001', interval '20 hours'),
  ('03', '1', 'd1000000-0000-4000-8000-000000000001', - interval '1 minute'),
  ('04', '1', 'd1000000-0000-4000-8000-000000000001', interval '30 hours'),
  ('05', '2', 'd1000000-0000-4000-8000-000000000003', interval '20 hours'),
  ('06', '2', 'd1000000-0000-4000-8000-000000000003', interval '30 hours')
) v(n, m, proposer, offs);

-- 01 aguardando_restaurante (visível ao painel); 02 aguardando_convidado com prazo vencido; 03 confirmada já no
-- horário (efetivo: realizada); 04 aguardando_convidado ainda no prazo; 05 (criada por C) prazo vencido; 06 aberta (C)
insert into public.surprises (id, reservation_id, restaurant_id, starts_at, creator_id, invitee_id, invitee_is_holder,
  surprise_type, creator_note, status, invitee_deadline, invitee_accepted_at, sent_to_restaurant_at)
select ('d7000000-0000-4000-8000-0000000000' || v.n)::uuid, ('d3000000-0000-4000-8000-0000000000' || v.n)::uuid,
  'd2000000-0000-4000-8000-000000000001', rr.starts_at, v.creator::uuid, v.invitee::uuid, false,
  'aniversario', 'Nota sintética', v.st::public.surprise_status, now() + v.dl,
  case when v.sent then now() - interval '1 hour' end, case when v.sent then now() - interval '1 hour' end
from (values
  ('01', 'aguardando_restaurante', interval '-1 day', true, 'd1000000-0000-4000-8000-000000000002', 'd1000000-0000-4000-8000-000000000001'),
  ('02', 'aguardando_convidado', interval '-1 minute', false, 'd1000000-0000-4000-8000-000000000002', 'd1000000-0000-4000-8000-000000000001'),
  ('03', 'confirmada', interval '-1 day', true, 'd1000000-0000-4000-8000-000000000002', 'd1000000-0000-4000-8000-000000000001'),
  ('04', 'aguardando_convidado', interval '1 hour', false, 'd1000000-0000-4000-8000-000000000002', 'd1000000-0000-4000-8000-000000000001'),
  ('05', 'aguardando_convidado', interval '-1 minute', false, 'd1000000-0000-4000-8000-000000000003', 'd1000000-0000-4000-8000-000000000004'),
  ('06', 'aguardando_convidado', interval '1 hour', false, 'd1000000-0000-4000-8000-000000000003', 'd1000000-0000-4000-8000-000000000004')
) v(n, st, dl, sent, creator, invitee)
join public.reservation_requests rr on rr.id = ('d3000000-0000-4000-8000-0000000000' || v.n)::uuid;

-- ---------------------------------------------------------------- P3-1: auditoria do admin
select is((select provolatile::text from pg_proc where oid = 'public.restaurant_list_surprises(uuid)'::regprocedure), 'v',
  'restaurant_list_surprises é volatile (grava auditoria)');

set local role authenticated;
select pg_temp.login('d1000000-0000-4000-8000-000000000021');
select is((select count(*)::int from public.restaurant_list_surprises('d2000000-0000-4000-8000-000000000001')), 2,
  'dono lista as surpresas enviadas ao restaurante');
select pg_temp.login('d1000000-0000-4000-8000-000000000023');
select is((select count(*)::int from public.restaurant_list_surprises('d2000000-0000-4000-8000-000000000001')), 2,
  'funcionário lista (leitura)');
reset role;
select is((select count(*)::int from public.audit_log where action = 'surprises_listed'), 0,
  'leitura de membro do restaurante não gera auditoria de admin');

set local role authenticated;
select pg_temp.login('d1000000-0000-4000-8000-000000000031');
select ok((select bool_and(not can_decide) from public.restaurant_list_surprises('d2000000-0000-4000-8000-000000000001')),
  'admin lista, mas não decide (M8C-10)');
reset role;
select results_eq($$ select actor_id::text, entity, entity_id, metadata from public.audit_log where action = 'surprises_listed' $$,
  $$ values ('d1000000-0000-4000-8000-000000000031'::text, 'restaurants'::text, 'd2000000-0000-4000-8000-000000000001'::text,
     '{}'::jsonb) $$,
  'leitura do admin auditada com ator e restaurante, sem conteúdo');

set local role authenticated;
select pg_temp.login('d1000000-0000-4000-8000-000000000003');
select throws_ok($$ select * from public.restaurant_list_surprises('d2000000-0000-4000-8000-000000000001') $$,
  'P0001', 'not_allowed', 'usuário comum continua sem acesso');
reset role;

-- ---------------------------------------------------------------- P3-2: cascata da reserva cancelada
update public.reservation_requests set status = 'cancelled'
  where id in ('d3000000-0000-4000-8000-000000000002', 'd3000000-0000-4000-8000-000000000003',
               'd3000000-0000-4000-8000-000000000004');
select results_eq($$ select id::text, status::text from public.surprises
  where id in ('d7000000-0000-4000-8000-000000000002', 'd7000000-0000-4000-8000-000000000003',
               'd7000000-0000-4000-8000-000000000004') order by id $$,
  $$ values ('d7000000-0000-4000-8000-000000000002', 'expirada'), ('d7000000-0000-4000-8000-000000000003', 'realizada'),
            ('d7000000-0000-4000-8000-000000000004', 'cancelada') $$,
  'reserva cancelada: vencida vira expirada, passada vira realizada, aberta é cancelada');
select results_eq($$ select actor_kind, reason from public.surprise_status_history
  where surprise_id = 'd7000000-0000-4000-8000-000000000002' order by at desc, id desc limit 1 $$,
  $$ values ('sistema'::text, 'prazo'::text) $$, 'histórico da vencida igual ao do tick (sistema, prazo)');
select is((select count(*)::int from public.surprise_status_history
  where surprise_id in ('d7000000-0000-4000-8000-000000000002', 'd7000000-0000-4000-8000-000000000003')
    and to_status = 'cancelada'), 0, 'nenhuma transição errada para cancelada no histórico');
select results_eq($$ select actor_kind, reason from public.surprise_status_history
  where surprise_id = 'd7000000-0000-4000-8000-000000000004' order by at desc, id desc limit 1 $$,
  $$ values ('sistema'::text, 'reserva_cancelada'::text) $$, 'aberta segue cancelada pelo sistema');

-- ---------------------------------------------------------------- P3-2: conta inativa (o convidado não vê nao_vai_acontecer)
update public.profiles set status = 'suspended' where id = 'd1000000-0000-4000-8000-000000000003';
select results_eq($$ select id::text, status::text from public.surprises
  where id in ('d7000000-0000-4000-8000-000000000005', 'd7000000-0000-4000-8000-000000000006') order by id $$,
  $$ values ('d7000000-0000-4000-8000-000000000005', 'expirada'), ('d7000000-0000-4000-8000-000000000006', 'cancelada') $$,
  'conta inativa: vencida vira expirada, aberta é cancelada');
set local role authenticated;
select pg_temp.login('d1000000-0000-4000-8000-000000000004');
select is((select status from public.get_my_surprises('d3000000-0000-4000-8000-000000000005')), 'expirada',
  'convidado vê expirada (não nao_vai_acontecer) quando o prazo já tinha vencido');
reset role;

-- contagem devolvida (usada no audit do bloqueio) só conta canceladas
select is(private.cancel_open_surprises('d3000000-0000-4000-8000-000000000001', null, 'sistema', null, 'teste'), 1,
  'cancel_open_surprises conta só as canceladas');

select * from finish();
rollback;
