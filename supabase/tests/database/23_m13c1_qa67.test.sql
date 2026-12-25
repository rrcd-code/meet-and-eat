-- M13-C1, QA do PR #67 (pgTAP): QA67-1 unmatch; QA67-2 matches, card e foto de outra pessoa; QA67-3 leituras
-- diretas do próprio dado e get_profile_card(self); QA67-4 export com a D-20 (d). D39-02 continua: a suspensa
-- denuncia e bloqueia, a banida não. Migration: 20261224000000_m13c1_blocked_accounts.sql (seção 6).
-- Dados 100% sintéticos.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(59);

create function pg_temp.login(p_uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;

-- ---------------------------------------------------------------- fixtures (como postgres)
-- A ativa (01) · S suspensa (02) · X banida (03) · O em onboarding (04); par PA/PS/PX (11/12/13), match com cada
-- uma; AD admin (21). Cada uma com perfil gastronômico, detalhes, prompt, filtro, contador e um passe.
insert into auth.users (id, email)
select ('d2300000-0000-4000-8000-0000000000' || n)::uuid, 'm13qa-' || n || '@example.test'
from unnest(array['01', '02', '03', '04', '11', '12', '13', '14', '21']) n;
update public.profiles set status = 'active', display_name = 'Pessoa QA67', bio = 'BIO-DO-OUTRO'
  where id::text like 'd2300000%';
update public.profiles set bio_hidden_at = null where id::text like 'd2300000%';
update public.profiles set platform_role = 'admin' where id = 'd2300000-0000-4000-8000-000000000021';
insert into public.food_profiles (profile_id, cuisines, outing_styles, price_ranges, relationship_intent)
select id, '{japonesa}', '{boteco}', '{2}', 'namoro_serio' from public.profiles where id::text like 'd2300000%';
insert into public.profile_details (profile_id, profession)
select ('d2300000-0000-4000-8000-0000000000' || n)::uuid, 'PROFISSAO-' || n from unnest(array['01', '02', '03', '04']) n;
insert into public.profile_prompt_answers (profile_id, prompt_key, position, kind, answer_text)
select ('d2300000-0000-4000-8000-0000000000' || n)::uuid, (select key from public.catalog_profile_prompts order by position limit 1),
  1, 'texto', 'Resposta sintética' from unnest(array['01', '02', '03', '04']) n;
insert into public.discovery_filters (profile_id, intents)
select ('d2300000-0000-4000-8000-0000000000' || n)::uuid, '{namoro_serio}' from unnest(array['01', '02', '03', '04']) n;
insert into public.daily_like_counters (profile_id, day, used)
select ('d2300000-0000-4000-8000-0000000000' || n)::uuid, private.recife_day(now()), 7 from unnest(array['01', '02', '03', '04']) n;
insert into public.interactions (actor_id, target_id, type)
select ('d2300000-0000-4000-8000-0000000000' || n)::uuid, 'd2300000-0000-4000-8000-000000000021', 'pass'
from unnest(array['01', '02', '03', '04']) n;
insert into public.matches (id, user_a, user_b)
select ('d2340000-0000-4000-8000-00000000000' || n)::uuid, ('d2300000-0000-4000-8000-00000000000' || n)::uuid,
  ('d2300000-0000-4000-8000-00000000001' || n)::uuid
from unnest(array['1', '2', '3']) n;
insert into public.messages (match_id, sender_id, body)
select ('d2340000-0000-4000-8000-00000000000' || n)::uuid, ('d2300000-0000-4000-8000-00000000001' || n)::uuid, 'ULTIMA-DO-OUTRO'
from unnest(array['1', '2', '3']) n;
insert into storage.objects (bucket_id, name)
select 'profile-photos', 'd2300000-0000-4000-8000-00000000001' || n || '/a.jpg' from unnest(array['1', '2', '3']) n;
insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status) values
  ('d2320000-0000-4000-8000-000000000001', 'QA67 Restaurante', 'Boa Viagem', 'Rua de Teste, 67', '{nordestina}', 2, 'active');
-- reserva de cada uma (unmatch cancelaria) e reserva de PS com S convidada da surpresa (D-20 d)
insert into public.reservation_requests (id, match_id, proposer_id, restaurant_id, starts_at, contact_first_name, status)
select ('d2330000-0000-4000-8000-00000000000' || n)::uuid, ('d2340000-0000-4000-8000-00000000000' || n)::uuid,
  ('d2300000-0000-4000-8000-00000000000' || n)::uuid, 'd2320000-0000-4000-8000-000000000001',
  now() + interval '48 hours', 'Anabela', 'confirmed'
from unnest(array['1', '2', '3']) n;
insert into public.reservation_requests (id, match_id, proposer_id, restaurant_id, starts_at, contact_first_name, status) values
  ('d2330000-0000-4000-8000-000000000022', 'd2340000-0000-4000-8000-000000000002', 'd2300000-0000-4000-8000-000000000012',
   'd2320000-0000-4000-8000-000000000001', now() + interval '96 hours', 'Bento', 'confirmed');

update public.profiles set status = 'suspended' where id = 'd2300000-0000-4000-8000-000000000002';
update public.profiles set status = 'banned' where id = 'd2300000-0000-4000-8000-000000000003';
update public.profiles set status = 'pending_onboarding' where id = 'd2300000-0000-4000-8000-000000000004';

-- tentativa 1 recusada pelo restaurante e tentativa 2 (a convidada S só conhece a mais nova)
insert into public.surprises (id, reservation_id, restaurant_id, starts_at, creator_id, invitee_id, invitee_is_holder,
  surprise_type, invitee_note, status, invitee_deadline, invitee_accepted_at, sent_to_restaurant_at, decided_at,
  decline_reason, attempt)
select ('d2370000-0000-4000-8000-00000000000' || v.a)::uuid, rr.id, rr.restaurant_id, rr.starts_at,
  'd2300000-0000-4000-8000-000000000012', 'd2300000-0000-4000-8000-000000000002', false, 'aniversario', 'meu limite',
  v.st::public.surprise_status, now() - interval '1 day', now() - interval '3 hours', now() - interval '3 hours',
  case when v.a = 1 then now() - interval '2 hours' end,
  case when v.a = 1 then 'nao_oferecemos'::public.surprise_decline_reason end, v.a
from (values (1, 'recusada_restaurante'), (2, 'aguardando_restaurante')) v(a, st), public.reservation_requests rr
where rr.id = 'd2330000-0000-4000-8000-000000000022';

create temp table exp (k text primary key, v jsonb);
grant select, insert on exp to authenticated;

-- ---------------------------------------------------------------- QA67-1, QA67-2, QA67-3: S e X recusadas
create function pg_temp.blocked_checks(p_n text, p_label text) returns setof text language plpgsql as $f$
declare
  u text := 'd2300000-0000-4000-8000-00000000000' || p_n;
  partner text := 'd2300000-0000-4000-8000-00000000001' || p_n;
  v bigint;
begin
  perform pg_temp.login(u);
  return next is((select count(*) from public.get_my_matches()), 0::bigint, p_label || ': get_my_matches vazio');
  return next throws_ok(format('select public.get_profile_card(%L)', partner), 'P0001', 'profile_unavailable',
    p_label || ': card de outra pessoa recusado');
  return next throws_ok(format('select public.get_profile_card(%L)', u), 'P0001', 'profile_unavailable',
    p_label || ': o próprio card recusado (QA67-3)');
  return next is((select count(*) from storage.objects where name = partner || '/a.jpg'), 0::bigint,
    p_label || ': não lê a foto de outra pessoa no Storage');
  return next is((select count(*) from public.food_profiles where profile_id = u::uuid), 0::bigint,
    p_label || ': food_profiles não lido direto');
  return next is((select count(*) from public.profile_details where profile_id = u::uuid), 0::bigint,
    p_label || ': profile_details não lido direto');
  return next is((select count(*) from public.profile_prompt_answers where profile_id = u::uuid), 0::bigint,
    p_label || ': profile_prompt_answers não lido direto');
  return next is((select count(*) from public.discovery_filters where profile_id = u::uuid), 0::bigint,
    p_label || ': discovery_filters não lido direto');
  return next is((select count(*) from public.daily_like_counters where profile_id = u::uuid), 0::bigint,
    p_label || ': daily_like_counters não lido direto');
  return next is((select count(*) from public.interactions where actor_id = u::uuid), 0::bigint,
    p_label || ': interactions não lido direto');
  -- por último: encerrar o match esconderia as leituras acima e mascararia a recusa
  return next throws_ok(format('select public.unmatch(%L)', 'd2340000-0000-4000-8000-00000000000' || p_n),
    '42501', 'not allowed for this account', p_label || ': unmatch recusado (QA67-1)');
end;
$f$;

set local role authenticated;
select pg_temp.blocked_checks('2', 'suspensa');
select pg_temp.blocked_checks('3', 'banida');
reset role;
select is((select count(*)::int from public.matches where id in ('d2340000-0000-4000-8000-000000000002',
  'd2340000-0000-4000-8000-000000000003') and status = 'active'), 2, 'suspensa/banida: os matches continuam ativos');
select is((select count(*)::int from public.reservation_requests where id in ('d2330000-0000-4000-8000-000000000002',
  'd2330000-0000-4000-8000-000000000003') and status = 'confirmed'), 2, 'suspensa/banida: as reservas não foram canceladas');

-- ---------------------------------------------------------------- A ativa e O em onboarding aceitas
set local role authenticated;
select pg_temp.login('d2300000-0000-4000-8000-000000000001');
select is((select count(*)::int from public.get_my_matches()), 1, 'ativa: get_my_matches lista o match');
select is((select last_message_body from public.get_my_matches()), 'ULTIMA-DO-OUTRO', 'ativa: vê a última mensagem');
select is(public.get_profile_card('d2300000-0000-4000-8000-000000000011') ->> 'bio', 'BIO-DO-OUTRO', 'ativa: card de outra pessoa');
select lives_ok($$ select public.get_profile_card('d2300000-0000-4000-8000-000000000001') $$, 'ativa: o próprio card');
select is((select count(*)::int from storage.objects where name = 'd2300000-0000-4000-8000-000000000011/a.jpg'), 1,
  'ativa: lê a foto do match no Storage');
select is((select count(*)::int from public.food_profiles where profile_id = 'd2300000-0000-4000-8000-000000000001'), 1, 'ativa: food_profiles');
select is((select count(*)::int from public.profile_details where profile_id = 'd2300000-0000-4000-8000-000000000001'), 1, 'ativa: profile_details');
select is((select count(*)::int from public.profile_prompt_answers where profile_id = 'd2300000-0000-4000-8000-000000000001'), 1, 'ativa: profile_prompt_answers');
select is((select count(*)::int from public.discovery_filters where profile_id = 'd2300000-0000-4000-8000-000000000001'), 1, 'ativa: discovery_filters');
select is((select count(*)::int from public.daily_like_counters where profile_id = 'd2300000-0000-4000-8000-000000000001'), 1, 'ativa: daily_like_counters');
select is((select count(*)::int from public.interactions where actor_id = 'd2300000-0000-4000-8000-000000000001'), 1, 'ativa: interactions');
select pg_temp.login('d2300000-0000-4000-8000-000000000004');
select lives_ok($$ select public.get_profile_card('d2300000-0000-4000-8000-000000000004') $$, 'em onboarding: o próprio card (pré-visualização)');
select is((select count(*)::int from public.food_profiles where profile_id = 'd2300000-0000-4000-8000-000000000004'), 1, 'em onboarding: food_profiles (onboarding.ts)');
select is((select count(*)::int from public.profile_details where profile_id = 'd2300000-0000-4000-8000-000000000004'), 1, 'em onboarding: profile_details');
select is((select count(*)::int from public.profile_prompt_answers where profile_id = 'd2300000-0000-4000-8000-000000000004'), 1, 'em onboarding: profile_prompt_answers');
select is((select count(*)::int from public.discovery_filters where profile_id = 'd2300000-0000-4000-8000-000000000004'), 1, 'em onboarding: discovery_filters');
select is((select count(*)::int from public.daily_like_counters where profile_id = 'd2300000-0000-4000-8000-000000000004'), 1, 'em onboarding: daily_like_counters');
select is((select count(*)::int from public.interactions where actor_id = 'd2300000-0000-4000-8000-000000000004'), 1, 'em onboarding: interactions');
select throws_ok($$ select public.get_profile_card('d2300000-0000-4000-8000-000000000011') $$, 'P0001', 'profile_unavailable',
  'em onboarding: card de outra pessoa continua recusado');
select pg_temp.login('d2300000-0000-4000-8000-000000000001');
select lives_ok($$ select public.unmatch('d2340000-0000-4000-8000-000000000001') $$, 'ativa: unmatch');
reset role;
select is((select status::text from public.matches where id = 'd2340000-0000-4000-8000-000000000001'), 'unmatched', 'ativa: match encerrado');

-- ---------------------------------------------------------------- D39-02: denúncia e bloqueio continuam
set local role authenticated;
select pg_temp.login('d2300000-0000-4000-8000-000000000002');
select lives_ok($$ select public.report_user('d2300000-0000-4000-8000-000000000012', 'chat', 'assedio', null) $$,
  'suspensa: continua denunciando (D39-02)');
select lives_ok($$ select public.block_user('d2300000-0000-4000-8000-000000000012') $$, 'suspensa: continua bloqueando (D39-02)');
select pg_temp.login('d2300000-0000-4000-8000-000000000003');
select throws_ok($$ select public.report_user('d2300000-0000-4000-8000-000000000013', 'chat', 'assedio', null) $$, '42501',
  'profile not allowed', 'banida: continua sem denunciar (D39-02)');
select throws_ok($$ select public.block_user('d2300000-0000-4000-8000-000000000013') $$, '42501', 'profile not allowed',
  'banida: continua sem bloquear (D39-02)');

-- ---------------------------------------------------------------- QA67-4 e GK67-1: export
-- GK67-1: P2 (14) bloqueia S num segundo match; o export não pode revelar o bloqueio nem quem encerrou
reset role;
insert into public.matches (id, user_a, user_b) values
  ('d2340000-0000-4000-8000-000000000004', 'd2300000-0000-4000-8000-000000000002', 'd2300000-0000-4000-8000-000000000014');
insert into public.messages (match_id, sender_id, body) values
  ('d2340000-0000-4000-8000-000000000004', 'd2300000-0000-4000-8000-000000000002', 'mensagem de S para P2');
insert into public.blocks (blocker_id, blocked_id) values ('d2300000-0000-4000-8000-000000000014', 'd2300000-0000-4000-8000-000000000002');
update public.matches set status = 'blocked', ended_at = now() where id = 'd2340000-0000-4000-8000-000000000004';
update public.matches set status = 'unmatched', ended_at = now() where id = 'd2340000-0000-4000-8000-000000000002';
set local role authenticated;
select pg_temp.login('d2300000-0000-4000-8000-000000000021');
insert into exp select 'S', public.admin_export_user_data('d2300000-0000-4000-8000-000000000002', 'pedido 67');
reset role;
select is((select jsonb_array_length(v -> 'surpresas_como_convidada') from exp where k = 'S'), 1,
  'export: a convidada vê só a tentativa mais nova (D-20 d)');
select is((select v -> 'surpresas_como_convidada' -> 0 ->> 'observacao' from exp where k = 'S'), 'meu limite',
  'export: com o que ela informou');
select ok((select v::text not like '%nao_oferecemos%' and v::text not like '%recusada%' from exp where k = 'S'),
  'export: sem sinal da recusa do restaurante');
select ok((select v::text not like '%blocked%' and v::text not like '%unmatched%' from exp where k = 'S'),
  'export: o match não revela bloqueio nem desfazer match (GK67-1)');
select is((select string_agg(e ->> 'status', ',' order by e ->> 'status') from exp, jsonb_array_elements(v -> 'matches') e
           where k = 'S'), 'encerrado,encerrado', 'export: matches encerrados aparecem só como "encerrado"');

-- ---------------------------------------------------------------- GK67-4 (QA67-5): set_birth_date
set local role authenticated;
select pg_temp.login('d2300000-0000-4000-8000-000000000002');
select throws_ok($$ select public.set_birth_date((current_date - interval '15 years')::date) $$, '42501', 'profile not allowed',
  'suspensa: set_birth_date recusada');
select pg_temp.login('d2300000-0000-4000-8000-000000000003');
select throws_ok($$ select public.set_birth_date((current_date - interval '15 years')::date) $$, '42501', 'profile not allowed',
  'banida: set_birth_date recusada');
select pg_temp.login('d2300000-0000-4000-8000-000000000004');
select is(public.set_birth_date('1995-05-01')::text, 'pending_onboarding', 'em onboarding: set_birth_date continua');
reset role;
select is((select string_agg(status::text, ',' order by id) from public.profiles where id in
  ('d2300000-0000-4000-8000-000000000002', 'd2300000-0000-4000-8000-000000000003')), 'suspended,banned',
  'suspensa e banida não viram underage');
select is((select count(*)::int from public.profile_private where profile_id in
  ('d2300000-0000-4000-8000-000000000002', 'd2300000-0000-4000-8000-000000000003') and birth_date is not null), 0,
  'a data não é gravada para suspensa/banida');

select * from finish();
rollback;
