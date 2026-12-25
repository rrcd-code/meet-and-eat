-- Testes do M10-A (pgTAP): lidas/não lidas sem vazar a marca do outro, sinal de tempo real sem conteúdo (resposta
-- pendente indistinguível de "não respondeu", inclusive no tempo), capa do restaurante (escrita só dono/gerente,
-- auditada, moderação do admin), "Confirme sua intenção" uma vez só e P3 do M9 (GK #41 P3-GK3/GK5).
-- D-24 / M10A-01..05. Dados 100% sintéticos.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(126);

-- ---------------------------------------------------------------- fixtures (como postgres)
-- A, B, C, D usuários (A–B e A–C com match; D de fora) · O dono e G gerente e F funcionário do R1 · O2 dono do R2
-- Z admin · R1, R2 ativos, R3 inativo
insert into auth.users (id, email) values
  ('c1000000-0000-4000-8000-00000000000a', 'm10a-a@example.test'), ('c1000000-0000-4000-8000-00000000000b', 'm10a-b@example.test'), ('c1000000-0000-4000-8000-00000000000c', 'm10a-c@example.test'),
  ('c1000000-0000-4000-8000-00000000000d', 'm10a-d@example.test'), ('c1000000-0000-4000-8000-000000000001', 'm10a-o@example.test'), ('c1000000-0000-4000-8000-000000000002', 'm10a-g@example.test'),
  ('c1000000-0000-4000-8000-000000000003', 'm10a-f@example.test'), ('c1000000-0000-4000-8000-000000000004', 'm10a-o2@example.test'), ('c1000000-0000-4000-8000-000000000009', 'm10a-z@example.test');
update public.profiles set status = 'active', display_name = 'Pessoa M10' where id::text like 'c1000000%';
update public.profiles set platform_role = 'restaurant_operator' where id in ('c1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000002', 'c1000000-0000-4000-8000-000000000003', 'c1000000-0000-4000-8000-000000000004');
update public.profiles set platform_role = 'admin' where id = 'c1000000-0000-4000-8000-000000000009';
insert into public.food_profiles (profile_id, cuisines, outing_styles, price_ranges, relationship_intent, intent_confirm_needed)
values ('c1000000-0000-4000-8000-00000000000a', '{nordestina}', '{jantar_romantico}', '{2}', 'ainda_descobrindo', true);
insert into public.matches (user_a, user_b) values
  (least('c1000000-0000-4000-8000-00000000000a'::uuid, 'c1000000-0000-4000-8000-00000000000b'::uuid), greatest('c1000000-0000-4000-8000-00000000000a'::uuid, 'c1000000-0000-4000-8000-00000000000b'::uuid)),
  (least('c1000000-0000-4000-8000-00000000000a'::uuid, 'c1000000-0000-4000-8000-00000000000c'::uuid), greatest('c1000000-0000-4000-8000-00000000000a'::uuid, 'c1000000-0000-4000-8000-00000000000c'::uuid));
insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status) values
  ('c1100000-0000-4000-8000-000000000001', 'Capa Um', 'Boa Viagem', 'Rua de Teste, 1', '{nordestina}', 2, 'active'),
  ('c1100000-0000-4000-8000-000000000002', 'Capa Dois', 'Graças', 'Rua de Teste, 2', '{italiana}', 2, 'active'),
  ('c1100000-0000-4000-8000-000000000003', 'Capa Três', 'Derby', 'Rua de Teste, 3', '{pizza}', 2, 'inactive');
insert into public.restaurant_members (restaurant_id, user_id, role) values
  ('c1100000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001', 'dono'), ('c1100000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000002', 'gerente'), ('c1100000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000003', 'funcionario'), ('c1100000-0000-4000-8000-000000000002', 'c1000000-0000-4000-8000-000000000004', 'dono');
create temp table ref (k text primary key, id uuid, n bigint);
insert into ref (k, id) select 'ab', id from public.matches where user_a = least('c1000000-0000-4000-8000-00000000000a'::uuid, 'c1000000-0000-4000-8000-00000000000b'::uuid) and user_b = greatest('c1000000-0000-4000-8000-00000000000a'::uuid, 'c1000000-0000-4000-8000-00000000000b'::uuid);
insert into ref (k, id) select 'ac', id from public.matches where user_a = least('c1000000-0000-4000-8000-00000000000a'::uuid, 'c1000000-0000-4000-8000-00000000000c'::uuid) and user_b = greatest('c1000000-0000-4000-8000-00000000000a'::uuid, 'c1000000-0000-4000-8000-00000000000c'::uuid);
create temp table snap (k text primary key, v text);
grant select, insert on ref, snap to authenticated, anon;

-- ---------------------------------------------------------------- catálogo e superfície
select is((select count(*)::int from (values
    ('public.mark_match_read(uuid, bigint)'::regprocedure), ('public.get_my_matches()'::regprocedure),
    ('public.restaurant_set_cover(uuid, text)'::regprocedure),
    ('public.admin_moderate_restaurant_cover(uuid, boolean, text)'::regprocedure),
    ('public.get_restaurant_covers(uuid[])'::regprocedure), ('public.get_match_restaurants(uuid)'::regprocedure),
    ('public.get_operator_restaurants()'::regprocedure), ('public.admin_list_restaurants()'::regprocedure),
    ('public.dismiss_intent_confirm()'::regprocedure), ('public.send_icebreaker(uuid, text)'::regprocedure)) f(sig)
  join pg_proc p on p.oid = f.sig
  where p.prosecdef and array_to_string(p.proconfig, ';') = 'search_path=""'
    and not has_function_privilege('anon', p.oid, 'execute')
    and has_function_privilege('authenticated', p.oid, 'execute')
    and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                    where a.grantee = 0 and a.privilege_type = 'EXECUTE')), 10,
  'RPCs novas/reescritas: security definer, search_path vazio, sem PUBLIC/anon, com authenticated');
select ok(not bool_or(has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))
  and bool_and(p.prosecdef and array_to_string(p.proconfig, ';') = 'search_path=""'),
  'auxiliares do sinal: sem execução pelo cliente') from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'private' and p.proname in ('bump_match_signal', 'on_message_signal', 'on_game_signal');
select is((select array_agg(column_name::text order by column_name::text) from information_schema.columns
  where table_schema = 'public' and table_name = 'match_signals'), array['at', 'id', 'kind', 'match_id', 'seq'],
  'sinal sem conteúdo: só id, match, tipo, contador e hora');
select ok(not exists (select 1 from pg_publication_tables where schemaname = 'public'
    and tablename in ('icebreaker_games', 'match_reads', 'restaurant_covers'))
  and (not exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       or exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'
                  and tablename = 'match_signals')),
  'Realtime: só o sinal entra na publicação; jogo, marcas de leitura e capas não');
select results_eq($$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'restaurant-covers' $$,
  $$ values (false, 5242880::bigint, array['image/jpeg', 'image/png', 'image/webp']) $$,
  'bucket restaurant-covers: privado (leitura pela RLS), 5 MB, JPEG/PNG/WebP');
select is((select data_type::text from information_schema.columns where table_schema = 'public' and table_name = 'match_signals'
  and column_name = 'id'), 'uuid', 'id do sinal é uuid aleatório (não revela volume da plataforma)');

-- ---------------------------------------------------------------- lidas / não lidas (M10A-01)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select lives_ok($$ insert into ref (k, n) values ('m1', public.send_message((select id from ref where k = 'ab'), 'Oi, tudo bem?')) $$, 'B manda a 1ª');
select lives_ok($$ insert into ref (k, n) values ('m2', public.send_message((select id from ref where k = 'ab'), 'Bora num caldinho?')) $$, 'B manda a 2ª');
select lives_ok($$ insert into ref (k, n) values ('m3', public.send_message((select id from ref where k = 'ab'), 'Sexta?')) $$, 'B manda a 3ª');
reset role;
select is((select seq from public.match_signals where match_id = (select id from ref where k = 'ab') and kind = 'mensagem'), 3::bigint, 'cada mensagem soma 1 no sinal "mensagem" do match');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select unread_count, has_unread, last_message_at is not null, game_pending_for_me from public.get_my_matches() where match_id = (select id from ref where k = 'ab') $$,
  $$ values (3, true, true, false) $$, 'A tem 3 não lidas de B');
select is(public.mark_match_read((select id from ref where k = 'ab'), (select n from ref where k = 'm2')), (select n from ref where k = 'm2'), 'A lê até a 2ª');
select is((select unread_count from public.get_my_matches() where match_id = (select id from ref where k = 'ab')), 1, 'resta 1 não lida');
select is(public.mark_match_read((select id from ref where k = 'ab'), 1), (select n from ref where k = 'm2'), 'a marca não volta atrás');
select is(public.mark_match_read((select id from ref where k = 'ab'), 9223372036854775807), (select n from ref where k = 'm3'), 'a marca não passa da última mensagem do match');
select results_eq($$ select unread_count, has_unread from public.get_my_matches() where match_id = (select id from ref where k = 'ab') $$,
  $$ values (0, false) $$, 'tudo lido');
select lives_ok($$ insert into ref (k, n) values ('m4', public.send_message((select id from ref where k = 'ab'), 'Fechado!')) $$, 'A responde');
select is((select unread_count from public.get_my_matches() where match_id = (select id from ref where k = 'ab')), 0, 'a própria mensagem não conta como não lida');
select results_eq($$ select last_message_body, last_message_mine from public.get_my_matches() where match_id = (select id from ref where k = 'ab') $$,
  $$ values ('Fechado!'::text, true) $$, 'lista traz a última mensagem (UX4-OQ-02)');
select results_eq($$ select match_id, last_read_message_id from public.match_reads $$,
  $$ select (select id from ref where k = 'ab'), (select n from ref where k = 'm3') $$, 'A lê só a própria marca');
select throws_ok($$ insert into public.match_reads (match_id, profile_id, last_read_message_id) values ((select id from ref where k = 'ab'), 'c1000000-0000-4000-8000-00000000000a', 0) $$,
  '42501', null, 'sem escrita direta na marca');
select throws_ok($$ update public.match_reads set last_read_message_id = 0 $$, '42501', null, 'sem edição direta da marca');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select is((select count(*)::int from public.match_reads), 0, 'B não vê a marca de A (sem confirmação de leitura)');
select results_eq($$ select unread_count, has_unread from public.get_my_matches() where match_id = (select id from ref where k = 'ab') $$,
  $$ values (1, true) $$, 'B tem 1 não lida (a de A), pela própria marca');
select results_eq($$ select last_message_body, last_message_mine from public.get_my_matches() where match_id = (select id from ref where k = 'ab') $$,
  $$ values ('Fechado!'::text, false) $$, 'para B, a última é de A');
insert into snap select 'b_view', (select row(m.*)::text from public.get_my_matches() m where m.match_id = (select id from ref where k = 'ab'));
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is(public.mark_match_read((select id from ref where k = 'ab')), (select n from ref where k = 'm4'), 'A marca tudo (sem p_up_to)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select is((select row(m.*)::text from public.get_my_matches() m where m.match_id = (select id from ref where k = 'ab')), (select v from snap where k = 'b_view'),
  'a visão de B não muda quando A lê (nenhum dado de leitura do outro)');
reset role;
select is((select seq from public.match_signals where match_id = (select id from ref where k = 'ab') and kind = 'mensagem'), 4::bigint, 'marcar como lida não emite sinal (só a mensagem de A emitiu)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
select throws_ok($$ select public.mark_match_read((select id from ref where k = 'ab')) $$, '42501', 'no active match', 'quem não é do match não marca');
select is((select count(*)::int from public.match_signals), 0, 'quem não é do match não vê sinais');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select public.mark_match_read((select id from ref where k = 'ab')) $$, '42501', null, 'operador não usa a marca de leitura');
reset role;
set local role anon;
select throws_ok($$ select public.mark_match_read((select id from ref where k = 'ab')) $$, '42501', null, 'anon: mark_match_read');
select throws_ok($$ select * from public.match_signals $$, '42501', null, 'anon: sem leitura do sinal');
reset role;
insert into public.messages (match_id, sender_id, body) select (select id from ref where k = 'ac'), 'c1000000-0000-4000-8000-00000000000c', 'msg ' || i from generate_series(1, 120) i;
select is((select seq from public.match_signals where match_id = (select id from ref where k = 'ac') and kind = 'mensagem'), 120::bigint, 'sinal por mensagem também em lote');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is((select unread_count from public.get_my_matches() where match_id = (select id from ref where k = 'ac')), 99, 'contagem com teto de 99');
select is((select count(*)::int from public.match_signals), 2, 'A vê o sinal dos seus dois matches');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select results_eq($$ select match_id, kind from public.match_signals $$, $$ select (select id from ref where k = 'ac'), 'mensagem'::text $$,
  'C vê só o sinal do próprio match');

-- ---------------------------------------------------------------- sinal do jogo (M10A-02)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select lives_ok($$ insert into ref (k, id) values ('g1', public.send_icebreaker((select id from ref where k = 'ab'), 'pimenta')) $$, 'A manda pergunta');
reset role;
select is((select seq from public.match_signals where match_id = (select id from ref where k = 'ab') and kind = 'jogo'), 1::bigint, 'pergunta nova emite sinal');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select is((select game_pending_for_me from public.get_my_matches() where match_id = (select id from ref where k = 'ab')), true, 'B: pergunta esperando a resposta dele');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is(public.answer_icebreaker((select id from ref where k = 'g1'), 'Até a malagueta'), 'aberta', 'A responde primeiro');
reset role;
select is((select seq from public.match_signals where match_id = (select id from ref where k = 'ab') and kind = 'jogo'), 1::bigint, 'resposta que não revela não emite sinal');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select is(public.answer_icebreaker((select id from ref where k = 'g1'), 'Só a do reino'), 'revelada', 'B responde e revela');
select is((select game_pending_for_me from public.get_my_matches() where match_id = (select id from ref where k = 'ab')), false, 'nada mais esperando B');
reset role;
select is((select seq from public.match_signals where match_id = (select id from ref where k = 'ab') and kind = 'jogo'), 2::bigint, 'revelação emite sinal');
-- C em revisão: a resposta dele fica pendente (não revela)
insert into private.moderation_review (profile_id, review_until) values ('c1000000-0000-4000-8000-00000000000c', now() + interval '30 days');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select lives_ok($$ insert into ref (k, id) values ('g2', public.send_icebreaker((select id from ref where k = 'ac'), 'tempero')) $$, 'A manda pergunta para C');
reset role;
insert into snap select 'ac_jogo', row(seq, at)::text from public.match_signals where match_id = (select id from ref where k = 'ac') and kind = 'jogo';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is(public.answer_icebreaker((select id from ref where k = 'g2'), 'Cominho'), 'aberta', 'A responde (normal, primeiro)');
reset role;
select is((select row(seq, at)::text from public.match_signals where match_id = (select id from ref where k = 'ac') and kind = 'jogo'), (select v from snap where k = 'ac_jogo'),
  'resposta normal sem revelação: sinal intocado (contador e hora)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select is(public.answer_icebreaker((select id from ref where k = 'g2'), 'Coentro sempre'), 'aberta', 'C responde, mas fica pendente');
reset role;
select is((select row(seq, at)::text from public.match_signals where match_id = (select id from ref where k = 'ac') and kind = 'jogo'), (select v from snap where k = 'ac_jogo'),
  'resposta pendente: sinal intocado (contador e hora) — igual a quem ainda não respondeu');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select status, other_answer from public.get_icebreaker_games((select id from ref where k = 'ac')) where game_id = (select id from ref where k = 'g2') $$,
  $$ values ('aguardando'::text, null::text) $$, 'A segue vendo "aguardando"');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('jogo_resposta', (select id from ref where k = 'g2'), false, null, 'c1000000-0000-4000-8000-00000000000c') $$, 'admin libera a resposta de C');
reset role;
select is((select seq from public.match_signals where match_id = (select id from ref where k = 'ac') and kind = 'jogo'),
  (select (string_to_array(trim(both '()' from v), ','))[1]::bigint + 1 from snap where k = 'ac_jogo'),
  'a revelação após a liberação emite 1 sinal (como uma resposta que chegou depois)');
-- GK #41 P3-GK5: revelada → ocultar resposta → aguardando, dos dois lados
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('jogo_resposta', (select id from ref where k = 'g1'), true, 'ofensivo', 'c1000000-0000-4000-8000-00000000000b') $$, 'admin oculta a resposta revelada de B');
reset role;
select is((select seq from public.match_signals where match_id = (select id from ref where k = 'ab') and kind = 'jogo'), 3::bigint, 'revelação desfeita emite sinal');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select results_eq($$ select status, my_answer, other_answer from public.get_icebreaker_games((select id from ref where k = 'ab')) where game_id = (select id from ref where k = 'g1') $$,
  $$ values ('aguardando'::text, 'Até a malagueta'::text, null::text) $$, 'A: volta a "aguardando", sem a resposta de B');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select results_eq($$ select status, my_answer, other_answer from public.get_icebreaker_games((select id from ref where k = 'ab')) where game_id = (select id from ref where k = 'g1') $$,
  $$ values ('aguardando'::text, 'Só a do reino'::text, null::text) $$, 'B: vê a própria como enviada e não vê mais a de A');
select lives_ok($$ insert into ref (k, id) values ('g3', public.send_icebreaker((select id from ref where k = 'ab'), 'tempero')) $$, 'B manda pergunta');
reset role;
select is((select seq from public.match_signals where match_id = (select id from ref where k = 'ab') and kind = 'jogo'), 4::bigint, 'pergunta de B emite sinal');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is(public.answer_icebreaker((select id from ref where k = 'g3'), 'Alho'), 'aberta', 'A responde a de B');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('jogo_resposta', (select id from ref where k = 'g3'), true, 'teste', 'c1000000-0000-4000-8000-00000000000a') $$, 'admin oculta resposta não revelada');
reset role;
select is((select seq from public.match_signals where match_id = (select id from ref where k = 'ab') and kind = 'jogo'), 4::bigint, 'ocultar resposta não revelada não emite sinal (o outro não via nada)');
-- GK #41 P3-GK3: jogo ocultado inteiro não conta como "aberta" para quem enviou
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select throws_ok($$ select public.send_icebreaker((select id from ref where k = 'ab'), 'como_cafe') $$, 'P0001', 'game_limit', 'B tem uma aberta');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select lives_ok($$ select public.admin_moderate_content('jogo', (select id from ref where k = 'g3'), true, 'pergunta usada para assédio') $$, 'admin oculta o jogo inteiro');
reset role;
select is((select seq from public.match_signals where match_id = (select id from ref where k = 'ab') and kind = 'jogo'), 5::bigint, 'jogo ocultado emite sinal (some para os dois)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select lives_ok($$ select public.send_icebreaker((select id from ref where k = 'ab'), 'como_cafe') $$, 'jogo oculto não trava nova pergunta (P3-GK3)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is((select count(*)::int from public.get_icebreaker_games((select id from ref where k = 'ab')) where game_id = (select id from ref where k = 'g3')), 0, 'jogo oculto some para A');
select lives_ok($$ select public.block_user('c1000000-0000-4000-8000-00000000000b') $$, 'A bloqueia B');
select is((select count(*)::int from public.match_signals where match_id = (select id from ref where k = 'ab')), 0, 'match encerrado: sinal some para A');
select throws_ok($$ select public.mark_match_read((select id from ref where k = 'ab')) $$, '42501', 'no active match', 'match encerrado: sem marca');

-- ---------------------------------------------------------------- capa do restaurante (M10A-03)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$ insert into storage.objects (bucket_id, name, metadata) values ('restaurant-covers', 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000001.jpg', '{"size":20480}') $$,
  'dono envia capa na pasta do próprio restaurante');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('restaurant-covers', 'c1100000-0000-4000-8000-000000000001/capa.jpg') $$,
  '42501', null, 'nome fora do padrão é recusado');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('restaurant-covers', 'c1100000-0000-4000-8000-000000000002/c1200000-0000-4000-8000-000000000009.jpg') $$,
  '42501', null, 'pasta de outro restaurante é recusada');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('restaurant-covers', 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000008.jpg') $$,
  '42501', null, 'funcionário não envia capa');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select lives_ok($$ insert into storage.objects (bucket_id, name, metadata) values ('restaurant-covers', 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000002.jpg', '{"size":20480}') $$,
  'gerente envia capa');
reset role;
insert into storage.objects (bucket_id, name, metadata) values
  ('restaurant-covers', 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000003.png', '{"size":10}'),
  ('restaurant-covers', 'c1100000-0000-4000-8000-000000000002/c1200000-0000-4000-8000-000000000004.jpg', '{"size":20480}'),
  ('restaurant-covers', 'c1100000-0000-4000-8000-000000000003/c1200000-0000-4000-8000-000000000005.jpg', '{"size":20480}');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is(public.restaurant_set_cover('c1100000-0000-4000-8000-000000000001', 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000001.jpg'), null::text, 'dono define a capa');
select is(public.restaurant_set_cover('c1100000-0000-4000-8000-000000000001', 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000001.jpg'), null::text, 'repetir é no-op');
select throws_ok($$ select public.restaurant_set_cover('c1100000-0000-4000-8000-000000000001', 'c1100000-0000-4000-8000-000000000002/c1200000-0000-4000-8000-000000000004.jpg') $$, 'P0001', 'invalid_photo_path', 'caminho de outro restaurante');
select throws_ok($$ select public.restaurant_set_cover('c1100000-0000-4000-8000-000000000001', 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000007.jpg') $$, 'P0001', 'photo_not_uploaded', 'arquivo não enviado');
select throws_ok($$ select public.restaurant_set_cover('c1100000-0000-4000-8000-000000000001', 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000003.png') $$, 'P0001', 'photo_too_small', 'arquivo pequeno demais');
select throws_ok($$ select public.restaurant_set_cover('c1100000-0000-4000-8000-000000000002', 'c1100000-0000-4000-8000-000000000002/c1200000-0000-4000-8000-000000000004.jpg') $$, 'P0001', 'not_allowed', 'dono do R1 não mexe no R2');
select throws_ok($$ select public.restaurant_set_cover(gen_random_uuid(), null) $$, 'P0001', 'not_allowed', 'id inexistente: not_allowed, sem revelar existência (GK #47 P3-2)');
select throws_ok($$ select public.restaurant_set_cover('c1100000-0000-4000-8000-000000000003', null) $$, 'P0001', 'not_allowed', 'restaurante inativo de outro dono: not_allowed');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select throws_ok($$ select public.restaurant_set_cover('c1100000-0000-4000-8000-000000000001', null) $$, 'P0001', 'not_allowed', 'funcionário não mexe na capa');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select throws_ok($$ select public.restaurant_set_cover('c1100000-0000-4000-8000-000000000001', null) $$, 'P0001', 'not_allowed', 'usuário do app não mexe na capa');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000002","role":"authenticated"}', true);
select is(public.restaurant_set_cover('c1100000-0000-4000-8000-000000000001', 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000002.jpg'), 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000001.jpg', 'gerente troca e recebe a anterior');
-- DELETE direto exige o GUC do Storage (como nas suítes 02/07/09); a política vale do mesmo jeito
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000003","role":"authenticated"}', true);
select set_config('storage.allow_delete_query', 'true', true);
select lives_ok($$ delete from storage.objects where bucket_id = 'restaurant-covers' and name = 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000003.png' $$, 'funcionário tenta apagar arquivo fora de uso');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000004","role":"authenticated"}', true);
select lives_ok($$ delete from storage.objects where bucket_id = 'restaurant-covers' and name = 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000003.png' $$, 'dono de outro restaurante tenta apagar');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$ delete from storage.objects where bucket_id = 'restaurant-covers' and name = 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000002.jpg' $$, 'dono tenta apagar a capa em uso');
select lives_ok($$ delete from storage.objects where bucket_id = 'restaurant-covers' and name = 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000001.jpg' $$, 'dono apaga a antiga');
reset role;
select results_eq($$ select name from storage.objects where bucket_id = 'restaurant-covers' and name like 'c1100000-0000-4000-8000-000000000001/%' order by name $$,
  $$ values ('c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000002.jpg'), ('c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000003.png') $$, 'só o dono/gerente apaga, e só arquivo fora de uso');
select ok(not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
    and policyname like 'restaurant_covers%' and cmd = 'UPDATE'), 'sem política de UPDATE (sem sobrescrever)');
insert into public.restaurant_covers (restaurant_id, path) values ('c1100000-0000-4000-8000-000000000002', 'c1100000-0000-4000-8000-000000000002/c1200000-0000-4000-8000-000000000004.jpg'), ('c1100000-0000-4000-8000-000000000003', 'c1100000-0000-4000-8000-000000000003/c1200000-0000-4000-8000-000000000005.jpg');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select results_eq($$ select restaurant_id, cover_path from public.get_restaurant_covers(array['c1100000-0000-4000-8000-000000000001', 'c1100000-0000-4000-8000-000000000002', 'c1100000-0000-4000-8000-000000000003']::uuid[]) order by restaurant_id $$,
  $$ values ('c1100000-0000-4000-8000-000000000001'::uuid, 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000002.jpg'::text), ('c1100000-0000-4000-8000-000000000002'::uuid, 'c1100000-0000-4000-8000-000000000002/c1200000-0000-4000-8000-000000000004.jpg'::text) $$, 'app: capas só de restaurantes ativos');
select throws_ok($$ select * from public.get_restaurant_covers(array(select gen_random_uuid() from generate_series(1, 101))) $$,
  'P0001', 'invalid_value', 'até 100 ids por chamada');
select is((select cover_path from public.get_match_restaurants((select id from ref where k = 'ac')) where restaurant_id = 'c1100000-0000-4000-8000-000000000001'), 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000002.jpg',
  'restaurantes do match trazem a capa');
select throws_ok($$ select * from public.restaurant_covers $$, '42501', null, 'sem leitura direta da tabela de capas');
select results_eq($$ select name from storage.objects where bucket_id = 'restaurant-covers' order by name $$,
  $$ values ('c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000002.jpg'), ('c1100000-0000-4000-8000-000000000002/c1200000-0000-4000-8000-000000000004.jpg') $$, 'usuário só alcança arquivos que são capa atual de restaurante ativo (sem órfão, sem inativo)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select results_eq($$ select cover_path, cover_hidden, cover_hidden_reason from public.get_operator_restaurants() where restaurant_id = 'c1100000-0000-4000-8000-000000000001' $$,
  $$ values ('c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000002.jpg'::text, false, null::text) $$, 'painel: capa atual');
select throws_ok($$ select public.admin_moderate_restaurant_cover('c1100000-0000-4000-8000-000000000001', true, 'x') $$, 'P0001', 'not_allowed', 'dono não modera');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select throws_ok($$ select public.admin_moderate_restaurant_cover('c1100000-0000-4000-8000-000000000001', true, '  ') $$, 'P0001', 'invalid_reason', 'ocultar exige motivo');
select throws_ok($$ select public.restaurant_set_cover(gen_random_uuid(), null) $$, 'P0001', 'restaurant_not_found', 'admin: id inexistente → restaurant_not_found');
select is(public.admin_moderate_restaurant_cover('c1100000-0000-4000-8000-000000000001', true, 'Imagem com contato'), 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000002.jpg', 'admin oculta e recebe o arquivo para apagar');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select results_eq($$ select cover_path, cover_hidden, cover_hidden_reason from public.get_operator_restaurants() where restaurant_id = 'c1100000-0000-4000-8000-000000000001' $$,
  $$ values (null::text, true, 'Imagem com contato'::text) $$, 'painel: capa oculta, com motivo');
select throws_ok($$ select public.restaurant_set_cover('c1100000-0000-4000-8000-000000000001', 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000002.jpg') $$, 'P0001', 'cover_hidden', 'com a capa oculta, não põe outra');
select throws_ok($$ insert into storage.objects (bucket_id, name) values ('restaurant-covers', 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000006.jpg') $$,
  '42501', null, 'com a capa oculta, não envia arquivo');
select is(public.restaurant_set_cover('c1100000-0000-4000-8000-000000000001', null), null::text, 'remover com a capa oculta é no-op');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select is((select count(*)::int from public.get_restaurant_covers(array['c1100000-0000-4000-8000-000000000001']::uuid[])), 0, 'app: capa oculta some');
select is((select count(*)::int from storage.objects where bucket_id = 'restaurant-covers' and name like 'c1100000-0000-4000-8000-000000000001/%'), 0,
  'arquivo da capa oculta fica inalcançável na hora (sem depender de apagar)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select is((select count(*)::int from storage.objects where bucket_id = 'restaurant-covers' and name = 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000002.jpg'), 1,
  'o restaurante ainda vê o próprio arquivo (para apagar)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select results_eq($$ select cover_path, cover_hidden_reason from public.admin_list_restaurants() where restaurant_id = 'c1100000-0000-4000-8000-000000000001' $$,
  $$ values (null::text, 'Imagem com contato'::text) $$, 'admin vê a capa oculta e o motivo');
select is(public.admin_moderate_restaurant_cover('c1100000-0000-4000-8000-000000000001', false), null::text, 'admin reexibe (libera nova capa)');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select lives_ok($$ insert into storage.objects (bucket_id, name, metadata) values ('restaurant-covers', 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000006.jpg', '{"size":20480}') $$,
  'depois de reexibir, envia de novo');
select is(public.restaurant_set_cover('c1100000-0000-4000-8000-000000000001', 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000006.jpg'), null::text, 'e define a nova capa');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select results_eq($$ select name from storage.objects where bucket_id = 'restaurant-covers' and name like 'c1100000-0000-4000-8000-000000000001/%' $$,
  $$ values ('c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000006.jpg') $$, 'depois da troca, só a capa nova é alcançável');
set local role anon;
select is((select count(*)::int from storage.objects where bucket_id = 'restaurant-covers'), 0, 'anon não alcança nenhuma capa');
reset role;
select results_eq($$ select action, actor_id from public.audit_log where entity = 'restaurants' and entity_id = 'c1100000-0000-4000-8000-000000000001' and action like 'restaurant_cover%' order by id $$,
  $$ values ('restaurant_cover_set'::text, 'c1000000-0000-4000-8000-000000000001'::uuid), ('restaurant_cover_set', 'c1000000-0000-4000-8000-000000000002'), ('restaurant_cover_hidden', 'c1000000-0000-4000-8000-000000000009'),
    ('restaurant_cover_unhidden', 'c1000000-0000-4000-8000-000000000009'), ('restaurant_cover_set', 'c1000000-0000-4000-8000-000000000001') $$, 'toda troca da capa é auditada (no-op não)');
select is((select (metadata->>'photo_removed')::boolean from public.audit_log where action = 'restaurant_cover_hidden' and entity_id = 'c1100000-0000-4000-8000-000000000001'), true,
  'auditoria da ocultação registra a remoção');
select results_eq($$ select metadata->>'old_path', metadata->>'new_path' from public.audit_log
    where entity_id = 'c1100000-0000-4000-8000-000000000001' and action in ('restaurant_cover_set', 'restaurant_cover_removed') order by id $$,
  $$ values (null::text, 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000001.jpg'::text), ('c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000001.jpg', 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000002.jpg'), (null, 'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000006.jpg') $$,
  'auditoria da capa grava o caminho anterior e o novo');
select is((select metadata->>'path' from public.audit_log where action = 'restaurant_cover_hidden' and entity_id = 'c1100000-0000-4000-8000-000000000001'),
  'c1100000-0000-4000-8000-000000000001/c1200000-0000-4000-8000-000000000002.jpg', 'auditoria da ocultação grava o caminho retirado');

-- ---------------------------------------------------------------- "Confirme sua intenção" uma vez só (D-24)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is((public.get_my_profile_extras() ->> 'intent_confirm_needed')::boolean, true, 'A precisa confirmar');
select lives_ok($$ select public.dismiss_intent_confirm() $$, 'A fecha no X');
select is((public.get_my_profile_extras() ->> 'intent_confirm_needed')::boolean, false, 'não aparece de novo');
select lives_ok($$ select public.dismiss_intent_confirm() $$, 'fechar de novo é idempotente');
reset role;
select results_eq($$ select relationship_intent::text, intent_confirm_needed from public.food_profiles where profile_id = 'c1000000-0000-4000-8000-00000000000a' $$,
  $$ values ('ainda_descobrindo'::text, false) $$, 'fechar não muda a intenção');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select public.dismiss_intent_confirm() $$, '42501', null, 'operador não usa');
reset role;
set local role anon;
select throws_ok($$ select public.dismiss_intent_confirm() $$, '42501', null, 'anon: dismiss_intent_confirm');
reset role;

select * from finish();
rollback;
