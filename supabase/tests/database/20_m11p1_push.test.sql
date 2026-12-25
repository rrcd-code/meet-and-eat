-- Testes do M11-P1 (pgTAP): push no servidor — tokens (RLS, vários aparelhos, troca de conta, logout,
-- exclusão), preferências (padrão D-26, mudança vale no próximo envio), fila sem conteúdo escrita pelos 6
-- eventos, coalescência (US-81), bloqueio/conta/match/categoria/amizade/moderação (US-80), horário de silêncio
-- (D-32), teto por hora, reivindicação/relato do envio (só service_role), tokens inválidos, métricas e limpeza.
-- Dados sintéticos; o FCM não é chamado aqui (a Edge Function tem testes próprios com FCM simulado).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(100);

-- ---------------------------------------------------------------- fixtures (como postgres)
-- A mulher · B homem (match com A) · C homem (match com A; depois bloqueado) · D homem (match com A; suspenso)
-- F mulher amizade · G homem (match com A; exclui a conta) · O operador · Z admin
insert into auth.users (id, email) values
  ('c1500000-0000-4000-8000-00000000000a', 'm11p1-a@example.test'),
  ('c1500000-0000-4000-8000-00000000000b', 'm11p1-b@example.test'),
  ('c1500000-0000-4000-8000-00000000000c', 'm11p1-c@example.test'),
  ('c1500000-0000-4000-8000-00000000000d', 'm11p1-d@example.test'),
  ('c1500000-0000-4000-8000-00000000000f', 'm11p1-f@example.test'),
  ('c1500000-0000-4000-8000-000000000010', 'm11p1-g@example.test'),
  ('c1500000-0000-4000-8000-000000000001', 'm11p1-o@example.test'),
  ('c1500000-0000-4000-8000-000000000009', 'm11p1-z@example.test');
update public.profiles set status = 'active', display_name = 'Pessoa P1' where id::text like 'c1500000%';
update public.profiles set platform_role = 'restaurant_operator' where id = 'c1500000-0000-4000-8000-000000000001';
update public.profiles set platform_role = 'admin' where id = 'c1500000-0000-4000-8000-000000000009';
insert into public.food_profiles (profile_id, cuisines, outing_styles, price_ranges, relationship_intent)
select id, '{japonesa}', '{boteco}', '{2}', 'namoro_serio' from public.profiles where id::text like 'c1500000%';
update public.food_profiles set relationship_intent = 'amizade' where profile_id = 'c1500000-0000-4000-8000-00000000000f';
insert into public.matches (id, user_a, user_b, status) values
  ('c1540000-0000-4000-8000-00000000000b', 'c1500000-0000-4000-8000-00000000000a', 'c1500000-0000-4000-8000-00000000000b', 'active'),
  ('c1540000-0000-4000-8000-00000000000c', 'c1500000-0000-4000-8000-00000000000a', 'c1500000-0000-4000-8000-00000000000c', 'active'),
  ('c1540000-0000-4000-8000-00000000000d', 'c1500000-0000-4000-8000-00000000000a', 'c1500000-0000-4000-8000-00000000000d', 'active'),
  ('c1540000-0000-4000-8000-000000000010', 'c1500000-0000-4000-8000-00000000000a', 'c1500000-0000-4000-8000-000000000010', 'active');
create temp table ref (k text primary key, v jsonb);
grant select, insert, update on ref to authenticated, service_role;

-- sem aparelho nenhum, os matches acima não geraram fila (motivo no_device, só contagem)
select is((select count(*)::int from private.push_outbox where recipient::text like 'c1500000%'), 0,
  'sem token registrado nada entra na fila (no_device)');

-- ---------------------------------------------------------------- estrutura e privilégios
select ok((select relrowsecurity from pg_class where oid = 'public.push_tokens'::regclass)
  and (select relrowsecurity from pg_class where oid = 'public.notification_prefs'::regclass),
  'push_tokens e notification_prefs têm RLS ligada');
select ok(not has_table_privilege('authenticated', 'public.push_tokens', 'insert')
  and not has_table_privilege('authenticated', 'public.push_tokens', 'update')
  and not has_table_privilege('authenticated', 'public.push_tokens', 'delete')
  and not has_column_privilege('authenticated', 'public.push_tokens', 'token', 'select')
  and has_column_privilege('authenticated', 'public.push_tokens', 'last_seen_at', 'select')
  and not has_table_privilege('anon', 'public.push_tokens', 'select'),
  'tokens: escrita só por RPC; a coluna token não é legível pelo cliente; anon sem acesso');
select ok(not has_table_privilege('authenticated', 'public.notification_prefs', 'insert')
  and not has_table_privilege('authenticated', 'public.notification_prefs', 'update')
  and not has_table_privilege('anon', 'public.notification_prefs', 'select'),
  'preferências: escrita só por RPC; anon sem acesso');
select ok(not has_table_privilege('authenticated', 'private.push_outbox', 'select')
  and not has_table_privilege('service_role', 'private.push_outbox', 'select')
  and not has_table_privilege('authenticated', 'private.push_metrics', 'select'),
  'fila e métricas fora da API (schema private, sem privilégio)');
select is((select array_agg(attname::text order by attnum) from pg_attribute
           where attrelid = 'private.push_outbox'::regclass and attnum > 0 and not attisdropped),
  '{id,recipient,counterpart,match_id,category,event,ref,ref_seq,coalesce_key,coalesced,status,attempts,not_before,claim_id,locked_until,drop_reason,created_at,updated_at,sent_at}'::text[],
  'a fila não tem coluna de texto livre (sem corpo, nome ou conteúdo)');
select ok((select bool_and(prosecdef and array_to_string(proconfig, ';') = 'search_path=""') from pg_proc
           where oid in ('public.register_push_token(text)'::regprocedure, 'public.unregister_push_token(text)'::regprocedure,
                         'public.get_notification_prefs()'::regprocedure,
                         'public.set_notification_prefs(jsonb,text,boolean)'::regprocedure,
                         'public.push_claim(int)'::regprocedure, 'public.push_report(uuid,jsonb,uuid[])'::regprocedure,
                         'public.admin_push_metrics(int)'::regprocedure, 'private.push_enqueue(uuid,uuid,uuid,text,text,uuid,bigint)'::regprocedure,
                         'private.push_ineligible(uuid,uuid,uuid,text)'::regprocedure, 'private.push_kick()'::regprocedure,
                         'private.push_housekeeping()'::regprocedure, 'private.push_on_message()'::regprocedure)),
  'RPCs e gatilhos novos: security definer e search_path vazio');
select ok(not has_function_privilege('authenticated', 'public.push_claim(int)', 'execute')
  and not has_function_privilege('anon', 'public.push_claim(int)', 'execute')
  and not has_function_privilege('authenticated', 'public.push_report(uuid,jsonb,uuid[])', 'execute')
  and has_function_privilege('service_role', 'public.push_claim(int)', 'execute')
  and has_function_privilege('service_role', 'public.push_report(uuid,jsonb,uuid[])', 'execute'),
  'push_claim/push_report só para service_role (Edge Function)');
select ok(not has_function_privilege('anon', 'public.register_push_token(text)', 'execute')
  and not has_function_privilege('anon', 'public.set_notification_prefs(jsonb,text,boolean)', 'execute')
  and not has_function_privilege('authenticated', 'private.push_enqueue(uuid,uuid,uuid,text,text,uuid,bigint)', 'execute')
  and not has_function_privilege('authenticated', 'private.push_kick()', 'execute'),
  'anon sem RPCs; funções internas fora do alcance do cliente');

-- ---------------------------------------------------------------- tokens (US-77/US-80)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.register_push_token('curto') $$, 'P0001', 'invalid_token', 'token curto é recusado');
select throws_ok($$ select public.register_push_token('fcm token com espaço e acento ção xxxxxxxxxxxxxxxxxxxxxxxx') $$,
  'P0001', 'invalid_token', 'token com caracteres fora do formato é recusado');
select throws_ok($$ select public.register_push_token(null) $$, 'P0001', 'invalid_token', 'token nulo é recusado');
select is(public.register_push_token('fcm-A1:' || repeat('a', 40)), '{"devices": 1, "registered": true}'::jsonb,
  'A registra o primeiro aparelho');
select is(public.register_push_token('fcm-A1:' || repeat('a', 40)), '{"devices": 1, "registered": true}'::jsonb,
  'registrar de novo é idempotente (só renova last_seen_at)');
select is(public.register_push_token('fcm-A2:' || repeat('a', 40)) ->> 'devices', '2', 'A pode ter vários aparelhos');
select throws_ok($$ select token from public.push_tokens $$, '42501', 'permission denied for table push_tokens',
  'o cliente não lê a coluna token (nem a própria)');
select is((select count(*)::int from public.push_tokens), 2, 'RLS: A vê só os próprios aparelhos');
select throws_ok($$ insert into public.push_tokens (profile_id, token) values
  ('c1500000-0000-4000-8000-00000000000b', 'fcm-forjado:' || repeat('x', 40)) $$, '42501',
  'permission denied for table push_tokens', 'insert direto é negado');
reset role;

-- teto de 5 aparelhos: o mais antigo sai
update public.push_tokens set last_seen_at = now() - interval '10 days', created_at = now() - interval '10 days'
  where token = 'fcm-A1:' || repeat('a', 40);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select public.register_push_token('fcm-A' || n || ':' || repeat('a', 40)) from generate_series(3, 6) n;
select is((select count(*)::int from public.push_tokens), 5, 'no máximo 5 aparelhos por pessoa');
reset role;
select ok(not exists (select 1 from public.push_tokens where token = 'fcm-A1:' || repeat('a', 40)),
  'o aparelho mais antigo saiu');

-- mesmo aparelho, outra conta: em uso há menos de 1 h → recusado (QA57 P3-1); parado → passa para quem logou agora
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select throws_ok($$ select public.register_push_token('fcm-A6:' || repeat('a', 40)) $$, 'P0001', 'token_in_use',
  'token de outra conta usado há menos de 1 h não pode ser tomado');
reset role;
update public.push_tokens set last_seen_at = now() - interval '2 hours' where token = 'fcm-A6:' || repeat('a', 40);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select public.register_push_token('fcm-A6:' || repeat('a', 40));
reset role;
select is((select profile_id from public.push_tokens where token = 'fcm-A6:' || repeat('a', 40)),
  'c1500000-0000-4000-8000-00000000000b'::uuid, 'token parado há mais de 1 h passa para a conta que registrou');
select is((select metadata from public.audit_log where action = 'push_token_transferred' order by created_at desc limit 1),
  '{"from_profile": "c1500000-0000-4000-8000-00000000000a"}'::jsonb, 'a troca fica no audit_log, sem o token');

-- logout: B não apaga token de A; A apaga o próprio
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select is(public.unregister_push_token('fcm-A5:' || repeat('a', 40)), false, 'B não apaga o token de A');
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is(public.unregister_push_token('fcm-A5:' || repeat('a', 40)), true, 'logout: A apaga o token do aparelho');
reset role;
select is((select count(*)::int from public.push_tokens where profile_id = 'c1500000-0000-4000-8000-00000000000a'), 3,
  'A fica com os 3 aparelhos restantes');
set local role anon;
select throws_ok($$ select public.unregister_push_token('x') $$, '42501', 'permission denied for function unregister_push_token',
  'anon não chama o logout de token');
reset role;

-- os outros aparelhos (como postgres, para o cenário)
insert into public.push_tokens (profile_id, token) values
  ('c1500000-0000-4000-8000-00000000000c', 'fcm-C:' || repeat('c', 40)),
  ('c1500000-0000-4000-8000-00000000000d', 'fcm-D:' || repeat('d', 40)),
  ('c1500000-0000-4000-8000-00000000000f', 'fcm-F:' || repeat('f', 40)),
  ('c1500000-0000-4000-8000-000000000010', 'fcm-G:' || repeat('g', 40)),
  ('c1500000-0000-4000-8000-000000000001', 'fcm-O:' || repeat('o', 40));

-- ---------------------------------------------------------------- preferências (US-79, D-26, D-32)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is(public.get_notification_prefs(),
  '{"categories": {"jogo": true, "match": true, "curtida": true, "reserva": true, "mensagem": true, "surpresa": true}, "quiet_hours": false, "quiet_window": {"tz": "America/Recife", "end": "08:00", "start": "22:00"}, "lock_screen_detail": "nenhum"}'::jsonb,
  'padrão: as 6 categorias ligadas (D-26), tela bloqueada "nenhum" (D-26) e silêncio desligado (D-32)');
select throws_ok($$ select public.set_notification_prefs('{"marketing": true}'::jsonb) $$, 'P0001', 'invalid_option',
  'categoria desconhecida é recusada');
select throws_ok($$ select public.set_notification_prefs('{"match": "nao"}'::jsonb) $$, 'P0001', 'invalid_option',
  'valor que não é booleano é recusado');
select throws_ok($$ select public.set_notification_prefs(null, 'nome_e_texto') $$, 'P0001', 'invalid_option',
  'detalhe de tela bloqueada fora da lista é recusado');
select throws_ok($$ select public.set_notification_prefs('[]'::jsonb) $$, 'P0001', 'invalid_option',
  'categorias precisam ser um objeto');
select is(public.set_notification_prefs(null, 'tipo') ->> 'lock_screen_detail', 'tipo',
  'a pessoa pode escolher mostrar o tipo na tela bloqueada');
select is(public.set_notification_prefs('{"curtida": false}'::jsonb) -> 'categories',
  '{"jogo": true, "match": true, "curtida": false, "reserva": true, "mensagem": true, "surpresa": true}'::jsonb,
  'desligar uma categoria mantém as outras');
select is(public.get_notification_prefs() ->> 'lock_screen_detail', 'tipo', 'mudança parcial preserva o resto');
select throws_ok($$ update public.notification_prefs set match = false $$, '42501',
  'permission denied for table notification_prefs', 'update direto é negado');
select is((select count(*)::int from public.notification_prefs), 1, 'RLS: cada um lê só a própria linha');
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select public.get_notification_prefs() $$, '42501', 'profile not allowed',
  'operador de restaurante não usa as preferências do app');
reset role;

-- ---------------------------------------------------------------- mensagens: fila, coalescência (US-81)
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
insert into public.messages (match_id, sender_id, body)
select 'c1540000-0000-4000-8000-00000000000b', 'c1500000-0000-4000-8000-00000000000b', 'texto sintético ' || n
from generate_series(1, 10) n;
select is((select count(*)::int from private.push_outbox where recipient = 'c1500000-0000-4000-8000-00000000000a'
           and category = 'mensagem'), 1, 'US-81: 10 mensagens no mesmo match = 1 aviso na fila');
select is((select coalesced from private.push_outbox where recipient = 'c1500000-0000-4000-8000-00000000000a'
           and category = 'mensagem'), 10, 'o aviso conta as 10 mensagens juntadas');
select is((select ref_seq from private.push_outbox where recipient = 'c1500000-0000-4000-8000-00000000000a'
           and category = 'mensagem'),
  (select max(id) from public.messages where match_id = 'c1540000-0000-4000-8000-00000000000b'),
  'o aviso guarda a última mensagem coberta (para descartar se já foi lida)');
select is((select count(*)::int from private.push_outbox where recipient = 'c1500000-0000-4000-8000-00000000000b'), 0,
  'quem enviou não é avisado');
select is((select coalesce_key from private.push_outbox where recipient = 'c1500000-0000-4000-8000-00000000000a'
           and category = 'mensagem'), 'mensagem:c1540000-0000-4000-8000-00000000000b', 'chave de coalescência = categoria + match');

-- bloqueio, suspensão e categoria desligada: nada entra (US-80)
insert into public.blocks (blocker_id, blocked_id) values ('c1500000-0000-4000-8000-00000000000a', 'c1500000-0000-4000-8000-00000000000c');
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
insert into public.messages (match_id, sender_id, body)
  values ('c1540000-0000-4000-8000-00000000000c', 'c1500000-0000-4000-8000-00000000000a', 'oi sintético');
select is((select count(*)::int from private.push_outbox where recipient = 'c1500000-0000-4000-8000-00000000000c'), 0,
  'bloqueio: nenhuma linha na fila');
update public.profiles set status = 'suspended' where id = 'c1500000-0000-4000-8000-00000000000d';
insert into public.messages (match_id, sender_id, body)
  values ('c1540000-0000-4000-8000-00000000000d', 'c1500000-0000-4000-8000-00000000000a', 'oi sintético');
select is((select count(*)::int from private.push_outbox where recipient = 'c1500000-0000-4000-8000-00000000000d'), 0,
  'conta suspensa não recebe aviso');
update public.profiles set status = 'active' where id = 'c1500000-0000-4000-8000-00000000000d';
update public.profiles set status = 'suspended' where id = 'c1500000-0000-4000-8000-00000000000a';
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
insert into public.messages (match_id, sender_id, body)
  values ('c1540000-0000-4000-8000-00000000000d', 'c1500000-0000-4000-8000-00000000000d', 'oi sintético');
select is((select count(*)::int from private.push_outbox where recipient = 'c1500000-0000-4000-8000-00000000000a'
           and match_id = 'c1540000-0000-4000-8000-00000000000d'), 0, 'quem está suspenso não recebe aviso');
update public.profiles set status = 'active' where id = 'c1500000-0000-4000-8000-00000000000a';
select ok((select sum(n) from private.push_metrics where outcome = 'skipped_blocked') >= 1
  and (select sum(n) from private.push_metrics where outcome = 'skipped_recipient_inactive') >= 2,
  'os descartes viram só contagem (métrica sem pessoa)');

-- categoria desligada: D desliga "mensagem"
insert into public.notification_prefs (profile_id, mensagem) values ('c1500000-0000-4000-8000-00000000000d', false);
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
insert into public.messages (match_id, sender_id, body)
  values ('c1540000-0000-4000-8000-00000000000d', 'c1500000-0000-4000-8000-00000000000a', 'oi sintético');
select is((select count(*)::int from private.push_outbox where recipient = 'c1500000-0000-4000-8000-00000000000d'), 0,
  'categoria desligada: nenhuma linha na fila');

-- match desfeito: nada entra
update public.matches set status = 'unmatched', ended_at = now() where id = 'c1540000-0000-4000-8000-000000000010';
insert into public.messages (match_id, sender_id, body)
  values ('c1540000-0000-4000-8000-000000000010', 'c1500000-0000-4000-8000-00000000000a', 'oi sintético');
select is((select count(*)::int from private.push_outbox where recipient = 'c1500000-0000-4000-8000-000000000010'), 0,
  'match desfeito: nenhuma linha na fila');
update public.matches set status = 'active', ended_at = null where id = 'c1540000-0000-4000-8000-000000000010';

-- ---------------------------------------------------------------- outros eventos
-- match novo: os dois menos quem deu o like final
insert into auth.users (id, email) values ('c1500000-0000-4000-8000-000000000011', 'm11p1-h@example.test');
update public.profiles set status = 'active' where id = 'c1500000-0000-4000-8000-000000000011';
insert into public.push_tokens (profile_id, token) values ('c1500000-0000-4000-8000-000000000011', 'fcm-H:' || repeat('h', 40));
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-000000000011","role":"authenticated"}', true);
insert into public.matches (id, user_a, user_b) values
  ('c1540000-0000-4000-8000-000000000011', 'c1500000-0000-4000-8000-00000000000b', 'c1500000-0000-4000-8000-000000000011');
select is((select array_agg(recipient::text) from private.push_outbox where category = 'match'
           and match_id = 'c1540000-0000-4000-8000-000000000011'),
  '{c1500000-0000-4000-8000-00000000000b}'::text[], 'match: avisa a outra pessoa, não quem completou o match');

-- curtida com comentário: visível avisa; pendente de revisão não; amizade isolada; categoria desligada
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-000000000011","role":"authenticated"}', true);
insert into public.interactions (actor_id, target_id, type) values
  ('c1500000-0000-4000-8000-000000000011', 'c1500000-0000-4000-8000-00000000000c', 'like'),
  ('c1500000-0000-4000-8000-000000000011', 'c1500000-0000-4000-8000-00000000000d', 'like'),
  ('c1500000-0000-4000-8000-000000000011', 'c1500000-0000-4000-8000-00000000000f', 'like'),
  ('c1500000-0000-4000-8000-000000000011', 'c1500000-0000-4000-8000-00000000000a', 'like');
insert into public.like_comments (id, actor_id, target_id, target_kind, target_ref, comment, hidden_at, hidden_note) values
  ('c1560000-0000-4000-8000-00000000000c', 'c1500000-0000-4000-8000-000000000011', 'c1500000-0000-4000-8000-00000000000c', 'foto', gen_random_uuid(), 'comentário sintético', null, null),
  ('c1560000-0000-4000-8000-00000000000d', 'c1500000-0000-4000-8000-000000000011', 'c1500000-0000-4000-8000-00000000000d', 'foto', gen_random_uuid(), 'comentário sintético', now(), 'pendente de revisão'),
  ('c1560000-0000-4000-8000-00000000000f', 'c1500000-0000-4000-8000-000000000011', 'c1500000-0000-4000-8000-00000000000f', 'foto', gen_random_uuid(), 'comentário sintético', null, null),
  ('c1560000-0000-4000-8000-00000000000a', 'c1500000-0000-4000-8000-000000000011', 'c1500000-0000-4000-8000-00000000000a', 'foto', gen_random_uuid(), 'comentário sintético', null, null);
select is((select count(*)::int from private.push_outbox where category = 'curtida'
           and recipient = 'c1500000-0000-4000-8000-00000000000c'), 1, 'curtida com comentário visível avisa');
select is((select count(*)::int from private.push_outbox where category = 'curtida'
           and recipient = 'c1500000-0000-4000-8000-00000000000d'), 0, 'comentário pendente de revisão não avisa');
select is((select count(*)::int from private.push_outbox where category = 'curtida'
           and recipient = 'c1500000-0000-4000-8000-00000000000f'), 0, 'amizade isolada: curtida de quem não é amizade não avisa');
select is((select count(*)::int from private.push_outbox where category = 'curtida'
           and recipient = 'c1500000-0000-4000-8000-00000000000a'), 0, 'curtida desligada por A: não avisa');
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-000000000009","role":"authenticated"}', true);
update public.like_comments set hidden_at = null, hidden_note = null where id = 'c1560000-0000-4000-8000-00000000000d';
select is((select count(*)::int from private.push_outbox where category = 'curtida'
           and recipient = 'c1500000-0000-4000-8000-00000000000d'), 1, 'o admin aprova o comentário: agora avisa');
update public.like_comments set hidden_at = now() where id = 'c1560000-0000-4000-8000-00000000000d';
update public.like_comments set hidden_at = null where id = 'c1560000-0000-4000-8000-00000000000d';
select is((select count(*)::int from private.push_outbox where category = 'curtida'
           and recipient = 'c1500000-0000-4000-8000-00000000000d'), 1, 'ocultar e reexibir não repete o aviso');

-- jogo: pergunta avisa o outro; revelação avisa os dois menos quem causou
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
insert into public.icebreaker_games (id, match_id, question_key, sender_id, expires_at)
select 'c1570000-0000-4000-8000-00000000000b', 'c1540000-0000-4000-8000-00000000000b', key,
  'c1500000-0000-4000-8000-00000000000b', now() + interval '3 days'
from public.catalog_icebreaker_questions order by key limit 1;
select is((select event from private.push_outbox where category = 'jogo' and recipient = 'c1500000-0000-4000-8000-00000000000a'),
  'jogo_pergunta', 'jogo: a pergunta avisa a outra pessoa');
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
update public.icebreaker_games set answer_a = 'resposta sintética', answered_a_at = now(), answer_b = 'resposta sintética',
  answered_b_at = now(), revealed_at = now() where id = 'c1570000-0000-4000-8000-00000000000b';
select is((select array_agg(recipient::text || '/' || event || '/' || coalesced order by recipient) from private.push_outbox where category = 'jogo'),
  '{c1500000-0000-4000-8000-00000000000a/jogo_pergunta/1,c1500000-0000-4000-8000-00000000000b/jogo_revelado/1}'::text[],
  'revelação avisa só quem não causou (B); o pendente de A não muda');

-- encontro e reserva
insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status) values
  ('c1520000-0000-4000-8000-000000000001', 'Alfa P1', 'Boa Viagem', 'Rua de Teste, 1', '{japonesa}', 2, 'active');
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
insert into public.date_proposals (id, match_id, proposer_id, restaurant_id, starts_at) values
  ('c1580000-0000-4000-8000-00000000000b', 'c1540000-0000-4000-8000-00000000000b', 'c1500000-0000-4000-8000-00000000000a',
   'c1520000-0000-4000-8000-000000000001', now() + interval '5 days');
select is((select event from private.push_outbox where category = 'reserva' and recipient = 'c1500000-0000-4000-8000-00000000000b'),
  'encontro_proposto', 'proposta de encontro avisa a outra pessoa');
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
update public.date_proposals set status = 'accepted' where id = 'c1580000-0000-4000-8000-00000000000b';
select is((select event from private.push_outbox where category = 'reserva' and recipient = 'c1500000-0000-4000-8000-00000000000a'),
  'encontro_accepted', 'proposta aceita avisa quem propôs');
insert into public.reservation_requests (id, proposal_id, match_id, proposer_id, restaurant_id, starts_at, contact_first_name) values
  ('c1590000-0000-4000-8000-00000000000b', 'c1580000-0000-4000-8000-00000000000b', 'c1540000-0000-4000-8000-00000000000b',
   'c1500000-0000-4000-8000-00000000000a', 'c1520000-0000-4000-8000-000000000001', now() + interval '5 days', 'Pessoa');
delete from private.push_outbox where category = 'reserva';
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-000000000001","role":"authenticated"}', true);
update public.reservation_requests set status = 'confirmed' where id = 'c1590000-0000-4000-8000-00000000000b';
select is((select array_agg(recipient::text || '/' || event order by recipient) from private.push_outbox where category = 'reserva'),
  '{c1500000-0000-4000-8000-00000000000a/reserva_confirmed,c1500000-0000-4000-8000-00000000000b/reserva_confirmed}'::text[],
  'reserva confirmada pelo restaurante avisa os dois; operador não recebe nada');
select is((select count(*)::int from private.push_outbox where recipient = 'c1500000-0000-4000-8000-000000000001'), 0,
  'operador nunca entra na fila');

-- surpresa (D-20): convite avisa o convidado; decisão do restaurante avisa SÓ quem criou
insert into public.surprises (id, reservation_id, restaurant_id, starts_at, creator_id, invitee_id, invitee_is_holder,
    surprise_type, invitee_deadline) values
  ('c15a0000-0000-4000-8000-00000000000b', 'c1590000-0000-4000-8000-00000000000b', 'c1520000-0000-4000-8000-000000000001',
   now() + interval '5 days', 'c1500000-0000-4000-8000-00000000000b', 'c1500000-0000-4000-8000-00000000000a', true,
   'aniversario', now() + interval '1 day');
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
insert into public.surprise_status_history (surprise_id, from_status, to_status, actor_kind, actor_id)
  values ('c15a0000-0000-4000-8000-00000000000b', null, 'aguardando_convidado', 'criador', 'c1500000-0000-4000-8000-00000000000b');
select is((select array_agg(recipient::text || '/' || event) from private.push_outbox where category = 'surpresa'),
  '{c1500000-0000-4000-8000-00000000000a/surpresa_convite}'::text[], 'surpresa: o convite avisa só o convidado');
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-000000000001","role":"authenticated"}', true);
insert into public.surprise_status_history (surprise_id, from_status, to_status, actor_kind, actor_id)
  values ('c15a0000-0000-4000-8000-00000000000b', 'aguardando_restaurante', 'recusada_restaurante', 'restaurante',
          'c1500000-0000-4000-8000-000000000001');
select is((select array_agg(recipient::text || '/' || event order by recipient) from private.push_outbox where category = 'surpresa'),
  '{c1500000-0000-4000-8000-00000000000a/surpresa_convite,c1500000-0000-4000-8000-00000000000b/surpresa_atualizacao}'::text[],
  'decisão do restaurante avisa só quem criou (o convidado não descobre nada, D-20)');

-- ---------------------------------------------------------------- envio (service_role)
-- A está com: mensagem (match B), jogo_pergunta, encontro/reserva, surpresa. B: jogo, reserva, surpresa, match (H)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.push_claim(10) $$, '42501', 'permission denied for function push_claim',
  'o app não reivindica a fila');
reset role;
-- C desbloqueado de A, mas fila de C criada antes do bloqueio: cenário de bloqueio DEPOIS de enfileirar
delete from public.blocks where blocker_id = 'c1500000-0000-4000-8000-00000000000a';
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
insert into public.messages (match_id, sender_id, body)
  values ('c1540000-0000-4000-8000-00000000000c', 'c1500000-0000-4000-8000-00000000000a', 'oi sintético');
select is((select count(*)::int from private.push_outbox where recipient = 'c1500000-0000-4000-8000-00000000000c'
           and category = 'mensagem'), 1, 'sem bloqueio, a mensagem para C entra na fila');
insert into public.blocks (blocker_id, blocked_id) values ('c1500000-0000-4000-8000-00000000000c', 'c1500000-0000-4000-8000-00000000000a');
-- G: aviso pendente e depois exclui a conta
insert into public.messages (match_id, sender_id, body)
  values ('c1540000-0000-4000-8000-000000000010', 'c1500000-0000-4000-8000-00000000000a', 'oi sintético');
select is((select count(*)::int from private.push_outbox where recipient = 'c1500000-0000-4000-8000-000000000010'), 1,
  'G tem um aviso pendente');
update public.profiles set status = 'deleted' where id = 'c1500000-0000-4000-8000-000000000010';
select ok(not exists (select 1 from private.push_outbox where recipient = 'c1500000-0000-4000-8000-000000000010')
  and not exists (select 1 from public.push_tokens where profile_id = 'c1500000-0000-4000-8000-000000000010'),
  'exclusão da conta: tokens revogados e fila apagada');
-- leitura: A leu a conversa com B depois do aviso → descartado como já lido; volta a ficar não lida depois
insert into public.match_reads (match_id, profile_id, last_read_message_id)
select 'c1540000-0000-4000-8000-00000000000b', 'c1500000-0000-4000-8000-00000000000a', max(id)
from public.messages where match_id = 'c1540000-0000-4000-8000-00000000000b';
-- curtida para C: virou match? não. C tem também a mensagem (bloqueada depois)

set local role service_role;
insert into ref select 'claim1', public.push_claim(100);
reset role;
select ok((select v ->> 'claim_id' from ref where k = 'claim1') ~ '^[0-9a-f-]{36}$', 'push_claim devolve um claim_id');
select ok(not exists (select 1 from ref, jsonb_array_elements(v -> 'jobs') j
                      where (select array_agg(k order by k) from jsonb_object_keys(j) k)
                            <> '{category,ids,lock_screen_detail,tokens}'::text[]),
  'cada trabalho só tem ids, categoria, detalhe da tela bloqueada e tokens (sem nome, texto ou outra pessoa)');
select is((select drop_reason from private.push_outbox where recipient = 'c1500000-0000-4000-8000-00000000000c'
           and category = 'mensagem'), 'blocked', 'bloqueio depois de enfileirar: descartado no envio');
select is((select drop_reason from private.push_outbox where recipient = 'c1500000-0000-4000-8000-00000000000a'
           and category = 'mensagem'), 'already_read', 'conversa já lida: aviso de mensagem descartado');
select ok(not exists (select 1 from ref, jsonb_array_elements(v -> 'jobs') j, jsonb_array_elements(j -> 'tokens') t
                      where t ->> 'token' like 'fcm-O:%'), 'token do operador nunca é entregue');
select is((select count(*)::int from ref, jsonb_array_elements(v -> 'jobs') j
           where j ->> 'category' = 'reserva' and jsonb_array_length(j -> 'tokens') = 3
             and j ->> 'lock_screen_detail' = 'tipo'), 1,
  'trabalho de A: todos os 3 aparelhos e o detalhe escolhido (tipo)');
select ok((select count(*) from ref, jsonb_array_elements(v -> 'jobs') j
           where exists (select 1 from jsonb_array_elements(j -> 'tokens') t where t ->> 'token' like 'fcm-A6:%')) >= 1,
  'B recebe no aparelho que era de A (token transferido)');
select is((select count(*)::int from private.push_outbox where status = 'sending'),
  (select sum(jsonb_array_length(j -> 'ids'))::int from ref, jsonb_array_elements(v -> 'jobs') j),
  'tudo que foi reivindicado está em sending e aparece em um trabalho');
-- segunda reivindicação simultânea não pega o que já está em envio
set local role service_role;
select is(public.push_claim(100) -> 'jobs', '[]'::jsonb, 'nada é reivindicado duas vezes');
reset role;

-- relato: A enviado, B nova tentativa, token de C/D inválido
insert into ref select 'idsA', jsonb_agg(id) from private.push_outbox where status = 'sending'
  and recipient = 'c1500000-0000-4000-8000-00000000000a';
insert into ref select 'idsB', jsonb_agg(id) from private.push_outbox where status = 'sending'
  and recipient = 'c1500000-0000-4000-8000-00000000000b';
set local role service_role;
select throws_ok($$ select public.push_report(null, '[]'::jsonb) $$, 'P0001', 'invalid_option', 'relato sem claim é recusado');
select throws_ok($$ select public.push_report(gen_random_uuid(), '[{"ids":[1],"outcome":"talvez"}]'::jsonb) $$, 'P0001',
  'invalid_option', 'resultado desconhecido é recusado');
select is(public.push_report(gen_random_uuid(), jsonb_build_array(jsonb_build_object('ids', (select v from ref where k = 'idsA'), 'outcome', 'sent'))),
  '{"sent": 0, "retry": 0, "failed": 0, "invalid_tokens": 0}'::jsonb, 'claim errado não mexe em nada');
select is(public.push_report((select (v ->> 'claim_id')::uuid from ref where k = 'claim1'),
    jsonb_build_array(jsonb_build_object('ids', (select v from ref where k = 'idsA'), 'outcome', 'sent'),
                      jsonb_build_object('ids', (select v from ref where k = 'idsB'), 'outcome', 'retry', 'retry_after_s', 120)),
    array(select id from public.push_tokens where token like 'fcm-D:%')) ->> 'invalid_tokens', '1',
  'token inválido informado pelo FCM é apagado');
reset role;
select ok(not exists (select 1 from private.push_outbox where recipient = 'c1500000-0000-4000-8000-00000000000a'
                      and status <> 'sent' and drop_reason is distinct from 'already_read'), 'avisos de A marcados como enviados');
select ok((select bool_and(status = 'pending' and not_before >= now() + interval '120 seconds' and attempts = 1)
           from private.push_outbox where recipient = 'c1500000-0000-4000-8000-00000000000b'
             and id in (select (jsonb_array_elements_text(v))::bigint from ref where k = 'idsB')),
  'nova tentativa: volta para pendente com espera (Retry-After respeitado)');
select ok(not exists (select 1 from public.push_tokens where token like 'fcm-D:%'), 'o token inválido saiu da tabela');

-- intervalo de 5 min por conversa depois de um envio (US-81)
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
insert into public.match_reads (match_id, profile_id, last_read_message_id)
  values ('c1540000-0000-4000-8000-00000000000b', 'c1500000-0000-4000-8000-00000000000b', 0)
  on conflict do nothing;
update private.push_outbox set status = 'sent', sent_at = now() where recipient = 'c1500000-0000-4000-8000-00000000000b'
  and category = 'jogo';
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
update public.icebreaker_games set revealed_at = null, answer_b = null, answered_b_at = null where id = 'c1570000-0000-4000-8000-00000000000b';
update public.icebreaker_games set answer_b = 'r', answered_b_at = now(), revealed_at = now() where id = 'c1570000-0000-4000-8000-00000000000b';
select ok((select not_before >= now() + interval '5 minutes' from private.push_outbox
           where recipient = 'c1500000-0000-4000-8000-00000000000b' and category = 'jogo' and status = 'pending'),
  'novo aviso do mesmo match logo depois de um envio espera 5 min');

-- máximo de tentativas → failed
update private.push_outbox set attempts = 5, status = 'sending', claim_id = 'c15f0000-0000-4000-8000-000000000001',
  locked_until = now() + interval '1 minute' where recipient = 'c1500000-0000-4000-8000-00000000000b' and category = 'surpresa';
insert into ref select 'idsMax', jsonb_agg(id) from private.push_outbox where claim_id = 'c15f0000-0000-4000-8000-000000000001';
set local role service_role;
select is(public.push_report('c15f0000-0000-4000-8000-000000000001',
    jsonb_build_array(jsonb_build_object('ids', (select v from ref where k = 'idsMax'), 'outcome', 'retry'))) ->> 'failed',
  '1', 'depois de 5 tentativas o aviso vira failed');
reset role;

-- ---------------------------------------------------------------- silêncio (D-32) e teto por hora
select is(private.push_quiet_until('2026-12-23 23:30-03'), '2026-12-24 08:00-03'::timestamptz, 'silêncio: 23h30 → 8h do dia seguinte');
select is(private.push_quiet_until('2026-12-24 07:59-03'), '2026-12-24 08:00-03'::timestamptz, 'silêncio: 7h59 → 8h do mesmo dia');
select is(private.push_quiet_until('2026-12-24 08:00-03'), null::timestamptz, 'silêncio: 8h em ponto já pode avisar');
select is(private.push_quiet_until('2026-12-24 21:59-03'), null::timestamptz, 'silêncio: 21h59 ainda pode avisar');
select is(private.push_quiet_until('2026-12-24 22:00-03'), '2026-12-25 08:00-03'::timestamptz, 'silêncio: começa às 22h');
-- H liga o silêncio; o comportamento depende da hora real do teste (as duas saídas são conferidas)
insert into public.notification_prefs (profile_id, quiet_hours) values ('c1500000-0000-4000-8000-000000000011', true);
delete from private.push_outbox where recipient <> 'c1500000-0000-4000-8000-000000000011';
update private.push_outbox set not_before = now() - interval '1 second' where recipient = 'c1500000-0000-4000-8000-000000000011';
select is((select count(*)::int from private.push_outbox where status = 'pending'), 0, 'H não tem aviso pendente ainda');
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
insert into public.messages (match_id, sender_id, body)
  values ('c1540000-0000-4000-8000-000000000011', 'c1500000-0000-4000-8000-00000000000b', 'oi sintético');
set local role service_role;
insert into ref select 'claimH', public.push_claim(100);
reset role;
select ok(case when private.push_quiet_until(now()) is null
               then (select status = 'sending' from private.push_outbox where recipient = 'c1500000-0000-4000-8000-000000000011')
               else (select status = 'pending' and not_before = private.push_quiet_until(now())
                     from private.push_outbox where recipient = 'c1500000-0000-4000-8000-000000000011') end,
  'silêncio ligado: entre 22h e 8h o aviso é adiado para as 8h; fora disso sai normal');
-- desligar a categoria depois de enfileirar: descartado no próximo envio (US-79)
update private.push_outbox set status = 'pending', claim_id = null, locked_until = null, not_before = now() - interval '1 second'
  where recipient = 'c1500000-0000-4000-8000-000000000011';
update public.notification_prefs set mensagem = false where profile_id = 'c1500000-0000-4000-8000-000000000011';
set local role service_role;
select public.push_claim(100);
reset role;
select is((select drop_reason from private.push_outbox where recipient = 'c1500000-0000-4000-8000-000000000011'),
  'category_off', 'categoria desligada depois de enfileirar: descartado no envio');
-- teto: 10 enviados na última hora → o próximo é adiado 15 min
insert into private.push_outbox (recipient, category, event, coalesce_key, status, sent_at)
select 'c1500000-0000-4000-8000-00000000000b', 'match', 'novo_match', 'match:' || gen_random_uuid(), 'sent', now() - interval '10 minutes'
from generate_series(1, 10);
insert into private.push_outbox (recipient, counterpart, match_id, category, event, ref, coalesce_key, not_before)
values ('c1500000-0000-4000-8000-00000000000b', 'c1500000-0000-4000-8000-000000000011', 'c1540000-0000-4000-8000-000000000011',
        'match', 'novo_match', 'c1540000-0000-4000-8000-000000000011', 'match:c1540000-0000-4000-8000-000000000011',
        now() - interval '1 second')
on conflict (recipient, coalesce_key) where status = 'pending' do update set not_before = now() - interval '1 second';
set local role service_role;
select public.push_claim(100);
reset role;
select ok((select status = 'pending' and not_before >= now() + interval '15 minutes' from private.push_outbox
           where recipient = 'c1500000-0000-4000-8000-00000000000b' and coalesce_key = 'match:c1540000-0000-4000-8000-000000000011'
             and status = 'pending'), 'teto de 10 avisos por hora: o próximo espera 15 min');

-- ---------------------------------------------------------------- métricas e limpeza
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.admin_push_metrics(7) $$, '42501', 'admin only', 'métricas só para admin');
select set_config('request.jwt.claims', '{"sub":"c1500000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select ok(jsonb_array_length(public.admin_push_metrics(7)) > 0
  and public.admin_push_metrics(7)::text !~ '[0-9a-f]{8}-[0-9a-f]{4}-', 'admin vê as métricas, sem nenhum id de pessoa');
reset role;
update public.push_tokens set last_seen_at = now() - interval '61 days' where token like 'fcm-F:%';
update private.push_outbox set updated_at = now() - interval '8 days' where status = 'sent';
insert into ref select 'hk', private.push_housekeeping();
select ok((select (v ->> 'push_tokens')::int >= 1 and (v ->> 'push_outbox')::int >= 10 from ref where k = 'hk')
  and not exists (select 1 from public.push_tokens where token like 'fcm-F:%')
  and not exists (select 1 from private.push_outbox where status = 'sent' and updated_at < now() - interval '7 days'),
  'limpeza: token sem uso há 60 dias e fila enviada há mais de 7 dias saem');
select is((select action from public.audit_log where action = 'push_housekeeping' order by created_at desc limit 1),
  'push_housekeeping', 'a limpeza registra só contagens no audit_log');
select is(private.push_kick(), false, 'sem os segredos do Vault, push_kick não chama nada');

select * from finish();
rollback;
