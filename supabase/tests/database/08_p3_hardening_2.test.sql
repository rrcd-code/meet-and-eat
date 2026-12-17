-- Testes do endurecimento P3, parte 2 (pgTAP). Migration: 20261217000000_p3_hardening_2.sql. Dados 100% sintéticos.
-- D-15 / QA20-3 (último admin não se autoexclui), QA20-2 (códigos distintos de recusa), PR #16 P3
-- (dietary_private exige consentimento ativo) e PR #15 P3 (send_message: bordas invisíveis e marca solta).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(40);

-- ---------------------------------------------------------------- fixtures
-- A–B match ativo; C usuário comum (exclui a conta); U menor; S suspensa; N banida;
-- Y e W admins ativos; K admin suspenso (não conta como admin ativo).
insert into auth.users (id, email) values
  ('a8000000-0000-4000-8000-00000000000a', 'a@example.test'),
  ('a8000000-0000-4000-8000-00000000000b', 'b@example.test'),
  ('a8000000-0000-4000-8000-00000000000c', 'c@example.test'),
  ('a8000000-0000-4000-8000-000000000011', 'u@example.test'),
  ('a8000000-0000-4000-8000-000000000012', 's@example.test'),
  ('a8000000-0000-4000-8000-000000000013', 'n@example.test'),
  ('a8000000-0000-4000-8000-000000000021', 'y@example.test'),
  ('a8000000-0000-4000-8000-000000000022', 'w@example.test'),
  ('a8000000-0000-4000-8000-000000000023', 'k@example.test');
update public.profiles set status = 'active', display_name = 'Pessoa Teste' where id::text like 'a8000000%';
update public.profiles set status = 'underage' where id = 'a8000000-0000-4000-8000-000000000011';
update public.profiles set status = 'suspended' where id = 'a8000000-0000-4000-8000-000000000012';
update public.profiles set status = 'banned' where id = 'a8000000-0000-4000-8000-000000000013';
update public.profiles set platform_role = 'admin'
  where id in ('a8000000-0000-4000-8000-000000000021', 'a8000000-0000-4000-8000-000000000022',
               'a8000000-0000-4000-8000-000000000023');
update public.profiles set status = 'suspended' where id = 'a8000000-0000-4000-8000-000000000023';

-- Nenhum outro admin ativo no banco de teste (o seed/outras suítes não contam para o "último admin")
update public.profiles set status = 'suspended'
  where platform_role = 'admin' and status = 'active' and id::text not like 'a8000000%';

insert into public.matches (id, user_a, user_b) values
  ('a8100000-0000-4000-8000-000000000001', 'a8000000-0000-4000-8000-00000000000a', 'a8000000-0000-4000-8000-00000000000b');

insert into public.reports (id, reporter_id, reported_id, context, category) values
  ('a8200000-0000-4000-8000-000000000001', 'a8000000-0000-4000-8000-00000000000a',
   'a8000000-0000-4000-8000-000000000022', 'card', 'assedio');

-- ---------------------------------------------------------------- atributos de segurança
select ok((select prosecdef from pg_proc where oid = 'public.prepare_account_deletion()'::regprocedure),
  'prepare_account_deletion continua security definer');
select ok((select proconfig @> array['search_path=""'] from pg_proc where oid = 'public.prepare_account_deletion()'::regprocedure),
  'prepare_account_deletion continua com search_path vazio');
select ok((select prosecdef from pg_proc where oid = 'public.send_message(uuid, text)'::regprocedure),
  'send_message continua security definer');
select ok((select proconfig @> array['search_path=""'] from pg_proc where oid = 'public.send_message(uuid, text)'::regprocedure),
  'send_message continua com search_path vazio');
select ok(not has_function_privilege('anon', 'public.prepare_account_deletion()', 'execute'),
  'anon não executa prepare_account_deletion');
select ok(not has_function_privilege('anon', 'public.send_message(uuid, text)', 'execute'),
  'anon não executa send_message');
select ok(has_function_privilege('authenticated', 'public.prepare_account_deletion()', 'execute'),
  'authenticated executa prepare_account_deletion');
select ok(has_function_privilege('authenticated', 'public.send_message(uuid, text)', 'execute'),
  'authenticated executa send_message');
select ok(not exists (
    select 1 from pg_proc p, aclexplode(p.proacl) a
    where p.oid in ('public.prepare_account_deletion()'::regprocedure, 'public.send_message(uuid, text)'::regprocedure)
      and a.grantee = 0 and a.privilege_type = 'EXECUTE'),
  'nenhuma das funções redefinidas tem EXECUTE para PUBLIC');

-- ---------------------------------------------------------------- QA20-2: códigos distintos de recusa
set local role authenticated;
select set_config('request.jwt.claims', '{"role":"authenticated"}', true);
select throws_ok($$ select public.prepare_account_deletion() $$, '28000', 'not authenticated', 'sem sessão: 28000 not authenticated');
select set_config('request.jwt.claims', '{"sub":"a8000000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select throws_ok($$ select public.prepare_account_deletion() $$, '42501', 'underage', 'menor: recusa com código underage');
select set_config('request.jwt.claims', '{"sub":"a8000000-0000-4000-8000-000000000012","role":"authenticated"}', true);
select throws_ok($$ select public.prepare_account_deletion() $$, '42501', 'suspended', 'suspensa: recusa com código suspended');
select set_config('request.jwt.claims', '{"sub":"a8000000-0000-4000-8000-000000000013","role":"authenticated"}', true);
select throws_ok($$ select public.prepare_account_deletion() $$, '42501', 'banned', 'banida: recusa com código banned');
select set_config('request.jwt.claims', '{"sub":"a8000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select lives_ok($$ select public.prepare_account_deletion() $$, 'usuário comum ativo continua se autoexcluindo');
reset role;
select is((select status::text from public.profiles where id = 'a8000000-0000-4000-8000-00000000000c'), 'deleted',
  'usuário comum fica deleted');
select is((select status::text from public.profiles where id = 'a8000000-0000-4000-8000-000000000012'), 'suspended',
  'recusa não muda o status da suspensa');

-- ---------------------------------------------------------------- D-15: último admin ativo
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a8000000-0000-4000-8000-000000000021","role":"authenticated"}', true);
select lives_ok($$ select public.prepare_account_deletion() $$, 'admin Y se exclui: ainda há outro admin ativo (W)');
select lives_ok($$ select public.prepare_account_deletion() $$, 'retentativa de Y (já deleted) continua idempotente');
select set_config('request.jwt.claims', '{"sub":"a8000000-0000-4000-8000-000000000022","role":"authenticated"}', true);
select throws_ok($$ select public.prepare_account_deletion() $$, '42501', 'last_admin',
  'W é o último admin ativo (K está suspenso): recusa com last_admin');
select ok((select private.is_admin()), 'W continua admin ativo depois da recusa');
reset role;
select is((select status::text from public.profiles where id = 'a8000000-0000-4000-8000-000000000022'), 'active',
  'W continua active');
select is((select count(*)::int from public.audit_log
  where action = 'account_deletion_requested' and entity_id = 'a8000000-0000-4000-8000-000000000022'), 0,
  'recusa do último admin não grava pedido de exclusão');

-- Admin suspenso não conta: reativar K libera W
update public.profiles set status = 'active' where id = 'a8000000-0000-4000-8000-000000000023';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a8000000-0000-4000-8000-000000000022","role":"authenticated"}', true);
select lives_ok($$ select public.prepare_account_deletion() $$, 'com outro admin ativo (K), W pode se excluir');
select set_config('request.jwt.claims', '{"sub":"a8000000-0000-4000-8000-000000000023","role":"authenticated"}', true);
select throws_ok($$ select public.prepare_account_deletion() $$, '42501', 'last_admin', 'agora K é o último: recusa');
-- Nenhuma RPC de admin desativa o último admin (regressão): denúncia contra admin só pode ser arquivada
select throws_ok($$ select public.admin_resolve_report('a8200000-0000-4000-8000-000000000001', 'ban', null) $$,
  'P0001', 'report_unavailable', 'admin não bane conta de admin');
select throws_ok($$ select public.admin_resolve_report('a8200000-0000-4000-8000-000000000001', 'suspend', null) $$,
  'P0001', 'report_unavailable', 'admin não suspende conta de admin');
reset role;
select is((select count(*)::int from public.profiles where platform_role = 'admin' and status = 'active'), 1,
  'continua existindo exatamente um admin ativo');

-- ---------------------------------------------------------------- PR #16 P3: dietary_private exige consentimento ativo
insert into public.consents (profile_id, type, version) values
  ('a8000000-0000-4000-8000-00000000000a', 'restricoes_alimentares', 'v1');
insert into public.dietary_private (profile_id, restrictions) values ('a8000000-0000-4000-8000-00000000000a', '{halal}');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a8000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is((select count(*)::int from public.dietary_private), 1, 'com consentimento ativo, o dono lê as restrições');
reset role;
-- Isola a RLS: sem o gatilho que apaga na revogação, a linha continua lá mas não pode ser lida
alter table public.consents disable trigger consents_erase_on_dietary_revoke;
update public.consents set revoked_at = now()
  where profile_id = 'a8000000-0000-4000-8000-00000000000a' and type = 'restricoes_alimentares';
alter table public.consents enable trigger consents_erase_on_dietary_revoke;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a8000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is((select count(*)::int from public.dietary_private), 0, 'sem consentimento ativo, o dono não lê as restrições');
select set_config('request.jwt.claims', '{"sub":"a8000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select is((select count(*)::int from public.dietary_private), 0, 'outra pessoa continua sem ler');
reset role;
select is((select count(*)::int from public.dietary_private where profile_id = 'a8000000-0000-4000-8000-00000000000a'), 1,
  'controle: a linha existe (só a leitura foi negada)');

-- ---------------------------------------------------------------- PR #15 P3: send_message
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a8000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select set_config('t.m', public.send_message('a8100000-0000-4000-8000-000000000001', E'oi\u200d')::text, true);
select is((select body from public.messages where id = current_setting('t.m')::bigint),
  'oi', 'ZWJ no fim é aparado');
select set_config('t.m', public.send_message('a8100000-0000-4000-8000-000000000001', E'\u200d\u2060oi\u200b\u200e')::text, true);
select is((select body from public.messages where id = current_setting('t.m')::bigint),
  'oi', 'invisíveis nas duas bordas são aparados');
select set_config('t.m', public.send_message('a8100000-0000-4000-8000-000000000001', E'\u2764\ufe0f')::text, true);
select is((select body from public.messages where id = current_setting('t.m')::bigint),
  E'\u2764\ufe0f', 'seletor de variação do emoji é preservado');
select set_config('t.m', public.send_message('a8100000-0000-4000-8000-000000000001', E'\U0001f468\u200d\U0001f469\u200d\U0001f467')::text, true);
select is((select body from public.messages where id = current_setting('t.m')::bigint),
  E'\U0001f468\u200d\U0001f469\u200d\U0001f467', 'ZWJ no meio de emoji composto é preservado');
select set_config('t.m', public.send_message('a8100000-0000-4000-8000-000000000001', E'\U0001f3f4\U000e0067\U000e0062\U000e0065\U000e006e\U000e0067\U000e007f')::text, true);
select is((select body from public.messages where id = current_setting('t.m')::bigint),
  E'\U0001f3f4\U000e0067\U000e0062\U000e0065\U000e006e\U000e0067\U000e007f', 'tags de bandeira são preservadas');
select set_config('t.m', public.send_message('a8100000-0000-4000-8000-000000000001', E'cafe\u0301')::text, true);
select is((select body from public.messages where id = current_setting('t.m')::bigint),
  E'cafe\u0301', 'letra com acento combinante é aceita sem mudança');
select throws_ok($$ select public.send_message('a8100000-0000-4000-8000-000000000001', E'\u0301') $$,
  '22023', 'invalid message', 'só uma marca combinante solta é recusada');
select throws_ok($$ select public.send_message('a8100000-0000-4000-8000-000000000001', E' \u0301\u200d\u20e3 ') $$,
  '22023', 'invalid message', 'marcas combinantes + invisíveis sem caractere-base são recusadas');
select throws_ok($$ select public.send_message('a8100000-0000-4000-8000-000000000001', E'\u200d\u3000') $$,
  '22023', 'invalid message', 'regressão: só invisíveis continua recusado');
reset role;

select * from finish();
rollback;
