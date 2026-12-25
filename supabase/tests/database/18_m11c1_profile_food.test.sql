-- Testes do M11-C1 (pgTAP): perfil completo do candidato — bloco food no card e no feed, visibilidade por
-- campo (D-26: contas antigas ocultas, preço desligado, favoritos só após o match; D-28/D-29: conta nova com
-- cozinhas, estilos, horários em comum e favoritos em comum visíveis), interseções calculadas no servidor, bloqueio, match desfeito, amizade isolada,
-- operador/admin sem acesso, revogação na próxima leitura e cópia na denúncia. US-83..US-87. Dados sintéticos.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(57);

-- ---------------------------------------------------------------- fixtures (como postgres)
-- A mulher namoro (quem vê) · B homem namoro (Descobrir, sem match) · C homem namoro (match ativo)
-- D homem (match, depois bloqueado) · E homem (match desfeito) · N homem "conta antiga" (sem linha)
-- F mulher amizade · O operador · Z admin
insert into auth.users (id, email) values
  ('c1100000-0000-4000-8000-00000000000a', 'm11c1-a@example.test'),
  ('c1100000-0000-4000-8000-00000000000b', 'm11c1-b@example.test'),
  ('c1100000-0000-4000-8000-00000000000c', 'm11c1-c@example.test'),
  ('c1100000-0000-4000-8000-00000000000d', 'm11c1-d@example.test'),
  ('c1100000-0000-4000-8000-00000000000e', 'm11c1-e@example.test'),
  ('c1100000-0000-4000-8000-000000000011', 'm11c1-n@example.test'),
  ('c1100000-0000-4000-8000-00000000000f', 'm11c1-f@example.test'),
  ('c1100000-0000-4000-8000-000000000001', 'm11c1-o@example.test'),
  ('c1100000-0000-4000-8000-000000000009', 'm11c1-z@example.test');
create temp table ref (k text primary key, v jsonb);
grant select, insert, update on ref to authenticated;

-- D-28/D-29: toda conta criada (inclusive estas) nasce com cozinhas e estilos visíveis e o resto desligado
select is((select visible_fields from public.profile_food_visibility where profile_id = 'c1100000-0000-4000-8000-00000000000b'),
  '{common_favorites,common_slots,cuisines,outing_styles}'::text[],
  'D-28/D-29: conta nova começa com cozinhas, estilos, agenda em comum e favoritos em comum visíveis (preço desligado)');
select is((select count(*)::int from public.profile_food_visibility where profile_id::text like 'c1100000%'), 9,
  'o padrão vale para toda conta criada depois da migração');

update public.profiles set status = 'active', display_name = 'Pessoa M11' where id::text like 'c1100000%';
update public.profiles set platform_role = 'restaurant_operator' where id = 'c1100000-0000-4000-8000-000000000001';
update public.profiles set platform_role = 'admin' where id = 'c1100000-0000-4000-8000-000000000009';
insert into public.consents (profile_id, type, version)
select id, 'genero_preferencia', 'v1' from public.profiles where id::text like 'c1100000%';
update public.profile_private set birth_date = '1995-01-01', radius_km = 10, lat_rounded = -8.12, lng_rounded = -34.90,
  gender = 'homem', seeking = '{mulher}' where profile_id::text like 'c1100000%';
update public.profile_private set gender = 'mulher', seeking = '{homem}'
  where profile_id in ('c1100000-0000-4000-8000-00000000000a', 'c1100000-0000-4000-8000-00000000000f');
insert into public.food_profiles (profile_id, cuisines, outing_styles, price_ranges, relationship_intent)
select id, '{frutos_do_mar,japonesa}', '{boteco,brunch}', '{3}', 'namoro_serio'
from public.profiles where id::text like 'c1100000%';
update public.food_profiles set cuisines = '{japonesa,nordestina}', outing_styles = '{boteco}', price_ranges = '{2}'
  where profile_id = 'c1100000-0000-4000-8000-00000000000a';
update public.food_profiles set relationship_intent = 'amizade' where profile_id = 'c1100000-0000-4000-8000-00000000000f';
-- restrições alimentares de B (sensível): nunca podem aparecer no bloco
insert into public.consents (profile_id, type, version) values ('c1100000-0000-4000-8000-00000000000b', 'restricoes_alimentares', 'v1');
insert into public.dietary_private (profile_id, restrictions) values ('c1100000-0000-4000-8000-00000000000b', '{vegano}');
-- agenda: A tem 5 noites; B cruza com A só no sábado... (5, noite); C cruza nas 5 (o servidor devolve no máximo 3)
insert into public.availability (profile_id, weekday, period) values
  ('c1100000-0000-4000-8000-00000000000a', 0, 'noite'), ('c1100000-0000-4000-8000-00000000000a', 1, 'noite'),
  ('c1100000-0000-4000-8000-00000000000a', 2, 'noite'), ('c1100000-0000-4000-8000-00000000000a', 3, 'noite'),
  ('c1100000-0000-4000-8000-00000000000a', 5, 'noite'),
  ('c1100000-0000-4000-8000-00000000000b', 5, 'noite'), ('c1100000-0000-4000-8000-00000000000b', 4, 'tarde'),
  ('c1100000-0000-4000-8000-00000000000b', 6, 'manha'),
  ('c1100000-0000-4000-8000-00000000000c', 0, 'noite'), ('c1100000-0000-4000-8000-00000000000c', 1, 'noite'),
  ('c1100000-0000-4000-8000-00000000000c', 2, 'noite'), ('c1100000-0000-4000-8000-00000000000c', 3, 'noite'),
  ('c1100000-0000-4000-8000-00000000000c', 5, 'noite'), ('c1100000-0000-4000-8000-00000000000c', 6, 'manha');
insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status) values
  ('c1200000-0000-4000-8000-000000000001', 'Alfa M11', 'Boa Viagem', 'Rua de Teste, 1', '{japonesa}', 2, 'active'),
  ('c1200000-0000-4000-8000-000000000002', 'Beta M11', 'Casa Forte', 'Rua de Teste, 2', '{japonesa}', 2, 'active'),
  ('c1200000-0000-4000-8000-000000000003', 'Gama M11', 'Graças', 'Rua de Teste, 3', '{japonesa}', 2, 'active'),
  ('c1200000-0000-4000-8000-000000000004', 'Delta M11', 'Espinheiro', 'Rua de Teste, 4', '{japonesa}', 2, 'active'),
  ('c1200000-0000-4000-8000-000000000005', 'Ceta M11', 'Pina', 'Rua de Teste, 5', '{japonesa}', 2, 'active'),
  ('c1200000-0000-4000-8000-000000000006', 'Zeta M11', 'Derby', 'Rua de Teste, 6', '{japonesa}', 2, 'active');
insert into public.favorite_restaurants (profile_id, restaurant_id) values
  ('c1100000-0000-4000-8000-00000000000a', 'c1200000-0000-4000-8000-000000000001'),
  ('c1100000-0000-4000-8000-00000000000a', 'c1200000-0000-4000-8000-000000000002'),
  ('c1100000-0000-4000-8000-00000000000a', 'c1200000-0000-4000-8000-000000000003'),
  ('c1100000-0000-4000-8000-00000000000a', 'c1200000-0000-4000-8000-000000000004'),
  ('c1100000-0000-4000-8000-00000000000a', 'c1200000-0000-4000-8000-000000000005'),
  ('c1100000-0000-4000-8000-00000000000b', 'c1200000-0000-4000-8000-000000000001'),
  ('c1100000-0000-4000-8000-00000000000c', 'c1200000-0000-4000-8000-000000000001'),
  ('c1100000-0000-4000-8000-00000000000c', 'c1200000-0000-4000-8000-000000000002'),
  ('c1100000-0000-4000-8000-00000000000c', 'c1200000-0000-4000-8000-000000000003'),
  ('c1100000-0000-4000-8000-00000000000c', 'c1200000-0000-4000-8000-000000000004'),
  ('c1100000-0000-4000-8000-00000000000c', 'c1200000-0000-4000-8000-000000000005'),
  ('c1100000-0000-4000-8000-00000000000d', 'c1200000-0000-4000-8000-000000000001'),
  ('c1100000-0000-4000-8000-00000000000e', 'c1200000-0000-4000-8000-000000000001');
-- 6º favorito de C (acima do limite de 5) só para provar o teto de 3 e o "só do outro": limite sobe só nesta transação
update public.app_config set value = jsonb_set(value, '{max_favorites}', '6') where key = 'limits';
insert into public.favorite_restaurants (profile_id, restaurant_id)
  values ('c1100000-0000-4000-8000-00000000000c', 'c1200000-0000-4000-8000-000000000006');
update public.app_config set value = jsonb_set(value, '{max_favorites}', '5') where key = 'limits';
-- "Ceta" (em comum entre A e C) fica inativo: nunca aparece
update public.restaurants set status = 'inactive' where id = 'c1200000-0000-4000-8000-000000000005';
insert into public.matches (id, user_a, user_b, status) values
  ('c1400000-0000-4000-8000-00000000000c', 'c1100000-0000-4000-8000-00000000000a', 'c1100000-0000-4000-8000-00000000000c', 'active'),
  ('c1400000-0000-4000-8000-00000000000d', 'c1100000-0000-4000-8000-00000000000a', 'c1100000-0000-4000-8000-00000000000d', 'active'),
  ('c1400000-0000-4000-8000-00000000000e', 'c1100000-0000-4000-8000-00000000000a', 'c1100000-0000-4000-8000-00000000000e', 'unmatched');
-- C, D, E e B ligam tudo (como postgres, para montar o cenário); N vira "conta antiga" (sem linha)
update public.profile_food_visibility
  set visible_fields = '{cuisines,outing_styles,price_range,common_slots,common_favorites}'
  where profile_id in ('c1100000-0000-4000-8000-00000000000c', 'c1100000-0000-4000-8000-00000000000d',
                       'c1100000-0000-4000-8000-00000000000e');
delete from public.profile_food_visibility where profile_id = 'c1100000-0000-4000-8000-000000000011';

-- ---------------------------------------------------------------- estrutura e privilégios
select ok((select relrowsecurity from pg_class where oid = 'public.profile_food_visibility'::regclass),
  'profile_food_visibility tem RLS ligada');
select ok(not has_table_privilege('authenticated', 'public.profile_food_visibility', 'insert')
  and not has_table_privilege('authenticated', 'public.profile_food_visibility', 'update')
  and not has_table_privilege('authenticated', 'public.profile_food_visibility', 'delete')
  and not has_table_privilege('anon', 'public.profile_food_visibility', 'select'),
  'escrita só pela RPC; anon não lê');
select ok((select prosecdef and array_to_string(proconfig, ';') = 'search_path=""' and provolatile = 's' from pg_proc
           where oid = 'private.profile_food_block(uuid,uuid)'::regprocedure)
  and not has_function_privilege('authenticated', 'private.profile_food_block(uuid,uuid)', 'execute')
  and not has_function_privilege('anon', 'private.profile_food_block(uuid,uuid)', 'execute'),
  'profile_food_block: security definer, stable, search_path vazio e fora do alcance do cliente');
select ok((select bool_and(prosecdef and array_to_string(proconfig, ';') = 'search_path=""') from pg_proc
           where oid in ('public.set_food_visibility(text[])'::regprocedure, 'public.get_profile_card(uuid)'::regprocedure,
                         'public.get_discovery_feed(int)'::regprocedure,
                         'private.on_profile_created_food_visibility()'::regprocedure,
                         'private.on_profile_deleted_m11()'::regprocedure))
  and has_function_privilege('authenticated', 'public.set_food_visibility(text[])', 'execute')
  and not has_function_privilege('anon', 'public.set_food_visibility(text[])', 'execute')
  and not has_function_privilege('authenticated', 'private.on_profile_created_food_visibility()', 'execute'),
  'RPCs e gatilhos novos: security definer, search_path vazio; anon sem execução');

-- ---------------------------------------------------------------- RPC do dono (US-86)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select is((select count(*)::int from public.profile_food_visibility), 1, 'RLS: o dono lê só a própria linha');
select throws_ok($$ select public.set_food_visibility(array['cuisines', 'restricoes']) $$, 'P0001', 'invalid_option',
  'chave desconhecida (ex.: restrições) é recusada');
select throws_ok($$ select public.set_food_visibility(null) $$, 'P0001', 'invalid_option', 'null é recusado');
select throws_ok($$ select public.set_food_visibility(array['cuisines', null]) $$, 'P0001', 'invalid_option',
  'item null é recusado');
select is(public.set_food_visibility(array['price_range', 'cuisines', 'cuisines', 'outing_styles']),
  '{cuisines,outing_styles,price_range}'::text[], 'a lista gravada vem sem repetição e ordenada');
select throws_ok($$ update public.profile_food_visibility set visible_fields = '{}' $$, '42501', null,
  'update direto na tabela é negado');
reset role;

-- ---------------------------------------------------------------- A vê B (Descobrir, sem match)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
insert into ref values ('b1', public.get_profile_card('c1100000-0000-4000-8000-00000000000b')->'food');
select is((select v->'cuisines' from ref where k = 'b1'),
  '[{"key":"frutos_do_mar","label":"Frutos do mar","common":false},{"key":"japonesa","label":"Japonesa","common":true}]'::jsonb,
  'US-83: lista completa de cozinhas do dono, com "em comum" calculado no servidor');
select is((select v->'outing_styles' from ref where k = 'b1'),
  '[{"key":"boteco","label":"Boteco descontraído","common":true},{"key":"brunch","label":"Brunch","common":false}]'::jsonb,
  'US-83: estilos de saída com "em comum"');
select is((select v->'price_ranges' from ref where k = 'b1'), '[3]'::jsonb, 'faixa de preço aparece depois que o dono liga (M14-B: lista)');
select ok((select not (v ? 'common_slots') and not (v ? 'common_favorites') from ref where k = 'b1'),
  'agenda e favoritos desligados pelo dono: chaves ausentes');
select ok((select v::text !~ 'vegano|restri|homem|mulher|gender|seeking|lat|lng' from ref where k = 'b1'),
  'nenhuma restrição alimentar, gênero ou coordenada no bloco');
select is((select food from public.get_discovery_feed(50) where profile_id = 'c1100000-0000-4000-8000-00000000000b'),
  (select v from ref where k = 'b1'), 'o feed traz o mesmo bloco food do card');
reset role;

-- B liga a agenda em comum e os favoritos: A (sem match) vê só a interseção e nenhum favorito
update public.profile_food_visibility set visible_fields = '{common_favorites,common_slots,cuisines}'
  where profile_id = 'c1100000-0000-4000-8000-00000000000b';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
insert into ref values ('b2', public.get_profile_card('c1100000-0000-4000-8000-00000000000b')->'food');
select is((select v->'common_slots' from ref where k = 'b2'), '[{"weekday":5,"period":"noite"}]'::jsonb,
  'US-84: só a interseção da agenda (B tem 3 horários, 1 em comum)');
select ok((select not (v ? 'common_favorites') from ref where k = 'b2'),
  'US-85 / D-26: sem match, nenhum favorito (nem a chave), mesmo com o campo ligado');
select ok((select not (v ? 'price_ranges') and not (v ? 'price_range') and not (v ? 'outing_styles') from ref where k = 'b2'),
  'campos desligados somem (revogação na próxima leitura)');
select ok((select (select food from public.get_discovery_feed(50) where profile_id = 'c1100000-0000-4000-8000-00000000000b')
  = v from ref where k = 'b2'), 'feed acompanha a mudança na mesma leitura');
reset role;

-- ---------------------------------------------------------------- A vê C (match ativo)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
insert into ref values ('c1', public.get_profile_card('c1100000-0000-4000-8000-00000000000c')->'food');
select is((select v->'common_favorites' from ref where k = 'c1'),
  '[{"restaurant_id":"c1200000-0000-4000-8000-000000000001","name":"Alfa M11","neighborhood":"Boa Viagem"},{"restaurant_id":"c1200000-0000-4000-8000-000000000002","name":"Beta M11","neighborhood":"Casa Forte"},{"restaurant_id":"c1200000-0000-4000-8000-000000000004","name":"Delta M11","neighborhood":"Espinheiro"}]'::jsonb,
  'US-85: com match, só favoritos em comum, só ativos, no máximo 3');
select ok((select v::text !~ 'Zeta|Ceta|c1200000-0000-4000-8000-000000000006|c1200000-0000-4000-8000-000000000005' from ref where k = 'c1'),
  'favorito só do outro e restaurante inativo nunca aparecem');
select is((select jsonb_array_length(v->'common_slots') from ref where k = 'c1'), 3,
  'agenda em comum limitada a 3 períodos (5 em comum)');
select ok((select v::text !~ '"manha"' from ref where k = 'c1'), 'horário só do outro (dom. de manhã) não aparece');
select ok((select v->'price_ranges' = '[3]'::jsonb from ref where k = 'c1'), 'preço ligado por C aparece');
-- o lado de C: os favoritos em comum são os mesmos dos dois lados
select ok((public.get_profile_card('c1100000-0000-4000-8000-00000000000c')->'food') ? 'common_favorites', 'controle: C ainda mostra favoritos a A');
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is(public.set_food_visibility(array['cuisines', 'outing_styles']), '{cuisines,outing_styles}'::text[], 'A desliga agenda e favoritos');
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select ok(not ((public.get_profile_card('c1100000-0000-4000-8000-00000000000a')->'food') ? 'common_favorites'),
  'A desligou favoritos: C não vê os de A (vale o controle de cada dono, não do par)');
reset role;

-- ---------------------------------------------------------------- match desfeito e bloqueio (US-85)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
insert into ref values ('d0', public.get_profile_card('c1100000-0000-4000-8000-00000000000d')->'food');
select is((select jsonb_array_length(v->'common_favorites') from ref where k = 'd0'), 1, 'antes do bloqueio, D mostra o favorito em comum');
select lives_ok($$ select public.block_user('c1100000-0000-4000-8000-00000000000d') $$, 'A bloqueia D');
select throws_ok($$ select public.get_profile_card('c1100000-0000-4000-8000-00000000000d') $$, 'P0001', 'profile_unavailable',
  'bloqueado: erro neutro profile_unavailable');
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
select throws_ok($$ select public.get_profile_card('c1100000-0000-4000-8000-00000000000a') $$, 'P0001', 'profile_unavailable',
  'bloqueado: o outro lado também recebe o erro neutro');
reset role;
select is(private.profile_food_block('c1100000-0000-4000-8000-00000000000d', 'c1100000-0000-4000-8000-00000000000a'), '{}'::jsonb,
  'defesa em profundidade: com bloqueio o bloco é vazio mesmo chamado direto');
select is(private.profile_food_block('c1100000-0000-4000-8000-00000000000a', 'c1100000-0000-4000-8000-00000000000d'), '{}'::jsonb,
  'bloqueio vale nos dois sentidos');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
insert into ref values ('e1', public.get_profile_card('c1100000-0000-4000-8000-00000000000e')->'food');
select ok((select not (v ? 'common_favorites') and v ? 'cuisines' from ref where k = 'e1'),
  'match desfeito (unmatched): o card ainda aparece no Descobrir, mas os favoritos somem');
reset role;
update public.matches set status = 'unmatched', ended_at = now() where id = 'c1400000-0000-4000-8000-00000000000c';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select ok(not ((public.get_profile_card('c1100000-0000-4000-8000-00000000000c')->'food') ? 'common_favorites'),
  'desfazer o match de C tira os favoritos na próxima leitura');
reset role;
update public.matches set status = 'active', ended_at = null where id = 'c1400000-0000-4000-8000-00000000000c';

-- ---------------------------------------------------------------- revogação e conta antiga (US-86, D-26)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select is(public.set_food_visibility('{}'), '{}'::text[], 'C desliga tudo');
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is(public.get_profile_card('c1100000-0000-4000-8000-00000000000c')->'food', '{}'::jsonb,
  'US-86: revogar vale na próxima leitura do outro (match ativo, bloco vazio)');
select is(public.get_profile_card('c1100000-0000-4000-8000-000000000011')->'food', '{}'::jsonb,
  'D-26: conta antiga (sem linha de visibilidade) não mostra nenhum campo novo');
select ok(public.get_profile_card('c1100000-0000-4000-8000-000000000011') ? 'details',
  'o resto do card da conta antiga continua igual');
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-000000000011","role":"authenticated"}', true);
select is(public.set_food_visibility(array['outing_styles']), '{outing_styles}'::text[], 'conta antiga liga um campo (opt-in)');
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select ok((select f ? 'outing_styles' and not (f ? 'cuisines') from (select public.get_profile_card('c1100000-0000-4000-8000-000000000011')->'food' f) s),
  'só o campo ligado aparece');
reset role;

-- ---------------------------------------------------------------- pré-visualização do próprio perfil
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
insert into ref values ('self', public.get_profile_card('c1100000-0000-4000-8000-00000000000b')->'food');
select ok((select v ? 'cuisines' and not (v ? 'common_slots') and not (v ? 'common_favorites')
           and not exists (select 1 from jsonb_array_elements(v->'cuisines') e where (e->>'common')::boolean)
           from ref where k = 'self'),
  'pré-visualização: o dono vê o que está ligado, sem "em comum", sem agenda e sem favoritos');
reset role;

-- ---------------------------------------------------------------- amizade isolada, operador e admin (US-87)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-00000000000f","role":"authenticated"}', true);
select throws_ok($$ select public.get_profile_card('c1100000-0000-4000-8000-00000000000b') $$, 'P0001', 'profile_unavailable',
  'amizade isolada: quem é amizade não vê o card de quem busca namoro');
select is((select count(*)::int from public.get_discovery_feed(50) where profile_id = 'c1100000-0000-4000-8000-00000000000b'), 0,
  'amizade isolada: B não aparece no feed de F');
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-000000000001","role":"authenticated"}', true);
select throws_ok($$ select public.get_profile_card('c1100000-0000-4000-8000-00000000000b') $$, 'P0001', 'profile_unavailable',
  'US-87: operador de restaurante recebe o erro neutro');
select throws_ok($$ select * from public.get_discovery_feed(10) $$, '42501', null, 'US-87: operador não usa o feed');
select is((select count(*)::int from public.profile_food_visibility), 1, 'operador lê só a própria linha de visibilidade');
select throws_ok($$ select public.set_food_visibility(array['cuisines']) $$, '42501', null,
  'operador não grava visibilidade de perfil');
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-000000000009","role":"authenticated"}', true);
select throws_ok($$ select public.get_profile_card('c1100000-0000-4000-8000-00000000000b') $$, 'P0001', 'profile_unavailable',
  'admin não usa o card de usuário');
reset role;
select is(private.profile_food_block('c1100000-0000-4000-8000-00000000000b', 'c1100000-0000-4000-8000-000000000001'), '{}'::jsonb,
  'defesa em profundidade: visualizador que não é usuário comum recebe bloco vazio');

-- ---------------------------------------------------------------- denúncia (cópia do bloco visível na hora)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
insert into ref values ('rep', to_jsonb(public.report_user('c1100000-0000-4000-8000-00000000000b', 'card', 'outro', null)));
reset role;
select is((select e.snapshot->'gastronomia' from public.report_evidence e
           where e.report_id = (select (v #>> '{}')::uuid from ref where k = 'rep') and e.kind = 'perfil'),
  (select v from ref where k = 'b2'), 'denúncia `card`: a cópia leva o bloco food que quem denunciou via');

-- ---------------------------------------------------------------- D-29: padrão da conta nova sem mexer em nada
-- C volta ao padrão de conta nova (o match com A está ativo de novo)
update public.profile_food_visibility set visible_fields = '{common_favorites,common_slots,cuisines,outing_styles}'
  where profile_id = 'c1100000-0000-4000-8000-00000000000c';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select ok((select f ? 'common_slots' and f ? 'common_favorites' and not (f ? 'price_ranges')
           from (select public.get_profile_card('c1100000-0000-4000-8000-00000000000c')->'food' f) s),
  'D-29: com o padrão da conta nova e match ativo, agenda e favoritos em comum aparecem; preço não');
reset role;
insert into auth.users (id, email) values ('c1100000-0000-4000-8000-000000000012', 'm11c1-novo@example.test');
update public.profiles set status = 'active', display_name = 'Pessoa M11' where id = 'c1100000-0000-4000-8000-000000000012';
insert into public.consents (profile_id, type, version) values ('c1100000-0000-4000-8000-000000000012', 'genero_preferencia', 'v1');
update public.profile_private set birth_date = '1995-01-01', radius_km = 10, lat_rounded = -8.12, lng_rounded = -34.90,
  gender = 'homem', seeking = '{mulher}' where profile_id = 'c1100000-0000-4000-8000-000000000012';
insert into public.food_profiles (profile_id, cuisines, outing_styles, price_ranges, relationship_intent)
  values ('c1100000-0000-4000-8000-000000000012', '{japonesa}', '{boteco}', '{4}', 'namoro_serio');
insert into public.availability (profile_id, weekday, period) values ('c1100000-0000-4000-8000-000000000012', 5, 'noite');
insert into public.favorite_restaurants (profile_id, restaurant_id)
  values ('c1100000-0000-4000-8000-000000000012', 'c1200000-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c1100000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is(public.get_profile_card('c1100000-0000-4000-8000-000000000012')->'food',
  '{"cuisines":[{"key":"japonesa","label":"Japonesa","common":true}],"outing_styles":[{"key":"boteco","label":"Boteco descontraído","common":true}],"common_slots":[{"weekday":5,"period":"noite"}]}'::jsonb,
  'D-29: conta nova sem match mostra agenda em comum, mas favoritos só depois do match e preço desligado');
reset role;

-- ---------------------------------------------------------------- exclusão
update public.profiles set status = 'deleted' where id = 'c1100000-0000-4000-8000-00000000000e';
select is((select count(*)::int from public.profile_food_visibility where profile_id = 'c1100000-0000-4000-8000-00000000000e'), 0,
  'conta excluída: a preferência de visibilidade some');

select * from finish();
rollback;
