-- Testes do M11-C3 (pgTAP): os motivos do Descobrir respeitam o "Mostrar no perfil" (D-30). Cada motivo que sai
-- de um campo do bloco food só chega a quem vê se o candidato deixou o campo visível (M11C3-01, mesma regra do
-- bloco: vale o controle do dono); a coluna has_common_slot acompanha a agenda; contas sem linha (anteriores ao
-- M11-C1) não geram esses motivos; revogar vale na próxima leitura; o score não muda (M11C3-02, PROPOSTA);
-- itens desativados no catálogo saem do bloco e dos motivos (GK53-1); favoritos nunca entram no feed, nem no
-- motivo nem no score, e sondar com os próprios favoritos não muda nada (D-33, GK56-1). Dados sintéticos.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;

select plan(35);

-- ---------------------------------------------------------------- fixtures (como postgres)
-- A mulher namoro_serio (quem vê). Cada B divide com A só um campo, para isolar o motivo:
--   B1 cozinha (+ favorito) · B2 estilo · B3 agenda · B4 preço · B5 só favorito · N "conta antiga" (sem linha) divide tudo
insert into auth.users (id, email) values
  ('c3100000-0000-4000-8000-00000000000a', 'm11c3-a@example.test'),
  ('c3100000-0000-4000-8000-0000000000b1', 'm11c3-b1@example.test'),
  ('c3100000-0000-4000-8000-0000000000b2', 'm11c3-b2@example.test'),
  ('c3100000-0000-4000-8000-0000000000b3', 'm11c3-b3@example.test'),
  ('c3100000-0000-4000-8000-0000000000b4', 'm11c3-b4@example.test'),
  ('c3100000-0000-4000-8000-0000000000b5', 'm11c3-b5@example.test'),
  ('c3100000-0000-4000-8000-000000000011', 'm11c3-n@example.test');
create temp table ref (k text primary key, v jsonb);
grant select, insert, update on ref to authenticated;

update public.profiles set status = 'active', display_name = 'Pessoa M11C3' where id::text like 'c3100000%';
insert into public.consents (profile_id, type, version)
select id, 'genero_preferencia', 'v1' from public.profiles where id::text like 'c3100000%';
update public.profile_private set birth_date = '1995-01-01', radius_km = 10, lat_rounded = -8.12, lng_rounded = -34.90,
  gender = 'homem', seeking = '{mulher}' where profile_id::text like 'c3100000%';
update public.profile_private set gender = 'mulher', seeking = '{homem}' where profile_id = 'c3100000-0000-4000-8000-00000000000a';
insert into public.food_profiles (profile_id, cuisines, outing_styles, price_ranges, relationship_intent) values
  ('c3100000-0000-4000-8000-00000000000a', '{japonesa}', '{boteco,cafe}', '{2}', 'namoro_serio'),
  ('c3100000-0000-4000-8000-0000000000b1', '{japonesa}', '{brunch}', '{4}', 'casual'),
  ('c3100000-0000-4000-8000-0000000000b2', '{pizza}', '{boteco,cafe}', '{4}', 'casual'),
  ('c3100000-0000-4000-8000-0000000000b3', '{pizza}', '{brunch}', '{4}', 'casual'),
  ('c3100000-0000-4000-8000-0000000000b4', '{pizza}', '{brunch}', '{2}', 'casual'),
  ('c3100000-0000-4000-8000-0000000000b5', '{pizza}', '{brunch}', '{4}', 'casual'),
  ('c3100000-0000-4000-8000-000000000011', '{japonesa}', '{boteco}', '{2}', 'namoro_serio');
insert into public.availability (profile_id, weekday, period) values
  ('c3100000-0000-4000-8000-00000000000a', 5, 'noite'),
  ('c3100000-0000-4000-8000-0000000000b1', 1, 'manha'), ('c3100000-0000-4000-8000-0000000000b2', 1, 'manha'),
  ('c3100000-0000-4000-8000-0000000000b3', 5, 'noite'), ('c3100000-0000-4000-8000-0000000000b4', 1, 'manha'),
  ('c3100000-0000-4000-8000-0000000000b5', 1, 'manha'), ('c3100000-0000-4000-8000-000000000011', 5, 'noite');
insert into public.restaurants (id, name, neighborhood, address, cuisines, price_range, status) values
  ('c3200000-0000-4000-8000-000000000001', 'Alfa M11C3', 'Boa Viagem', 'Rua de Teste, 1', '{japonesa}', 2, 'active');
insert into public.favorite_restaurants (profile_id, restaurant_id) values
  ('c3100000-0000-4000-8000-00000000000a', 'c3200000-0000-4000-8000-000000000001'),
  ('c3100000-0000-4000-8000-0000000000b1', 'c3200000-0000-4000-8000-000000000001'),
  ('c3100000-0000-4000-8000-0000000000b5', 'c3200000-0000-4000-8000-000000000001'),
  ('c3100000-0000-4000-8000-000000000011', 'c3200000-0000-4000-8000-000000000001');
-- N vira "conta antiga": sem linha de visibilidade (D-26); os demais ficam com o padrão de conta nova (D-28/D-29)
delete from public.profile_food_visibility where profile_id = 'c3100000-0000-4000-8000-000000000011';

-- ---------------------------------------------------------------- estrutura e privilégios
select ok((select bool_and(prosecdef and array_to_string(proconfig, ';') = 'search_path=""' and provolatile = 's') from pg_proc
           where oid in ('private.compute_score(uuid,uuid)'::regprocedure, 'private.profile_food_block(uuid,uuid)'::regprocedure))
  and not has_function_privilege('authenticated', 'private.compute_score(uuid,uuid)', 'execute')
  and not has_function_privilege('anon', 'private.compute_score(uuid,uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.profile_food_block(uuid,uuid)', 'execute'),
  'compute_score e profile_food_block: security definer, stable, search_path vazio, fora do alcance do cliente');

-- ---------------------------------------------------------------- padrão de conta nova (A vê)
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c3100000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
insert into ref select 's0', jsonb_object_agg(profile_id, score) from public.get_discovery_feed(50) where profile_id::text like 'c3100000%';
select is((select count(*)::int from jsonb_object_keys((select v from ref where k = 's0'))), 6, 'controle: os 6 candidatos estão no feed de A');
select is((select reasons from public.get_discovery_feed(50) where profile_id = 'c3100000-0000-4000-8000-0000000000b1'),
  '["Vocês dois curtem Japonesa", "Vocês estão perto"]'::jsonb, 'cozinhas visíveis: "Vocês dois curtem" aparece; o favorito em comum de B1 não vira motivo (D-33)');
select is((select reasons from public.get_discovery_feed(50) where profile_id = 'c3100000-0000-4000-8000-0000000000b2'),
  '["Mesmo estilo de saída: boteco descontraído", "Vocês estão perto"]'::jsonb, 'estilos visíveis: o motivo de estilo aparece');
select ok((select reasons ? 'Ambos livres sexta à noite' and has_common_slot from public.get_discovery_feed(50)
           where profile_id = 'c3100000-0000-4000-8000-0000000000b3'), 'agenda em comum visível: "Ambos livres" e has_common_slot');
select is((select reasons from public.get_discovery_feed(50) where profile_id = 'c3100000-0000-4000-8000-0000000000b4'),
  '["Vocês estão perto"]'::jsonb, 'D-26: preço desligado por padrão, então "Mesma faixa de preço" não aparece');
select is((select reasons from public.get_discovery_feed(50) where profile_id = 'c3100000-0000-4000-8000-0000000000b5'),
  '["Vocês estão perto"]'::jsonb,
  'D-33: com favorito em comum e o campo visível, o motivo de favorito não aparece antes do match');

-- GK56-1: sondagem. A tira e põe o próprio favorito (o mesmo de B5 e N), um por vez, e relê o feed
insert into ref select 'p0', jsonb_object_agg(profile_id, jsonb_build_array(score, reasons, has_common_slot))
  from public.get_discovery_feed(50) where profile_id::text like 'c3100000%';
delete from public.favorite_restaurants where profile_id = 'c3100000-0000-4000-8000-00000000000a';
insert into ref select 'p1', jsonb_object_agg(profile_id, jsonb_build_array(score, reasons, has_common_slot))
  from public.get_discovery_feed(50) where profile_id::text like 'c3100000%';
insert into public.favorite_restaurants (profile_id, restaurant_id)
  values ('c3100000-0000-4000-8000-00000000000a', 'c3200000-0000-4000-8000-000000000001');
insert into ref select 'p2', jsonb_object_agg(profile_id, jsonb_build_array(score, reasons, has_common_slot))
  from public.get_discovery_feed(50) where profile_id::text like 'c3100000%';
select ok((select v from ref where k = 'p0') = (select v from ref where k = 'p1')
  and (select v from ref where k = 'p1') = (select v from ref where k = 'p2')
  and (select count(*) from jsonb_object_keys((select v from ref where k = 'p0'))) = 6,
  'GK56-1 / M11C3-04: tirar e pôr o próprio favorito não muda score, motivos nem selo de nenhum candidato (B5 só divide favorito)');
select is((select reasons from public.get_discovery_feed(50) where profile_id = 'c3100000-0000-4000-8000-000000000011'),
  '["Buscam o mesmo tipo de relação", "Vocês estão perto"]'::jsonb,
  'conta antiga (sem linha): só intenção e distância, mesmo dividindo cozinha, estilo, agenda, preço e favorito');
select ok((select not has_common_slot and score > 50 from public.get_discovery_feed(50)
           where profile_id = 'c3100000-0000-4000-8000-000000000011'),
  'conta antiga: sem o selo de horário em comum, mas o score continua alto (M11C3-02)');

-- ---------------------------------------------------------------- o dono desliga: vale na próxima leitura (US-86)
select set_config('request.jwt.claims', '{"sub":"c3100000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
select is(public.set_food_visibility(array['outing_styles', 'common_slots', 'common_favorites']),
  '{common_favorites,common_slots,outing_styles}'::text[], 'B1 desliga cozinhas pela RPC');
select set_config('request.jwt.claims', '{"sub":"c3100000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
select is(public.set_food_visibility(array['cuisines', 'common_slots', 'common_favorites']),
  '{common_favorites,common_slots,cuisines}'::text[], 'B2 desliga estilos');
select set_config('request.jwt.claims', '{"sub":"c3100000-0000-4000-8000-0000000000b3","role":"authenticated"}', true);
select is(public.set_food_visibility(array['cuisines', 'outing_styles', 'common_favorites']),
  '{common_favorites,cuisines,outing_styles}'::text[], 'B3 desliga a agenda em comum');
select set_config('request.jwt.claims', '{"sub":"c3100000-0000-4000-8000-0000000000b4","role":"authenticated"}', true);
select is(public.set_food_visibility(array['cuisines', 'outing_styles', 'common_slots', 'common_favorites', 'price_range']),
  '{common_favorites,common_slots,cuisines,outing_styles,price_range}'::text[], 'B4 liga o preço');
select set_config('request.jwt.claims', '{"sub":"c3100000-0000-4000-8000-0000000000b5","role":"authenticated"}', true);
select is(public.set_food_visibility(array['cuisines']), '{cuisines}'::text[], 'B5 desliga os favoritos e mantém cozinhas');

select set_config('request.jwt.claims', '{"sub":"c3100000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select ok((select not (reasons::text ~ 'curtem|Japonesa') from public.get_discovery_feed(50)
           where profile_id = 'c3100000-0000-4000-8000-0000000000b1'), 'D-30: B1 ocultou cozinhas, o motivo some');
select ok((select not (reasons::text ~ 'estilo|boteco') from public.get_discovery_feed(50)
           where profile_id = 'c3100000-0000-4000-8000-0000000000b2'), 'D-30: B2 ocultou estilos, o motivo some');
select ok((select not (reasons::text ~ 'Ambos livres|sexta') and not has_common_slot and not (food ? 'common_slots')
           from public.get_discovery_feed(50) where profile_id = 'c3100000-0000-4000-8000-0000000000b3'),
  'D-30: B3 ocultou a agenda: some o motivo, o selo has_common_slot e a chave do bloco');
-- M14-B (R-P5, D-49): a faixa só conta quando as DUAS pessoas mostram; A não mostra (padrão de conta nova)
select ok((select not (reasons::text ~ 'faixa de preço') from public.get_discovery_feed(50)
           where profile_id = 'c3100000-0000-4000-8000-0000000000b4'),
  'R-P5: B4 ligou o preço, mas A não mostra a faixa: sem motivo de preço');
select is((select reasons from public.get_discovery_feed(50) where profile_id = 'c3100000-0000-4000-8000-0000000000b5'),
  '["Vocês estão perto"]'::jsonb,
  'B5 ocultou favoritos: os motivos seguem iguais (o favorito já não entrava no feed)');
select ok((select bool_and(f.score = (r.v->>f.profile_id::text)::int) from public.get_discovery_feed(50) f, ref r
           where r.k = 's0' and f.profile_id::text like 'c3100000%'),
  'M11C3-02: o score (e a ordem) não muda quando o dono oculta campos');

select set_config('request.jwt.claims', '{"sub":"c3100000-0000-4000-8000-0000000000b5","role":"authenticated"}', true);
select is(public.set_food_visibility('{}'), '{}'::text[], 'B5 oculta tudo');
select set_config('request.jwt.claims', '{"sub":"c3100000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select is((select reasons from public.get_discovery_feed(50) where profile_id = 'c3100000-0000-4000-8000-0000000000b5'),
  '["Vocês estão perto"]'::jsonb, 'B5 sem nada visível: nem favorito nem cozinha');
select ok((select not (reasons::text ~ 'favorito') from public.get_discovery_feed(50) where profile_id = 'c3100000-0000-4000-8000-000000000011'),
  'D-33: nenhum candidato recebe o motivo de favorito');

-- ---------------------------------------------------------------- regra do dono (M11C3-01)
select is(public.set_food_visibility('{}'), '{}'::text[], 'A oculta tudo');
select ok((select not (reasons::text ~ 'faixa de preço') from public.get_discovery_feed(50)
           where profile_id = 'c3100000-0000-4000-8000-0000000000b4'),
  'M11C3-01 + R-P5 (M14-B): no preço vale o controle dos dois; A oculta, o motivo sobre B4 não aparece');
select set_config('request.jwt.claims', '{"sub":"c3100000-0000-4000-8000-0000000000b4","role":"authenticated"}', true);
select is((select reasons from public.get_discovery_feed(50) where profile_id = 'c3100000-0000-4000-8000-00000000000a'),
  '["Vocês estão perto"]'::jsonb, 'quem ocultou não aparece no motivo do outro: B4 não vê preço nem agenda de A');
select ok((select not has_common_slot from public.get_discovery_feed(50) where profile_id = 'c3100000-0000-4000-8000-00000000000a'),
  'nem o selo de horário em comum sobre A');

-- religar volta na próxima leitura
select set_config('request.jwt.claims', '{"sub":"c3100000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
select is(public.set_food_visibility(array['cuisines']), '{cuisines}'::text[], 'B1 religa cozinhas');
select set_config('request.jwt.claims', '{"sub":"c3100000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select ok((select reasons ? 'Vocês dois curtem Japonesa' from public.get_discovery_feed(50)
           where profile_id = 'c3100000-0000-4000-8000-0000000000b1'), 'religar vale na próxima leitura');
select set_config('request.jwt.claims', '{"sub":"c3100000-0000-4000-8000-0000000000b2","role":"authenticated"}', true);
select is(public.set_food_visibility(array['outing_styles']), '{outing_styles}'::text[], 'B2 religa estilos (controle do GK53-1)');
reset role;

-- ---------------------------------------------------------------- GK53-1: catálogo desativado
update public.catalog_cuisines set active = false where key = 'japonesa';
update public.catalog_outing_styles set active = false where key in ('brunch', 'boteco');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c3100000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select ok((select not (reasons::text ~ 'Japonesa') and food->'cuisines' = '[]'::jsonb
                  and food->'outing_styles' is null
           from public.get_discovery_feed(50) where profile_id = 'c3100000-0000-4000-8000-0000000000b1'),
  'GK53-1: cozinha desativada sai do motivo e do bloco food');
select ok((select reasons ? 'Mesmo estilo de saída: café' and not (reasons::text ~ 'boteco')
                  and food->'outing_styles' = '[{"key":"cafe","label":"Café","common":true}]'::jsonb
           from public.get_discovery_feed(50) where profile_id = 'c3100000-0000-4000-8000-0000000000b2'),
  'GK53-1: com o primeiro estilo em comum inativo, o motivo usa o próximo ativo; o inativo sai do bloco');
reset role;
update public.catalog_outing_styles set active = false where key = 'cafe';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"c3100000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
select ok((select not (reasons::text ~ 'estilo') and food->'outing_styles' = '[]'::jsonb
           from public.get_discovery_feed(50) where profile_id = 'c3100000-0000-4000-8000-0000000000b2'),
  'GK53-1: todos os estilos em comum inativos: sem motivo de estilo e bloco vazio');
select set_config('request.jwt.claims', '{"sub":"c3100000-0000-4000-8000-0000000000b3","role":"authenticated"}', true);
select is((public.get_profile_card('c3100000-0000-4000-8000-0000000000b3')->'food'->'outing_styles'), '[]'::jsonb,
  'GK53-1: estilo desativado sai do bloco food (pré-visualização do próprio perfil)');
reset role;

select * from finish();
rollback;
