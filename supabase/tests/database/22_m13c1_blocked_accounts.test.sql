-- M13-C1 (pgTAP): conta suspensa ou banida (D39-01, D40-01..03, D41-01..03).
-- (1) as 10 RPCs e as 2 políticas do QA65-1 recusam 'suspended' e 'banned' e aceitam 'active';
-- (2) consents_revoke_own: suspensa/banida revogam só genero_preferencia e restricoes_alimentares (e os dados somem);
-- (3) admin_cancel_reservation / admin_withdraw_date_proposal: só admin, auditoria, só quando quem propôs está
--     suspensa ou banida, aviso sem conteúdo à outra pessoa; (4) admin_export_user_data sem dados de terceiros.
-- Migration: 20261224000000_m13c1_blocked_accounts.sql. Dados 100% sintéticos.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(121);

create function pg_temp.login(p_uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;

-- ---------------------------------------------------------------- fixtures (como postgres)
-- A ativa (01) · S suspensa (02) · X banida (03) · O em onboarding (04); cada uma com um match com PA/PS/PX
-- (11/12/13, ativos). AD admin (21). Em cada match: proposta pendente D (de quem é A/S/X), pedido R1 (de A/S/X)
-- com surpresa SC criada por A/S/X, e pedido R2 (de A/S/X) com surpresa SR criada pelo par para A/S/X.
insert into auth.users (id, email)
select ('d1300000-0000-4000-8000-0000000000' || n)::uuid, 'm13c1-' || n || '@example.test'
from unnest(array['01', '02', '03', '04', '11', '12', '13', '21']) n;
update public.profiles set status = 'active', display_name = 'Pessoa M13' where id::text like 'd1300000%';
update public.profiles set display_name = 'Nome Do Outro' where id = 'd1300000-0000-4000-8000-000000000012';
update public.profiles set platform_role = 'admin' where id = 'd1300000-0000-4000-8000-000000000021';
update public.profiles set status = 'pending_onboarding' where id = 'd1300000-0000-4000-8000-000000000004';

insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status) values
  ('d1320000-0000-4000-8000-000000000001', 'M13 Restaurante', 'Boa Viagem', 'Rua de Teste, 13', '{nordestina}', 2, 'active');
insert into public.matches (id, user_a, user_b)
select ('d1340000-0000-4000-8000-00000000000' || n)::uuid, ('d1300000-0000-4000-8000-00000000000' || n)::uuid,
  ('d1300000-0000-4000-8000-00000000001' || n)::uuid
from unnest(array['1', '2', '3']) n;
insert into public.date_proposals (id, match_id, proposer_id, restaurant_id, starts_at)
select ('d1350000-0000-4000-8000-00000000000' || n)::uuid, ('d1340000-0000-4000-8000-00000000000' || n)::uuid,
  ('d1300000-0000-4000-8000-00000000000' || n)::uuid, 'd1320000-0000-4000-8000-000000000001', now() + interval '72 hours'
from unnest(array['1', '2', '3']) n;
insert into public.reservation_requests (id, match_id, proposer_id, restaurant_id, starts_at, contact_first_name, status)
select ('d1330000-0000-4000-8000-0000000000' || k || n)::uuid, ('d1340000-0000-4000-8000-00000000000' || n)::uuid,
  ('d1300000-0000-4000-8000-00000000000' || n)::uuid, 'd1320000-0000-4000-8000-000000000001',
  now() + interval '48 hours', 'Anabela', 'confirmed'
from unnest(array['1', '2', '3']) n, unnest(array['1', '2']) k;

-- status antes das surpresas (sair de 'active' cancela as surpresas abertas pelo gatilho de sempre)
update public.profiles set status = 'suspended' where id = 'd1300000-0000-4000-8000-000000000002';
update public.profiles set status = 'banned' where id = 'd1300000-0000-4000-8000-000000000003';

insert into public.surprises (id, reservation_id, restaurant_id, starts_at, creator_id, invitee_id, invitee_is_holder,
  surprise_type, creator_note, invitee_note, status, invitee_deadline, invitee_accepted_at, sent_to_restaurant_at)
select ('d1370000-0000-4000-8000-0000000000' || k || n)::uuid, rr.id, rr.restaurant_id, rr.starts_at,
  case k when '1' then u else p end, case k when '1' then p else u end, k = '2', 'aniversario',
  case k when '1' then 'nota minha' else 'NOTA-DO-CRIADOR' end,
  case k when '2' then 'meu limite' end,
  (case k when '1' then 'aguardando_convidado' else 'aguardando_restaurante' end)::public.surprise_status,
  now() + interval '24 hours',
  case k when '2' then now() - interval '1 hour' end, case k when '2' then now() - interval '1 hour' end
from unnest(array['1', '2', '3']) n, unnest(array['1', '2']) k,
  lateral (select ('d1300000-0000-4000-8000-00000000000' || n)::uuid u, ('d1300000-0000-4000-8000-00000000001' || n)::uuid p) x,
  public.reservation_requests rr
where rr.id = ('d1330000-0000-4000-8000-0000000000' || k || n)::uuid;

-- passe recente (undo_last_pass), aparelho (unregister_push_token), restrições, foto órfã e consentimentos
insert into public.interactions (actor_id, target_id, type)
select ('d1300000-0000-4000-8000-00000000000' || n)::uuid, 'd1300000-0000-4000-8000-000000000004', 'pass'
from unnest(array['1', '2', '3']) n;
insert into public.push_tokens (profile_id, token)
select ('d1300000-0000-4000-8000-0000000000' || n)::uuid, 'm13c1tok' || n || repeat('x', 40)
from unnest(array['01', '02', '03', '12']) n;
insert into public.consents (profile_id, type, version)
select ('d1300000-0000-4000-8000-0000000000' || n)::uuid, t::public.consent_type, 'v1'
from unnest(array['01', '02', '03', '04']) n, unnest(array['termos', 'privacidade', 'genero_preferencia', 'restricoes_alimentares']) t;
insert into public.dietary_private (profile_id, restrictions)
select ('d1300000-0000-4000-8000-00000000000' || n)::uuid, '{vegano}' from unnest(array['1', '2', '3']) n;
update public.profile_private set gender = 'mulher', seeking = '{homem}'
  where profile_id in ('d1300000-0000-4000-8000-000000000002', 'd1300000-0000-4000-8000-000000000003');
insert into storage.objects (bucket_id, name)
select 'profile-photos', 'd1300000-0000-4000-8000-00000000000' || n || '/orfa.jpg' from unnest(array['1', '2', '3']) n;
-- dados de terceiros que não podem sair no export de S
insert into public.messages (match_id, sender_id, body) values
  ('d1340000-0000-4000-8000-000000000002', 'd1300000-0000-4000-8000-000000000012', 'SEGREDO-DO-OUTRO'),
  ('d1340000-0000-4000-8000-000000000002', 'd1300000-0000-4000-8000-000000000002', 'minha mensagem');
insert into public.reports (reporter_id, reported_id, match_id, context, category, description) values
  ('d1300000-0000-4000-8000-000000000012', 'd1300000-0000-4000-8000-000000000002',
   'd1340000-0000-4000-8000-000000000002', 'chat', 'assedio', 'DENUNCIA-CONTRA');

select set_config('storage.allow_delete_query', 'true', true);

-- ---------------------------------------------------------------- estrutura
select ok((select bool_and(p.prosecdef and array_to_string(p.proconfig, ';') = 'search_path=""') from pg_proc p
           where p.oid in ('public.admin_cancel_reservation(uuid, text)'::regprocedure,
                           'public.admin_withdraw_date_proposal(uuid, text)'::regprocedure,
                           'public.admin_export_user_data(uuid, text)'::regprocedure,
                           'private.is_active_user()'::regprocedure,
                           'private.require_active_user()'::regprocedure,
                           'private.can_revoke_consent(public.consent_type)'::regprocedure,
                           'private.notify_other_without_owner(uuid, uuid, text, uuid)'::regprocedure)),
  'funções novas: security definer com search_path vazio');
select ok(not has_function_privilege('anon', 'public.admin_cancel_reservation(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.admin_withdraw_date_proposal(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.admin_export_user_data(uuid, text)', 'execute')
  and not has_function_privilege('authenticated', 'private.notify_other_without_owner(uuid, uuid, text, uuid)', 'execute'),
  'anon não executa as RPCs de admin; o aviso interno não é chamável pelo app');
select ok((select bool_and(pg_get_functiondef(p.oid) !~ '(suspended|banned)') from pg_proc p
           where p.oid in ('public.cancel_reservation(uuid)'::regprocedure, 'public.withdraw_date_proposal(uuid)'::regprocedure,
             'public.undo_last_pass()'::regprocedure, 'public.cancel_surprise(uuid)'::regprocedure,
             'public.revoke_surprise(uuid)'::regprocedure, 'public.unregister_push_token(text)'::regprocedure,
             'public.get_match_plans(uuid)'::regprocedure, 'public.get_my_surprises(uuid)'::regprocedure,
             'public.get_like_quota()'::regprocedure, 'public.get_my_profile_extras()'::regprocedure)),
  'as 10 RPCs usam lista positiva (não citam suspended nem banned)');

-- ---------------------------------------------------------------- admin: recusas antes das ações de A
set local role anon;
select throws_ok($$ select public.admin_cancel_reservation('d1330000-0000-4000-8000-000000000012', 'x') $$, '42501', null,
  'anon: admin_cancel_reservation');
reset role;
set local role authenticated;
select pg_temp.login('d1300000-0000-4000-8000-000000000001');
select throws_ok($$ select public.admin_cancel_reservation('d1330000-0000-4000-8000-000000000012', 'x') $$, 'P0001', 'not_allowed',
  'usuária comum: admin_cancel_reservation');
select throws_ok($$ select public.admin_withdraw_date_proposal('d1350000-0000-4000-8000-000000000002', 'x') $$, 'P0001', 'not_allowed',
  'usuária comum: admin_withdraw_date_proposal');
select throws_ok($$ select public.admin_export_user_data('d1300000-0000-4000-8000-000000000002', 'x') $$, 'P0001', 'not_allowed',
  'usuária comum: admin_export_user_data');
select pg_temp.login('d1300000-0000-4000-8000-000000000002');
select throws_ok($$ select public.admin_cancel_reservation('d1330000-0000-4000-8000-000000000012', 'x') $$, 'P0001', 'not_allowed',
  'a própria suspensa não usa a RPC de admin');
select pg_temp.login('d1300000-0000-4000-8000-000000000021');
select throws_ok($$ select public.admin_cancel_reservation('d1330000-0000-4000-8000-000000000021', 'pedido 1') $$, 'P0001', 'account_not_blocked',
  'admin: reserva de conta ativa não é cancelada');
select throws_ok($$ select public.admin_withdraw_date_proposal('d1350000-0000-4000-8000-000000000001', 'pedido 1') $$, 'P0001', 'account_not_blocked',
  'admin: convite de conta ativa não é retirado');
select throws_ok($$ select public.admin_export_user_data('d1300000-0000-4000-8000-000000000001', 'pedido 1') $$, 'P0001', 'account_not_blocked',
  'admin: export só de conta suspensa ou banida');
select throws_ok($$ select public.admin_cancel_reservation('d1330000-0000-4000-8000-000000000012', '  ') $$, 'P0001', 'invalid_note',
  'admin: nota obrigatória (cancelar reserva)');
select throws_ok($$ select public.admin_withdraw_date_proposal('d1350000-0000-4000-8000-000000000002', null) $$, 'P0001', 'invalid_note',
  'admin: nota obrigatória (retirar convite)');
select throws_ok($$ select public.admin_export_user_data('d1300000-0000-4000-8000-000000000002', '') $$, 'P0001', 'invalid_note',
  'admin: nota obrigatória (export)');
select throws_ok($$ select public.admin_cancel_reservation('d1330000-0000-4000-8000-0000000000ff', 'pedido 1') $$, 'P0001', 'reservation_unavailable',
  'admin: reserva inexistente');
select throws_ok($$ select public.admin_withdraw_date_proposal('d1350000-0000-4000-8000-0000000000ff', 'pedido 1') $$, 'P0001', 'proposal_unavailable',
  'admin: convite inexistente');
reset role;
select is((select status from public.reservation_requests where id = 'd1330000-0000-4000-8000-000000000021'), 'confirmed',
  'reserva da conta ativa continua como estava');
select is((select count(*)::int from public.audit_log where actor_id = 'd1300000-0000-4000-8000-000000000021'), 0,
  'recusas não geram auditoria');

-- ---------------------------------------------------------------- (1) as 10 RPCs: S e X recusadas
create function pg_temp.blocked_checks(p_n text, p_label text) returns setof text language plpgsql as $f$
declare
  u text := 'd1300000-0000-4000-8000-00000000000' || p_n;
  v bigint;
begin
  perform pg_temp.login(u);
  -- a surpresa antes da reserva: cancelar a reserva cancelaria a surpresa e mascararia a recusa
  return next throws_ok(format('select public.cancel_surprise(%L)', 'd1370000-0000-4000-8000-00000000001' || p_n),
    'P0001', 'surprise_unavailable', p_label || ': cancel_surprise recusada');
  return next throws_ok(format('select public.cancel_reservation(%L)', 'd1330000-0000-4000-8000-00000000001' || p_n),
    'P0001', 'reservation_unavailable', p_label || ': cancel_reservation recusada');
  return next throws_ok(format('select public.withdraw_date_proposal(%L)', 'd1350000-0000-4000-8000-00000000000' || p_n),
    'P0001', 'proposal_unavailable', p_label || ': withdraw_date_proposal recusada');
  return next throws_ok('select public.undo_last_pass()', '42501', 'not allowed for this account',
    p_label || ': undo_last_pass recusada');
  return next throws_ok(format('select public.revoke_surprise(%L)', 'd1370000-0000-4000-8000-00000000002' || p_n),
    'P0001', 'surprise_unavailable', p_label || ': revoke_surprise recusada');
  return next throws_ok(format('select public.unregister_push_token(%L)', 'm13c1tok0' || p_n || repeat('x', 40)),
    '42501', 'profile not allowed', p_label || ': unregister_push_token recusada');
  return next is((select count(*)::int from public.get_match_plans(('d1340000-0000-4000-8000-00000000000' || p_n)::uuid)), 0,
    p_label || ': get_match_plans vazio');
  return next is((select count(*)::int from public.get_my_surprises()), 0, p_label || ': get_my_surprises vazio');
  return next throws_ok('select public.get_like_quota()', '42501', 'profile not allowed', p_label || ': get_like_quota recusada');
  return next throws_ok('select public.get_my_profile_extras()', '42501', 'profile not allowed',
    p_label || ': get_my_profile_extras recusada');
  -- políticas: nada é apagado (RLS não erra, só não acha a linha)
  with d as (delete from public.dietary_private where profile_id = u::uuid returning 1) select count(*) into v from d;
  return next is(v, 0::bigint, p_label || ': dietary_delete_own não apaga');
  with d as (delete from storage.objects where name = u || '/orfa.jpg' returning 1) select count(*) into v from d;
  return next is(v, 0::bigint, p_label || ': foto órfã no Storage não é apagada');
end;
$f$;
grant execute on function pg_temp.blocked_checks(text, text) to authenticated;

set local role authenticated;
select pg_temp.blocked_checks('2', 'suspensa');
select pg_temp.blocked_checks('3', 'banida');
reset role;
select is((select count(*)::int from public.reservation_requests where id in
  ('d1330000-0000-4000-8000-000000000012', 'd1330000-0000-4000-8000-000000000013') and status = 'confirmed'), 2,
  'suspensa/banida: pedidos continuam confirmados');
select is((select count(*)::int from public.date_proposals where id in
  ('d1350000-0000-4000-8000-000000000002', 'd1350000-0000-4000-8000-000000000003') and status = 'pending'), 2,
  'suspensa/banida: convites continuam pendentes');
select is((select count(*)::int from public.interactions where actor_id in
  ('d1300000-0000-4000-8000-000000000002', 'd1300000-0000-4000-8000-000000000003')), 2,
  'suspensa/banida: o passe não foi desfeito');
select is((select count(*)::int from public.push_tokens where profile_id in
  ('d1300000-0000-4000-8000-000000000002', 'd1300000-0000-4000-8000-000000000003')), 2,
  'suspensa/banida: tokens continuam (o servidor já não envia push a conta não ativa)');
select is((select count(*)::int from public.surprises where id in ('d1370000-0000-4000-8000-000000000022',
  'd1370000-0000-4000-8000-000000000023') and invitee_revoked_at is null), 2,
  'suspensa/banida: surpresas não foram revogadas');
select is((select count(*)::int from storage.objects where name like 'd1300000-0000-4000-8000-00000000000_/orfa.jpg'
  and name not like 'd1300000-0000-4000-8000-000000000001/%'), 2, 'suspensa/banida: fotos órfãs continuam');
select is((select count(*)::int from public.dietary_private where profile_id in
  ('d1300000-0000-4000-8000-000000000002', 'd1300000-0000-4000-8000-000000000003')), 2,
  'suspensa/banida: restrições continuam (antes da revogação)');

-- ---------------------------------------------------------------- (1) as 10 RPCs e 2 políticas: A aceita
set local role authenticated;
select pg_temp.login('d1300000-0000-4000-8000-000000000001');
select ok((select count(*) from public.get_match_plans('d1340000-0000-4000-8000-000000000001')) >= 1,
  'ativa: get_match_plans lista o plano');
select ok((select count(*) from public.get_my_surprises()) = 2, 'ativa: get_my_surprises lista as duas surpresas');
select lives_ok($$ select public.get_like_quota() $$, 'ativa: get_like_quota');
select lives_ok($$ select public.get_my_profile_extras() $$, 'ativa: get_my_profile_extras');
select is(public.undo_last_pass(), 'd1300000-0000-4000-8000-000000000004'::uuid, 'ativa: undo_last_pass desfaz o passe');
select lives_ok($$ select public.cancel_surprise('d1370000-0000-4000-8000-000000000011') $$, 'ativa: cancel_surprise');
select lives_ok($$ select public.revoke_surprise('d1370000-0000-4000-8000-000000000021') $$, 'ativa: revoke_surprise');
select lives_ok($$ select public.cancel_reservation('d1330000-0000-4000-8000-000000000011') $$, 'ativa: cancel_reservation');
select lives_ok($$ select public.withdraw_date_proposal('d1350000-0000-4000-8000-000000000001') $$, 'ativa: withdraw_date_proposal');
select is(public.unregister_push_token('m13c1tok01' || repeat('x', 40)), true, 'ativa: unregister_push_token');
with d as (delete from public.dietary_private where profile_id = 'd1300000-0000-4000-8000-000000000001' returning 1)
select is(count(*)::int, 1, 'ativa: dietary_delete_own apaga') from d;
with d as (delete from storage.objects where name = 'd1300000-0000-4000-8000-000000000001/orfa.jpg' returning 1)
select is(count(*)::int, 1, 'ativa: apaga a própria foto órfã no Storage') from d;
-- em onboarding: leituras do onboarding (prompts/detalhes) continuam
select pg_temp.login('d1300000-0000-4000-8000-000000000004');
select lives_ok($$ select public.get_my_profile_extras() $$, 'em onboarding: get_my_profile_extras continua');
select lives_ok($$ select public.get_like_quota() $$, 'em onboarding: get_like_quota continua');
select throws_ok($$ select public.undo_last_pass() $$, '42501', 'not allowed for this account',
  'em onboarding: undo_last_pass exige conta ativa');
reset role;
select is((select status from public.reservation_requests where id = 'd1330000-0000-4000-8000-000000000011'), 'cancelled',
  'ativa: pedido cancelado');
select is((select status from public.date_proposals where id = 'd1350000-0000-4000-8000-000000000001'), 'withdrawn',
  'ativa: convite retirado');
select ok((select invitee_revoked_at is not null from public.surprises where id = 'd1370000-0000-4000-8000-000000000021'),
  'ativa: surpresa revogada');

-- ---------------------------------------------------------------- (2) consents_revoke_own: exceção por tipo
create function pg_temp.revoke_count(p_uid text, p_type text) returns int language sql as $$
  with u as (update public.consents set revoked_at = now()
             where profile_id = p_uid::uuid and type = p_type::public.consent_type and revoked_at is null returning 1)
  select count(*)::int from u;
$$;
grant execute on function pg_temp.revoke_count(text, text) to authenticated;
set local role authenticated;
select pg_temp.login('d1300000-0000-4000-8000-000000000002');
select is(pg_temp.revoke_count('d1300000-0000-4000-8000-000000000002', 'termos'), 0, 'suspensa: não revoga termos');
select is(pg_temp.revoke_count('d1300000-0000-4000-8000-000000000002', 'privacidade'), 0, 'suspensa: não revoga privacidade');
select is(pg_temp.revoke_count('d1300000-0000-4000-8000-000000000002', 'genero_preferencia'), 1, 'suspensa: revoga genero_preferencia');
select is(pg_temp.revoke_count('d1300000-0000-4000-8000-000000000002', 'restricoes_alimentares'), 1, 'suspensa: revoga restricoes_alimentares');
select pg_temp.login('d1300000-0000-4000-8000-000000000003');
select is(pg_temp.revoke_count('d1300000-0000-4000-8000-000000000003', 'termos'), 0, 'banida: não revoga termos');
select is(pg_temp.revoke_count('d1300000-0000-4000-8000-000000000003', 'privacidade'), 0, 'banida: não revoga privacidade');
select is(pg_temp.revoke_count('d1300000-0000-4000-8000-000000000003', 'genero_preferencia'), 1, 'banida: revoga genero_preferencia');
select is(pg_temp.revoke_count('d1300000-0000-4000-8000-000000000003', 'restricoes_alimentares'), 1, 'banida: revoga restricoes_alimentares');
select is(pg_temp.revoke_count('d1300000-0000-4000-8000-000000000002', 'termos'), 0,
  'banida: não revoga consentimento de outra pessoa');
select pg_temp.login('d1300000-0000-4000-8000-000000000001');
select is(pg_temp.revoke_count('d1300000-0000-4000-8000-000000000001', 'termos'), 1, 'ativa: continua revogando termos');
select is(pg_temp.revoke_count('d1300000-0000-4000-8000-000000000001', 'privacidade'), 1, 'ativa: continua revogando privacidade');
select pg_temp.login('d1300000-0000-4000-8000-000000000004');
select is(pg_temp.revoke_count('d1300000-0000-4000-8000-000000000004', 'termos'), 1, 'em onboarding: continua revogando termos (como antes)');
select throws_ok($$ update public.consents set type = 'termos' where profile_id = 'd1300000-0000-4000-8000-000000000004'
                    and type = 'genero_preferencia' $$, '42501', null, 'o tipo do consentimento não é alterável');
reset role;
select is((select count(*)::int from public.consents where profile_id in ('d1300000-0000-4000-8000-000000000002',
  'd1300000-0000-4000-8000-000000000003') and type in ('termos', 'privacidade') and revoked_at is null), 4,
  'suspensa/banida: termos e privacidade seguem ativos');
select is((select count(*)::int from public.profile_private where profile_id in ('d1300000-0000-4000-8000-000000000002',
  'd1300000-0000-4000-8000-000000000003') and gender is null and seeking = '{}'), 2,
  'revogar genero_preferencia apaga gênero e "quero conhecer" da suspensa e da banida');
select is((select count(*)::int from public.dietary_private where profile_id in ('d1300000-0000-4000-8000-000000000002',
  'd1300000-0000-4000-8000-000000000003')), 0, 'revogar restricoes_alimentares apaga as restrições da suspensa e da banida');

-- ---------------------------------------------------------------- (3) admin: cancelar reserva e retirar convite
set local role authenticated;
select pg_temp.login('d1300000-0000-4000-8000-000000000021');
select lives_ok($$ select public.admin_cancel_reservation('d1330000-0000-4000-8000-000000000012', 'pedido 77') $$,
  'admin cancela a reserva da suspensa');
select lives_ok($$ select public.admin_cancel_reservation('d1330000-0000-4000-8000-000000000013', 'pedido 78') $$,
  'admin cancela a reserva da banida');
select throws_ok($$ select public.admin_cancel_reservation('d1330000-0000-4000-8000-000000000012', 'pedido 77') $$, 'P0001',
  'reservation_unavailable', 'admin: reserva já cancelada não é cancelada de novo');
select lives_ok($$ select public.admin_withdraw_date_proposal('d1350000-0000-4000-8000-000000000002', 'pedido 77') $$,
  'admin retira o convite da suspensa');
select lives_ok($$ select public.admin_withdraw_date_proposal('d1350000-0000-4000-8000-000000000003', 'pedido 78') $$,
  'admin retira o convite da banida');
select throws_ok($$ select public.admin_withdraw_date_proposal('d1350000-0000-4000-8000-000000000002', 'pedido 77') $$, 'P0001',
  'proposal_unavailable', 'admin: convite já retirado');
reset role;
select is((select count(*)::int from public.reservation_requests where id in ('d1330000-0000-4000-8000-000000000012',
  'd1330000-0000-4000-8000-000000000013') and status = 'cancelled'), 2, 'pedidos da suspensa e da banida cancelados');
select is((select count(*)::int from public.reservation_requests where id in ('d1330000-0000-4000-8000-000000000022',
  'd1330000-0000-4000-8000-000000000023') and status = 'confirmed'), 2, 'só o pedido indicado é cancelado');
select ok((select h.actor_kind = 'sistema' and h.actor_id is null from public.reservation_status_history h
           where h.request_id = 'd1330000-0000-4000-8000-000000000012' order by h.at desc, h.id desc limit 1),
  'restaurante vê cancelamento pelo sistema, sem o admin');
select is((select status::text from public.surprises where id = 'd1370000-0000-4000-8000-000000000012'), 'cancelada',
  'a surpresa da reserva cancelada pelo admin é cancelada (gatilho de sempre)');
select is((select count(*)::int from public.date_proposals where id in ('d1350000-0000-4000-8000-000000000002',
  'd1350000-0000-4000-8000-000000000003') and status = 'cancelled'), 2, 'convites da suspensa e da banida cancelados');
select is((select count(*)::int from public.audit_log where actor_id = 'd1300000-0000-4000-8000-000000000021'
  and action = 'reservation_cancelled_by_admin' and entity = 'reservation_requests'
  and entity_id in ('d1330000-0000-4000-8000-000000000012', 'd1330000-0000-4000-8000-000000000013')), 2,
  'auditoria: reservation_cancelled_by_admin com o admin e o pedido');
select is((select metadata ->> 'note' from public.audit_log where action = 'reservation_cancelled_by_admin'
  and entity_id = 'd1330000-0000-4000-8000-000000000013'), 'pedido 78', 'auditoria guarda a nota');
select is((select metadata ->> 'owner_status' from public.audit_log where action = 'reservation_cancelled_by_admin'
  and entity_id = 'd1330000-0000-4000-8000-000000000013'), 'banned', 'auditoria guarda o status da conta dona');
select is((select count(*)::int from public.audit_log where actor_id = 'd1300000-0000-4000-8000-000000000021'
  and action = 'date_proposal_withdrawn_by_admin' and entity = 'date_proposals'), 2,
  'auditoria: date_proposal_withdrawn_by_admin');
select ok(exists (select 1 from private.push_outbox o where o.recipient = 'd1300000-0000-4000-8000-000000000012'
  and o.category = 'reserva' and o.counterpart is null and o.match_id = 'd1340000-0000-4000-8000-000000000002'),
  'a outra pessoa recebe o aviso genérico de reserva, sem contraparte');
select is((select count(*)::int from private.push_outbox o where o.recipient in ('d1300000-0000-4000-8000-000000000002',
  'd1300000-0000-4000-8000-000000000003')), 0, 'a conta suspensa/banida não recebe aviso');
select is((select count(*)::int from private.push_outbox o where o.recipient = 'd1300000-0000-4000-8000-000000000013'), 0,
  'sem aparelho registrado, nada é enfileirado (push_ineligible continua valendo)');
-- bloqueio entre os dois: sem aviso
insert into public.reservation_requests (id, match_id, proposer_id, restaurant_id, starts_at, contact_first_name, status)
values ('d1330000-0000-4000-8000-000000000032', 'd1340000-0000-4000-8000-000000000002', 'd1300000-0000-4000-8000-000000000002',
  'd1320000-0000-4000-8000-000000000001', now() + interval '30 hours', 'Anabela', 'pending');
insert into public.blocks (blocker_id, blocked_id) values ('d1300000-0000-4000-8000-000000000012', 'd1300000-0000-4000-8000-000000000002');
delete from private.push_outbox where recipient = 'd1300000-0000-4000-8000-000000000012';
set local role authenticated;
select pg_temp.login('d1300000-0000-4000-8000-000000000021');
select lives_ok($$ select public.admin_cancel_reservation('d1330000-0000-4000-8000-000000000032', 'pedido 79') $$,
  'admin cancela reserva mesmo com bloqueio entre os dois');
reset role;
select is((select count(*)::int from private.push_outbox where recipient = 'd1300000-0000-4000-8000-000000000012'), 0,
  'com bloqueio entre os dois, nenhum aviso');

-- ---------------------------------------------------------------- (4) admin_export_user_data
create temp table exp (k text primary key, v jsonb);
grant select, insert on exp to authenticated;
set local role authenticated;
select pg_temp.login('d1300000-0000-4000-8000-000000000021');
insert into exp select 'S', public.admin_export_user_data('d1300000-0000-4000-8000-000000000002', 'pedido 80');
select throws_ok($$ select public.admin_export_user_data('d1300000-0000-4000-8000-000000000021', 'pedido 80') $$, 'P0001',
  'profile_unavailable', 'export: conta de admin não é exportada por esta RPC');
reset role;
select is((select v -> 'conta' ->> 'email' from exp where k = 'S'), 'm13c1-02@example.test', 'export: e-mail da própria pessoa');
select is((select v -> 'conta' ->> 'status' from exp where k = 'S'), 'suspended', 'export: status da conta');
select is((select jsonb_array_length(v -> 'mensagens_enviadas') from exp where k = 'S'), 1, 'export: só as mensagens enviadas por ela');
select is((select v -> 'mensagens_enviadas' -> 0 ->> 'texto' from exp where k = 'S'), 'minha mensagem', 'export: o texto da mensagem dela');
select is((select jsonb_array_length(v -> 'consentimentos') from exp where k = 'S'), 4, 'export: consentimentos (com revogação)');
select ok((select v -> 'surpresas_criadas' -> 0 ->> 'observacao' = 'nota minha' from exp where k = 'S'),
  'export: a observação da surpresa que ela criou');
select ok((select v -> 'surpresas_como_convidada' -> 0 ->> 'observacao' = 'meu limite'
             and not (v -> 'surpresas_como_convidada' -> 0 ? 'tipo') from exp where k = 'S'),
  'export: como convidada, só o que ela informou (D-20)');
select ok((select v::text not like '%SEGREDO-DO-OUTRO%' from exp where k = 'S'), 'export: sem mensagem recebida');
select ok((select v::text not like '%NOTA-DO-CRIADOR%' from exp where k = 'S'), 'export: sem a nota de quem criou a surpresa para ela');
select ok((select v::text not like '%DENUNCIA-CONTRA%' from exp where k = 'S'), 'export: sem denúncia feita contra ela');
select ok((select v::text not like '%Nome Do Outro%' and v::text not like '%m13c1-12@%'
             and v::text not like '%d1300000-0000-4000-8000-000000000012%' from exp where k = 'S'),
  'export: sem nome, e-mail ou id da outra pessoa');
select ok((select v::text not like '%d1300000-0000-4000-8000-000000000004%' from exp where k = 'S'),
  'export: sem o alvo do passe (só contagens)');
select ok((select v::text not like '%m13c1tok%' from exp where k = 'S'), 'export: sem token de aparelho');
select ok((select v::text not like '%d1300000-0000-4000-8000-000000000021%' from exp where k = 'S'), 'export: sem id de admin');
select is((select (v -> 'descobrir' ->> 'passes')::int from exp where k = 'S'), 1, 'export: contagem de passes');
select is((select count(*)::int from public.audit_log where actor_id = 'd1300000-0000-4000-8000-000000000021'
  and action = 'user_data_exported' and entity_id = 'd1300000-0000-4000-8000-000000000002'), 1, 'auditoria: user_data_exported');
select ok((select (metadata - 'note' - 'status') = '{}'::jsonb from public.audit_log where action = 'user_data_exported'
  and entity_id = 'd1300000-0000-4000-8000-000000000002'), 'auditoria do export sem conteúdo (só nota e status)');

select * from finish();
rollback;
