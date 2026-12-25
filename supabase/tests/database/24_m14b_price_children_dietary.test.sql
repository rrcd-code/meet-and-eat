-- M14-B (pgTAP): faixas de preço múltiplas (D-42, R-P1), score só com as duas faixas visíveis (R-P5, D-49 Q1),
-- restaurantes do match pela faixa e pelas restrições de quem vê (D47-01, D48-01), 5 restrições e 5 tags (D-43),
-- filhos em 6 opções com children_review (D-44, D47-02, §5.2) e recusa clara a gravações de build antigo (D-49 Q4).
-- Critérios: M14-01 (banco), 04–10, 11a, 12–15, 21, 24, 24a, 24b. A conversão das 15 combinações (M14-20, M14-23)
-- está no teste de upgrade (supabase/tests/upgrade/m14b_upgrade.sh).
-- Migration: 20261225000000_m14b_price_children_dietary.sql. Dados 100% sintéticos.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(139);

create function pg_temp.login(p_uid text) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;
-- erro (sqlstate + mensagem) de um comando, ou nulo se ele passou
create function pg_temp.err(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlstate || ' ' || sqlerrm;
end;
$$;
create function pg_temp.score(a text, b text) returns int language sql as $$
  select (private.compute_score(a::uuid, b::uuid)->>'score')::int;
$$;
create function pg_temp.reasons(a text, b text) returns jsonb language sql as $$
  select private.compute_score(a::uuid, b::uuid)->'reasons';
$$;
-- lista de restaurantes do match A–B lida pela pessoa logada
create function pg_temp.rest() returns text language sql as $$
  select coalesce(string_agg(name, ',' order by name), '') from public.get_match_restaurants('e1440000-0000-4000-8000-000000000001');
$$;

-- ---------------------------------------------------------------- fixtures (como postgres)
-- A ativa (01) · B ativo (02), match com A · S suspensa (03) · X banida (04) · O em cadastro (05) · AD admin (09)
insert into auth.users (id, email)
select ('e1400000-0000-4000-8000-0000000000' || n)::uuid, 'm14b-' || n || '@example.test'
from unnest(array['01', '02', '03', '04', '05', '09']) n;
update public.profiles set status = 'active', display_name = 'Pessoa M14B' where id::text like 'e1400000%';
update public.profiles set status = 'pending_onboarding' where id = 'e1400000-0000-4000-8000-000000000005';
update public.profiles set platform_role = 'admin' where id = 'e1400000-0000-4000-8000-000000000009';
insert into public.consents (profile_id, type, version)
select id, 'genero_preferencia', 'v1' from public.profiles where id::text like 'e1400000%';
update public.profile_private set birth_date = '1995-01-01', radius_km = 10, lat_rounded = -8.12, lng_rounded = -34.90,
  gender = 'homem', seeking = '{mulher}' where profile_id::text like 'e1400000%';
update public.profile_private set gender = 'mulher', seeking = '{homem}' where profile_id = 'e1400000-0000-4000-8000-000000000001';
-- A e B sem nada em comum fora preço e distância: score = preço (10) + distância (5), ou só distância renormalizada
insert into public.food_profiles (profile_id, cuisines, outing_styles, price_ranges, relationship_intent) values
  ('e1400000-0000-4000-8000-000000000001', '{japonesa,nordestina,italiana}', '{boteco}', '{2}', 'casual'),
  ('e1400000-0000-4000-8000-000000000002', '{pizza,arabe,frutos_do_mar}', '{brunch}', '{4}', 'namoro_serio'),
  ('e1400000-0000-4000-8000-000000000003', '{japonesa,nordestina,italiana}', '{boteco}', '{3,1}', 'casual'),
  ('e1400000-0000-4000-8000-000000000004', '{japonesa,nordestina,italiana}', '{boteco}', '{2}', 'casual'),
  ('e1400000-0000-4000-8000-000000000005', '{japonesa,nordestina,italiana}', '{boteco}', null, 'casual');
insert into public.availability (profile_id, weekday, period) values
  ('e1400000-0000-4000-8000-000000000001', 5, 'noite'), ('e1400000-0000-4000-8000-000000000002', 1, 'manha'),
  ('e1400000-0000-4000-8000-000000000003', 5, 'noite'), ('e1400000-0000-4000-8000-000000000004', 5, 'noite'),
  ('e1400000-0000-4000-8000-000000000005', 5, 'noite');
insert into storage.objects (bucket_id, name)
select 'profile-photos', 'e1400000-0000-4000-8000-0000000000' || n || '/a.jpg' from unnest(array['01', '02', '03', '04', '05']) n;
insert into public.profile_photos (profile_id, path, position)
select ('e1400000-0000-4000-8000-0000000000' || n)::uuid, 'e1400000-0000-4000-8000-0000000000' || n || '/a.jpg', 0
from unnest(array['01', '02', '03', '04', '05']) n;
insert into public.profile_food_visibility (profile_id, visible_fields)
select id, '{common_favorites,common_slots,cuisines,outing_styles}' from public.profiles where id::text like 'e1400000%'
on conflict (profile_id) do update set visible_fields = excluded.visible_fields;
insert into public.profile_details (profile_id, children_plans, children_review) values
  ('e1400000-0000-4000-8000-000000000003', 'nao_quero', 'tinha_nao'),
  ('e1400000-0000-4000-8000-000000000004', 'quero', null);
insert into public.matches (id, user_a, user_b) values ('e1440000-0000-4000-8000-000000000001',
  least('e1400000-0000-4000-8000-000000000001'::uuid, 'e1400000-0000-4000-8000-000000000002'::uuid),
  greatest('e1400000-0000-4000-8000-000000000001'::uuid, 'e1400000-0000-4000-8000-000000000002'::uuid));
insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, dietary_options, status) values
  ('e1420000-0000-4000-8000-000000000001', 'M14B Dois', 'Boa Viagem', 'Rua de Teste, 1', '{japonesa}', 2, '{}', 'active'),
  ('e1420000-0000-4000-8000-000000000002', 'M14B Dois Vegano', 'Boa Viagem', 'Rua de Teste, 2', '{japonesa}', 2,
   '{vegano,sem_acucar}', 'active'),
  ('e1420000-0000-4000-8000-000000000003', 'M14B Quatro', 'Boa Viagem', 'Rua de Teste, 3', '{pizza}', 4, '{}', 'active'),
  ('e1420000-0000-4000-8000-000000000004', 'M14B Um', 'Boa Viagem', 'Rua de Teste, 4', '{pizza}', 1, '{}', 'active');
-- o CI roda o seed antes dos testes: só os restaurantes deste arquivo ficam ativos (a lista do match tem limite 3)
update public.restaurants set status = 'inactive' where id::text not like 'e1420000%' and status = 'active';
update public.profiles set status = 'suspended' where id = 'e1400000-0000-4000-8000-000000000003';
update public.profiles set status = 'banned' where id = 'e1400000-0000-4000-8000-000000000004';
create temp table sc (k text primary key, v int, r jsonb);
grant select, insert on sc to authenticated;

-- ---------------------------------------------------------------- estrutura e privilégios
select ok((select bool_and(prosecdef and array_to_string(proconfig, ';') = 'search_path=""') from pg_proc
           where oid in ('public.set_my_price_ranges(smallint[])'::regprocedure, 'public.confirm_children_plans(text)'::regprocedure)),
  'RPCs novas: security definer com search_path vazio');
select ok(has_function_privilege('authenticated', 'public.set_my_price_ranges(smallint[])', 'execute')
  and has_function_privilege('authenticated', 'public.confirm_children_plans(text)', 'execute')
  and not has_function_privilege('anon', 'public.set_my_price_ranges(smallint[])', 'execute')
  and not has_function_privilege('anon', 'public.confirm_children_plans(text)', 'execute'),
  'RPCs novas: authenticated executa, anon não');
select is((select format_type(atttypid, atttypmod) from pg_attribute
           where attrelid = 'public.food_profiles'::regclass and attname = 'price_ranges' and not attisdropped),
  'smallint[]', 'M14-11a: food_profiles.price_ranges é smallint[]');
select ok(not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'food_profiles'
                      and column_name = 'price_range'), 'M14-11a: food_profiles.price_range não existe');
select ok(exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'restaurants'
                  and column_name = 'price_range'), 'M14-11: restaurants.price_range continua (uma faixa por restaurante)');
select ok(not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'profile_details'
                      and column_name = 'has_children'), 'M14-20/24: profile_details.has_children não existe');
select ok(has_column_privilege('authenticated', 'public.food_profiles', 'price_ranges', 'insert')
  and has_column_privilege('authenticated', 'public.food_profiles', 'price_ranges', 'update')
  and has_column_privilege('authenticated', 'public.food_profiles', 'price_ranges', 'select'),
  'grant de coluna trocado para price_ranges');
select ok(not has_column_privilege('authenticated', 'public.profile_details', 'children_review', 'select')
  and not has_column_privilege('anon', 'public.profile_details', 'children_review', 'select'),
  'M14-24a: children_review não é legível direto (só por get_my_profile_extras)');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public', 'private') and p.prosrc ~ 'has_children'), 0,
  'M14-24: nenhuma função cita has_children');

-- ---------------------------------------------------------------- M14-01: faixa de 1 a 4 valores (escrita direta)
set local role authenticated;
select pg_temp.login('e1400000-0000-4000-8000-000000000001');
select throws_ok($$ update public.food_profiles set price_ranges = '{}' where profile_id = (select auth.uid()) $$,
  '22023', null, 'M14-01: lista vazia é recusada');
select throws_ok($$ update public.food_profiles set price_ranges = '{0}' where profile_id = (select auth.uid()) $$,
  '23514', null, 'M14-01: faixa 0 é recusada');
select throws_ok($$ update public.food_profiles set price_ranges = '{5}' where profile_id = (select auth.uid()) $$,
  '23514', null, 'M14-01: faixa 5 é recusada');
select throws_ok($$ update public.food_profiles set price_ranges = '{2,2}' where profile_id = (select auth.uid()) $$,
  '22023', null, 'M14-01: faixa repetida é recusada');
select throws_ok($$ update public.food_profiles set price_ranges = '{2,null}' where profile_id = (select auth.uid()) $$,
  '22023', null, 'M14-01: nulo dentro da lista é recusado');
select throws_ok($$ update public.food_profiles set price_ranges = '{{1,2}}' where profile_id = (select auth.uid()) $$,
  '22023', null, 'M14-01: matriz de 2 dimensões é recusada');
select lives_ok($$ update public.food_profiles set price_ranges = '{3,1}' where profile_id = (select auth.uid()) $$,
  'M14-01: duas faixas são aceitas');
select is((select price_ranges from public.food_profiles), '{1,3}'::smallint[], 'M14-01: a lista é gravada ordenada');

-- ---------------------------------------------------------------- set_my_price_ranges (troca rápida)
select throws_ok($$ select public.set_my_price_ranges('{}') $$, 'P0001', 'invalid_option', 'RPC: lista vazia recusada');
select throws_ok($$ select public.set_my_price_ranges('{0}') $$, 'P0001', 'invalid_option', 'RPC: faixa 0 recusada');
select throws_ok($$ select public.set_my_price_ranges('{5}') $$, 'P0001', 'invalid_option', 'RPC: faixa 5 recusada');
select throws_ok($$ select public.set_my_price_ranges('{1,1}') $$, 'P0001', 'invalid_option', 'RPC: repetida recusada');
select throws_ok($$ select public.set_my_price_ranges(null) $$, 'P0001', 'invalid_option', 'RPC: nulo recusado');
select throws_ok($$ select public.set_my_price_ranges('{1,null}') $$, 'P0001', 'invalid_option', 'RPC: nulo na lista recusado');
select is(public.set_my_price_ranges('{4,2}'), '{2,4}'::smallint[], 'M14-03: a RPC grava e devolve a lista ordenada');
select is((select price_ranges from public.food_profiles), '{2,4}'::smallint[],
  'M14-03: a troca rápida grava a mesma faixa que a edição lê (um dado só)');
select is(public.set_my_price_ranges('{2}'), '{2}'::smallint[], 'A volta para $$');

-- M14-10: só conta active
select pg_temp.login('e1400000-0000-4000-8000-000000000003');
select throws_ok($$ select public.set_my_price_ranges('{2}') $$, '42501', null, 'M14-10: suspensa não troca a faixa');
select pg_temp.login('e1400000-0000-4000-8000-000000000004');
select throws_ok($$ select public.set_my_price_ranges('{2}') $$, '42501', null, 'M14-10: banida não troca a faixa');
select pg_temp.login('e1400000-0000-4000-8000-000000000005');
select throws_ok($$ select public.set_my_price_ranges('{2}') $$, '42501', null,
  'M14-10: conta em cadastro usa o cadastro, não a troca rápida');
reset role;
select is((select price_ranges from public.food_profiles where profile_id = 'e1400000-0000-4000-8000-000000000003'),
  '{1,3}'::smallint[], 'M14-10: a faixa da suspensa não mudou');

-- ---------------------------------------------------------------- D-49 Q4: build antigo recebe erro claro
set local role authenticated;
select pg_temp.login('e1400000-0000-4000-8000-000000000001');
select throws_ok($$ update public.food_profiles set price_range = 3 where profile_id = (select auth.uid()) $$,
  '42703', null, 'build antigo: gravar price_range dá erro de coluna inexistente');
select throws_ok($$ insert into public.food_profiles (profile_id, price_range) values ((select auth.uid()), 3)
  on conflict (profile_id) do update set price_range = excluded.price_range $$,
  '42703', null, 'build antigo: upsert com price_range dá erro de coluna inexistente');
select throws_ok($$ select price_range from public.food_profiles $$, '42703', null, 'build antigo: ler price_range dá erro');
select is((select price_ranges from public.food_profiles), '{2}'::smallint[], 'build antigo: a faixa não foi alterada');

-- ---------------------------------------------------------------- M14-04: visibilidade e bloco food
reset role;
select ok((select not ('price_range' = any (visible_fields)) from public.profile_food_visibility
           where profile_id = 'e1400000-0000-4000-8000-000000000005'), 'M14-04: conta nova começa sem a faixa visível');
set local role authenticated;
select pg_temp.login('e1400000-0000-4000-8000-000000000001');
select lives_ok($$ select public.set_my_price_ranges('{1,3}') $$, 'A marca $ e $$$');
select pg_temp.login('e1400000-0000-4000-8000-000000000002');
select ok((select not (f ? 'price_ranges') and not (f ? 'price_range')
           from (select public.get_profile_card('e1400000-0000-4000-8000-000000000001')->'food' f) x),
  'M14-04: faixa oculta não aparece no bloco food');
select pg_temp.login('e1400000-0000-4000-8000-000000000001');
select lives_ok($$ select public.set_food_visibility(array['cuisines', 'price_range']) $$, 'A liga a faixa');
select pg_temp.login('e1400000-0000-4000-8000-000000000002');
select is((select public.get_profile_card('e1400000-0000-4000-8000-000000000001')->'food'->'price_ranges'), '[1, 3]'::jsonb,
  'M14-04: ligada, o bloco food mostra todas as faixas');
select pg_temp.login('e1400000-0000-4000-8000-000000000001');
select lives_ok($$ select public.set_food_visibility(array['cuisines']) $$, 'A desliga a faixa');
select pg_temp.login('e1400000-0000-4000-8000-000000000002');
select ok((select not (public.get_profile_card('e1400000-0000-4000-8000-000000000001')->'food' ? 'price_ranges')),
  'M14-04: desligada, some de novo');
select lives_ok($$ select public.set_my_price_ranges('{4}') $$, 'B fica com $$$$');
select pg_temp.login('e1400000-0000-4000-8000-000000000001');
select lives_ok($$ select public.set_my_price_ranges('{2}') $$, 'A fica com $$');

-- ---------------------------------------------------------------- M14-05: faixa oculta por qualquer lado não pesa
reset role;
-- A mostra a faixa, B não: A troca a própria faixa 4 vezes
update public.profile_food_visibility set visible_fields = '{cuisines,price_range}'
  where profile_id = 'e1400000-0000-4000-8000-000000000001';
update public.profile_food_visibility set visible_fields = '{cuisines}' where profile_id = 'e1400000-0000-4000-8000-000000000002';
update public.food_profiles set price_ranges = '{1}' where profile_id = 'e1400000-0000-4000-8000-000000000001';
insert into sc select 'v1', pg_temp.score('e1400000-0000-4000-8000-000000000001', 'e1400000-0000-4000-8000-000000000002'),
  pg_temp.reasons('e1400000-0000-4000-8000-000000000002', 'e1400000-0000-4000-8000-000000000001');
update public.food_profiles set price_ranges = '{2}' where profile_id = 'e1400000-0000-4000-8000-000000000001';
insert into sc select 'v2', pg_temp.score('e1400000-0000-4000-8000-000000000001', 'e1400000-0000-4000-8000-000000000002'),
  pg_temp.reasons('e1400000-0000-4000-8000-000000000002', 'e1400000-0000-4000-8000-000000000001');
update public.food_profiles set price_ranges = '{3,4}' where profile_id = 'e1400000-0000-4000-8000-000000000001';
insert into sc select 'v3', pg_temp.score('e1400000-0000-4000-8000-000000000001', 'e1400000-0000-4000-8000-000000000002'),
  pg_temp.reasons('e1400000-0000-4000-8000-000000000002', 'e1400000-0000-4000-8000-000000000001');
update public.food_profiles set price_ranges = '{4}' where profile_id = 'e1400000-0000-4000-8000-000000000001';
insert into sc select 'v4', pg_temp.score('e1400000-0000-4000-8000-000000000001', 'e1400000-0000-4000-8000-000000000002'),
  pg_temp.reasons('e1400000-0000-4000-8000-000000000002', 'e1400000-0000-4000-8000-000000000001');
insert into sc select 'r4', pg_temp.score('e1400000-0000-4000-8000-000000000002', 'e1400000-0000-4000-8000-000000000001'), null;
select is((select count(distinct v)::int from sc where k like 'v_'), 1,
  'M14-05: candidato oculto — a troca de faixa de quem vê não muda o score');
select ok((select bool_and(v = (select v from sc where k = 'r4')) from sc where k like 'v_'),
  'M14-05: o score é o mesmo nos dois sentidos');
select ok((select bool_and(not (r::text ~ 'faixa')) from sc where k like 'v_'), 'M14-05: nunca há motivo de preço');
-- agora B mostra e A oculta: B troca a faixa 4 vezes
update public.profile_food_visibility set visible_fields = '{cuisines}' where profile_id = 'e1400000-0000-4000-8000-000000000001';
update public.profile_food_visibility set visible_fields = '{cuisines,price_range}'
  where profile_id = 'e1400000-0000-4000-8000-000000000002';
update public.food_profiles set price_ranges = '{1}' where profile_id = 'e1400000-0000-4000-8000-000000000002';
insert into sc select 'w1', pg_temp.score('e1400000-0000-4000-8000-000000000001', 'e1400000-0000-4000-8000-000000000002'), null;
update public.food_profiles set price_ranges = '{2}' where profile_id = 'e1400000-0000-4000-8000-000000000002';
insert into sc select 'w2', pg_temp.score('e1400000-0000-4000-8000-000000000001', 'e1400000-0000-4000-8000-000000000002'), null;
update public.food_profiles set price_ranges = '{1,2,3}' where profile_id = 'e1400000-0000-4000-8000-000000000002';
insert into sc select 'w3', pg_temp.score('e1400000-0000-4000-8000-000000000001', 'e1400000-0000-4000-8000-000000000002'), null;
update public.food_profiles set price_ranges = '{4}' where profile_id = 'e1400000-0000-4000-8000-000000000002';
insert into sc select 'w4', pg_temp.score('e1400000-0000-4000-8000-000000000001', 'e1400000-0000-4000-8000-000000000002'), null;
select is((select count(distinct v)::int from sc where k like 'w_'), 1,
  'M14-05: quem vê oculta — a troca de faixa do candidato não muda o score');

-- ---------------------------------------------------------------- M14-06 / M14-07: as duas visíveis e renormalização
select is((select v from sc where k = 'w4'), 6, 'M14-07: preço fora do par → só distância, 5 de 90 = 6');
update public.profile_food_visibility set visible_fields = '{cuisines,price_range}'
  where profile_id in ('e1400000-0000-4000-8000-000000000001', 'e1400000-0000-4000-8000-000000000002');
update public.food_profiles set price_ranges = '{2}' where profile_id = 'e1400000-0000-4000-8000-000000000001';
update public.food_profiles set price_ranges = '{2}' where profile_id = 'e1400000-0000-4000-8000-000000000002';
select is(pg_temp.score('e1400000-0000-4000-8000-000000000001', 'e1400000-0000-4000-8000-000000000002'), 15,
  'M14-06: as duas visíveis e mesma faixa → preço cheio (10 + 5)');
select is(pg_temp.reasons('e1400000-0000-4000-8000-000000000001', 'e1400000-0000-4000-8000-000000000002'),
  '["Faixa de preço em comum", "Vocês estão perto"]'::jsonb, 'M14-06: motivo "Faixa de preço em comum"');
update public.food_profiles set price_ranges = '{1,2}' where profile_id = 'e1400000-0000-4000-8000-000000000001';
update public.food_profiles set price_ranges = '{2,3}' where profile_id = 'e1400000-0000-4000-8000-000000000002';
select is(pg_temp.score('e1400000-0000-4000-8000-000000000001', 'e1400000-0000-4000-8000-000000000002'), 15,
  'M14-06: uma faixa em comum entre várias → preço cheio');
update public.food_profiles set price_ranges = '{1}' where profile_id = 'e1400000-0000-4000-8000-000000000001';
update public.food_profiles set price_ranges = '{3,4}' where profile_id = 'e1400000-0000-4000-8000-000000000002';
select is(pg_temp.score('e1400000-0000-4000-8000-000000000001', 'e1400000-0000-4000-8000-000000000002'), 8,
  'M14-06: sem faixa em comum, cai com a menor distância (1 − 2/3 → 3,33 + 5 = 8)');
select is(pg_temp.reasons('e1400000-0000-4000-8000-000000000001', 'e1400000-0000-4000-8000-000000000002'),
  '["Vocês estão perto"]'::jsonb, 'M14-06: sem faixa em comum, sem motivo de preço');
update public.food_profiles set price_ranges = '{4}' where profile_id = 'e1400000-0000-4000-8000-000000000002';
select is(pg_temp.score('e1400000-0000-4000-8000-000000000001', 'e1400000-0000-4000-8000-000000000002'), 5,
  'M14-06: faixas no extremo oposto → preço 0 (só os 5 da distância, sem renormalizar)');
select is(pg_temp.score('e1400000-0000-4000-8000-000000000002', 'e1400000-0000-4000-8000-000000000001'), 5,
  'M14-06: simétrico');
-- pesos só de preço com a faixa fora do par: score 0, sem divisão por zero
update public.app_config set value = '{"gastronomia":0,"estilo_saida":0,"intencao":0,"disponibilidade":0,"preco":10,"distancia":0}'
  where key = 'score_weights';
update public.food_profiles set price_ranges = '{2}' where profile_id = 'e1400000-0000-4000-8000-000000000002';
update public.food_profiles set price_ranges = '{2}' where profile_id = 'e1400000-0000-4000-8000-000000000001';
select is(pg_temp.score('e1400000-0000-4000-8000-000000000001', 'e1400000-0000-4000-8000-000000000002'), 100,
  'M14-06: pesos só de preço, as duas visíveis e mesma faixa → 100');
update public.profile_food_visibility set visible_fields = '{cuisines}' where profile_id = 'e1400000-0000-4000-8000-000000000002';
select is(pg_temp.score('e1400000-0000-4000-8000-000000000001', 'e1400000-0000-4000-8000-000000000002'), 0,
  'M14-07: pesos só de preço com a faixa fora do par → 0 (sem divisão por zero)');
update public.app_config set value = '{"gastronomia":35,"estilo_saida":20,"intencao":15,"disponibilidade":15,"preco":10,"distancia":5}'
  where key = 'score_weights';
update public.profile_food_visibility set visible_fields = '{common_favorites,common_slots,cuisines,outing_styles}'
  where profile_id in ('e1400000-0000-4000-8000-000000000001', 'e1400000-0000-4000-8000-000000000002');

-- ---------------------------------------------------------------- M14-08 / M14-09: restaurantes pela faixa de quem vê
-- A {2}, B {4}; restaurantes: Dois (2), Dois Vegano (2), Quatro (4), Um (1)
update public.food_profiles set price_ranges = '{4}' where profile_id = 'e1400000-0000-4000-8000-000000000002';
set local role authenticated;
select pg_temp.login('e1400000-0000-4000-8000-000000000001');
select is(pg_temp.rest(), 'M14B Dois,M14B Dois Vegano', 'M14-09: A ($$) vê só restaurantes $$');
select pg_temp.login('e1400000-0000-4000-8000-000000000002');
select is(pg_temp.rest(), 'M14B Quatro', 'M14-09/R-P6: B ($$$$) vê outra lista no mesmo match');
select lives_ok($$ select public.set_my_price_ranges('{1,2}') $$, 'B troca para $ e $$');
select is(pg_temp.rest(), 'M14B Dois,M14B Dois Vegano,M14B Um', 'M14-09: B vê as duas faixas');
select pg_temp.login('e1400000-0000-4000-8000-000000000001');
select is(pg_temp.rest(), 'M14B Dois,M14B Dois Vegano', 'M14-08: a troca de B não muda a lista de A');
select lives_ok($$ select public.set_my_price_ranges('{1,2}') $$, 'A troca para $ e $$');
select is(pg_temp.rest(), 'M14B Dois,M14B Dois Vegano,M14B Um', 'M14-09: A vê $ e $$; $$$$ fica fora');
select lives_ok($$ select public.set_my_price_ranges('{2}') $$, 'A volta para $$');

-- ---------------------------------------------------------------- M14-15: restrições só de quem vê (D48-01)
select pg_temp.login('e1400000-0000-4000-8000-000000000002');
insert into sc select 'b0', null, to_jsonb(pg_temp.rest());
select pg_temp.login('e1400000-0000-4000-8000-000000000001');
select throws_ok($$ insert into public.dietary_private (profile_id, restrictions) values ((select auth.uid()), '{pescetariano}') $$,
  '42501', null, 'M14-13: restrição nova exige o consentimento restricoes_alimentares');
select lives_ok($$ insert into public.consents (profile_id, type, version) values ((select auth.uid()), 'restricoes_alimentares', 'v1') $$,
  'A consente');
select lives_ok($$ insert into public.dietary_private (profile_id, restrictions) values ((select auth.uid()), '{vegano}') $$,
  'A marca vegano');
select is(pg_temp.rest(), 'M14B Dois Vegano', 'M14-15: a lista de A só tem restaurantes com vegano');
select pg_temp.login('e1400000-0000-4000-8000-000000000002');
select is(to_jsonb(pg_temp.rest()), (select r from sc where k = 'b0'), 'M14-15: a lista de B não muda quando A marca vegano');
select pg_temp.login('e1400000-0000-4000-8000-000000000001');
select lives_ok($$ update public.dietary_private set restrictions = '{sem_acucar}' where profile_id = (select auth.uid()) $$,
  'M14-12: A marca "Sem açúcar" (chave nova)');
select is(pg_temp.rest(), 'M14B Dois Vegano', 'M14-15: sem_acucar filtra a lista de A');
select lives_ok($$ update public.dietary_private set restrictions = '{}' where profile_id = (select auth.uid()) $$,
  'A desmarca');
select pg_temp.login('e1400000-0000-4000-8000-000000000002');
select is(to_jsonb(pg_temp.rest()), (select r from sc where k = 'b0'), 'M14-15: a lista de B segue igual quando A desmarca');
select lives_ok($$ insert into public.consents (profile_id, type, version) values ((select auth.uid()), 'restricoes_alimentares', 'v1') $$,
  'B consente');
select lives_ok($$ insert into public.dietary_private (profile_id, restrictions) values ((select auth.uid()), '{alergia_castanhas}') $$,
  'B marca alergia a castanhas (chave nova)');
select is(pg_temp.rest(), '', 'M14-17 (banco): nenhum restaurante atende B → lista vazia, sem erro');
select pg_temp.login('e1400000-0000-4000-8000-000000000001');
select is(pg_temp.rest(), 'M14B Dois,M14B Dois Vegano', 'M14-15: a restrição de B não muda a lista de A');
select lives_ok($$ update public.consents set revoked_at = now() where profile_id = (select auth.uid()) and type = 'restricoes_alimentares' $$,
  'A revoga o consentimento');
reset role;
select is((select count(*)::int from public.dietary_private where profile_id = 'e1400000-0000-4000-8000-000000000001'), 0,
  'M14-13: revogar apaga as restrições');

-- ---------------------------------------------------------------- M14-12: catálogo
select is((select array_agg(key order by position) from public.catalog_dietary_restrictions where active),
  '{vegetariano,vegano,sem_gluten,sem_lactose,halal,kosher,pescetariano,sem_acucar,alergia_frutos_do_mar,alergia_amendoim,alergia_peixe,alergia_soja,alergia_castanhas}'::text[],
  'M14-12: 13 restrições na ordem (estilos depois de kosher, alergias juntas)');
select is((select array_agg(label order by position) from public.catalog_dietary_restrictions
           where key in ('pescetariano', 'sem_acucar', 'alergia_peixe', 'alergia_soja', 'alergia_castanhas')),
  '{Pescetariano,"Sem açúcar","Alergia a peixe","Alergia a soja","Alergia a castanhas e nozes"}'::text[],
  'M14-12: rótulos literais da D-43');
select is((select count(*)::int from public.catalog_menu_tags where active), 15, 'M14-18 (banco): 15 tags no cardápio');
select is((select array_agg(key || '=' || coalesce(dietary_restriction_key, '-') || '=' || label order by position)
           from public.catalog_menu_tags where position between 9 and 13),
  '{pescetariano=pescetariano=Pescetariano,"sem_acucar=sem_acucar=Sem açúcar","sem_peixe=alergia_peixe=Sem peixe","sem_soja=alergia_soja=Sem soja","sem_castanhas=alergia_castanhas=Sem castanhas e nozes"}'::text[],
  'M14-18 (banco): 5 tags novas, cada uma ligada à restrição');
select is((select array_agg(key order by position) from public.catalog_menu_tags where position > 13),
  '{apimentado,para_compartilhar}'::text[], 'tags sem restrição ficam no fim');
set local role authenticated;
select pg_temp.login('e1400000-0000-4000-8000-000000000009');
select lives_ok($$ select public.admin_upsert_restaurant('e1420000-0000-4000-8000-000000000004',
  '{"name": "M14B Um", "neighborhood": "Boa Viagem", "address": "Rua de Teste, 4", "price_range": 1,
    "cuisines": ["pizza"], "dietary_options": ["pescetariano", "alergia_soja"]}') $$,
  'M14-12: o admin marca as opções novas no restaurante');
reset role;
select is((select dietary_options from public.restaurants where id = 'e1420000-0000-4000-8000-000000000004'),
  '{alergia_soja,pescetariano}'::text[], 'as opções novas ficam gravadas no restaurante');

-- ---------------------------------------------------------------- M14-14: ninguém lê restrições de outra pessoa
select is((select array_agg(n.nspname || '.' || p.proname order by n.nspname, p.proname) from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public', 'private') and p.prosrc ~ 'dietary_private'),
  '{private.erase_on_dietary_consent_revoke,public.admin_export_user_data,public.get_match_restaurants,public.prepare_account_deletion}'::text[],
  'M14-14: só apagar, exportar ao titular e o filtro de quem vê leem dietary_private');
select ok((select prosrc ~ 'd\.profile_id = v_uid' and prosrc !~ 'profile_id in \(v_a, v_b\)' from pg_proc
           where oid = 'public.get_match_restaurants(uuid)'::regprocedure),
  'M14-14/D48-01: get_match_restaurants lê só as restrições de quem vê');

-- ---------------------------------------------------------------- M14-21: set_profile_details com as 6 opções
update public.profile_details set children_review = 'tinha_sim' where profile_id = 'e1400000-0000-4000-8000-000000000002';
insert into public.profile_details (profile_id, children_review) values ('e1400000-0000-4000-8000-000000000002', 'tinha_sim')
on conflict (profile_id) do nothing;
set local role authenticated;
select pg_temp.login('e1400000-0000-4000-8000-000000000002');
select lives_ok($$ select public.set_profile_details('{"children_plans":"quero"}') $$, 'M14-21: aceita quero');
select lives_ok($$ select public.set_profile_details('{"children_plans":"nao_quero"}') $$, 'M14-21: aceita nao_quero');
select lives_ok($$ select public.set_profile_details('{"children_plans":"talvez_futuro"}') $$, 'M14-21: aceita talvez_futuro');
select lives_ok($$ select public.set_profile_details('{"children_plans":"prefiro_nao_dizer"}') $$, 'M14-21: aceita prefiro_nao_dizer');
select lives_ok($$ select public.set_profile_details('{"children_plans":"tenho_nao_quero_mais"}') $$,
  'M14-21: aceita tenho_nao_quero_mais');
select lives_ok($$ select public.set_profile_details('{"children_plans":"tenho_quero_mais","drinking":"nunca"}') $$,
  'M14-21: aceita tenho_quero_mais');
select throws_ok($$ select public.set_profile_details('{"children_plans":"aberto"}') $$, 'P0001', 'invalid_option',
  'M14-21: recusa aberto');
select throws_ok($$ select public.set_profile_details('{"children_plans":"ainda_nao_sei"}') $$, 'P0001', 'invalid_option',
  'M14-21: recusa ainda_nao_sei');
select throws_ok($$ select public.set_profile_details('{"has_children":"sim"}') $$, 'P0001', 'invalid_option',
  'M14-21/D-49: recusa a chave has_children em p_details (build antigo)');
select throws_ok($$ select public.set_profile_details('{"has_children":null,"children_plans":"quero"}') $$, 'P0001', 'invalid_option',
  'M14-21/D-49: recusa has_children nulo (formulário antigo manda a chave)');
select throws_ok($$ select public.set_profile_details('{}', array['has_children']) $$, 'P0001', 'invalid_option',
  'M14-21: recusa has_children em p_hidden');
select is((public.get_my_profile_extras()->'details'->>'children_plans'), 'tenho_quero_mais',
  'as recusas não mudaram nada');
select is((public.get_my_profile_extras()->>'children_review'), 'tinha_sim',
  'M14-21: salvar detalhes por set_profile_details não zera children_review');
select ok(not (public.get_my_profile_extras()->'details' ? 'has_children'), 'M14-24: get_my_profile_extras sem has_children');

-- ---------------------------------------------------------------- M14-24a: oculto com tinha_sim e confirmação
select pg_temp.login('e1400000-0000-4000-8000-000000000001');
select ok((select not (public.get_profile_card('e1400000-0000-4000-8000-000000000002')->'details' ? 'children_plans')
             and (public.get_profile_card('e1400000-0000-4000-8000-000000000002')->'details'->>'drinking') = 'nunca'),
  'M14-24a: com tinha_sim o plano não aparece para terceiros (os outros detalhes sim)');
reset role;
select ok(not (private.profile_public_card('e1400000-0000-4000-8000-000000000002')->'details' ? 'children_plans'),
  'M14-24a: o cartão do feed (profile_public_card) também oculta');
select ok(private.profile_public_card('e1400000-0000-4000-8000-000000000002')::text !~ 'children_review|tinha_',
  'M14-24a: o cartão nunca leva children_review');
update public.profile_details set children_review = 'sem_resposta_filhos' where profile_id = 'e1400000-0000-4000-8000-000000000002';
select ok(not (private.profile_public_card('e1400000-0000-4000-8000-000000000002')->'details' ? 'children_plans'),
  'D-50: com sem_resposta_filhos o plano também fica oculto para terceiros até a confirmação');
update public.profile_details set children_review = 'tinha_nao' where profile_id = 'e1400000-0000-4000-8000-000000000002';
select is(private.profile_public_card('e1400000-0000-4000-8000-000000000002')->'details'->>'children_plans', 'tenho_quero_mais',
  'D-50: tinha_nao não oculta o plano (só tinha_sim e sem_resposta_filhos)');
update public.profile_details set children_review = 'tinha_sim' where profile_id = 'e1400000-0000-4000-8000-000000000002';
set local role authenticated;
select pg_temp.login('e1400000-0000-4000-8000-000000000001');
select throws_ok($$ select children_review from public.profile_details $$, '42501', null,
  'M14-24a: ninguém lê children_review direto, nem a própria pessoa');
select pg_temp.login('e1400000-0000-4000-8000-000000000002');
select throws_ok($$ select public.confirm_children_plans('aberto') $$, 'P0001', 'invalid_option',
  'QA68-S3: confirm_children_plans valida p_value (aberto)');
select throws_ok($$ select public.confirm_children_plans('talvez') $$, 'P0001', 'invalid_option',
  'QA68-S3: confirm_children_plans valida p_value (fora das 6)');
select is((public.get_my_profile_extras()->>'children_review'), 'tinha_sim', 'recusa não zera a revisão');
select lives_ok($$ select public.confirm_children_plans('tenho_quero_mais') $$, 'M14-24a: "Está certo" (mantém o valor)');
select is((select public.get_my_profile_extras()->>'children_review'), null, 'M14-24a: a confirmação zera children_review');
select is((public.get_my_profile_extras()->'details'->>'children_plans'), 'tenho_quero_mais', '"Está certo" mantém o valor');
select is((public.get_my_profile_extras()->'details'->>'drinking'), 'nunca', 'a confirmação não mexe nos outros detalhes');
select pg_temp.login('e1400000-0000-4000-8000-000000000001');
select is((public.get_profile_card('e1400000-0000-4000-8000-000000000002')->'details'->>'children_plans'), 'tenho_quero_mais',
  'M14-24a: depois da confirmação o plano aparece');
reset role;
update public.profile_details set children_review = 'tinha_nao' where profile_id = 'e1400000-0000-4000-8000-000000000002';
set local role authenticated;
select pg_temp.login('e1400000-0000-4000-8000-000000000002');
select lives_ok($$ select public.confirm_children_plans('prefiro_nao_dizer') $$, 'M14-24a: "Revisar" grava um valor novo');
select is((public.get_my_profile_extras()->'details'->>'children_plans') || '|' || coalesce(public.get_my_profile_extras()->>'children_review', 'nulo'),
  'prefiro_nao_dizer|nulo', 'M14-24a: "Revisar" grava o valor e zera a revisão numa chamada');
select lives_ok($$ select public.confirm_children_plans(null) $$, 'M14-24a: deixar em branco é permitido');
select is((public.get_my_profile_extras()->'details'->>'children_plans'), null, 'em branco grava nulo');
select pg_temp.login('e1400000-0000-4000-8000-000000000003');
select throws_ok($$ select public.confirm_children_plans('quero') $$, '42501', null, 'M14-24a: suspensa é recusada');
select pg_temp.login('e1400000-0000-4000-8000-000000000004');
select throws_ok($$ select public.confirm_children_plans('quero') $$, '42501', null, 'M14-24a: banida é recusada');
select pg_temp.login('e1400000-0000-4000-8000-000000000005');
select throws_ok($$ select public.confirm_children_plans('quero') $$, '42501', null, 'M14-24a: conta em cadastro é recusada');
reset role;
select is((select children_plans || '|' || children_review from public.profile_details
           where profile_id = 'e1400000-0000-4000-8000-000000000003'), 'nao_quero|tinha_nao', 'a recusa não mudou os dados da suspensa');

-- ---------------------------------------------------------------- M14-11a / M14-24b: exportação ao titular
set local role authenticated;
select pg_temp.login('e1400000-0000-4000-8000-000000000009');
insert into sc select 'xs', null, public.admin_export_user_data('e1400000-0000-4000-8000-000000000003', 'Pedido do titular (teste)');
insert into sc select 'xx', null, public.admin_export_user_data('e1400000-0000-4000-8000-000000000004', 'Pedido do titular (teste)');
select is((select r->'perfil_gastronomico'->'faixas_preco' from sc where k = 'xs'), '[1, 3]'::jsonb,
  'M14-11a: a exportação leva faixas_preco (lista)');
select ok((select not (r->'perfil_gastronomico' ? 'faixa_preco') from sc where k = 'xs'), 'M14-11a: faixa_preco sai');
select is((select (r->'detalhes'->>'planos_filhos') || '|' || (r->'detalhes'->>'revisao_filhos') from sc where k = 'xs'),
  'nao_quero|tinha_nao', 'M14-24b: planos_filhos novo e revisao_filhos quando existe');
select ok((select not (r->'detalhes' ? 'filhos') from sc where k = 'xs'), 'M14-24b: filhos (has_children) sai');
select ok((select not (r->'detalhes' ? 'revisao_filhos') and r->'detalhes'->>'planos_filhos' = 'quero' from sc where k = 'xx'),
  'M14-24b: sem revisão, sem revisao_filhos');
reset role;
select is((select count(*)::int from public.audit_log where action = 'user_data_exported'
           and entity_id in ('e1400000-0000-4000-8000-000000000003', 'e1400000-0000-4000-8000-000000000004')), 2,
  'M14-14: cada exportação ao titular fica no audit_log');

-- ---------------------------------------------------------------- M14-11a: cadastro, reativação e perfil ativo
set local role authenticated;
select pg_temp.login('e1400000-0000-4000-8000-000000000005');
select ok(pg_temp.err('select public.complete_onboarding()') ~ '^22023 onboarding incomplete: .*gastronomia',
  'M14-11a: cadastro sem faixa não conclui (gastronomia)');
select lives_ok($$ update public.food_profiles set price_ranges = '{1,2}' where profile_id = (select auth.uid()) $$,
  'no cadastro a faixa vai direto na tabela');
select ok(coalesce(pg_temp.err('select public.complete_onboarding()'), '') !~ 'gastronomia',
  'M14-11a: com price_ranges a gastronomia fica completa');
select pg_temp.login('e1400000-0000-4000-8000-000000000009');
select lives_ok($$ select public.admin_reinstate_account('e1400000-0000-4000-8000-000000000003', 'Reativação de teste') $$,
  'admin reativa a suspensa');
reset role;
select is((select status::text from public.profiles where id = 'e1400000-0000-4000-8000-000000000003'), 'active',
  'M14-11a: reativação com price_ranges volta a active');
update public.profiles set status = 'suspended' where id = 'e1400000-0000-4000-8000-000000000003';
update public.food_profiles set price_ranges = null where profile_id = 'e1400000-0000-4000-8000-000000000003';
set local role authenticated;
select pg_temp.login('e1400000-0000-4000-8000-000000000009');
select lives_ok($$ select public.admin_reinstate_account('e1400000-0000-4000-8000-000000000003', 'Reativação de teste 2') $$,
  'admin reativa de novo, agora sem faixa');
reset role;
select is((select status::text from public.profiles where id = 'e1400000-0000-4000-8000-000000000003'), 'pending_onboarding',
  'M14-11a: reativação sem faixa volta ao cadastro');
select throws_ok($$ update public.food_profiles set price_ranges = null where profile_id = 'e1400000-0000-4000-8000-000000000001';
  set constraints all immediate $$, '23514', null, 'M14-11a: perfil ativo não fica sem faixa');

select * from finish();
rollback;
