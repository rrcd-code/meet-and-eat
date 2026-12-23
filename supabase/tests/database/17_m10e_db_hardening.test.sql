-- Testes do M10-E (pgTAP): endurecimento do banco (D-24) e limpeza do contador diário (D-25, M10-01).
--   GK32-2 (+ GK31-1): aceite do convite trava e reconfere quem convidou.
--   GK37-1: gatilho de ordem das travas na conta inativa/excluída e o estado final coerente.
--   GK41-5: jogo revelado → resposta ocultada → aguardando, dos dois lados (autor e outro; user_a e user_b).
--   GK36-4: cascata completa do bloqueio do recurso de surpresa (admin_set_surprise_block).
--   M10-01: purge_expired apaga os dias anteriores do contador de curtidas.
-- As corridas de duas/três sessões ficam em supabase/tests/concurrency/gk32_*.sh e gk37_*.sh (fora do CI).
-- Dados 100% sintéticos; tempos relativos ao now() da transação.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(47);

-- ---------------------------------------------------------------- fixtures (como postgres)
-- P, Q, S usuários (bloqueio) · G1, G2 (jogo) · U1, U2 (exclusão) · U3, U4 (suspensão)
-- Z admin · DN dona · DS dona suspensa · X convidada
insert into auth.users (id, email) values
  ('a9e00000-0000-4000-8000-000000000001', 'm10e-p@example.test'),
  ('a9e00000-0000-4000-8000-000000000002', 'm10e-q@example.test'),
  ('a9e00000-0000-4000-8000-000000000003', 'm10e-s@example.test'),
  ('a9e00000-0000-4000-8000-000000000011', 'm10e-g1@example.test'),
  ('a9e00000-0000-4000-8000-000000000012', 'm10e-g2@example.test'),
  ('a9e00000-0000-4000-8000-000000000041', 'm10e-u1@example.test'),
  ('a9e00000-0000-4000-8000-000000000042', 'm10e-u2@example.test'),
  ('a9e00000-0000-4000-8000-000000000043', 'm10e-u3@example.test'),
  ('a9e00000-0000-4000-8000-000000000044', 'm10e-u4@example.test'),
  ('a9e00000-0000-4000-8000-000000000009', 'm10e-z@example.test'),
  ('a9e00000-0000-4000-8000-000000000021', 'm10e-dn@example.test'),
  ('a9e00000-0000-4000-8000-000000000022', 'm10e-ds@example.test'),
  ('a9e00000-0000-4000-8000-000000000031', 'm10e-x@example.test');
update public.profiles set status = 'active', display_name = 'Pessoa M10E'
  where id::text like 'a9e00000%' and id <> 'a9e00000-0000-4000-8000-000000000031';
update public.profiles set platform_role = 'admin' where id = 'a9e00000-0000-4000-8000-000000000009';
update public.profiles set platform_role = 'restaurant_operator'
  where id in ('a9e00000-0000-4000-8000-000000000021', 'a9e00000-0000-4000-8000-000000000022');
insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status) values
  ('a9e20000-0000-4000-8000-000000000001', 'Restaurante M10E', 'Boa Viagem', 'Rua de Teste, 10', '{nordestina}', 2, 'active'),
  ('a9e20000-0000-4000-8000-000000000002', 'Outro M10E', 'Casa Forte', 'Rua de Teste, 11', '{nordestina}', 2, 'active');
insert into public.restaurant_members (restaurant_id, user_id, role) values
  ('a9e20000-0000-4000-8000-000000000001', 'a9e00000-0000-4000-8000-000000000021', 'dono'),
  ('a9e20000-0000-4000-8000-000000000002', 'a9e00000-0000-4000-8000-000000000022', 'dono');
insert into public.matches (id, user_a, user_b) values
  ('a9e40000-0000-4000-8000-000000000001', 'a9e00000-0000-4000-8000-000000000001', 'a9e00000-0000-4000-8000-000000000002'),
  ('a9e40000-0000-4000-8000-000000000002', 'a9e00000-0000-4000-8000-000000000001', 'a9e00000-0000-4000-8000-000000000003'),
  ('a9e40000-0000-4000-8000-000000000011', 'a9e00000-0000-4000-8000-000000000011', 'a9e00000-0000-4000-8000-000000000012'),
  ('a9e40000-0000-4000-8000-000000000041', 'a9e00000-0000-4000-8000-000000000041', 'a9e00000-0000-4000-8000-000000000042'),
  ('a9e40000-0000-4000-8000-000000000043', 'a9e00000-0000-4000-8000-000000000043', 'a9e00000-0000-4000-8000-000000000044');
create temp table ref (k text primary key, id uuid);
grant select, insert on ref to authenticated;

-- ---------------------------------------------------------------- estrutura
select ok((select prosecdef and array_to_string(proconfig, ';') = 'search_path=""' from pg_proc
           where oid = 'private.on_profile_status_lock_order()'::regprocedure),
  'gatilho de ordem das travas: security definer com search_path vazio');
select ok(not has_function_privilege('authenticated', 'private.on_profile_status_lock_order()', 'execute')
  and not has_function_privilege('anon', 'private.on_profile_status_lock_order()', 'execute'),
  'gatilho de ordem das travas não é executável por anon nem authenticated');
select is((select t.tgname::text from pg_trigger t
           where t.tgrelid = 'public.profiles'::regclass and not t.tgisinternal
             and (t.tgtype & 2) = 0 and (t.tgtype & 16) <> 0 and (t.tgtype & 1) <> 0
           order by t.tgname limit 1), 'profiles_0_lock_order_on_status',
  'GK37-1: o gatilho de ordem das travas é o primeiro AFTER UPDATE em profiles');
select ok((select prosecdef and array_to_string(proconfig, ';') = 'search_path=""' from pg_proc
           where oid = 'public.accept_restaurant_invitation(uuid)'::regprocedure)
  and not has_function_privilege('anon', 'public.accept_restaurant_invitation(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.accept_restaurant_invitation(uuid)', 'execute'),
  'aceite: security definer, search_path vazio, authenticated sim e anon não');
select ok(pg_get_functiondef('public.accept_restaurant_invitation(uuid)'::regprocedure) ~ 'for no key update'
  and pg_get_functiondef('public.accept_restaurant_invitation(uuid)'::regprocedure)
      ~ 'restaurant_members rm\s+where rm.restaurant_id = v_inv.restaurant_id and rm.user_id = v_inv.invited_by for share',
  'GK32-2: o aceite trava o perfil e o vínculo de quem convidou (corrida provada em gk32_accept_inviter_race.sh)');
select ok((select prosecdef and array_to_string(proconfig, ';') = 'search_path=""' from pg_proc
           where oid = 'private.purge_expired()'::regprocedure)
  and not has_function_privilege('authenticated', 'private.purge_expired()', 'execute'),
  'purge_expired continua security definer, search_path vazio e fora do authenticated');

-- ---------------------------------------------------------------- GK32-2 / GK31-1: aceite do convite
insert into public.restaurant_invitations (id, restaurant_id, email, role, invited_by, expires_at) values
  ('a9ea0000-0000-4000-8000-000000000001', 'a9e20000-0000-4000-8000-000000000002', 'm10e-x@example.test', 'gerente',
   'a9e00000-0000-4000-8000-000000000022', now() + interval '7 days'),
  ('a9ea0000-0000-4000-8000-000000000002', 'a9e20000-0000-4000-8000-000000000001', 'm10e-x@example.test', 'funcionario',
   'a9e00000-0000-4000-8000-000000000021', now() + interval '7 days');
update public.profiles set status = 'suspended' where id = 'a9e00000-0000-4000-8000-000000000022';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a9e00000-0000-4000-8000-000000000031","role":"authenticated"}', true);
select is((select count(*)::int from public.get_my_restaurant_invitations()), 1, 'só o convite da dona ativa aparece');
select throws_ok($$ select public.accept_restaurant_invitation('a9ea0000-0000-4000-8000-000000000001') $$,
  'P0001', 'invitation_unavailable', 'GK31-1: convite de dona suspensa não é aceito (erro neutro)');
select lives_ok($$ select public.accept_restaurant_invitation('a9ea0000-0000-4000-8000-000000000002') $$,
  'convite da dona ativa é aceito com as travas novas');
reset role;
select results_eq($$ select rm.role::text, rm.created_by, p.platform_role::text, p.status::text
    from public.restaurant_members rm join public.profiles p on p.id = rm.user_id
    where rm.restaurant_id = 'a9e20000-0000-4000-8000-000000000001' and rm.user_id = 'a9e00000-0000-4000-8000-000000000031' $$,
  $$ values ('funcionario'::text, 'a9e00000-0000-4000-8000-000000000021'::uuid, 'restaurant_operator'::text, 'active'::text) $$,
  'vínculo criado com quem convidou, conta vira operador ativo');
select results_eq($$ select (select status::text from public.restaurant_invitations where id = 'a9ea0000-0000-4000-8000-000000000001'),
    (select status::text from public.restaurant_invitations where id = 'a9ea0000-0000-4000-8000-000000000002'),
    (select count(*)::int from public.audit_log where action = 'member_invitation_accepted'
       and entity_id = 'a9ea0000-0000-4000-8000-000000000002') $$,
  $$ values ('pending'::text, 'accepted'::text, 1) $$, 'convite recusado fica intacto; aceite auditado uma vez');

-- ---------------------------------------------------------------- GK41-5: revelada → ocultar → aguardando (dois lados)
-- jogo 1: quem enviou é user_a (G1); jogo 2: quem enviou é user_b (G2). Os dois revelados.
insert into public.icebreaker_games (id, match_id, question_key, sender_id, answer_a, answer_b, answered_a_at, answered_b_at,
    revealed_at, expires_at) values
  ('a9eb0000-0000-4000-8000-000000000001', 'a9e40000-0000-4000-8000-000000000011', 'pimenta', 'a9e00000-0000-4000-8000-000000000011',
   'Resposta de G1', 'Resposta de G2', now(), now(), now(), now() + interval '1 day'),
  ('a9eb0000-0000-4000-8000-000000000002', 'a9e40000-0000-4000-8000-000000000011', 'tempero', 'a9e00000-0000-4000-8000-000000000012',
   'Outra de G1', 'Outra de G2', now(), now(), now(), now() + interval '1 day');
create function pg_temp.game_view(p_user uuid, p_game uuid)
returns table (status text, my_answer text, other_answer text, revealed boolean, pending_for_me boolean, sent_by_me boolean)
language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  return query select g.status, g.my_answer, g.other_answer, g.revealed_at is not null, g.pending_for_me, g.sent_by_me
    from public.get_icebreaker_games('a9e40000-0000-4000-8000-000000000011') g where g.game_id = p_game;
end;
$$;
grant execute on function pg_temp.game_view(uuid, uuid) to authenticated;
set local role authenticated;
select results_eq($$ select * from pg_temp.game_view('a9e00000-0000-4000-8000-000000000012', 'a9eb0000-0000-4000-8000-000000000001') $$,
  $$ values ('revelada'::text, 'Resposta de G2'::text, 'Resposta de G1'::text, true, false, false) $$, 'jogo 1 revelado para G2');
select set_config('request.jwt.claims', '{"sub":"a9e00000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('jogo_resposta', 'a9eb0000-0000-4000-8000-000000000001', true, 'ofensivo',
  'a9e00000-0000-4000-8000-000000000011') $$, 'admin oculta a resposta de quem enviou (G1, user_a) no jogo 1');
select results_eq($$ select * from pg_temp.game_view('a9e00000-0000-4000-8000-000000000011', 'a9eb0000-0000-4000-8000-000000000001') $$,
  $$ values ('aguardando'::text, 'Resposta de G1'::text, null::text, false, false, true) $$,
  'autor (quem enviou): vê a própria resposta, aguardando, sem a do outro e sem aviso de moderação');
select results_eq($$ select * from pg_temp.game_view('a9e00000-0000-4000-8000-000000000012', 'a9eb0000-0000-4000-8000-000000000001') $$,
  $$ values ('aguardando'::text, 'Resposta de G2'::text, null::text, false, false, false) $$,
  'outro lado: a revelação é desfeita (aguardando, sem a resposta ocultada)');
select set_config('request.jwt.claims', '{"sub":"a9e00000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('jogo_resposta', 'a9eb0000-0000-4000-8000-000000000001', false, null,
  'a9e00000-0000-4000-8000-000000000011') $$, 'admin volta a liberar a resposta de G1');
select results_eq($$ select a.status, a.other_answer, b.status, b.other_answer
    from pg_temp.game_view('a9e00000-0000-4000-8000-000000000011', 'a9eb0000-0000-4000-8000-000000000001') a,
         pg_temp.game_view('a9e00000-0000-4000-8000-000000000012', 'a9eb0000-0000-4000-8000-000000000001') b $$,
  $$ values ('revelada'::text, 'Resposta de G2'::text, 'revelada'::text, 'Resposta de G1'::text) $$,
  'liberada dentro do prazo: revela de novo para os dois');
select set_config('request.jwt.claims', '{"sub":"a9e00000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('jogo_resposta', 'a9eb0000-0000-4000-8000-000000000002', true, 'ofensivo',
  'a9e00000-0000-4000-8000-000000000012') $$, 'admin oculta a resposta de quem enviou (G2, user_b) no jogo 2');
select results_eq($$ select * from pg_temp.game_view('a9e00000-0000-4000-8000-000000000012', 'a9eb0000-0000-4000-8000-000000000002') $$,
  $$ values ('aguardando'::text, 'Outra de G2'::text, null::text, false, false, true) $$,
  'jogo 2, autor (user_b): aguardando com a própria resposta');
select results_eq($$ select * from pg_temp.game_view('a9e00000-0000-4000-8000-000000000011', 'a9eb0000-0000-4000-8000-000000000002') $$,
  $$ values ('aguardando'::text, 'Outra de G1'::text, null::text, false, false, false) $$,
  'jogo 2, outro lado (user_a): aguardando, sem a resposta ocultada');
reset role;
select ok((select revealed_at is null from public.icebreaker_games where id = 'a9eb0000-0000-4000-8000-000000000002'),
  'jogo 2: revealed_at limpo no banco');
update public.icebreaker_games set expires_at = now() - interval '1 minute', created_at = now() - interval '2 days'
  where id = 'a9eb0000-0000-4000-8000-000000000002';
set local role authenticated;
select results_eq($$ select a.status, a.other_answer, b.status, b.other_answer
    from pg_temp.game_view('a9e00000-0000-4000-8000-000000000011', 'a9eb0000-0000-4000-8000-000000000002') a,
         pg_temp.game_view('a9e00000-0000-4000-8000-000000000012', 'a9eb0000-0000-4000-8000-000000000002') b $$,
  $$ values ('expirada'::text, null::text, 'expirada'::text, null::text) $$,
  'oculta e vencida: expira para os dois, sem revelar');
select set_config('request.jwt.claims', '{"sub":"a9e00000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('jogo_resposta', 'a9eb0000-0000-4000-8000-000000000002', false, null,
  'a9e00000-0000-4000-8000-000000000012') $$, 'admin libera depois do prazo');
select results_eq($$ select a.status, a.other_answer, b.status, b.other_answer
    from pg_temp.game_view('a9e00000-0000-4000-8000-000000000011', 'a9eb0000-0000-4000-8000-000000000002') a,
         pg_temp.game_view('a9e00000-0000-4000-8000-000000000012', 'a9eb0000-0000-4000-8000-000000000002') b $$,
  $$ values ('expirada'::text, null::text, 'expirada'::text, null::text) $$,
  'liberada depois do prazo: continua expirada para os dois (não revela)');
reset role;
select is((select count(*)::int from public.audit_log where entity = 'icebreaker_games'
    and entity_id in ('a9eb0000-0000-4000-8000-000000000001', 'a9eb0000-0000-4000-8000-000000000002')
    and action in ('content_hidden', 'content_unhidden')), 4, 'as quatro ações do admin no jogo auditadas');

-- ---------------------------------------------------------------- GK36-4: cascata do bloqueio do recurso
-- P cria s1..s5 (match P–Q); S cria s6 com P convidado (match P–S); r7 confirmada sem surpresa.
insert into public.reservation_requests (id, match_id, proposer_id, restaurant_id, starts_at, contact_first_name, status)
select ('a9e30000-0000-4000-8000-00000000000' || n)::uuid,
  case when n = '6' then 'a9e40000-0000-4000-8000-000000000002'::uuid else 'a9e40000-0000-4000-8000-000000000001'::uuid end,
  'a9e00000-0000-4000-8000-000000000001', 'a9e20000-0000-4000-8000-000000000001',
  case when n = '5' then date_trunc('hour', now()) - interval '2 days' else date_trunc('hour', now()) + interval '48 hours' + (n || ' minutes')::interval end,
  'Pessoa', 'confirmed'
from unnest(array['1', '2', '3', '4', '5', '6', '7']) n;
insert into public.surprises (id, reservation_id, restaurant_id, starts_at, creator_id, invitee_id, invitee_is_holder,
  surprise_type, status, invitee_deadline, invitee_accepted_at, sent_to_restaurant_at, decided_at, created_at)
select ('a9e70000-0000-4000-8000-00000000000' || v.n)::uuid, rr.id, rr.restaurant_id, rr.starts_at,
  case when v.n = '6' then 'a9e00000-0000-4000-8000-000000000003'::uuid else 'a9e00000-0000-4000-8000-000000000001'::uuid end,
  case when v.n = '6' then 'a9e00000-0000-4000-8000-000000000001'::uuid else 'a9e00000-0000-4000-8000-000000000002'::uuid end,
  v.n = '6', 'aniversario', v.st::public.surprise_status,
  case when v.n = '5' then rr.starts_at - interval '1 day' else now() + interval '10 hours' end,
  case when v.st = 'aguardando_convidado' then null else now() - interval '1 hour' end,
  case when v.st in ('aguardando_restaurante', 'confirmada', 'realizada') then now() - interval '1 hour' end,
  case when v.st in ('confirmada', 'realizada') then now() - interval '30 minutes' end,
  now() - interval '40 days' -- fora da janela de 30 dias do limite por pessoa
from (values ('1', 'aguardando_convidado'), ('2', 'ajuste_necessario'), ('3', 'aguardando_restaurante'), ('4', 'confirmada'),
             ('5', 'realizada'), ('6', 'aguardando_convidado')) v(n, st)
join public.reservation_requests rr on rr.id = ('a9e30000-0000-4000-8000-00000000000' || v.n)::uuid;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a9e00000-0000-4000-8000-000000000021","role":"authenticated"}', true);
select throws_ok($$ select public.admin_set_surprise_block('a9e00000-0000-4000-8000-000000000001', true, 'x') $$,
  'P0001', 'not_allowed', 'dono não bloqueia o recurso');
select set_config('request.jwt.claims', '{"sub":"a9e00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select public.admin_set_surprise_block('a9e00000-0000-4000-8000-000000000001', false) $$,
  'P0001', 'not_allowed', 'usuário não se desbloqueia');
select set_config('request.jwt.claims', '{"sub":"a9e00000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select throws_ok($$ select public.admin_set_surprise_block('a9e00000-0000-4000-8000-000000000001', null) $$,
  'P0001', 'invalid_value', 'bloqueio exige true/false');
select lives_ok($$ select public.admin_set_surprise_block('a9e00000-0000-4000-8000-000000000001', true, 'Denúncia sintética') $$,
  'admin bloqueia o recurso de P');
reset role;
select results_eq($$ select right(s.id::text, 1), s.status::text, h.actor_kind, h.reason
    from public.surprises s
    left join lateral (select actor_kind, reason from public.surprise_status_history x where x.surprise_id = s.id
      order by x.at desc, x.id desc limit 1) h on true
    where s.id::text like 'a9e70000%' order by s.id $$,
  $$ values ('1'::text, 'cancelada'::text, 'admin'::text, 'recurso_bloqueado'::text),
            ('2', 'cancelada', 'admin', 'recurso_bloqueado'),
            ('3', 'cancelada', 'admin', 'recurso_bloqueado'),
            ('4', 'cancelada', 'admin', 'recurso_bloqueado'),
            ('5', 'realizada', null, null),
            ('6', 'aguardando_convidado', null, null) $$,
  'bloqueio: todas as abertas criadas por P (4 estados) canceladas; encerrada e a que P só recebeu ficam');
select is((select count(*)::int from public.reservation_requests where id::text like 'a9e30000%' and status = 'confirmed'), 7,
  'bloqueio não mexe nas reservas');
select results_eq($$ select (metadata ->> 'cancelled')::int, metadata ->> 'note' from public.audit_log
    where action = 'surprise_feature_blocked' and entity_id = 'a9e00000-0000-4000-8000-000000000001' $$,
  $$ values (4, 'Denúncia sintética'::text) $$, 'auditoria do bloqueio com a contagem e a nota');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a9e00000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_set_surprise_block('a9e00000-0000-4000-8000-000000000001', true, 'De novo') $$,
  'bloquear de novo é idempotente');
select set_config('request.jwt.claims', '{"sub":"a9e00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select public.create_surprise('a9e30000-0000-4000-8000-000000000007', 'aniversario') $$,
  'P0001', 'surprise_blocked', 'P bloqueada não cria surpresa');
select set_config('request.jwt.claims', '{"sub":"a9e00000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_set_surprise_block('a9e00000-0000-4000-8000-000000000001', false) $$,
  'admin libera o recurso de P');
reset role;
select results_eq($$ select count(*)::int, (select count(*)::int from public.surprise_feature_blocks
    where user_id = 'a9e00000-0000-4000-8000-000000000001')
    from public.audit_log where entity_id = 'a9e00000-0000-4000-8000-000000000001'
      and action in ('surprise_feature_blocked', 'surprise_feature_unblocked') $$,
  $$ values (3, 0) $$, 'bloqueio, novo bloqueio e liberação auditados; sem bloqueio vigente');
select is((select (metadata ->> 'cancelled')::int from public.audit_log where action = 'surprise_feature_blocked'
    and entity_id = 'a9e00000-0000-4000-8000-000000000001' order by id desc limit 1), 0,
  'novo bloqueio não tem o que cancelar (contagem 0)');
select is((select count(*)::int from public.surprises where id::text like 'a9e70000%' and status = 'cancelada'), 4,
  'liberar não reabre as surpresas canceladas');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a9e00000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$ select public.create_surprise('a9e30000-0000-4000-8000-000000000007', 'aniversario') $$,
  'liberada, P volta a criar surpresa');
reset role;

-- ---------------------------------------------------------------- GK37-1: estado final da exclusão e da suspensão
insert into public.reservation_requests (id, match_id, proposer_id, restaurant_id, starts_at, contact_first_name, status) values
  ('a9e30000-0000-4000-8000-000000000041', 'a9e40000-0000-4000-8000-000000000041', 'a9e00000-0000-4000-8000-000000000041',
   'a9e20000-0000-4000-8000-000000000001', date_trunc('hour', now()) + interval '48 hours', 'Anabela', 'confirmed'),
  ('a9e30000-0000-4000-8000-000000000043', 'a9e40000-0000-4000-8000-000000000043', 'a9e00000-0000-4000-8000-000000000043',
   'a9e20000-0000-4000-8000-000000000001', date_trunc('hour', now()) + interval '48 hours', 'Bruna', 'confirmed');
insert into public.surprises (id, reservation_id, restaurant_id, starts_at, creator_id, invitee_id, invitee_is_holder,
  surprise_type, status, invitee_deadline, invitee_accepted_at, sent_to_restaurant_at, decided_at)
select ('a9e70000-0000-4000-8000-0000000000' || right(rr.id::text, 2))::uuid, rr.id, rr.restaurant_id, rr.starts_at,
  case when rr.proposer_id = 'a9e00000-0000-4000-8000-000000000041' then 'a9e00000-0000-4000-8000-000000000042'::uuid
       else 'a9e00000-0000-4000-8000-000000000043'::uuid end,
  case when rr.proposer_id = 'a9e00000-0000-4000-8000-000000000041' then 'a9e00000-0000-4000-8000-000000000041'::uuid
       else 'a9e00000-0000-4000-8000-000000000044'::uuid end,
  rr.proposer_id = 'a9e00000-0000-4000-8000-000000000041', 'aniversario', 'confirmada', now() + interval '1 hour',
  now() - interval '1 hour', now() - interval '1 hour', now()
from public.reservation_requests rr
where rr.id in ('a9e30000-0000-4000-8000-000000000041', 'a9e30000-0000-4000-8000-000000000043');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a9e00000-0000-4000-8000-000000000041","role":"authenticated"}', true);
select lives_ok($$ select public.prepare_account_deletion() $$, 'U1 (convidado da surpresa, titular do pedido) exclui a conta');
reset role;
select results_eq($$ select (select status::text from public.profiles where id = 'a9e00000-0000-4000-8000-000000000041'),
    (select contact_first_name || '/' || status from public.reservation_requests where id = 'a9e30000-0000-4000-8000-000000000041'),
    (select status::text from public.surprises where id = 'a9e70000-0000-4000-8000-000000000041'),
    (select status::text from public.matches where id = 'a9e40000-0000-4000-8000-000000000041') $$,
  $$ values ('deleted'::text, 'Cliente/cancelled'::text, 'cancelada'::text, 'unmatched'::text) $$,
  'exclusão: conta, nome do pedido, pedido, surpresa e match coerentes com as travas novas');
select is((select reason from public.surprise_status_history where surprise_id = 'a9e70000-0000-4000-8000-000000000041'
  order by id desc limit 1), 'conta_indisponivel', 'a surpresa sai pela conta indisponível (o gatilho que roda primeiro)');
update public.profiles set status = 'suspended' where id = 'a9e00000-0000-4000-8000-000000000043';
select results_eq($$ select (select status::text from public.surprises where id = 'a9e70000-0000-4000-8000-000000000043'),
    (select contact_first_name || '/' || status from public.reservation_requests where id = 'a9e30000-0000-4000-8000-000000000043'),
    (select status::text from public.matches where id = 'a9e40000-0000-4000-8000-000000000043') $$,
  $$ values ('cancelada'::text, 'Bruna/confirmed'::text, 'active'::text) $$,
  'suspensão: só a surpresa é cancelada; pedido, nome e match ficam (o gatilho só trava)');

-- ---------------------------------------------------------------- M10-01 (D-25): contador diário de curtidas
insert into public.daily_like_counters (profile_id, day, used) values
  ('a9e00000-0000-4000-8000-000000000011', private.recife_day(now()), 3),
  ('a9e00000-0000-4000-8000-000000000011', private.recife_day(now()) - 1, 25),
  ('a9e00000-0000-4000-8000-000000000012', private.recife_day(now()) - 30, 1);
select is((private.purge_expired() ->> 'daily_like_counters')::int, 2, 'limpeza apaga os dias anteriores do contador');
select results_eq($$ select profile_id, day, used from public.daily_like_counters where profile_id::text like 'a9e00000%' $$,
  $$ values ('a9e00000-0000-4000-8000-000000000011'::uuid, private.recife_day(now()), 3) $$,
  'o dia atual de Recife fica (o limite continua contando)');
select results_eq($$ select (metadata -> 'counts' ->> 'daily_like_counters')::int, metadata -> 'periods' ->> 'daily_like_counters'
    from public.audit_log where action = 'retention_purge' order by id desc limit 1 $$,
  $$ values (2, 'dia_atual'::text) $$, 'limpeza auditada com a contagem e o período do contador');
select is((private.purge_expired() ->> 'daily_like_counters')::int, 0, 'limpeza do contador é idempotente');

select * from finish();
rollback;
