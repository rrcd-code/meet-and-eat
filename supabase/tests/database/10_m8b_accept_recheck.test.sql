-- Testes do Marco 8, fatia A — PR do painel (pgTAP). Migration: 20261222010000_m8b_accept_recheck.sql. Dados 100% sintéticos.
-- Gatekeeper PR #31, P3-1: o aceite do convite confere de novo que o restaurante segue ativo e que quem convidou
-- ainda é dono ativo dele; senão, invitation_unavailable (neutro) e o convite some da lista do convidado.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(20);

-- ---------------------------------------------------------------- fixtures
-- R1 e R2 ativos, R3 inativo. D dono do R1 e do R3; E dono do R1 que sai; G era dono do R1 e vira gerente;
-- K dono do R2 que é suspenso; Z dono do R1 cuja conta some (invited_by nulo). I1..I6 convidados (contas novas).
insert into auth.users (id, email) values
  ('ba000000-0000-4000-8000-0000000000d1', 'd1@example.test'),
  ('ba000000-0000-4000-8000-0000000000e1', 'e1@example.test'),
  ('ba000000-0000-4000-8000-0000000000a1', 'g1@example.test'),
  ('ba000000-0000-4000-8000-0000000000c1', 'k1@example.test'),
  ('ba000000-0000-4000-8000-000000000001', 'i1@example.test'),
  ('ba000000-0000-4000-8000-000000000002', 'i2@example.test'),
  ('ba000000-0000-4000-8000-000000000003', 'i3@example.test'),
  ('ba000000-0000-4000-8000-000000000004', 'i4@example.test'),
  ('ba000000-0000-4000-8000-000000000005', 'i5@example.test'),
  ('ba000000-0000-4000-8000-000000000006', 'i6@example.test');
update public.profiles set status = 'active', display_name = 'Pessoa Teste', platform_role = 'restaurant_operator'
  where id in ('ba000000-0000-4000-8000-0000000000d1', 'ba000000-0000-4000-8000-0000000000e1',
               'ba000000-0000-4000-8000-0000000000a1', 'ba000000-0000-4000-8000-0000000000c1');
update public.profiles set status = 'pending_onboarding'
  where id::text like 'ba000000-0000-4000-8000-00000000000%';

insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status) values
  ('ba100000-0000-4000-8000-000000000001', 'Aceite Um', 'Boa Viagem', 'Rua de Teste, 1', '{nordestina}', 2, 'active'),
  ('ba100000-0000-4000-8000-000000000002', 'Aceite Dois', 'Graças', 'Rua de Teste, 2', '{italiana}', 2, 'active'),
  ('ba100000-0000-4000-8000-000000000003', 'Aceite Três', 'Derby', 'Rua de Teste, 3', '{pizza}', 2, 'active');

insert into public.restaurant_members (restaurant_id, user_id, role) values
  ('ba100000-0000-4000-8000-000000000001', 'ba000000-0000-4000-8000-0000000000d1', 'dono'),
  ('ba100000-0000-4000-8000-000000000003', 'ba000000-0000-4000-8000-0000000000d1', 'dono'),
  ('ba100000-0000-4000-8000-000000000001', 'ba000000-0000-4000-8000-0000000000e1', 'dono'),
  ('ba100000-0000-4000-8000-000000000001', 'ba000000-0000-4000-8000-0000000000a1', 'dono'),
  ('ba100000-0000-4000-8000-000000000002', 'ba000000-0000-4000-8000-0000000000c1', 'dono');

-- convites pendentes válidos no momento da criação
insert into public.restaurant_invitations (id, restaurant_id, email, role, invited_by, expires_at) values
  ('ba200000-0000-4000-8000-000000000001', 'ba100000-0000-4000-8000-000000000001', 'i1@example.test', 'gerente',
   'ba000000-0000-4000-8000-0000000000d1', now() + interval '7 days'),
  ('ba200000-0000-4000-8000-000000000002', 'ba100000-0000-4000-8000-000000000001', 'i2@example.test', 'funcionario',
   'ba000000-0000-4000-8000-0000000000e1', now() + interval '7 days'),
  ('ba200000-0000-4000-8000-000000000003', 'ba100000-0000-4000-8000-000000000002', 'i3@example.test', 'funcionario',
   'ba000000-0000-4000-8000-0000000000c1', now() + interval '7 days'),
  ('ba200000-0000-4000-8000-000000000004', 'ba100000-0000-4000-8000-000000000003', 'i4@example.test', 'gerente',
   'ba000000-0000-4000-8000-0000000000d1', now() + interval '7 days'),
  ('ba200000-0000-4000-8000-000000000005', 'ba100000-0000-4000-8000-000000000001', 'i5@example.test', 'gerente',
   'ba000000-0000-4000-8000-0000000000a1', now() + interval '7 days'),
  ('ba200000-0000-4000-8000-000000000006', 'ba100000-0000-4000-8000-000000000001', 'i6@example.test', 'funcionario',
   null, now() + interval '7 days');

-- depois do convite: E sai do R1, K é suspenso, R3 é desativado, G vira gerente
delete from public.restaurant_members
  where restaurant_id = 'ba100000-0000-4000-8000-000000000001' and user_id = 'ba000000-0000-4000-8000-0000000000e1';
update public.profiles set status = 'suspended' where id = 'ba000000-0000-4000-8000-0000000000c1';
update public.restaurants set status = 'inactive' where id = 'ba100000-0000-4000-8000-000000000003';
update public.restaurant_members set role = 'gerente'
  where restaurant_id = 'ba100000-0000-4000-8000-000000000001' and user_id = 'ba000000-0000-4000-8000-0000000000a1';

-- ---------------------------------------------------------------- atributos da função nova
select ok((select prosecdef and proconfig @> array['search_path=""'] from pg_proc
           where oid = 'private.invitation_inviter_ok(uuid, uuid)'::regprocedure),
  'invitation_inviter_ok: security definer com search_path vazio');
select ok(not has_function_privilege('authenticated', 'private.invitation_inviter_ok(uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'private.invitation_inviter_ok(uuid, uuid)', 'execute'),
  'invitation_inviter_ok não é executável por anon nem authenticated');
select ok((select prosecdef and proconfig @> array['search_path=""'] from pg_proc
           where oid = 'public.accept_restaurant_invitation(uuid)'::regprocedure),
  'accept_restaurant_invitation continua security definer com search_path vazio');
select ok(not has_function_privilege('anon', 'public.accept_restaurant_invitation(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.accept_restaurant_invitation(uuid)', 'execute'),
  'accept_restaurant_invitation: authenticated sim, anon não');
select ok(not has_function_privilege('anon', 'public.get_my_restaurant_invitations()', 'execute')
  and has_function_privilege('authenticated', 'public.get_my_restaurant_invitations()', 'execute'),
  'get_my_restaurant_invitations: authenticated sim, anon não');

-- ---------------------------------------------------------------- convites que deixaram de valer
set local role authenticated;
-- quem convidou saiu do restaurante
select set_config('request.jwt.claims', '{"sub":"ba000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from public.get_my_restaurant_invitations()), 0, 'convite de quem saiu some da lista');
select throws_ok($$ select public.accept_restaurant_invitation('ba200000-0000-4000-8000-000000000002') $$,
  'P0001', 'invitation_unavailable', 'convite de quem não é mais membro não é aceito');
-- quem convidou foi suspenso
select set_config('request.jwt.claims', '{"sub":"ba000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select is((select count(*)::int from public.get_my_restaurant_invitations()), 0, 'convite de dono suspenso some da lista');
select throws_ok($$ select public.accept_restaurant_invitation('ba200000-0000-4000-8000-000000000003') $$,
  'P0001', 'invitation_unavailable', 'convite de dono suspenso não é aceito');
-- restaurante desativado
select set_config('request.jwt.claims', '{"sub":"ba000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select is((select count(*)::int from public.get_my_restaurant_invitations()), 0, 'convite de restaurante inativo some da lista');
select throws_ok($$ select public.accept_restaurant_invitation('ba200000-0000-4000-8000-000000000004') $$,
  'P0001', 'invitation_unavailable', 'convite de restaurante inativo não é aceito');
-- quem convidou deixou de ser dono (virou gerente)
select set_config('request.jwt.claims', '{"sub":"ba000000-0000-4000-8000-000000000005","role":"authenticated"}', true);
select is((select count(*)::int from public.get_my_restaurant_invitations()), 0, 'convite de ex-dono some da lista');
select throws_ok($$ select public.accept_restaurant_invitation('ba200000-0000-4000-8000-000000000005') $$,
  'P0001', 'invitation_unavailable', 'convite de quem deixou de ser dono não é aceito');
-- autor do convite sem conta (invited_by nulo)
select set_config('request.jwt.claims', '{"sub":"ba000000-0000-4000-8000-000000000006","role":"authenticated"}', true);
select is((select count(*)::int from public.get_my_restaurant_invitations()), 0, 'convite sem autor some da lista');
select throws_ok($$ select public.accept_restaurant_invitation('ba200000-0000-4000-8000-000000000006') $$,
  'P0001', 'invitation_unavailable', 'convite sem autor não é aceito');
reset role;
select is((select count(*)::int from public.restaurant_members
           where user_id in ('ba000000-0000-4000-8000-000000000002', 'ba000000-0000-4000-8000-000000000003',
                             'ba000000-0000-4000-8000-000000000004', 'ba000000-0000-4000-8000-000000000005',
                             'ba000000-0000-4000-8000-000000000006')), 0, 'nenhum vínculo nasceu dos convites inválidos');
select is((select count(*)::int from public.restaurant_invitations
           where id::text like 'ba200000%' and status = 'pending'), 6, 'convites recusados continuam pendentes (sem efeito colateral)');

-- ---------------------------------------------------------------- controle: convite válido continua funcionando
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"ba000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select results_eq($$ select invitation_id, restaurant_name, member_role from public.get_my_restaurant_invitations() $$,
  $$ values ('ba200000-0000-4000-8000-000000000001'::uuid, 'Aceite Um'::text, 'gerente'::text) $$,
  'controle: convite válido aparece');
select lives_ok($$ select public.accept_restaurant_invitation('ba200000-0000-4000-8000-000000000001') $$,
  'controle: convite válido é aceito');
reset role;
select results_eq($$ select role::text, created_by from public.restaurant_members
  where restaurant_id = 'ba100000-0000-4000-8000-000000000001' and user_id = 'ba000000-0000-4000-8000-000000000001' $$,
  $$ values ('gerente'::text, 'ba000000-0000-4000-8000-0000000000d1'::uuid) $$,
  'controle: vínculo criado com o papel do convite');

select * from finish();
rollback;
